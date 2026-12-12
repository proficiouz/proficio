import { Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { AppException } from '../common/app.exception';
import { PrismaService } from '../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/** Uzbek/Russian Cyrillic + Latin name -> lowercase [a-z0-9] tokens source. */
export function transliterateName(raw: string): string {
  // Map Cyrillic BEFORE NFD stripping: ў/ғ/қ decompose under NFD into base
  // letters + combining marks, which would lose the Uzbek-specific mapping.
  const mapped = (raw ?? '')
    .replace(/[‘’'`ʻʼ]/g, '')
    .toLowerCase()
    .split('')
    .map((ch) => CYRILLIC_MAP[ch] ?? ch)
    .join('');
  return mapped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `<slug>.<first><lastInitial>` base username (max 32 chars, no DB check). */
export function usernameBaseFromName(centerSlug: string, fullName: string): string {
  const tokens = transliterateName(fullName).split(' ').filter(Boolean);
  const first = tokens[0] ?? 'user';
  const lastInitial = tokens.length > 1 ? tokens[tokens.length - 1][0] : '';
  const prefix = `${centerSlug}.`;
  const maxFirst = Math.max(1, 32 - prefix.length - lastInitial.length);
  return `${prefix}${first.slice(0, maxFirst)}${lastInitial}`;
}

const TEMP_PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/**
 * Identity primitives (prompt §7.1): global username/email uniqueness
 * (invariant I8 — probes run system-scoped via the allowlisted
 * 'identity-global-lookup'), username generation with Uzbek Cyrillic
 * transliteration, and temporary passwords for staff-provisioned accounts.
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantService,
  ) {}

  normalizeIdentifier(value?: string | null): string {
    return (value ?? '').trim().toLowerCase();
  }

  normalizeUsername(value?: string | null): string {
    return (value ?? '').trim().toLowerCase();
  }

  /** 10 chars from the unambiguous alphabet, at least one letter and digit. */
  generateTemporaryPassword(): string {
    for (;;) {
      let out = '';
      for (let i = 0; i < 10; i++) {
        out += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)];
      }
      if (/[A-Za-z]/.test(out) && /[0-9]/.test(out)) return out;
    }
  }

  async assertUsernameAvailable(username: string, excludeUserId?: string): Promise<void> {
    const normalized = this.normalizeUsername(username);
    const exists = await this.tenant.runAsSystem('identity-global-lookup', async () =>
      this.prisma.user.findFirst({
        where: {
          username: { equals: normalized, mode: 'insensitive' },
          ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        },
        select: { id: true },
      }),
    );
    if (exists) {
      throw new AppException('USERNAME_TAKEN', 'Bu login allaqachon band', 409);
    }
  }

  async assertEmailAvailable(email?: string | null, excludeUserId?: string): Promise<void> {
    if (!email) return;
    const normalized = email.trim().toLowerCase();
    if (!normalized) return;
    const exists = await this.tenant.runAsSystem('identity-global-lookup', async () =>
      this.prisma.user.findFirst({
        where: {
          ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
          OR: [
            { email: { equals: normalized, mode: 'insensitive' } },
            { pendingEmail: { equals: normalized, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
      }),
    );
    if (exists) {
      throw new AppException('EMAIL_TAKEN', 'Bu email manzil allaqachon ishlatilmoqda', 409);
    }
  }

  /**
   * `<centerSlug>.<first><lastInitial>` with numeric suffixes on collision,
   * each candidate probed against the global username space.
   */
  async generateUsername(centerSlug: string, fullName: string): Promise<string> {
    const base = usernameBaseFromName(centerSlug, fullName);
    const taken = (candidate: string) =>
      this.prisma.user.findUnique({ where: { username: candidate }, select: { id: true } });
    return this.tenant.runAsSystem('identity-global-lookup', async () => {
      if (!(await taken(base))) return base;
      for (let n = 2; n <= 99; n++) {
        const suffix = String(n);
        const candidate = base.slice(0, 32 - suffix.length) + suffix;
        if (!(await taken(candidate))) return candidate;
      }
      throw new AppException('USERNAME_GENERATION_FAILED', 'Login yaratib bo\'lmadi', 500);
    });
  }
}
