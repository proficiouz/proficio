import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/app.exception';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { escapeTelegramHtml, TelegramService } from './telegram.service';

@Injectable()
export class TelegramLinkService {
  private readonly logger = new Logger(TelegramLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly tenant: TenantService,
  ) {}

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private get ttlMinutes(): number {
    return parseInt(this.config.get<string>('TELEGRAM_LINK_TTL_MINUTES') ?? '10', 10);
  }

  /**
   * Sayt "Telegramni ulash" tugmasi uchun.
   * Token login qilingan sessiyadan chiqadi — demak uni faqat haqiqiy egasi ola oladi.
   */
  async createLinkToken(user: AuthUser): Promise<{ url: string; token: string; expiresAt: Date }> {
    if (!this.telegram.enabled) {
      throw new AppException('TELEGRAM_DISABLED', 'Telegram bot sozlanmagan', 400);
    }
    const username = await this.telegram.getBotUsername();
    if (!username) {
      throw new AppException('TELEGRAM_DISABLED', 'Bot username aniqlanmadi', 400);
    }

    // Faqat shu chaqiruvchining eski/ishlatilgan tokenlari tozalanadi (H-8).
    // Boshqa foydalanuvchilarning muddati o'tgan tokenlari kunlik cron da
    // tozalanadi (mail-outbox cleanup) — bu yerda ularni o'chirish mumkin emas.
    await this.prisma.telegramLinkToken.deleteMany({
      where: { userId: user.id },
    });

    const token = randomBytes(24).toString('base64url'); // 32 belgi, deep-link limitiga sig'adi
    const expiresAt = new Date(Date.now() + this.ttlMinutes * 60_000);
    await this.prisma.telegramLinkToken.create({
      data: { userId: user.id, tokenHash: this.hash(token), expiresAt },
    });

    return { url: `https://t.me/${username}?start=${token}`, token, expiresAt };
  }

  async status(userId: string): Promise<{ linked: boolean; botUsername: string | null }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { telegramChatId: true },
    });
    return {
      linked: Boolean(user?.telegramChatId),
      botUsername: this.telegram.enabled ? await this.telegram.getBotUsername() : null,
    };
  }

  /** Saytdan uzish */
  async unlink(user: AuthUser): Promise<{ unlinked: boolean }> {
    const current = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { telegramChatId: true },
    });
    if (!current?.telegramChatId) return { unlinked: false };

    await this.prisma.user.update({ where: { id: user.id }, data: { telegramChatId: null } });
    await this.telegram.sendPlain(
      current.telegramChatId,
      "🔌 Telegram akkauntingiz saytdan uzildi. Xabarlar endi bu yerga kelmaydi.",
    );
    await this.audit.log({
      userId: user.id,
      action: 'user.telegram_unlink',
      entity: 'user',
      entityId: user.id,
    });
    return { unlinked: true };
  }

  /**
   * Bot "/start <token>" ni qabul qildi.
   * chat.id ni Telegramning o'zi beradi — soxtalashtirib bo'lmaydi;
   * token esa kim ekanini isbotlaydi. Ikkovi birga — ishonchli bog'lanish.
   */
  async consumeToken(token: string, chatId: number): Promise<void> {
    // Token → foydalanuvchi aniqlash system scope'da (chaqiruvchi bot).
    // Markaz aniqlangach, attach/audit markaz kontekstida bajariladi (§9.2).
    const row = await this.prisma.telegramLinkToken.findUnique({
      where: { tokenHash: this.hash(token) },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            isActive: true,
            centerId: true,
            center: { select: { status: true, name: true } },
          },
        },
      },
    });

    if (!row || row.usedAt || row.expiresAt < new Date()) {
      await this.telegram.sendPlain(
        chatId,
        "❌ Bog'lash havolasi eskirgan yoki ishlatilgan.\nSaytga kiring va \"Telegramni ulash\" tugmasini qaytadan bosing.",
      );
      return;
    }
    if (!row.user.isActive) {
      await this.telegram.sendPlain(chatId, '❌ Akkaunt bloklangan. Administratsiyaga murojaat qiling.');
      return;
    }
    if (row.user.center?.status === 'suspended') {
      await this.telegram.sendPlain(
        chatId,
        "❌ Markaz faoliyati to'xtatilgan. Administratorga murojaat qiling.",
      );
      return;
    }

    const doAttach = async (): Promise<void> => {
      await this.attach(row.user.id, chatId);
      await this.prisma.telegramLinkToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      });

      await this.telegram.sendPlain(
        chatId,
        `✅ <b>Bog'landi!</b>\n\n` +
          (row.user.center?.name
            ? `Markaz: <b>${escapeTelegramHtml(row.user.center.name)}</b>\n\n`
            : ``) +
          `Akkaunt: <b>${escapeTelegramHtml(row.user.name)}</b>\n\n` +
          `Endi ball, davomat, to'lov va test natijalari haqidagi xabarlar shu yerga keladi.`,
      );
      await this.audit.log({
        userId: row.user.id,
        action: 'user.telegram_link',
        entity: 'user',
        entityId: row.user.id,
        newValue: { method: 'deep_link' },
      });
    };

    if (row.user.centerId) {
      await this.tenant.runInCenter(row.user.centerId, async () => doAttach());
    } else {
      // super_admin (centerId NULL): attach system scope'da — chatning
      // global egalik almashinuvi (attach) butun tizim bo'yicha ishlashi kerak.
      await doAttach();
    }
  }

  /** Bot /status buyrug'i uchun */
  async findUserByChat(chatId: number): Promise<{ id: string; name: string } | null> {
    return this.prisma.user.findFirst({
      where: { telegramChatId: String(chatId) },
      select: { id: true, name: true },
    });
  }

  /** Bot ichidan uzish (/unlink) */
  async unlinkByChat(chatId: number): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { telegramChatId: String(chatId) },
      select: { id: true },
    });
    if (!user) {
      await this.telegram.sendPlain(chatId, "ℹ️ Bu chat hech qanday akkauntga bog'lanmagan.");
      return;
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { telegramChatId: null } });
    await this.telegram.sendPlain(chatId, "🔌 Uzildi. Qayta ulash uchun saytdagi tugmadan foydalaning.");
    await this.audit.log({
      userId: user.id,
      action: 'user.telegram_unlink',
      entity: 'user',
      entityId: user.id,
    });
  }

  /** Bitta chat — bitta foydalanuvchi: eski egasidan uzib, yangisiga biriktiramiz */
  private async attach(userId: string, chatId: number): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { telegramChatId: String(chatId), id: { not: userId } },
        data: { telegramChatId: null },
      }),
      this.prisma.user.update({ where: { id: userId }, data: { telegramChatId: String(chatId) } }),
    ]);
  }
}
