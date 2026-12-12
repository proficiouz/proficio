import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import {
  IdentityService,
  transliterateName,
  usernameBaseFromName,
} from './identity.service';

function setup(existing: string[] = []) {
  const prisma = {
    user: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where.username) {
          return existing.includes(where.username.equals)
            ? { id: 'existing' }
            : null;
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where }: any) =>
        existing.includes(where.username) ? { id: 'existing' } : null,
      ),
    },
  };
  const service = new IdentityService(prisma as never, new TenantService());
  return { service, prisma };
}

describe('transliteration + username base', () => {
  it('transliterates Uzbek Cyrillic names', () => {
    expect(transliterateName('Шавкат Раҳимов')).toBe('shavkat rahimov');
    // Ў (U+040E) -> o, Ғ (U+0492) -> g (escapes avoid look-alike У/Г confusion)
    expect(transliterateName('\u040E\u0442\u043A\u0438\u0440 \u0492\u0430\u043D\u0438\u0435\u0432')).toBe('otkir ganiev');
    expect(transliterateName('Юлдуз Якубова')).toBe('yulduz yakubova');
    expect(transliterateName("O'ktam O'g'li")).toBe('oktam ogli');
    expect(transliterateName('Жасур Каримов')).toBe('jasur karimov');
  });

  it('builds <slug>.<first><lastInitial>', () => {
    expect(usernameBaseFromName('smartkids', 'Ali Karimov')).toBe('smartkids.alik');
    expect(usernameBaseFromName('proficio', 'Madina')).toBe('proficio.madina');
    expect(usernameBaseFromName('proficio', 'Шавкат Раҳимов')).toBe('proficio.shavkatr');
    expect(usernameBaseFromName('proficio', '!!!')).toBe('proficio.user');
    const long = usernameBaseFromName('proficio', `${'A'.repeat(40)} ${'B'.repeat(40)}`);
    expect(long.length).toBeLessThanOrEqual(32);
  });
});

describe('IdentityService', () => {
  it('normalizeIdentifier trims and lowercases', () => {
    const { service } = setup();
    expect(service.normalizeIdentifier('  Ali@Example.COM ')).toBe('ali@example.com');
    expect(service.normalizeIdentifier(undefined)).toBe('');
    expect(service.normalizeIdentifier(null)).toBe('');
  });

  it('assertUsernameAvailable throws 409 USERNAME_TAKEN when taken', async () => {
    const { service } = setup(['smartkids.alik']);
    await expect(service.assertUsernameAvailable('SmartKids.Alik')).rejects.toMatchObject({
      code: 'USERNAME_TAKEN',
      status: 409,
    });
    await expect(service.assertUsernameAvailable('smartkids.vali')).resolves.toBeUndefined();
  });

  it('assertEmailAvailable skips empty email', async () => {
    const { service, prisma } = setup();
    await expect(service.assertEmailAvailable(null)).resolves.toBeUndefined();
    await expect(service.assertEmailAvailable('')).resolves.toBeUndefined();
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('generateUsername suffixes on collision', async () => {
    const { service } = setup(['smartkids.alik', 'smartkids.alik2']);
    await expect(service.generateUsername('smartkids', 'Ali Karimov')).resolves.toBe(
      'smartkids.alik3',
    );
  });

  it('generateTemporaryPassword: 10 chars unambiguous alphabet with letter+digit', () => {
    const { service } = setup();
    for (let i = 0; i < 50; i++) {
      const pw = service.generateTemporaryPassword();
      expect(pw).toHaveLength(10);
      expect(pw).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789]{10}$/);
      expect(pw).toMatch(/[A-Za-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).not.toMatch(/[0O1lI]/);
    }
  });
});
