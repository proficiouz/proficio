import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { AppException } from '../common/app.exception';
import { Paginated } from '../common/pagination';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { CenterContextRequiredError, TenantContextMissingError } from '../tenancy/tenant.errors';
import { TelegramService } from '../telegram/telegram.service';
import { BroadcastDto } from './dto/broadcast.dto';
import { QueryNotificationsDto } from './dto/notifications.dto';

/**
 * Bildirishnomalar: har doim in-app (bazaga) yoziladi,
 * telegramChatId bog'langan bo'lsa Telegramga ham fonda yuboriladi.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramService,
    private readonly tenant: TenantService,
  ) {}

  /** Current user's notifications (moved from the controller in Phase 2 §6.8). */
  async list(user: AuthUser, q: QueryNotificationsDto) {
    const where: Prisma.NotificationWhereInput = {
      userId: user.id,
      ...(q.unreadOnly ? { read: false } : {}),
      ...(q.type ? { type: q.type } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
      }),
    ]);
    return new Paginated(
      items.map((n) => ({ id: n.id, type: n.type, text: n.text, read: n.read, date: n.createdAt })),
      { page: q.page, limit: q.limit, total },
    );
  }

  async markAllRead(user: AuthUser): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({
      where: { userId: user.id, read: false },
      data: { read: true },
    });
    return { updated: res.count };
  }

  async markRead(user: AuthUser, id: string): Promise<{ read: boolean }> {
    const n = await this.prisma.notification.findUnique({ where: { id } });
    if (!n || n.userId !== user.id) {
      throw new AppException('NOTIFICATION_NOT_FOUND', 'Bildirishnoma topilmadi', 404);
    }
    await this.prisma.notification.update({ where: { id }, data: { read: true } });
    return { read: true };
  }

  async notify(userId: string, type: NotificationType, text: string): Promise<void> {
    await this.notifyMany([userId], type, text);
  }

  /** Fire-and-forget: commit'dan keyingi xabarda xato asosiy javobni buzmasin */
  safeNotify(userId: string, type: NotificationType, text: string): void {
    void this.notify(userId, type, text).catch((e) =>
      this.logger.warn(`Bildirishnoma yuborilmadi (${userId}): ${String(e)}`),
    );
  }

  /** notifyParents ning fire-and-forget ko'rinishi */
  safeNotifyParents(studentUserId: string, type: NotificationType, text: string): void {
    void this.notifyParents(studentUserId, type, text).catch((e) =>
      this.logger.warn(`Ota-ona bildirishnomasi yuborilmadi (${studentUserId}): ${String(e)}`),
    );
  }

  async notifyMany(userIds: string[], type: NotificationType, text: string): Promise<void> {
    const unique = [...new Set(userIds)].filter(Boolean);
    if (unique.length === 0) return;
    const centerByUser = await this.resolveNotificationCenters(unique);
    const data = unique
      .filter((userId) => centerByUser.has(userId))
      .map((userId) => ({ userId, type, text, centerId: centerByUser.get(userId) as string }));
    if (data.length > 0) {
      await this.prisma.notification.createMany({ data });
    }
    // Telegram fonda — xatolik asosiy oqimni to'xtatmaydi
    void this.sendTelegrams(unique, type, text);
  }

  /**
   * Notification.centerId is required (DIRECT_REQUIRED): center contexts
   * stamp their own center; system contexts resolve each recipient's center
   * and skip center-less (super_admin) recipients with a warning — a bare
   * createMany would fail the whole batch on the NOT NULL column.
   */
  private async resolveNotificationCenters(userIds: string[]): Promise<Map<string, string>> {
    const ctx = this.tenant.current();
    if (!ctx) throw new TenantContextMissingError();
    if (ctx.mode === 'center') {
      return new Map(userIds.map((id) => [id, ctx.centerId]));
    }
    if (ctx.mode === 'platform') throw new CenterContextRequiredError();
    if (ctx.mode === 'anonymous') throw new TenantContextMissingError();
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, centerId: true },
    });
    const map = new Map<string, string>();
    for (const u of users) {
      if (u.centerId) map.set(u.id, u.centerId);
      else this.logger.warn(`Notification skipped for center-less user ${u.id} (system context)`);
    }
    return map;
  }

  /**
   * Ommaviy e'lon (admin paneli).
   * Kimlarga: hamma / rol / guruh / joriy oy qarzdorlari (+ ixtiyoriy ota-onalar).
   */
  async broadcast(dto: BroadcastDto): Promise<{ notified: number }> {
    const studentIds = await this.broadcastStudentIds(dto);
    let userIds: string[];

    if (dto.audience === 'all') {
      const users = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      userIds = users.map((u) => u.id);
    } else if (dto.audience === 'role') {
      if (!dto.role) throw new AppException('ROLE_REQUIRED', 'Rol tanlanmagan', 400);
      const users = await this.prisma.user.findMany({
        where: { isActive: true, role: dto.role },
        select: { id: true },
      });
      userIds = users.map((u) => u.id);
    } else {
      userIds = [...studentIds];
      if (dto.includeParents && studentIds.length > 0) {
        const links = await this.prisma.parentStudent.findMany({
          where: { studentId: { in: studentIds } },
          select: { parentUserId: true },
        });
        userIds.push(...links.map((l) => l.parentUserId));
      }
    }

    const unique = [...new Set(userIds)];
    if (unique.length === 0) return { notified: 0 };

    await this.notifyMany(unique, 'announcement', dto.text);
    return { notified: unique.length };
  }

  private async broadcastStudentIds(dto: BroadcastDto): Promise<string[]> {
    if (dto.audience === 'group') {
      if (!dto.groupId) throw new AppException('GROUP_ID_REQUIRED', 'Guruh tanlanmagan', 400);
      // Phase 2: a foreign groupId must not silently broadcast to nobody —
      // scoped lookup (extension) makes other centers' groups a generic 404.
      const group = await this.prisma.group.findFirst({
        where: { id: dto.groupId },
        select: { id: true },
      });
      if (!group) throw new AppException('GROUP_NOT_FOUND', 'Guruh topilmadi', 404);
      const rows = await this.prisma.studentProfile.findMany({
        where: { groupId: dto.groupId, user: { isActive: true } },
        select: { userId: true },
      });
      return rows.map((r) => r.userId);
    }
    if (dto.audience === 'debtors') {
      const now = new Date();
      const rows = await this.prisma.studentProfile.findMany({
        where: {
          user: { isActive: true },
          groupId: { not: null },
          NOT: {
            payments: {
              some: { year: now.getFullYear(), month: now.getMonth() + 1, state: 'paid' },
            },
          },
        },
        select: { userId: true },
      });
      return rows.map((r) => r.userId);
    }
    return [];
  }

  /** O'quvchining bog'langan ota-onalariga xabar */
  async notifyParents(studentUserId: string, type: NotificationType, text: string): Promise<void> {
    const links = await this.prisma.parentStudent.findMany({
      where: { studentId: studentUserId },
    });
    await this.notifyMany(
      links.map((l) => l.parentUserId),
      type,
      text,
    );
  }

  /** Telegram xabarining sarlavhasi — turiga qarab */
  private decorate(type: NotificationType, text: string): string {
    const head: Record<NotificationType, string> = {
      points: '🏆 <b>Ball o\'zgardi</b>',
      attendance: '📅 <b>Davomat</b>',
      payment_reminder: "💰 <b>To'lov eslatmasi</b>",
      test_result: '📝 <b>Test natijasi</b>',
      announcement: "📢 <b>E'lon</b>",
      game: "🎮 <b>Oylik o'yin</b>",
    };
    // HTML rejimida foydalanuvchi matnidagi < > belgilari xatolik bermasligi uchun
    const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `${head[type]}\n➖➖➖➖➖➖➖➖➖\n\n${safe}`;
  }

  private async sendTelegrams(
    userIds: string[],
    type: NotificationType,
    text: string,
  ): Promise<void> {
    try {
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds }, telegramChatId: { not: null } },
        select: { telegramChatId: true },
      });
      if (users.length === 0) return;
      const message = this.decorate(type, text);
      await Promise.all(users.map((u) => this.telegram.send(u.telegramChatId as string, message)));
    } catch (e) {
      this.logger.warn(`Telegram xabarlari yuborilmadi: ${String(e)}`);
    }
  }
}
