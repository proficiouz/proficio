import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EmailMessageKind, Prisma } from '@prisma/client';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { PrismaService } from '../prisma/prisma.service';
import { MailConfig } from './mail.config';
import {
  MailLocale,
  MailTemplateName,
  MailVars,
  renderMail,
} from './mail.templates';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RawMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  kind?: EmailMessageKind;
  template?: string;
}

export interface DeliverResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  skipped?: boolean;
}

export interface TransactionalMailInput {
  userId?: string | null;
  to: string;
  template: MailTemplateName;
  locale?: string | null;
  vars: MailVars;
  headers?: Record<string, string>;
}

interface CapturedMail extends RawMailInput {
  from: string;
  replyTo: string | null;
  capturedAt: string;
}

/** Test-only driver: yuborilgan xatlarni xotirada saqlaydi. */
const MEMORY_OUTBOX: CapturedMail[] = [];

export function getCapturedMail(): CapturedMail[] {
  return [...MEMORY_OUTBOX];
}

export function clearCapturedMail(): void {
  MEMORY_OUTBOX.length = 0;
}

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private client: SESv2Client | null = null;

  constructor(
    private readonly config: MailConfig,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    const s = this.config.settings;
    if (s.driver === 'ses') {
      this.client = new SESv2Client({
        region: s.region,
        credentials: {
          accessKeyId: s.accessKeyId,
          secretAccessKey: s.secretAccessKey,
        },
        maxAttempts: 3,
      });
    }
    this.logger.log(`Email drayveri: ${s.driver} (from: ${s.from})`);
  }

  get driver() {
    return this.config.driver;
  }

  get settings() {
    return this.config.settings;
  }

  /** Email ichidagi havola: token URL fragmentida (server loglariga tushmaydi). */
  tokenLink(locale: string, page: 'verify-email' | 'reset-password', token: string): string {
    return `${this.config.webUrl}${this.localePrefix(locale)}/${page}#token=${encodeURIComponent(token)}`;
  }

  unsubscribeLink(locale: string, token: string): string {
    return `${this.config.webUrl}${this.localePrefix(locale)}/news/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  /** `uz` — default locale, prefikssiz; `en` — `/en` prefiksi bilan. */
  private localePrefix(locale: string): string {
    return locale === 'en' ? '/en' : '';
  }

  /** RFC 8058 bir bosishli bekor qilish uchun to'g'ridan-to'g'ri API manzili. */
  apiUnsubscribeLink(token: string): string {
    return `${this.config.settings.publicUrl}/v1/mail/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  /**
   * Tranzaksion xat: render + yuborish + jurnal. Hech qachon throw qilmaydi —
   * email yuborilmasa ham ro'yxatdan o'tish/parol tiklash oqimi buzilmaydi.
   */
  async sendTransactional(input: TransactionalMailInput): Promise<DeliverResult> {
    try {
      if (!EMAIL_RE.test(input.to)) return { ok: false, error: 'INVALID_RECIPIENT' };
      if (this.config.driver === 'disabled') {
        this.logger.debug(`Email o'chirilgan (${input.template}) — yuborilmadi`);
        return { ok: true, skipped: true };
      }

      // Phase 4 (§8.6): brand header stays Proficio; the recipient's center
      // name is shown in the body when known (explicit var or DB lookup).
      let vars = input.vars;
      if (!vars.centerName && input.userId) {
        try {
          const u = await this.prisma.user.findUnique({
            where: { id: input.userId },
            select: { center: { select: { name: true } } },
          });
          if (u?.center?.name) vars = { ...vars, centerName: u.center.name };
        } catch {
          // Platform mode / missing user — mail goes out without a center line.
        }
      }
      const rendered = renderMail(input.template, normalizeLocale(input.locale), vars);
      const result = await this.deliverRaw({
        to: input.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: input.headers,
        kind: 'transactional',
        template: input.template,
      });

      await this.recordMessage({
        userId: input.userId ?? null,
        to: input.to,
        kind: 'transactional',
        template: input.template,
        subject: rendered.subject,
        status: result.ok ? 'sent' : 'failed',
        sesMessageId: result.messageId ?? null,
        lastError: result.error ?? null,
        payload: null,
      });

      return result;
    } catch (error) {
      this.logger.error(`Email yuborishda xato (${input.template}): ${errorName(error)}`);
      return { ok: false, error: errorName(error) };
    }
  }

  /** Render qilingan xatni yuborish (outbox ham shundan foydalanadi). */
  async deliverRaw(input: RawMailInput): Promise<DeliverResult> {
    const s = this.config.settings;
    if (s.driver === 'disabled') return { ok: true, skipped: true };

    if (s.driver === 'memory') {
      MEMORY_OUTBOX.push({
        ...input,
        from: s.from,
        replyTo: s.replyTo,
        capturedAt: new Date().toISOString(),
      });
      return { ok: true };
    }

    if (s.driver === 'console') {
      this.logger.log(
        `[console mail] to=${input.to} subject="${input.subject}"\n${input.text.slice(0, 2000)}`,
      );
      return { ok: true };
    }

    if (!this.client) return { ok: false, error: 'SES_NOT_INITIALIZED' };

    try {
      const headers = Object.entries(input.headers ?? {})
        .filter(([name, value]) => Boolean(name && value))
        .map(([name, value]) => ({ Name: name, Value: value }));
      const command = new SendEmailCommand({
        FromEmailAddress: s.from,
        Destination: { ToAddresses: [input.to] },
        ...(s.replyTo ? { ReplyToAddresses: [s.replyTo] } : {}),
        ...(s.configurationSet ? { ConfigurationSetName: s.configurationSet } : {}),
        EmailTags: [
          { Name: 'type', Value: input.kind ?? 'transactional' },
          { Name: 'template', Value: input.template ?? 'unknown' },
        ],
        Content: {
          Simple: {
            Subject: { Data: input.subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: input.html, Charset: 'UTF-8' },
              Text: { Data: input.text, Charset: 'UTF-8' },
            },
            ...(headers.length > 0 ? { Headers: headers } : {}),
          },
        },
      });
      const response = await this.client.send(command, {
        abortSignal: AbortSignal.timeout(10_000),
      });
      return { ok: true, messageId: response.MessageId };
    } catch (error) {
      const name = errorName(error);
      this.logger.warn(`SES xatoni qaytardi (${name})`);
      return { ok: false, error: name.slice(0, 300) };
    }
  }

  private async recordMessage(input: {
    userId: string | null;
    to: string;
    kind: EmailMessageKind;
    template: string;
    subject: string;
    status: 'sent' | 'failed' | 'suppressed';
    sesMessageId: string | null;
    lastError: string | null;
    payload: Prisma.InputJsonValue | null;
  }): Promise<void> {
    try {
      await this.prisma.emailMessage.create({
        data: {
          userId: input.userId,
          toEmail: input.to,
          kind: input.kind,
          template: input.template,
          subject: input.subject,
          status: input.status,
          sesMessageId: input.sesMessageId,
          lastError: input.lastError,
          payload: input.payload ?? undefined,
          ...(input.status === 'sent' ? { sentAt: new Date(), attempts: 1 } : { attempts: 1 }),
        },
      });
    } catch (error) {
      this.logger.warn(`Email jurnali yozilmadi: ${errorName(error)}`);
    }
  }
}

function normalizeLocale(raw: string | null | undefined): MailLocale {
  return (raw ?? '').trim().toLowerCase().startsWith('en') ? 'en' : 'uz';
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { name?: string; message?: string; Code?: string };
    return [e.name ?? e.Code ?? 'ERROR', (e.message ?? '').replace(/\s+/g, ' ').slice(0, 200)]
      .filter(Boolean)
      .join(': ');
  }
  return String(error).slice(0, 200);
}
