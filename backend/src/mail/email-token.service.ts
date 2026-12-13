import { Injectable } from '@nestjs/common';
import { EmailToken, EmailTokenType } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { AppException } from '../common/app.exception';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';

/** Tasdiqlash / email almashtirish tokeni — 24 soat. */
export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
/** Parol tiklash tokeni — 30 daqiqa. */
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export function hashEmailToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function generateEmailToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Bir martalik email tokenlari. Bazada faqat SHA-256 hash saqlanadi.
 * Yangi token so'ralganda shu turdagi eski ishlatilmagan tokenlar bekor qilinadi.
 */
@Injectable()
export class EmailTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantService,
  ) {}

  /** System-scoped (allowlisted): token issuance is reached from public/
   *  pre-context flows (forgot-password, registration) as well as HTTP ones. */
  async issue(
    userId: string,
    type: EmailTokenType,
    email: string | null,
    ttlMs: number,
  ): Promise<string> {
    return this.tenant.runAsSystem('email-token-issue', async () =>
      this.issueInternal(userId, type, email, ttlMs),
    );
  }

  private async issueInternal(
    userId: string,
    type: EmailTokenType,
    email: string | null,
    ttlMs: number,
  ): Promise<string> {
    const now = new Date();
    await this.prisma.emailToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: now },
    });
    const raw = generateEmailToken();
    await this.prisma.emailToken.create({
      data: {
        userId,
        type,
        email,
        tokenHash: hashEmailToken(raw),
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    });
    return raw;
  }

  /**
   * Tokenni bir marta iste'mol qiladi. Parallel so'rovlarda faqat bittasi
   * muvaffaqiyatli bo'ladi (`updateMany ... usedAt: null`).
   */
  /** System-scoped (allowlisted): lookup/claim by token hash happens before
   *  any tenant context exists (public verify/reset links). */
  async consume(raw: string, allowed: EmailTokenType[]): Promise<EmailToken> {
    return this.tenant.runAsSystem('email-token-consume', async () =>
      this.consumeInternal(raw, allowed),
    );
  }

  private async consumeInternal(raw: string, allowed: EmailTokenType[]): Promise<EmailToken> {
    if (!raw || typeof raw !== 'string' || raw.length > 512) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    const row = await this.prisma.emailToken.findUnique({
      where: { tokenHash: hashEmailToken(raw) },
    });
    if (!row || !allowed.includes(row.type) || row.usedAt) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    if (row.expiresAt < new Date()) {
      throw new AppException('EMAIL_TOKEN_EXPIRED', "Havolaning muddati tugagan", 400);
    }
    const claimed = await this.prisma.emailToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    return row;
  }

  /** Muddati o'tgan tokenlarni tozalash (kunlik cron). */
  async deleteExpired(olderThanMs = 7 * 24 * 60 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMs);
    const result = await this.prisma.emailToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] },
    });
    return result.count;
  }
}
