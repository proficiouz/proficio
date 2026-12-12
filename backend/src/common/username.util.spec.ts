import { describe, expect, it, vi } from 'vitest';
import {
  sanitizeUsernameLocalPart,
  uniqueUsernameFromEmail,
  usernameBaseFromEmail,
} from './username.util';

describe('username.util (TEMP-PHASE1)', () => {
  it('sanitizes the local part to lowercase [a-z0-9._-]', () => {
    expect(sanitizeUsernameLocalPart('Ali.Vali+Test')).toBe('ali.valitest');
    expect(sanitizeUsernameLocalPart('  .._--Ali--_.. ')).toBe('ali');
    expect(sanitizeUsernameLocalPart('!!!')).toBe('user');
    expect(sanitizeUsernameLocalPart('')).toBe('user');
  });

  it('builds <slug>.<local> within 32 chars', () => {
    expect(usernameBaseFromEmail('ali@mail.uz')).toBe('proficio.ali');
    expect(usernameBaseFromEmail('superadmin@demo.proficio.uz', 'platform')).toBe(
      'platform.superadmin',
    );
    const long = usernameBaseFromEmail(`${'a'.repeat(40)}@mail.uz`);
    expect(long.length).toBeLessThanOrEqual(32);
    expect(long.startsWith('proficio.')).toBe(true);
  });

  it('suffixes on collision, re-checking each candidate', async () => {
    const exists = vi
      .fn()
      .mockResolvedValueOnce(true) // proficio.ali
      .mockResolvedValueOnce(true) // proficio.ali2
      .mockResolvedValueOnce(false); // proficio.ali3
    await expect(uniqueUsernameFromEmail(exists, 'ali@mail.uz')).resolves.toBe('proficio.ali3');
    expect(exists).toHaveBeenCalledTimes(3);
  });

  it('returns the base directly when free', async () => {
    const exists = vi.fn().mockResolvedValue(false);
    await expect(uniqueUsernameFromEmail(exists, 'vali@mail.uz')).resolves.toBe('proficio.vali');
  });
});
