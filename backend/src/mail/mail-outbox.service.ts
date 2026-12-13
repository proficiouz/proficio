import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmailMessage, NewsEmailCampaign, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AppException } from '../common/app.exception';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { EmailTokenService } from './email-token.service';
import { MailConfig } from './mail.config';
import { MailService } from './mail.service';
import { normalizeMailLocale, renderMail } from './mail.templates';

const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 15, 60, 180];
const PERMANENT_ERROR_MARKERS = [
  'InvalidParameterValue',
  'EmailAddressNotVerifiedException',
  'MailFromDomainNotVerifiedException',
  'MessageRejected',
  'AccountSuspendedException',
];

interface NewsPayload {
  articleId: string;
  title: string;
  excerpt: string;
  locale: string;
  unsubscribeToken: string;
}

export interface CampaignSummary {
  id: string;
  articleId: string;
  status: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  createdAt: Date;
  finishedAt: Date | null;
}

@Injectable()
export class MailOutboxService {
  private readonly logger = new Logger(MailOutboxService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: MailConfig,
    private readonly tokens: EmailTokenService,
    private readonly tenant: TenantService,
  ) {}

  async audience(articleId: string): Promise<{
    totalRecipients: number;
    latestCampaign: CampaignSummary | null;
  }> {
    const [totalRecipients, latest] = await Promise.all([
      this.prisma.user.count({
        where: {
          isActive: true,
          emailVerifiedAt: { not: null },
          emailNewsOptIn: true,
        },
      }),
      this.prisma.newsEmailCampaign.findFirst({
        where: { articleId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      totalRecipients,
      latestCampaign: latest ? this.shapeCampaign(latest) : null,
    };
  }

  /** Admin tasdiqlagandan keyin navbatga qo'yadi. */
  async queueNewsCampaign(
    article: { id: string; title: string; body: string },
    actorId: string | null,
    resend = false,
  ): Promise<CampaignSummary> {
    if (!this.config.settings.newsEnabled) {
      throw new AppException(
        'NEWS_EMAIL_DISABLED',
        'Yangilik xatlari hozircha o‘chirilgan (MAIL_NEWS_ENABLED=false)',
        400,
      );
    }

    const latest = await this.prisma.newsEmailCampaign.findFirst({
      where: { articleId: article.id },
      orderBy: { createdAt: 'desc' },
    });
    if (latest && latest.status !== 'failed' && !resend) {
      throw new AppException(
        'CAMPAIGN_ALREADY_SENT',
        'Bu maqola uchun email allaqachon yuborilgan yoki navbatda',
        409,
      );
    }

    const recipients = await this.prisma.user.findMany({
      where: {
        isActive: true,
        emailVerifiedAt: { not: null },
        emailNewsOptIn: true,
      },
      select: { id: true, name: true, email: true, locale: true, newsUnsubscribeToken: true },
    });
    if (recipients.length === 0) {
      throw new AppException('NO_RECIPIENTS', "Rozilik bergan foydalanuvchilar yo'q", 400);
    }

    const excerpt = toExcerpt(article.body);
    const campaign = await this.prisma.newsEmailCampaign.create({
      data: {
        centerId: this.tenant.requireCenterId(),
        articleId: article.id,
        createdById: actorId,
        status: 'queued',
        totalRecipients: recipients.length,
      },
    });

    const messages: Prisma.EmailMessageCreateManyInput[] = [];
    for (const user of recipients) {
      if (!user.email) continue;
      const locale = normalizeMailLocale(user.locale);
      const unsubscribeToken = user.newsUnsubscribeToken ?? (await this.ensureUnsubscribeToken(user.id));
      const rendered = renderMail('news', locale, {
        name: user.name,
        title: article.title,
        excerpt,
      });
      const payload: NewsPayload = {
        articleId: article.id,
        title: article.title,
        excerpt,
        locale,
        unsubscribeToken,
      };
      messages.push({
        centerId: campaign.centerId,
        userId: user.id,
        campaignId: campaign.id,
        toEmail: user.email,
        kind: 'news',
        template: 'news',
        subject: rendered.subject,
        payload: payload as unknown as Prisma.InputJsonValue,
        status: 'queued',
        priority: 100,
      });
    }

    await this.prisma.emailMessage.createMany({ data: messages });
    return this.shapeCampaign(campaign);
  }

  private async ensureUnsubscribeToken(userId: string): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const token = randomBytes(24).toString('base64url');
      const exists = await this.prisma.user.findUnique({
        where: { newsUnsubscribeToken: token },
        select: { id: true },
      });
      if (!exists) {
        await this.prisma.user.update({
          where: { id: userId },
          data: { newsUnsubscribeToken: token },
        });
        return token;
      }
    }
    throw new AppException('TOKEN_GENERATION_FAILED', 'Token yaratib bo‘lmadi', 500);
  }

  /**
   * One-click unsubscribe by token (moved from MailController in Phase 2).
   * System-scoped lookup (allowlisted): the token identifies the user before
   * any tenant context exists; the update then acts on that user only.
   */
  async unsubscribe(rawToken?: string): Promise<{ unsubscribed: true }> {
    return this.tenant.runAsSystem('mail-unsubscribe-lookup', async () =>
      this.unsubscribeInternal(rawToken),
    );
  }

  private async unsubscribeInternal(rawToken?: string): Promise<{ unsubscribed: true }> {
    const token = (rawToken ?? '').trim();
    if (!token || token.length > 256) {
      throw new AppException('INVALID_UNSUBSCRIBE_TOKEN', "Havola noto'g'ri", 400);
    }
    const user = await this.prisma.user.findUnique({
      where: { newsUnsubscribeToken: token },
      select: { id: true, emailNewsOptIn: true },
    });
    if (!user) {
      throw new AppException('INVALID_UNSUBSCRIBE_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    if (user.emailNewsOptIn) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailNewsOptIn: false, newsOptOutAt: new Date() },
      });
    }
    return { unsubscribed: true };
  }

  /** Navbatni har 10 soniyada qayta ishlaydi (bitta jarayon). System-scoped
   *  (allowlisted): the outbox worker is global by design (§6.2/§9.1). */
  @Cron('*/10 * * * * *')
  async processQueue(): Promise<void> {
    return this.tenant.runAsSystem('mail-outbox-worker', async () => this.processQueueInternal());
  }

  private async processQueueInternal(): Promise<void> {
    if (this.running) return;
    if (this.config.driver === 'disabled') return;
    this.running = true;
    const touchedCampaigns = new Set<string>();
    try {
      const delayMs = Math.max(50, Math.ceil(1000 / this.config.settings.ratePerSec));
      for (let i = 0; i < this.config.settings.outboxBatch; i++) {
        const message = await this.prisma.emailMessage.findFirst({
          where: { status: 'queued', nextAttemptAt: { lte: new Date() } },
          orderBy: [{ priority: 'asc' }, { nextAttemptAt: 'asc' }],
        });
        if (!message) break;

        const claimed = await this.prisma.emailMessage.updateMany({
          where: { id: message.id, status: 'queued' },
          data: { status: 'sending', lockedAt: new Date() },
        });
        if (claimed.count !== 1) continue;

        if (message.campaignId) {
          touchedCampaigns.add(message.campaignId);
          await this.prisma.newsEmailCampaign.updateMany({
            where: { id: message.campaignId, status: 'queued' },
            data: { status: 'sending', startedAt: new Date() },
          });
        }

        await this.sendQueuedMessage(message);
        if (i < this.config.settings.outboxBatch - 1) {
          await delay(delayMs);
        }
      }
    } catch (error) {
      this.logger.error(`Outbox xatosi: ${String(error)}`);
    } finally {
      for (const id of touchedCampaigns) {
        await this.finalizeCampaign(id).catch(() => undefined);
      }
      this.running = false;
    }
  }

  private async sendQueuedMessage(message: EmailMessage): Promise<void> {
    try {
      const payload = message.payload as unknown as NewsPayload | null;
      if (!payload || !payload.articleId || !payload.title) {
        await this.failMessage(message, 'INVALID_PAYLOAD', true);
        return;
      }
      const locale = normalizeMailLocale(payload.locale);
      const rendered = renderMail('news', locale, {
        name: await this.recipientName(message.userId),
        title: payload.title,
        excerpt: payload.excerpt,
        articleUrl: `${this.mail.settings.webUrl}/${locale}/news/${payload.articleId}`,
        unsubscribeUrl: this.mail.unsubscribeLink(locale, payload.unsubscribeToken),
      });
      const result = await this.mail.deliverRaw({
        to: message.toEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        kind: 'news',
        template: 'news',
        headers: {
          'List-Unsubscribe': `<${this.mail.apiUnsubscribeLink(payload.unsubscribeToken)}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });

      if (result.ok) {
        await this.prisma.emailMessage.update({
          where: { id: message.id },
          data: {
            status: 'sent',
            sentAt: new Date(),
            attempts: { increment: 1 },
            lockedAt: null,
            sesMessageId: result.messageId ?? null,
            lastError: null,
          },
        });
        if (message.campaignId) {
          await this.prisma.newsEmailCampaign.update({
            where: { id: message.campaignId },
            data: { sentCount: { increment: 1 } },
          });
        }
        return;
      }

      const attempts = message.attempts + 1;
      const permanent = PERMANENT_ERROR_MARKERS.some((m) => (result.error ?? '').includes(m));
      await this.failMessage(message, result.error ?? 'SEND_FAILED', permanent || attempts >= MAX_ATTEMPTS, attempts);
    } catch (error) {
      await this.failMessage(
        message,
        String(error).slice(0, 200),
        message.attempts + 1 >= MAX_ATTEMPTS,
        message.attempts + 1,
      ).catch(() => undefined);
    }
  }

  private async recipientName(userId: string | null): Promise<string> {
    if (!userId) return '';
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    return user?.name ?? '';
  }

  private async failMessage(
    message: EmailMessage,
    error: string,
    terminal: boolean,
    attempts = message.attempts + 1,
  ): Promise<void> {
    if (terminal) {
      await this.prisma.emailMessage.update({
        where: { id: message.id },
        data: {
          status: 'failed',
          attempts,
          lastError: error.slice(0, 300),
          lockedAt: null,
        },
      });
      if (message.campaignId) {
        await this.prisma.newsEmailCampaign.update({
          where: { id: message.campaignId },
          data: { failedCount: { increment: 1 } },
        });
      }
      return;
    }
    const backoff = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)];
    await this.prisma.emailMessage.update({
      where: { id: message.id },
      data: {
        status: 'queued',
        attempts,
        lastError: error.slice(0, 300),
        lockedAt: null,
        nextAttemptAt: new Date(Date.now() + backoff * 60_000),
      },
    });
  }

  private async finalizeCampaign(campaignId: string): Promise<void> {
    const pending = await this.prisma.emailMessage.count({
      where: { campaignId, status: { in: ['queued', 'sending'] } },
    });
    if (pending > 0) return;
    const [sent, failed] = await Promise.all([
      this.prisma.emailMessage.count({ where: { campaignId, status: 'sent' } }),
      this.prisma.emailMessage.count({
        where: { campaignId, status: { in: ['failed', 'suppressed'] } },
      }),
    ]);
    await this.prisma.newsEmailCampaign.update({
      where: { id: campaignId },
      data: {
        status: failed > 0 && sent === 0 ? 'failed' : 'completed',
        sentCount: sent,
        failedCount: failed,
        finishedAt: new Date(),
      },
    });
  }

  /** Kunlik tozalash: eski tokenlar, login tarixi va email jurnali.
   *  System-scoped (allowlisted) like the outbox worker. */
  @Cron('30 3 * * *', { timeZone: 'Asia/Tashkent' })
  async cleanup(): Promise<void> {
    return this.tenant.runAsSystem('mail-outbox-worker', async () => this.cleanupInternal());
  }

  private async cleanupInternal(): Promise<void> {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    await this.tokens.deleteExpired(7 * day).catch(() => undefined);
    // H-8: muddati o'tgan Telegram bog'lash tokenlari kunlik tozalanadi
    // (createLinkToken endi faqat chaqiruvchining tokenlarini o'chiradi).
    await this.prisma.telegramLinkToken
      .deleteMany({ where: { expiresAt: { lt: new Date(now) } } })
      .catch(() => undefined);
    await this.prisma.loginEvent
      .deleteMany({ where: { createdAt: { lt: new Date(now - 180 * day) } } })
      .catch(() => undefined);
    await this.prisma.emailMessage
      .deleteMany({
        where: {
          createdAt: { lt: new Date(now - 90 * day) },
          status: { in: ['sent', 'failed', 'suppressed'] },
        },
      })
      .catch(() => undefined);
  }

  private shapeCampaign(c: NewsEmailCampaign): CampaignSummary {
    return {
      id: c.id,
      articleId: c.articleId,
      status: c.status,
      totalRecipients: c.totalRecipients,
      sentCount: c.sentCount,
      failedCount: c.failedCount,
      createdAt: c.createdAt,
      finishedAt: c.finishedAt,
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toExcerpt(body: string): string {
  const plain = body
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 320 ? `${plain.slice(0, 317)}…` : plain;
}
