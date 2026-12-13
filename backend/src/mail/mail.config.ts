import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type MailDriver = 'ses' | 'console' | 'disabled' | 'memory';

export interface MailSettings {
  driver: MailDriver;
  from: string;
  /** Ixtiyoriy. Bo'sh bo'lsa SES so'rovida Reply-To umuman yuborilmaydi. */
  replyTo: string | null;
  webUrl: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  configurationSet: string;
  ratePerSec: number;
  outboxBatch: number;
  newsEnabled: boolean;
  requireVerifiedEmail: boolean;
  publicUrl: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseDriver(raw: string | undefined, isProd: boolean): MailDriver {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === 'ses' || value === 'console' || value === 'disabled' || value === 'memory') {
    return value;
  }
  // Production'da sukut bo'yicha hech narsa yubormaymiz — tokenni logga chiqarmaymiz.
  return isProd ? 'disabled' : 'console';
}

/** `true` faqat aniq "true" bo'lsa; bo'sh/noma'lum qiymat — o'chirilgan. */
export function parseStrictBoolean(raw: string | undefined): boolean {
  return (raw ?? '').trim().toLowerCase() === 'true';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

@Injectable()
export class MailConfig {
  private readonly logger = new Logger(MailConfig.name);
  readonly settings: MailSettings;

  constructor(config: ConfigService) {
    const isProd = config.get<string>('NODE_ENV') === 'production';
    const driver = parseDriver(config.get<string>('MAIL_DRIVER'), isProd);
    // Interim domain mode (2026-12-13 domain correction): production runs on
    // the *.trqsh.uz hosts until the human says "CUTOVER" (docs/DOMAIN_CUTOVER.md).
    // proficio.uz / api.proficio.uz are the CUTOVER target, not live. Env vars
    // always override these defaults; CORS keeps both host sets meanwhile.
    // CUTOVER target: no-reply@proficio.uz, https://proficio.uz, https://api.proficio.uz
    // Interim MAIL_FROM default uses the SES-verified identity domain
    // (proficio.trqsh.uz, see docs/aws-ses-email-plan.md).
    const configuredFrom = (config.get<string>('MAIL_FROM') ?? '').trim() || 'no-reply@proficio.trqsh.uz';
    // Send-only: javob qabul qilinmaydi, shuning uchun Reply-To sukut bo'yicha yo'q.
    const replyTo = (config.get<string>('MAIL_REPLY_TO') ?? '').trim() || null;
    const webUrl = (config.get<string>('WEB_URL') ?? '').trim().replace(/\/+$/, '') ||
      (isProd ? 'https://proficio.trqsh.uz' : 'http://localhost:3000');
    const publicUrl = (config.get<string>('PUBLIC_URL') ?? '').trim().replace(/\/+$/, '') ||
      (isProd ? 'https://apiproficio.trqsh.uz' : 'http://localhost:3001');

    const fromAddress = configuredFrom.match(/<([^>]+)>/)?.[1] ?? configuredFrom;
    if (!EMAIL_RE.test(fromAddress) || /[\r\n]/.test(configuredFrom)) {
      throw new Error('MAIL_FROM noto‘g‘ri');
    }
    // Apply the current brand even when a deployed .env still has PROFICIO.
    const from = `Proficio <${fromAddress}>`;
    if (replyTo && !EMAIL_RE.test(replyTo)) {
      throw new Error(`MAIL_REPLY_TO noto'g'ri: ${replyTo}`);
    }
    try {
      const parsed = new URL(webUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
    } catch {
      throw new Error(`WEB_URL noto'g'ri: ${webUrl}`);
    }

    const accessKeyId = (config.get<string>('AWS_ACCESS_KEY_ID') ?? '').trim();
    const secretAccessKey = (config.get<string>('AWS_SECRET_ACCESS_KEY') ?? '').trim();
    const configurationSet = (config.get<string>('SES_CONFIGURATION_SET') ?? '').trim();
    if (driver === 'ses' && (!accessKeyId || !secretAccessKey)) {
      throw new Error('MAIL_DRIVER=ses uchun AWS_ACCESS_KEY_ID va AWS_SECRET_ACCESS_KEY kerak');
    }
    if (driver === 'ses' && !configurationSet) {
      // Identifikatsiyaning sukut config to'plami noto'g'ri bo'lsa, SES jim rad etadi.
      throw new Error('MAIL_DRIVER=ses uchun SES_CONFIGURATION_SET kerak');
    }

    this.settings = {
      driver,
      from,
      replyTo,
      webUrl,
      region: (config.get<string>('AWS_REGION') ?? '').trim() || 'eu-north-1',
      accessKeyId,
      secretAccessKey,
      configurationSet,
      ratePerSec: parsePositiveInt(config.get<string>('MAIL_RATE_PER_SEC'), 1),
      outboxBatch: parsePositiveInt(config.get<string>('MAIL_OUTBOX_BATCH'), 20),
      newsEnabled: parseStrictBoolean(config.get<string>('MAIL_NEWS_ENABLED')),
      requireVerifiedEmail: parseStrictBoolean(config.get<string>('AUTH_REQUIRE_VERIFIED_EMAIL')),
      publicUrl,
    };

    if (driver === 'console' && isProd) {
      this.logger.warn('MAIL_DRIVER=console production muhitida — tokenlar logga tushishi mumkin!');
    }
  }

  get driver(): MailDriver {
    return this.settings.driver;
  }

  get webUrl(): string {
    return this.settings.webUrl;
  }

  get requireVerifiedEmail(): boolean {
    return this.settings.requireVerifiedEmail;
  }
}
