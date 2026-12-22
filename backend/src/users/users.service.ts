import { Injectable, Logger } from '@nestjs/common';
import { EmailTokenType, Prisma, StudentProfile, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../common/access.service';
import { AppException } from '../common/app.exception';
import { Paginated } from '../common/pagination';
import { AuthUser } from '../common/types';
import { IdentityService, usernameBaseFromName } from '../auth/identity.service';
import { TenantService } from '../tenancy/tenant.service';
import { AuthService } from '../auth/auth.service';
import {
  EMAIL_VERIFY_TTL_MS,
  EmailTokenService,
} from '../mail/email-token.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { SETTING_KEYS, SettingsService } from '../settings/settings.service';
import {
  BulkCreateUsersDto,
  CreateUserDto,
  QueryUsersDto,
  UpdateUserDto,
} from './dto/users.dto';

type UserWithProfile = User & {
  studentProfile?: (StudentProfile & { group?: { id: string; name: string } | null }) | null;
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly mail: MailService,
    private readonly emailTokens: EmailTokenService,
    private readonly tenant: TenantService,
    private readonly identity: IdentityService,
  ) {}

  private shape(u: UserWithProfile, includeLinkCode: boolean) {
    return {
      id: u.id,
      name: u.name,
      username: u.username,
      email: u.email,
      emailVerified: Boolean(u.emailVerifiedAt),
      pendingEmail: u.pendingEmail,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
      student: u.studentProfile
        ? {
            isApproved: u.studentProfile.isApproved,
            groupId: u.studentProfile.groupId,
            groupName: u.studentProfile.group?.name ?? null,
            currentPoints: u.studentProfile.currentPoints,
            ...(includeLinkCode ? { linkCode: u.studentProfile.linkCode } : {}),
          }
        : null,
    };
  }

  async list(q: QueryUsersDto) {
    const where: Prisma.UserWhereInput = {
      ...(q.role ? { role: q.role } : {}),
      ...(q.groupId ? { studentProfile: { groupId: q.groupId } } : {}),
      // Phase 2: email is nullable in the schema (optional identity lands in
      // Phase 3), so 'missing' is a real filter again.
      ...(q.emailStatus === 'missing' ? { email: null } : {}),
      ...(q.emailStatus === 'unverified' ? { emailVerifiedAt: null } : {}),
      ...(q.emailStatus === 'verified' ? { emailVerifiedAt: { not: null } } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { email: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: { studentProfile: { include: { group: { select: { id: true, name: true } } } } },
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
      }),
    ]);
    return new Paginated(
      items.map((u) => this.shape(u, true)),
      { page: q.page, limit: q.limit, total },
    );
  }

  /**
   * Staff provisioning (Phase 3 §7.4/§7.5): admin/super create any center
   * role (incl. other admins, A2); teacher creates only students of groups
   * they manage and parents linked to students they can view.
   * Returns { user, credentials } — the temporary password is shown once.
   */
  async create(actor: AuthUser, dto: CreateUserDto) {
    if (dto.role === 'super_admin') {
      throw new AppException('FORBIDDEN', "Super admin yaratib bo'lmaydi", 403);
    }
    const centerId = this.tenant.requireCenterId();
    const center = await this.prisma.center.findUnique({
      where: { id: centerId },
      select: { slug: true },
    });
    if (!center) throw new AppException('CENTER_NOT_FOUND', 'Markaz topilmadi', 404);

    if (actor.role === 'teacher') {
      if (dto.role !== 'student' && dto.role !== 'parent') {
        throw new AppException('FORBIDDEN', "O'qituvchi faqat o'quvchi yoki ota-ona qo'sha oladi", 403);
      }
      if (dto.role === 'student') {
        if (!dto.groupId) {
          throw new AppException('VALIDATION_ERROR', "O'quvchi uchun guruh tanlang", 400);
        }
        await this.access.assertCanManageGroup(actor, dto.groupId);
      }
      if (dto.role === 'parent') {
        if (!dto.studentIds?.length) {
          throw new AppException('VALIDATION_ERROR', "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak", 400);
        }
        for (const studentId of dto.studentIds) {
          await this.access.assertCanViewStudent(actor, studentId);
        }
      }
    }

    const email = dto.email ? this.normalizeEmail(dto.email) : null;
    await this.identity.assertEmailAvailable(email);
    if (dto.groupId && actor.role !== 'teacher') {
      const group = await this.prisma.group.findUnique({ where: { id: dto.groupId } });
      if (!group) throw new AppException('GROUP_NOT_FOUND', 'Guruh topilmadi', 404);
    }

    const generatedPassword = !dto.password;
    const password = dto.password ?? this.identity.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(password, 12);
    const initialPoints =
      dto.role === 'student' ? await this.settings.getNumber(SETTING_KEYS.initialPoints) : 0;
    const username = dto.username
      ? this.identity.normalizeUsername(dto.username)
      : await this.identity.generateUsername(center.slug, dto.name);
    if (dto.username) await this.identity.assertUsernameAvailable(username);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: dto.name,
          email,
          username,
          centerId,
          passwordHash,
          role: dto.role,
          mustChangePassword: true,
        },
      });
      if (dto.role === 'student') {
        await this.provisionStudentProfile(tx, created.id, centerId, dto.groupId ?? null, initialPoints);
      }
      if (dto.role === 'parent' && dto.studentIds?.length) {
        for (const studentId of dto.studentIds) {
          const profile = await tx.studentProfile.findUnique({
            where: { userId: studentId },
            select: { userId: true },
          });
          if (!profile) throw new AppException('STUDENT_NOT_FOUND', "O'quvchi topilmadi", 404);
          await tx.parentStudent.create({
            data: { centerId, parentUserId: created.id, studentId },
          });
        }
      }
      return created;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'user.create',
      entity: 'user',
      entityId: user.id,
      newValue: { name: user.name, email: user.email, role: user.role, createdAdmin: dto.role === 'admin' },
    });

    if (user.email) {
      void this.sendVerificationFor(user).catch((error) =>
        this.logger.warn(`Tasdiqlash xati yuborilmadi (${user.id}): ${String(error)}`),
      );
    }

    const createdFull = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { studentProfile: { include: { group: { select: { id: true, name: true } } } } },
    });
    return {
      user: this.shape(createdFull as UserWithProfile, true),
      credentials: {
        username,
        temporaryPassword: generatedPassword ? password : null,
      },
    };
  }

  /** Student bootstrap shared by create + bulk import (§7.3 extraction). */
  private async provisionStudentProfile(
    tx: Prisma.TransactionClient,
    userId: string,
    centerId: string,
    groupId: string | null,
    initialPoints: number,
  ): Promise<void> {
    let linkCode = AuthService.generateLinkCode();
    while (await tx.studentProfile.findUnique({ where: { linkCode } })) {
      linkCode = AuthService.generateLinkCode();
    }
    await tx.studentProfile.create({
      data: {
        centerId,
        userId,
        groupId,
        // Staff-created accounts are approved immediately (§7.5).
        isApproved: true,
        currentPoints: initialPoints,
        linkCode,
      },
    });
    await tx.pointsLog.create({
      data: {
        centerId,
        studentId: userId,
        change: initialPoints,
        reason: "Boshlang'ich ball",
      },
    });
  }

  /**
   * Staff password reset (§7.5): generates a temporary password, forces a
   * change at next login, revokes all sessions, audits (never the secret),
   * and returns the password once. Admin: any non-admin + other admins
   * (not self). Teacher: own-group students and their parents.
   */
  async resetPassword(actor: AuthUser, id: string) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);

    if (actor.role === 'teacher') {
      if (target.role === 'student') {
        await this.access.assertCanViewStudent(actor, target.id);
      } else if (target.role === 'parent') {
        const links = await this.prisma.parentStudent.findMany({
          where: { parentUserId: target.id },
          select: { studentId: true },
        });
        let allowed = false;
        for (const link of links) {
          try {
            await this.access.assertCanViewStudent(actor, link.studentId);
            allowed = true;
            break;
          } catch {
            /* try next child */
          }
        }
        if (!allowed) {
          throw new AppException('FORBIDDEN', "Bu amal uchun rolingiz yetarli emas", 403);
        }
      } else {
        throw new AppException('FORBIDDEN', "Bu amal uchun rolingiz yetarli emas", 403);
      }
    } else {
      // admin / acting super_admin
      if (target.id === actor.id) {
        throw new AppException('FORBIDDEN', "O'zingizning parolingizni shu orqali tiklay olmaysiz", 403);
      }
      if (target.role === 'super_admin') {
        throw new AppException('FORBIDDEN', "Bu amal uchun rolingiz yetarli emas", 403);
      }
    }

    const temporaryPassword = this.identity.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: target.id },
        data: { passwordHash, mustChangePassword: true },
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId: target.id } }),
    ]);
    await this.audit.log({
      userId: actor.id,
      action: 'user.reset_password',
      entity: 'user',
      entityId: target.id,
      newValue: { username: target.username },
    });
    return { credentials: { username: target.username, temporaryPassword } };
  }

  /** Staff-side parent<->student linking (§7.5); same-center enforced by scoping. */
  async linkChildToParent(actor: AuthUser, parentId: string, studentId: string) {
    const parent = await this.prisma.user.findUnique({ where: { id: parentId } });
    if (!parent) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (parent.role !== 'parent') {
      throw new AppException('NOT_A_PARENT', "Foydalanuvchi ota-ona emas", 400);
    }
    const profile = await this.prisma.studentProfile.findUnique({
      where: { userId: studentId },
      select: { userId: true },
    });
    if (!profile) throw new AppException('STUDENT_NOT_FOUND', "O'quvchi topilmadi", 404);
    if (actor.role === 'teacher') await this.access.assertCanViewStudent(actor, studentId);

    const centerId = this.tenant.requireCenterId();
    await this.prisma.parentStudent.upsert({
      where: { parentUserId_studentId: { parentUserId: parentId, studentId } },
      create: { centerId, parentUserId: parentId, studentId },
      update: {},
    });
    await this.audit.log({
      userId: actor.id,
      action: 'user.link_child',
      entity: 'user',
      entityId: parentId,
      newValue: { studentId },
    });
    return { parentId, studentId, linked: true };
  }

  async unlinkChildFromParent(actor: AuthUser, parentId: string, studentId: string) {
    const parent = await this.prisma.user.findUnique({ where: { id: parentId } });
    if (!parent) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (parent.role !== 'parent') {
      throw new AppException('NOT_A_PARENT', "Foydalanuvchi ota-ona emas", 400);
    }
    if (actor.role === 'teacher') await this.access.assertCanViewStudent(actor, studentId);
    const res = await this.prisma.parentStudent.deleteMany({
      where: { parentUserId: parentId, studentId },
    });
    if (res.count === 0) {
      throw new AppException('PARENT_LINK_NOT_FOUND', 'Bog\'lanish topilmadi', 404);
    }
    await this.audit.log({
      userId: actor.id,
      action: 'user.unlink_child',
      entity: 'user',
      entityId: parentId,
      newValue: { studentId },
    });
    return { parentId, studentId, unlinked: true };
  }

  /**
   * Bulk import (§7.5): dry-run validation report first; commit is
   * all-or-nothing in one transaction. Rows sharing a parentKey (or a
   * parentName) share one parent account (siblings). Existing center
   * parents are reused by generated username; groups are resolved by name
   * inside the caller's center and optionally created.
   */
  async bulkCreate(actor: AuthUser, dto: BulkCreateUsersDto) {
    const centerId = this.tenant.requireCenterId();
    const center = await this.prisma.center.findUnique({
      where: { id: centerId },
      select: { slug: true },
    });
    if (!center) throw new AppException('CENTER_NOT_FOUND', 'Markaz topilmadi', 404);
    const isTeacher = actor.role === 'teacher';
    const rows = dto.rows ?? [];
    const dryRun = dto.dryRun ?? false;
    const createMissingGroups = dto.createMissingGroups ?? false;
    const errors: Array<{ index: number; message: string; code?: string }> = [];
    const fail = (index: number, message: string, code?: string) =>
      errors.push(code ? { index, message, code } : { index, message });

    // Global uniqueness space (system-scoped, allowlisted): emails + usernames.
    const globalUsers = await this.tenant.runAsSystem('users-bulk-validation', async () =>
      this.prisma.user.findMany({
        select: { id: true, email: true, pendingEmail: true, username: true, role: true, centerId: true },
      }),
    );
    const globalEmails = new Set<string>();
    const globalUsernames = new Map<string, (typeof globalUsers)[number]>();
    for (const u of globalUsers) {
      globalUsernames.set(u.username.toLowerCase(), u);
      if (u.email) globalEmails.add(u.email.toLowerCase());
      if (u.pendingEmail) globalEmails.add(u.pendingEmail.toLowerCase());
    }

    const existingGroups = await this.prisma.group.findMany({
      select: { id: true, name: true, teacherId: true },
    });
    const groupByName = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g]));

    // Parent definitions keyed by parentKey (or normalized parentName).
    type ParentDef = {
      key: string;
      name: string;
      explicitUsername?: string;
      email?: string | null;
      rowIndex: number; // defining row (explicit parent row or first student row)
    };
    const parentDefs = new Map<string, ParentDef>();
    const rowParentKey = (row: (typeof rows)[number], i: number): string | null => {
      if (row.role === 'parent') return row.parentKey ?? `__self_${i}`;
      if (row.parentKey) return row.parentKey;
      if (row.parentName) return `name:${row.parentName.trim().toLowerCase()}`;
      return null;
    };
    rows.forEach((row, i) => {
      const key = rowParentKey(row, i);
      if (!key) return;
      const name = row.role === 'parent' ? row.name : row.parentName;
      const existing = parentDefs.get(key);
      if (!existing) {
        if (name) {
          parentDefs.set(key, {
            key,
            name,
            explicitUsername: row.role === 'parent' ? row.username : undefined,
            email: row.role === 'parent' && row.email ? this.normalizeEmail(row.email) : null,
            rowIndex: i,
          });
        }
      } else if (name && existing.name !== name && row.role === 'parent') {
        fail(i, `parentKey "${key}" allaqachon "${existing.name}" uchun ishlatilgan`);
      }
    });

    // Assign usernames against the simulated taken-set.
    const takenUsernames = new Set(globalUsernames.keys());
    // Null when base + suffixes 2-99 are all taken (mirrors
    // IdentityService.generateUsername, but reported as a per-row error).
    const assignUsername = (base: string): string | null => {
      if (!takenUsernames.has(base)) {
        takenUsernames.add(base);
        return base;
      }
      for (let n = 2; n <= 99; n++) {
        const suffix = String(n);
        const candidate = base.slice(0, 32 - suffix.length) + suffix;
        if (!takenUsernames.has(candidate)) {
          takenUsernames.add(candidate);
          return candidate;
        }
      }
      return null;
    };
    // Existing center parents reusable by generated username.
    const parentResolution = new Map<string, { username: string | null; reusableId: string | null }>();
    for (const def of parentDefs.values()) {
      const wanted = def.explicitUsername
        ? this.identity.normalizeUsername(def.explicitUsername)
        : usernameBaseFromName(center.slug, def.name);
      const found = globalUsernames.get(wanted);
      if (found && found.centerId === centerId && found.role === 'parent' && !def.explicitUsername) {
        parentResolution.set(def.key, { username: wanted, reusableId: found.id });
        takenUsernames.add(wanted);
      } else {
        const username = assignUsername(wanted);
        if (!username) fail(def.rowIndex, "Login yaratib bo'lmadi", 'USERNAME_UNAVAILABLE');
        parentResolution.set(def.key, { username, reusableId: null });
      }
    }

    // Teacher lone-parent guard (mirrors create()): a parent row needs a
    // student row in this payload or an existing child they can view.
    // Reused parents' existing links are checked against the same
    // teacher-group rule as AccessService.assertCanViewStudent.
    const viewableParentKeys = new Set<string>();
    if (isTeacher) {
      const reusableIds = [
        ...new Set(
          [...parentResolution.values()].map((r) => r.reusableId).filter((id): id is string => id !== null),
        ),
      ];
      if (reusableIds.length > 0) {
        const links = await this.prisma.parentStudent.findMany({
          where: { parentUserId: { in: reusableIds } },
          select: { parentUserId: true, studentId: true },
        });
        const studentIds = [...new Set(links.map((l) => l.studentId))];
        const profiles = studentIds.length
          ? await this.prisma.studentProfile.findMany({
              where: { userId: { in: studentIds } },
              select: { userId: true, group: { select: { teacherId: true } } },
            })
          : [];
        const viewableStudents = new Set(
          profiles.filter((p) => p.group?.teacherId === actor.id).map((p) => p.userId),
        );
        for (const [key, resolution] of parentResolution) {
          if (
            resolution.reusableId &&
            links.some((l) => l.parentUserId === resolution.reusableId && viewableStudents.has(l.studentId))
          ) {
            viewableParentKeys.add(key);
          }
        }
      }
    }

    const seenEmails = new Set<string>();
    const assignedRowUsernames = new Map<number, string>();
    const newGroupNames = new Map<string, { name: string; teacherId: string | null }>();

    rows.forEach((row, i) => {
      const name = (row.name ?? '').trim();
      if (name.length < 2) return fail(i, "Ism kamida 2 belgidan iborat bo'lsin");
      const role = row.role ?? '';
      if (!['student', 'parent', 'teacher'].includes(role)) {
        return fail(i, "Rol faqat student, parent yoki teacher bo'lishi mumkin");
      }
      if (isTeacher && role === 'teacher') {
        return fail(i, "O'qituvchi o'qituvchi yarata olmaydi");
      }
      if (isTeacher && role === 'parent') {
        // rowParentKey() synthesizes __self_<i> for unkeyed parent rows, so
        // test real linkage: a student row sharing this key, or an existing
        // child of a reused parent that this teacher can view.
        const key = rowParentKey(row, i) as string;
        const linkedInPayload = rows.some(
          (r, j) => j !== i && r.role === 'student' && rowParentKey(r, j) === key,
        );
        if (!linkedInPayload && !viewableParentKeys.has(key)) {
          return fail(i, "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak");
        }
      }
      // Email format + global/batch duplicates.
      let email: string | null = null;
      if (row.email) {
        email = this.normalizeEmail(row.email);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(i, "Email manzil formati noto'g'ri");
        if (globalEmails.has(email) || seenEmails.has(email)) return fail(i, 'Bu email allaqachon band');
        seenEmails.add(email);
      }
      // Username assignment (explicit validated, else generated).
      const failUsernameUnavailable = () => {
        if (!errors.some((e) => e.index === i && e.code === 'USERNAME_UNAVAILABLE')) {
          fail(i, "Login yaratib bo'lmadi", 'USERNAME_UNAVAILABLE');
        }
      };
      let username: string;
      if (role === 'parent' && row.parentKey && parentDefs.has(row.parentKey)) {
        const resolved = parentResolution.get(row.parentKey)?.username;
        if (!resolved) return failUsernameUnavailable();
        username = resolved;
      } else if (row.username) {
        username = this.identity.normalizeUsername(row.username);
        if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return fail(i, "Login formati noto'g'ri");
        if (takenUsernames.has(username)) return fail(i, 'Bu login allaqachon band');
        takenUsernames.add(username);
      } else if (role === 'parent') {
        const key = rowParentKey(row, i) as string;
        const resolved = parentResolution.get(key)?.username;
        if (!resolved) return failUsernameUnavailable();
        username = resolved;
      } else {
        const assigned = assignUsername(usernameBaseFromName(center.slug, name));
        if (!assigned) return failUsernameUnavailable();
        username = assigned;
      }
      assignedRowUsernames.set(i, username);

      if (role === 'student') {
        const groupName = (row.group ?? '').trim();
        if (!groupName) {
          if (isTeacher) return fail(i, "O'quvchi uchun guruh tanlang");
        } else {
          const existing = groupByName.get(groupName.toLowerCase());
          if (existing) {
            if (isTeacher && existing.teacherId !== actor.id) {
              return fail(i, "Guruh sizga tegishli emas");
            }
          } else if (createMissingGroups) {
            if (!newGroupNames.has(groupName.toLowerCase())) {
              newGroupNames.set(groupName.toLowerCase(), {
                name: groupName,
                teacherId: isTeacher ? actor.id : null,
              });
            }
          } else {
            return fail(i, `Guruh topilmadi: ${groupName}`);
          }
        }
        if (row.parentName || row.parentKey) {
          const key = rowParentKey(row, i) as string;
          if (!parentDefs.has(key) || !parentResolution.has(key)) {
            return fail(i, "Ota-ona ma'lumoti to'liq emas (parentName kerak)");
          }
        }
      }
    });

    if (errors.length > 0) {
      if (!dryRun) {
        throw new AppException('BULK_VALIDATION_FAILED', errors[0].message, 400);
      }
      return { dryRun: true, valid: false, errors, created: [], credentials: [] };
    }

    const previewCreated = rows.map((row, i) => ({
      id: null as string | null,
      name: (row.name ?? '').trim(),
      role: (row.role ?? '') as string,
      username: assignedRowUsernames.get(i) ?? '',
    }));

    if (dryRun) {
      return { dryRun: true, valid: true, errors: [], created: previewCreated, credentials: [] };
    }

    const initialPoints = await this.settings.getNumber(SETTING_KEYS.initialPoints);
    const created: Array<{ id: string; name: string; role: string; username: string }> = [];
    const credentials: Array<{ name: string; role: string; username: string; temporaryPassword: string }> = [];
    const verifyUsers: User[] = [];

    await this.prisma.$transaction(async (tx) => {
      // Missing groups first.
      const groupIdByName = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g.id]));
      for (const [lower, def] of newGroupNames) {
        const g = await tx.group.create({
          data: { centerId, name: def.name, teacherId: def.teacherId },
        });
        groupIdByName.set(lower, g.id);
      }

      // Parent accounts first (reused or created).
      const parentIdByKey = new Map<string, string>();
      for (const def of parentDefs.values()) {
        const resolution = parentResolution.get(def.key);
        if (!resolution) continue;
        if (resolution.reusableId) {
          parentIdByKey.set(def.key, resolution.reusableId);
          continue;
        }
        if (!resolution.username) {
          throw new AppException('USERNAME_UNAVAILABLE', "Login yaratib bo'lmadi", 409);
        }
        const temporaryPassword = this.identity.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(temporaryPassword, 12);
        const parent = await tx.user.create({
          data: {
            centerId,
            name: def.name,
            username: resolution.username,
            email: def.email ?? null,
            passwordHash,
            role: 'parent',
            mustChangePassword: true,
          },
        });
        parentIdByKey.set(def.key, parent.id);
        credentials.push({
          name: def.name,
          role: 'parent',
          username: resolution.username,
          temporaryPassword,
        });
        if (parent.email) verifyUsers.push(parent);
        // Students link below; explicit parent rows are added to `created`
        // in row order further down via parentIdByKey lookup.
      }

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const role = row.role as string;
        const name = (row.name ?? '').trim();
        if (role === 'parent') {
          const key = rowParentKey(row, i) as string;
          const parentId = parentIdByKey.get(key) as string;
          const resolution = parentResolution.get(key);
          if (!resolution?.reusableId) {
            created.push({ id: parentId, name, role, username: assignedRowUsernames.get(i) ?? resolution?.username ?? '' });
          }
          continue;
        }
        const temporaryPassword = this.identity.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(temporaryPassword, 12);
        const username = assignedRowUsernames.get(i) as string;
        const createdUser = await tx.user.create({
          data: {
            centerId,
            name,
            username,
            email: row.email ? this.normalizeEmail(row.email) : null,
            passwordHash,
            role: role as never,
            mustChangePassword: true,
          },
        });
        created.push({ id: createdUser.id, name, role, username });
        credentials.push({ name, role, username, temporaryPassword });
        if (createdUser.email) verifyUsers.push(createdUser);
        if (role === 'student') {
          const groupName = (row.group ?? '').trim().toLowerCase();
          await this.provisionStudentProfile(
            tx,
            createdUser.id,
            centerId,
            groupName ? (groupIdByName.get(groupName) ?? null) : null,
            initialPoints,
          );
          const key = rowParentKey(row, i);
          if (key && parentIdByKey.has(key)) {
            await tx.parentStudent.upsert({
              where: {
                parentUserId_studentId: {
                  parentUserId: parentIdByKey.get(key) as string,
                  studentId: createdUser.id,
                },
              },
              create: {
                centerId,
                parentUserId: parentIdByKey.get(key) as string,
                studentId: createdUser.id,
              },
              update: {},
            });
          }
        }
      }
    });

    await this.audit.log({
      userId: actor.id,
      action: 'user.bulk_create',
      entity: 'user',
      newValue: { count: created.length, groupsCreated: newGroupNames.size },
    });
    for (const u of verifyUsers) {
      void this.sendVerificationFor(u).catch((error) =>
        this.logger.warn(`Tasdiqlash xati yuborilmadi (${u.id}): ${String(error)}`),
      );
    }
    return { dryRun: false, valid: true, errors: [], created, credentials };
  }

  async getOne(viewer: AuthUser, id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { studentProfile: { include: { group: { select: { id: true, name: true } } } } },
    });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);

    // Kirish nazorati: o'zi / admin / (o'quvchi bo'lsa) ota-onasi yoki guruh o'qituvchisi
    const isSelf = viewer.id === id;
    const isAdmin = viewer.role === 'admin' || viewer.role === 'super_admin';
    if (!isSelf && !isAdmin) {
      if (user.role === 'student') {
        await this.access.assertCanViewStudent(viewer, id);
      } else {
        throw new AppException('FORBIDDEN', "Bu ma'lumotni ko'rish huquqingiz yo'q", 403);
      }
    }

    const base = this.shape(user, isSelf || isAdmin);

    if (user.role === 'parent') {
      const links = await this.prisma.parentStudent.findMany({
        where: { parentUserId: id },
        include: {
          student: { include: { user: true, group: { select: { id: true, name: true } } } },
        },
      });
      return {
        ...base,
        children: links.map((l) => ({
          studentId: l.studentId,
          name: l.student.user.name,
          groupId: l.student.groupId,
          groupName: l.student.group?.name ?? null,
          isApproved: l.student.isApproved,
          currentPoints: l.student.currentPoints,
        })),
      };
    }

    if (user.role === 'teacher') {
      const groups = await this.prisma.group.findMany({
        where: { teacherId: id },
        include: { _count: { select: { students: true } } },
      });
      return {
        ...base,
        groups: groups.map((g) => ({ id: g.id, name: g.name, studentsCount: g._count.students })),
      };
    }

    return base;
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { studentProfile: true },
    });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);

    if (user.role === 'super_admin' && actor.role !== 'super_admin') {
      throw new AppException('FORBIDDEN', 'Super adminni faqat super admin tahrirlaydi', 403);
    }
    if (dto.role !== undefined && actor.role !== 'super_admin') {
      throw new AppException('FORBIDDEN', "Rolni faqat super admin o'zgartira oladi", 403);
    }
    if (dto.role === 'super_admin') {
      throw new AppException('FORBIDDEN', "super_admin rolini berish mumkin emas", 403);
    }
    const newEmail = dto.email ? this.normalizeEmail(dto.email) : undefined;
    const currentEmail = this.normalizeEmail(user.email ?? '');
    const emailChanged = Boolean(newEmail && newEmail !== currentEmail);
    if (newEmail && emailChanged) {
      await this.identity.assertEmailAvailable(newEmail, id);
    }
    const emailPending = Boolean(emailChanged && user.emailVerifiedAt);
    const oldVerifiedEmail = user.emailVerifiedAt ? user.email : null;
    const passwordChanged = Boolean(dto.password);

    const old = {
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      isApproved: user.studentProfile?.isApproved,
      groupId: user.studentProfile?.groupId,
    };

    // O'quvchi profiliga tegishli maydonlar
    if (dto.isApproved !== undefined || dto.groupId !== undefined) {
      if (!user.studentProfile) {
        throw new AppException('NOT_A_STUDENT', "Bu foydalanuvchi o'quvchi emas", 400);
      }
      if (dto.groupId) {
        const group = await this.prisma.group.findUnique({ where: { id: dto.groupId } });
        if (!group) throw new AppException('GROUP_NOT_FOUND', 'Guruh topilmadi', 404);
      }
      await this.prisma.studentProfile.update({
        where: { userId: id },
        data: {
          ...(dto.isApproved !== undefined ? { isApproved: dto.isApproved } : {}),
          ...(dto.groupId !== undefined ? { groupId: dto.groupId } : {}),
        },
      });
    }

    const data: Prisma.UserUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.role !== undefined ? { role: dto.role } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.telegramChatId !== undefined ? { telegramChatId: dto.telegramChatId } : {}),
      ...(dto.password
        ? { passwordHash: await bcrypt.hash(dto.password, 12), mustChangePassword: true }
        : {}),
      ...(newEmail && emailChanged
        ? emailPending
          ? { pendingEmail: newEmail }
          : { email: newEmail, emailVerifiedAt: null, pendingEmail: null, googleSubject: null }
        : {}),
    };
    try {
      if (Object.keys(data).length > 0) {
        await this.prisma.user.update({ where: { id }, data });
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException('EMAIL_TAKEN', 'Bu email manzil band', 409);
      }
      throw error;
    }

    if (passwordChanged) {
      await this.prisma.refreshToken.deleteMany({ where: { userId: id } });
      await this.sendPasswordChangedFor(user).catch(() => undefined);
    }

    if (newEmail && emailChanged) {
      const target = {
        ...user,
        email: emailPending ? user.email : newEmail,
        emailVerifiedAt: emailPending ? user.emailVerifiedAt : null,
        pendingEmail: emailPending ? newEmail : null,
        locale: user.locale,
      };
      if (emailPending && oldVerifiedEmail) {
        await this.sendEmailChangeRequested(target, oldVerifiedEmail, newEmail).catch(
          () => undefined,
        );
      }
      await this.sendVerificationFor(target).catch((error) =>
        this.logger.warn(`Tasdiqlash xati yuborilmadi (${id}): ${String(error)}`),
      );
    }

    await this.audit.log({
      userId: actor.id,
      action: 'user.update',
      entity: 'user',
      entityId: id,
      oldValue: old,
      newValue: {
        name: dto.name ?? old.name,
        email: newEmail ?? old.email,
        emailPending,
        role: dto.role ?? old.role,
        isActive: dto.isActive ?? old.isActive,
        isApproved: dto.isApproved ?? old.isApproved,
        groupId: dto.groupId === undefined ? old.groupId : dto.groupId,
        passwordChanged,
      },
    });

    return this.getOne(actor, id);
  }

  /** Admin qamrov hisoboti: nechta faol foydalanuvchida tasdiqlangan email bor. */
  async emailCoverage() {
    const base = { isActive: true } as const;
    const [total, missing, unverified, verified] = await Promise.all([
      this.prisma.user.count({ where: base }),
      this.prisma.user.count({ where: { ...base, email: null } }),
      this.prisma.user.count({ where: { ...base, emailVerifiedAt: null } }),
      this.prisma.user.count({ where: { ...base, emailVerifiedAt: { not: null } } }),
    ]);
    return {
      total,
      missing,
      unverified,
      verified,
      percent: total > 0 ? Math.round((verified / total) * 1000) / 10 : 0,
    };
  }

  /** Admin: tasdiqlash havolasini qayta yuborish. */
  async sendVerificationToUser(actor: AuthUser, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    const target = user.pendingEmail ?? user.email;
    if (!target) {
      throw new AppException('EMAIL_REQUIRED', 'Foydalanuvchida email manzil yo‘q', 400);
    }
    if (user.emailVerifiedAt && !user.pendingEmail) {
      throw new AppException('EMAIL_ALREADY_VERIFIED', 'Email allaqachon tasdiqlangan', 400);
    }
    await this.sendVerificationFor(user);
    await this.audit.log({
      userId: actor.id,
      action: 'user.sendVerification',
      entity: 'user',
      entityId: id,
      newValue: { email: target },
    });
    return { sent: true, email: target };
  }

  /**
   * Super admin emailni qo'lda tasdiqlangan deb belgilaydi — tasdiqlash xati
   * yetib bormagan, lekin manzili shaxsan tekshirilgan foydalanuvchi uchun.
   * Kutilayotgan (pending) manzil bo'lsa shu manzil faol bo'ladi.
   */
  async manualVerifyEmail(actor: AuthUser, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (user.emailVerifiedAt && !user.pendingEmail) {
      throw new AppException('EMAIL_ALREADY_VERIFIED', 'Email allaqachon tasdiqlangan', 400);
    }
    const target = this.normalizeEmail(user.pendingEmail ?? user.email ?? '');
    if (!target) {
      throw new AppException('EMAIL_REQUIRED', 'Foydalanuvchida email manzil yo‘q', 400);
    }
    await this.prisma.user.update({
      where: { id },
      data: {
        email: target,
        emailVerifiedAt: new Date(),
        pendingEmail: null,
        ...(this.normalizeEmail(user.email ?? '') !== target ? { googleSubject: null } : {}),
      },
    });
    await this.audit.log({
      userId: actor.id,
      action: 'user.manualVerifyEmail',
      entity: 'user',
      entityId: id,
      oldValue: { email: user.email, emailVerified: Boolean(user.emailVerifiedAt) },
      newValue: { email: target, emailVerified: true },
    });
    return { verified: true, email: target };
  }

  private normalizeEmail(value: string): string {
    return (value ?? '').trim().toLowerCase();
  }

  private mailLocale(user: Pick<User, 'locale'>): 'uz' | 'en' {
    return (user.locale ?? '').toLowerCase().startsWith('en') ? 'en' : 'uz';
  }

  private formatTime(locale: string, date = new Date()): string {
    try {
      return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'uz-UZ', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Tashkent',
      }).format(date);
    } catch {
      return date.toISOString();
    }
  }

  private webPath(locale: string, path: string): string {
    return `${this.mail.settings.webUrl}${locale === 'en' ? '/en' : ''}/${path}`;
  }

  private async sendVerificationFor(user: User): Promise<boolean> {
    const target = this.normalizeEmail(user.pendingEmail ?? user.email ?? '');
    if (!target) return false;
    if (!user.pendingEmail && user.emailVerifiedAt) return false;
    const type: EmailTokenType = user.pendingEmail ? 'change_email' : 'verify_email';
    const raw = await this.emailTokens.issue(user.id, type, target, EMAIL_VERIFY_TTL_MS);
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: target,
      template: 'verify-email',
      locale,
      vars: {
        name: user.name,
        link: this.mail.tokenLink(locale, 'verify-email', raw),
        expiresHours: 24,
      },
    });
    return true;
  }

  private async sendPasswordChangedFor(user: User): Promise<void> {
    const target = this.normalizeEmail(user.email ?? '');
    if (!target || !user.emailVerifiedAt) return;
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: target,
      template: 'password-changed',
      locale,
      vars: {
        name: user.name,
        time: this.formatTime(locale),
        link: this.webPath(locale, 'forgot-password'),
      },
    });
  }

  private async sendEmailChangeRequested(
    user: User,
    oldEmail: string,
    newEmail: string,
  ): Promise<void> {
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: oldEmail,
      template: 'email-change-requested',
      locale,
      vars: {
        name: user.name,
        newEmail,
        time: this.formatTime(locale),
        link: this.webPath(locale, 'forgot-password'),
      },
    });
  }

  /** Yumshoq o'chirish: akkaunt bloklanadi, tarix saqlanib qoladi */
  async deactivate(actor: AuthUser, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (user.role === 'super_admin') {
      throw new AppException('FORBIDDEN', "Super adminni o'chirib bo'lmaydi", 403);
    }
    if (user.id === actor.id) {
      throw new AppException('FORBIDDEN', "O'z akkauntingizni o'chira olmaysiz", 403);
    }
    await this.prisma.user.update({ where: { id }, data: { isActive: false } });
    await this.prisma.refreshToken.deleteMany({ where: { userId: id } });
    await this.audit.log({
      userId: actor.id,
      action: 'user.deactivate',
      entity: 'user',
      entityId: id,
      oldValue: { isActive: true },
      newValue: { isActive: false },
    });
    return { deactivated: true };
  }
}
