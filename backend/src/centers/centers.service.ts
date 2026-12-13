import { Injectable } from '@nestjs/common';
import { Center, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { IdentityService, transliterateName } from '../auth/identity.service';
import { AppException } from '../common/app.exception';
import { Paginated } from '../common/pagination';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { SETTING_DEFAULTS } from '../settings/settings.service';
import { CenterContextRequiredError } from '../tenancy/tenant.errors';
import { TenantService } from '../tenancy/tenant.service';
import {
  CreateCenterAdminDto,
  CreateCenterDto,
  QueryCentersDto,
  SuspendCenterDto,
  UpdateCenterDto,
} from './dto/centers.dto';

/** Reserved for platform routes/services — never a center slug (§8.1). */
const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'www',
  'platform',
  'support',
  'root',
  'system',
  'test',
  'demo',
]);

const SLUG_RE = /^[a-z0-9]{3,12}$/;

/** ASCII slug base from a center name: transliterated, compact, 3–12 chars. */
export function slugBaseFromName(name: string): string {
  const compact = transliterateName(name).replace(/ /g, '');
  let base = compact.slice(0, 12);
  if (base.length < 3) base = `${base}center`.slice(0, 12);
  return base;
}

type RoleCounts = Record<string, number>;

@Injectable()
export class CentersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantService,
    private readonly identity: IdentityService,
    private readonly audit: AuditService,
  ) {}

  // ---------- helpers ----------

  /** Platform-console routes must run in platform mode, never acting mode
   *  (RolesGuard also admits an acting super_admin for role 'super_admin'). */
  private assertPlatform(): void {
    if (this.tenant.current()?.mode !== 'platform') {
      throw new CenterContextRequiredError();
    }
  }

  private toCenterDto(center: Center) {
    return {
      id: center.id,
      slug: center.slug,
      name: center.name,
      status: center.status,
      timezone: center.timezone,
      locale: center.locale,
      phone: center.phone,
      address: center.address,
      telegramUrl: center.telegramUrl,
      instagramUrl: center.instagramUrl,
      logoUrl: null as string | null,
      setupCompletedAt: center.setupCompletedAt,
      suspendedAt: center.suspendedAt,
      suspendedReason: center.suspendedReason,
      createdAt: center.createdAt,
      updatedAt: center.updatedAt,
    };
  }

  private async getCenterRow(id: string): Promise<Center> {
    const center = await this.prisma.center.findUnique({ where: { id } });
    if (!center) throw new AppException('CENTER_NOT_FOUND', 'Markaz topilmadi', 404);
    return center;
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = slugBaseFromName(name);
    const taken = async (slug: string) =>
      RESERVED_SLUGS.has(slug) ||
      Boolean(await this.prisma.center.findUnique({ where: { slug }, select: { id: true } }));
    if (!(await taken(base))) return base;
    for (let n = 2; n <= 99; n++) {
      const suffix = String(n);
      const candidate = base.slice(0, 12 - suffix.length) + suffix;
      if (!(await taken(candidate))) return candidate;
    }
    throw new AppException('SLUG_GENERATION_FAILED', "Markaz nomi uchun slug yaratib bo'lmadi", 500);
  }

  private async resolveProvidedSlug(raw: string): Promise<string> {
    const slug = raw.trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new AppException('SLUG_INVALID', 'Slug 3–12 belgidan iborat bo\'lishi kerak (a-z, 0-9)', 400);
    }
    if (RESERVED_SLUGS.has(slug)) {
      throw new AppException('SLUG_RESERVED', 'Bu slug band qilingan', 400);
    }
    const exists = await this.prisma.center.findUnique({ where: { slug }, select: { id: true } });
    if (exists) throw new AppException('SLUG_TAKEN', 'Bu slug allaqachon band', 409);
    return slug;
  }

  slugPreview(name: string) {
    const slug = slugBaseFromName(name ?? '');
    return { slug, reserved: RESERVED_SLUGS.has(slug) };
  }

  async slugAvailability(name: string) {
    this.assertPlatform();
    const { slug, reserved } = this.slugPreview(name);
    const exists = Boolean(
      await this.prisma.center.findUnique({ where: { slug }, select: { id: true } }),
    );
    return { slug, available: !exists && !reserved };
  }

  // ---------- platform console ----------

  async list(q: QueryCentersDto) {
    this.assertPlatform();
    const where: Prisma.CenterWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' as const } },
              { slug: { contains: q.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.center.count({ where }),
      this.prisma.center.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: q.skip,
        take: q.limit,
      }),
    ]);

    // Aggregate-only global stats (allowlisted system scope, §6.2/§8.1).
    const countsByCenter = new Map<string, RoleCounts>();
    if (rows.length > 0) {
      const grouped = await this.tenant.runAsSystem('centers-aggregate-stats', async () =>
        this.prisma.user.groupBy({
          by: ['centerId', 'role'],
          where: { centerId: { in: rows.map((r) => r.id) } },
          _count: { _all: true },
        }),
      );
      for (const g of grouped) {
        if (!g.centerId) continue;
        const counts = countsByCenter.get(g.centerId) ?? {};
        counts[g.role] = g._count._all;
        countsByCenter.set(g.centerId, counts);
      }
    }

    return new Paginated(
      rows.map((c) => ({
        ...this.toCenterDto(c),
        counts: countsByCenter.get(c.id) ?? {},
      })),
      { page: q.page, limit: q.limit, total },
    );
  }

  async getOne(id: string) {
    this.assertPlatform();
    return this.toCenterDto(await this.getCenterRow(id));
  }

  async create(actor: AuthUser, dto: CreateCenterDto) {
    this.assertPlatform();
    const slug = dto.slug
      ? await this.resolveProvidedSlug(dto.slug)
      : await this.generateUniqueSlug(dto.name);
    const adminEmail = dto.adminEmail?.trim().toLowerCase() || null;
    if (adminEmail) await this.identity.assertEmailAvailable(adminEmail);

    const temporaryPassword = this.identity.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const username = await this.identity.generateUsername(slug, 'Admin');

    const center = await this.prisma.center.create({
      data: { slug, name: dto.name.trim() },
    });

    let adminUser: { id: string; username: string; name: string; email: string | null; role: string } | null =
      null;
    try {
      await this.tenant.runInCenter(center.id, async () =>
        this.prisma.$transaction(async (tx) => {
          await tx.setting.createMany({
            data: Object.entries(SETTING_DEFAULTS).map(([key, value]) => ({
              centerId: center.id,
              key,
              value,
            })),
          });
          adminUser = await tx.user.create({
            data: {
              centerId: center.id,
              username,
              name: dto.adminName.trim(),
              email: adminEmail,
              emailVerifiedAt: adminEmail ? new Date() : null,
              role: 'admin',
              passwordHash,
              mustChangePassword: true,
              isActive: true,
            },
            select: { id: true, username: true, name: true, email: true, role: true },
          });
        }),
      );
    } catch (e) {
      // Keep creation atomic from the caller's perspective.
      await this.prisma.center.delete({ where: { id: center.id } }).catch(() => undefined);
      throw e;
    }

    await this.audit.log({
      userId: actor.id,
      action: 'center.create',
      entity: 'center',
      entityId: center.id,
      centerId: center.id,
      newValue: { slug: center.slug, name: center.name },
    });

    return {
      center: this.toCenterDto(center),
      admin: {
        user: adminUser,
        credentials: { username, temporaryPassword },
      },
    };
  }

  async update(actor: AuthUser, id: string, dto: UpdateCenterDto) {
    this.assertPlatform();
    const before = await this.getCenterRow(id);
    const data: Prisma.CenterUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;
    if (dto.address !== undefined) data.address = dto.address.trim() || null;
    if (dto.telegramUrl !== undefined) data.telegramUrl = dto.telegramUrl.trim() || null;
    if (dto.instagramUrl !== undefined) data.instagramUrl = dto.instagramUrl.trim() || null;
    if (dto.timezone !== undefined) data.timezone = dto.timezone.trim();
    if (dto.locale !== undefined) data.locale = dto.locale.trim();
    const center = await this.prisma.center.update({ where: { id }, data });
    await this.audit.log({
      userId: actor.id,
      action: 'center.update',
      entity: 'center',
      entityId: id,
      centerId: id,
      oldValue: { name: before.name },
      newValue: data,
    });
    return this.toCenterDto(center);
  }

  async suspend(actor: AuthUser, id: string, dto: SuspendCenterDto) {
    this.assertPlatform();
    await this.getCenterRow(id);
    const center = await this.prisma.center.update({
      where: { id },
      data: {
        status: 'suspended',
        suspendedAt: new Date(),
        suspendedReason: dto.reason?.trim() || null,
      },
    });
    await this.audit.log({
      userId: actor.id,
      action: 'center.suspend',
      entity: 'center',
      entityId: id,
      centerId: id,
      newValue: { reason: center.suspendedReason },
    });
    return this.toCenterDto(center);
  }

  async resume(actor: AuthUser, id: string) {
    this.assertPlatform();
    await this.getCenterRow(id);
    const center = await this.prisma.center.update({
      where: { id },
      data: { status: 'active', suspendedAt: null, suspendedReason: null },
    });
    await this.audit.log({
      userId: actor.id,
      action: 'center.resume',
      entity: 'center',
      entityId: id,
      centerId: id,
    });
    return this.toCenterDto(center);
  }

  async createAdmin(actor: AuthUser, centerId: string, dto: CreateCenterAdminDto) {
    this.assertPlatform();
    const center = await this.getCenterRow(centerId);
    const email = dto.email?.trim().toLowerCase() || null;
    if (email) await this.identity.assertEmailAvailable(email);
    const username = await this.identity.generateUsername(center.slug, dto.name);
    const temporaryPassword = this.identity.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const user = await this.tenant.runInCenter(center.id, async () =>
      this.prisma.user.create({
        data: {
          centerId: center.id,
          username,
          name: dto.name.trim(),
          email,
          emailVerifiedAt: email ? new Date() : null,
          role: 'admin',
          passwordHash,
          mustChangePassword: true,
          isActive: true,
        },
        select: { id: true, username: true, name: true, email: true, role: true },
      }),
    );

    await this.audit.log({
      userId: actor.id,
      action: 'center.admin.create',
      entity: 'user',
      entityId: user.id,
      centerId: center.id,
    });
    return { user, credentials: { username, temporaryPassword } };
  }

  /** Admins of a center for the platform detail page (aggregate read). */
  async listAdmins(centerId: string) {
    this.assertPlatform();
    await this.getCenterRow(centerId);
    return this.tenant.runAsSystem('centers-aggregate-stats', async () =>
      this.prisma.user.findMany({
        where: { centerId, role: 'admin' },
        select: {
          id: true,
          username: true,
          name: true,
          email: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }

  async resetAdminPassword(actor: AuthUser, centerId: string, userId: string) {
    this.assertPlatform();
    await this.getCenterRow(centerId);
    const temporaryPassword = this.identity.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const username = await this.tenant.runInCenter(centerId, async () => {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, role: true },
      });
      if (!user || user.role !== 'admin') {
        throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { passwordHash, mustChangePassword: true },
        });
        await tx.refreshToken.deleteMany({ where: { userId } });
      });
      return user.username;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'center.admin.reset_password',
      entity: 'user',
      entityId: userId,
      centerId,
    });
    return { credentials: { username, temporaryPassword } };
  }

  // ---------- own center (center admin / acting super) ----------

  async getMyCenter() {
    const centerId = this.tenant.requireCenterId();
    return this.toCenterDto(await this.getCenterRow(centerId));
  }

  async updateMyCenter(actor: AuthUser, dto: UpdateCenterDto) {
    const centerId = this.tenant.requireCenterId();
    const data: Prisma.CenterUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;
    if (dto.address !== undefined) data.address = dto.address.trim() || null;
    if (dto.telegramUrl !== undefined) data.telegramUrl = dto.telegramUrl.trim() || null;
    if (dto.instagramUrl !== undefined) data.instagramUrl = dto.instagramUrl.trim() || null;
    if (dto.timezone !== undefined) data.timezone = dto.timezone.trim();
    if (dto.locale !== undefined) data.locale = dto.locale.trim();
    const center = await this.prisma.center.update({ where: { id: centerId }, data });
    await this.audit.log({
      userId: actor.id,
      action: 'center.update_me',
      entity: 'center',
      entityId: centerId,
      newValue: data,
    });
    return this.toCenterDto(center);
  }

  async completeSetup(actor: AuthUser) {
    const centerId = this.tenant.requireCenterId();
    const center = await this.prisma.center.update({
      where: { id: centerId },
      data: { setupCompletedAt: new Date() },
    });
    await this.audit.log({
      userId: actor.id,
      action: 'center.setup_complete',
      entity: 'center',
      entityId: centerId,
    });
    return this.toCenterDto(center);
  }
}
