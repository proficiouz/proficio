import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Paginated } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  /** Affected center for platform lifecycle events (Phase 4 §8.1). */
  centerId?: string | null;
  /** Defaults to the tenant context: true while super_admin acts on a center. */
  viaPlatform?: boolean;
}

/**
 * Muhim o'zgarishlar jurnali (backend-prompt.md, 7-band):
 * foydalanuvchi o'chirish, to'lov holati, ball berish va h.k.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantService,
  ) {}

  /**
   * Audit journal read (moved from the controller in Phase 2 §6.8).
   * Center admin sees own-center rows; platform super_admin sees platform
   * (NULL-center) rows; acting super sees the acting center — all enforced
   * by the LOG_NULLABLE extension scoping.
   */
  async list(q: {
    entity?: string;
    userId?: string;
    action?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.action ? { action: { contains: q.action } } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
      }),
    ]);
    return new Paginated(items, { page: q.page, limit: q.limit, total });
  }

  /**
   * Jurnalga yozadi; xato bo'lsa asosiy amalni to'xtatmaydi.
   * `viaPlatform` acting rejimidan avtomatik olinadi (§8.2). Platform
   * lifecycle hodisasi (`centerId` berilgan) tegishli markaz kontekstida
   * yoziladi — LOG extension platform rejimda centerId ni NULL ga majburlaydi.
   */
  async log(entry: AuditEntry): Promise<void> {
    try {
      const ctx = this.tenant.current();
      const viaPlatform =
        entry.viaPlatform ?? (ctx?.mode === 'center' && ctx.actorIsPlatform);
      const data: Prisma.AuditLogUncheckedCreateInput = {
        userId: entry.userId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        viaPlatform,
        oldValue:
          entry.oldValue == null ? undefined : (entry.oldValue as Prisma.InputJsonValue),
        newValue:
          entry.newValue == null ? undefined : (entry.newValue as Prisma.InputJsonValue),
      };
      if (entry.centerId) {
        await this.tenant.runInCenter(entry.centerId, async () =>
          this.prisma.auditLog.create({ data: { ...data, centerId: entry.centerId as string } }),
        );
      } else {
        await this.prisma.auditLog.create({ data });
      }
    } catch (e) {
      this.logger.warn(`Audit yozilmadi: ${String(e)}`);
    }
  }
}
