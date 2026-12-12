import { Injectable, Logger } from '@nestjs/common';
import { EmailTokenType, Prisma, StudentProfile, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../common/access.service';
import { AppException } from '../common/app.exception';
import { Paginated } from '../common/pagination';
import { AuthUser } from '../common/types';
import { uniqueUsernameFromEmail } from '../common/username.util';
import { TenantService } from '../tenancy/tenant.service';
import { AuthService } from '../auth/auth.service';
import {
  EMAIL_VERIFY_TTL_MS,
  EmailTokenService,
} from '../mail/email-token.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { SETTING_KEYS, SettingsService } from '../settings/settings.service';
import { CreateUserDto, QueryUsersDto, UpdateUserDto } from './dto/users.dto';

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
  ) {}

  private shape(u: UserWithProfile, includeLinkCode: boolean) {
    return {
      id: u.id,
      name: u.name,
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

  /** Admin xodim/o'quvchi/ota-ona qo'shadi. Admin rolini faqat super_admin bera oladi. */
  async create(actor: AuthUser, dto: CreateUserDto) {
    if (dto.role === 'super_admin') {
      throw new AppException('FORBIDDEN', "Super admin yaratib bo'lmaydi", 403);
    }
    if (dto.role === 'admin' && actor.role !== 'super_admin') {
      throw new AppException('FORBIDDEN', "Admin qo'shish huquqi faqat super adminda", 403);
    }
    const email = this.normalizeEmail(dto.email);
    await this.assertEmailAvailable(email);
    if (dto.groupId) {
      const group = await this.prisma.group.findUnique({ where: { id: dto.groupId } });
      if (!group) throw new AppException('GROUP_NOT_FOUND', 'Guruh topilmadi', 404);
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const initialPoints = await this.settings.getNumber(SETTING_KEYS.initialPoints);

    const user = await this.prisma.$transaction(async (tx) => {
      // TEMP-PHASE1 (§5.7): username from email local part (Phase 3 identity replaces).
      // Username uniqueness is system-wide (I8): the availability probe runs
      // system-scoped even though creation itself is center-scoped (allowlisted).
      const username = await this.tenant.runAsSystem('users-username-check', () =>
        uniqueUsernameFromEmail(
          async (candidate) =>
            Boolean(await tx.user.findUnique({ where: { username: candidate }, select: { id: true } })),
          email,
        ),
      );
      const created = await tx.user.create({
        data: { name: dto.name, email, username, passwordHash, role: dto.role },
      });
      if (dto.role === 'student') {
        let linkCode = AuthService.generateLinkCode();
        while (await tx.studentProfile.findUnique({ where: { linkCode } })) {
          linkCode = AuthService.generateLinkCode();
        }
        await tx.studentProfile.create({
          data: {
            centerId: created.centerId ?? this.tenant.requireCenterId(),
            userId: created.id,
            groupId: dto.groupId ?? null,
            currentPoints: initialPoints,
            linkCode,
          },
        });
        await tx.pointsLog.create({
          data: {
            centerId: created.centerId ?? this.tenant.requireCenterId(),
            studentId: created.id,
            change: initialPoints,
            reason: "Boshlang'ich ball",
          },
        });
      }
      return created;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'user.create',
      entity: 'user',
      entityId: user.id,
      newValue: { name: user.name, email: user.email, role: user.role },
    });

    void this.sendVerificationFor(user).catch((error) =>
      this.logger.warn(`Tasdiqlash xati yuborilmadi (${user.id}): ${String(error)}`),
    );

    return this.getOne(actor, user.id);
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
      await this.assertEmailAvailable(newEmail, id);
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
      ...(dto.password ? { passwordHash: await bcrypt.hash(dto.password, 12) } : {}),
      ...(newEmail && emailChanged
        ? emailPending
          ? { pendingEmail: newEmail }
          : { email: newEmail, emailVerifiedAt: null, pendingEmail: null }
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
      data: { email: target, emailVerifiedAt: new Date(), pendingEmail: null },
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

  /** Global uniqueness check (I8): system-scoped, see auth.service twin. */
  private async assertEmailAvailable(email: string, excludeUserId?: string): Promise<void> {
    return this.tenant.runAsSystem('users-email-availability', () =>
      this.assertEmailAvailableInternal(email, excludeUserId),
    );
  }

  private async assertEmailAvailableInternal(email: string, excludeUserId?: string): Promise<void> {
    const exists = await this.prisma.user.findFirst({
      where: {
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [
          { email: { equals: email, mode: 'insensitive' } },
          { pendingEmail: { equals: email, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });
    if (exists) {
      throw new AppException('EMAIL_TAKEN', 'Bu email manzil allaqachon ishlatilmoqda', 409);
    }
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
