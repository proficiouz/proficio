/**
 * TEMP-PHASE1 (prompt §5.7): username generation from the email local part so
 * the new NOT NULL unique `username` column holds while identity is still
 * email-based. Phase 3 replaces this with IdentityService
 * (`<centerSlug>.<first><lastInitial>` + collisions), then deletes this file.
 */

const MAX_USERNAME_LENGTH = 32;

/** Email local part → [a-z0-9._-] lowercase; empty falls back to "user". */
export function sanitizeUsernameLocalPart(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+/, '')
    .replace(/[._-]+$/, '');
  return cleaned || 'user';
}

/** `<slug>.<local>` truncated to the 32-char username limit. */
export function usernameBaseFromEmail(email: string, centerSlug = 'proficio'): string {
  const local = email.split('@')[0] ?? '';
  const prefix = `${centerSlug}.`;
  const maxLocal = Math.max(1, MAX_USERNAME_LENGTH - prefix.length);
  return prefix + sanitizeUsernameLocalPart(local).slice(0, maxLocal);
}

/**
 * First available username for this email: base, then numeric suffixes
 * (`proficio.ali`, `proficio.ali2`, …), each re-checked against the DB.
 */
export async function uniqueUsernameFromEmail(
  exists: (username: string) => Promise<boolean>,
  email: string,
  centerSlug = 'proficio',
): Promise<string> {
  const base = usernameBaseFromEmail(email, centerSlug);
  if (!(await exists(base))) return base;
  for (let n = 2; n <= 99; n++) {
    const suffix = String(n);
    const candidate = base.slice(0, MAX_USERNAME_LENGTH - suffix.length) + suffix;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error(`username generation failed for ${email}`);
}
