import { createHash } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppException } from '../common/app.exception';
import { TenantService } from '../tenancy/tenant.service';
import { AuthService } from './auth.service';
import { IdentityService } from './identity.service';
import * as googleOAuth from './google-oauth';

const PASSWORD = 'Test123!';
let passwordHash: string;

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    name: 'Ali',
    email: 'ali@example.com',
    emailVerifiedAt: new Date(),
    googleSubject: null,
    pendingEmail: null,
    passwordHash,
    role: 'student',
    isActive: true,
    locale: 'uz',
    emailSecurityAlerts: true,
    emailNewsOptIn: false,
    newsUnsubscribeToken: null,
    lastLoginAlertAt: null,
    telegramChatId: null,
    username: 'proficio.ali',
    centerId: '00000000-0000-4000-8000-000000000001',
    mustChangePassword: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeService(prismaMock: Record<string, unknown>) {
  const jwt = { signAsync: vi.fn().mockResolvedValue('access-token') };
  const config = { get: (_key: string) => undefined };
  const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const mail = {
    sendTransactional: vi.fn().mockResolvedValue(undefined),
    tokenLink: vi.fn((_locale: string, path: string, token: string) => `http://web/${path}?token=${token}`),
    settings: { webUrl: 'http://web' },
  };
  const emailTokens = { issue: vi.fn().mockResolvedValue('raw-token') };
  const tenant = new TenantService();
  const service = new AuthService(
    prismaMock as never,
    jwt as never,
    config as never,
    notifications as never,
    audit as never,
    mail as never,
    emailTokens as never,
    tenant,
    new IdentityService(prismaMock as never, tenant),
  );
  return { service, jwt, mail, emailTokens, notifications, tenant };
}

function basePrisma() {
  return {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    refreshToken: {
      create: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    loginEvent: {
      count: vi.fn().mockResolvedValue(1),
      create: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn(),
  };
}

async function expectCode(promise: Promise<unknown>, code: string, status: number) {
  try {
    await promise;
    throw new Error(`expected ${code} to be thrown`);
  } catch (error) {
    expect(error).toBeInstanceOf(AppException);
    const e = error as AppException;
    expect(e.getStatus()).toBe(status);
    expect((e.getResponse() as { code: string }).code).toBe(code);
  }
}

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

describe('AuthService.login (email identity)', () => {
  it('looks up by normalized email and issues tokens', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    const result = await service.login({ email: '  ALI@Example.com ', password: PASSWORD });
    // Phase 2: login lookup also loads center status (suspension check);
    // Phase 4: adds branding/onboarding fields (timezone, contacts, setup).
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { email: { equals: 'ali@example.com', mode: 'insensitive' } },
      include: {
        center: {
          select: {
            id: true, name: true, slug: true, status: true, timezone: true, locale: true,
            phone: true, address: true, telegramUrl: true, instagramUrl: true,
            logoKey: true, setupCompletedAt: true,
          },
        },
      },
    });
    expect(result.accessToken).toBe('access-token');
    expect(result.user.email).toBe('ali@example.com');
    expect(result.user).not.toHaveProperty('phone');
  });

  it('unknown email -> generic 401 (dummy-hash compare still runs)', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(null);
    const { service } = makeService(prisma);
    await expectCode(service.login({ email: 'nobody@example.com', password: PASSWORD }), 'INVALID_CREDENTIALS', 401);
  });

  it('wrong password -> generic 401', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    await expectCode(service.login({ email: 'ali@example.com', password: 'nope-nope' }), 'INVALID_CREDENTIALS', 401);
  });

  it('deactivated user -> 403 USER_DEACTIVATED', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser({ isActive: false }));
    const { service } = makeService(prisma);
    await expectCode(service.login({ email: 'ali@example.com', password: PASSWORD }), 'USER_DEACTIVATED', 403);
  });
});

describe('AuthService.googleLogin', () => {
  const dto = { code: 'code', codeVerifier: 'verifier', nonce: 'nonce' };

  function setup(user: ReturnType<typeof makeUser> | null) {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(user);
    vi.spyOn(googleOAuth, 'exchangeGoogleIdentity').mockResolvedValue({
      subject: 'google-subject', email: 'ali@gmail.com',
    });
    return { prisma, ...makeService(prisma) };
  }

  afterEach(() => vi.restoreAllMocks());

  it('claims the Google subject only for an existing verified account and issues normal tokens', async () => {
    const { prisma, service } = setup(makeUser({ email: 'ali@gmail.com', mustChangePassword: true }));
    const result = await service.googleLogin(dto);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: { equals: 'ali@gmail.com', mode: 'insensitive' } },
    }));
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'u1', email: 'ali@gmail.com', emailVerifiedAt: { not: null }, isActive: true,
        OR: [{ googleSubject: null }, { googleSubject: 'google-subject' }],
      },
      data: { googleSubject: 'google-subject' },
    });
    expect(result).toMatchObject({ accessToken: 'access-token', user: { id: 'u1', mustChangePassword: true } });
    expect(result.user).not.toHaveProperty('googleSubject');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    [null, 'GOOGLE_ACCOUNT_UNAVAILABLE'],
    [makeUser({ emailVerifiedAt: null }), 'GOOGLE_ACCOUNT_UNAVAILABLE'],
    [makeUser({ googleSubject: 'another-subject' }), 'GOOGLE_ACCOUNT_UNAVAILABLE'],
    [makeUser({ isActive: false }), 'USER_DEACTIVATED'],
    [makeUser({ center: { status: 'suspended' } }), 'CENTER_SUSPENDED'],
  ] as const)('rejects an unavailable account (%s)', async (user, error) => {
    const { prisma, service } = setup(user);
    await expectCode(service.googleLogin(dto), error, 403);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('denies token issuance if the account changed before the subject was claimed', async () => {
    const { prisma, service } = setup(makeUser({ email: 'ali@gmail.com' }));
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expectCode(service.googleLogin(dto), 'GOOGLE_ACCOUNT_UNAVAILABLE', 403);
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });
});

describe('AuthService.forgotPassword (email only)', () => {
  it('verified user receives a reset mail', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service, mail, emailTokens } = makeService(prisma);
    await expect(service.forgotPassword({ email: 'ALI@example.com' })).resolves.toEqual({ sent: true });
    expect(emailTokens.issue).toHaveBeenCalled();
    expect(mail.sendTransactional).toHaveBeenCalledWith(expect.objectContaining({ template: 'reset-password' }));
  });

  it('unknown email -> same response, no mail', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(null);
    const { service, mail } = makeService(prisma);
    await expect(service.forgotPassword({ email: 'ghost@example.com' })).resolves.toEqual({ sent: true });
    expect(mail.sendTransactional).not.toHaveBeenCalled();
  });

  it('both identifier and email -> 400 VALIDATION_ERROR (not swallowed)', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service, mail } = makeService(prisma);
    await expectCode(
      service.forgotPassword({ identifier: 'proficio.ali', email: 'ali@example.com' }),
      'VALIDATION_ERROR',
      400,
    );
    expect(mail.sendTransactional).not.toHaveBeenCalled();
  });

  it('neither identifier nor email -> 400 VALIDATION_ERROR', async () => {
    const prisma = basePrisma();
    const { service, mail } = makeService(prisma);
    await expectCode(service.forgotPassword({}), 'VALIDATION_ERROR', 400);
    expect(mail.sendTransactional).not.toHaveBeenCalled();
  });

  it('unverified user -> no mail (response unchanged)', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser({ emailVerifiedAt: null }));
    const { service, mail } = makeService(prisma);
    await expect(service.forgotPassword({ email: 'ali@example.com' })).resolves.toEqual({ sent: true });
    expect(mail.sendTransactional).not.toHaveBeenCalled();
  });
});

describe('AuthService.refresh (atomic claim + reuse grace)', () => {
  function refreshSetup(rowOverrides: Record<string, unknown>, claimCount = 1) {
    const prisma = basePrisma();
    const tx = {
      refreshToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'rt1',
          userId: 'u1',
          familyId: 'fam1',
          tokenHash: 'h',
          expiresAt: new Date(Date.now() + 86_400_000),
          revokedAt: null,
          user: makeUser(),
          ...rowOverrides,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: claimCount }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    prisma.$transaction.mockImplementation(async (cb: (t: unknown) => Promise<unknown>) => cb(tx));
    const made = makeService(prisma);
    return { ...made, tx, prisma };
  }

  it('winner rotates: atomic claim then new token created', async () => {
    const { service, tx } = refreshSetup({});
    const result = await service.refresh({ refreshToken: 'old-token' });
    expect(result.accessToken).toBe('access-token');
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'rt1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(tx.refreshToken.create).toHaveBeenCalled();
  });

  it('claim race loser (count 0) -> 401, no new token, family untouched', async () => {
    const { service, tx } = refreshSetup({}, 0);
    await expectCode(service.refresh({ refreshToken: 'old-token' }), 'INVALID_REFRESH_TOKEN', 401);
    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });

  it('recently revoked token (parallel request) -> 401 without family revoke', async () => {
    const { service, tx } = refreshSetup({ revokedAt: new Date(Date.now() - 5_000) });
    await expectCode(service.refresh({ refreshToken: 'old-token' }), 'INVALID_REFRESH_TOKEN', 401);
    expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('old revoked token reuse -> family revoked, SESSION_EXPIRED', async () => {
    const { service, tx } = refreshSetup({ revokedAt: new Date(Date.now() - 120_000) });
    await expectCode(service.refresh({ refreshToken: 'old-token' }), 'SESSION_EXPIRED', 401);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', familyId: 'fam1' },
      data: { revokedAt: expect.any(Date) },
    });
  });
});

describe('AuthService.exchangeDesktopCode (atomic burn)', () => {
  const verifier = 'test-verifier-value-0123456789abcd';
  const challenge = createHash('sha256').update(verifier, 'utf8').digest('base64url');

  function exchangeSetup(claimCount = 1, rowOverrides: Record<string, unknown> = {}) {
    const prisma = basePrisma();
    const tx = {
      desktopAuthCode: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'dc1',
          usedAt: null,
          expiresAt: new Date(Date.now() + 300_000),
          deviceId: 'device-1',
          codeChallenge: challenge,
          user: makeUser(),
          ...rowOverrides,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: claimCount }),
      },
    };
    prisma.$transaction.mockImplementation(async (cb: (t: unknown) => Promise<unknown>) => cb(tx));
    const made = makeService(prisma);
    return { ...made, tx, prisma };
  }

  const dto = { code: 'one-time-code', verifier, deviceId: 'device-1' };

  it('valid PKCE exchange burns the code atomically and issues tokens', async () => {
    const { service, tx } = exchangeSetup(1);
    const result = await service.exchangeDesktopCode(dto);
    expect(result.accessToken).toBe('access-token');
    expect(tx.desktopAuthCode.updateMany).toHaveBeenCalledWith({
      where: { id: 'dc1', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
  });

  it('double exchange race: claim count 0 -> DESKTOP_CODE_USED', async () => {
    const { service } = exchangeSetup(0);
    await expectCode(service.exchangeDesktopCode(dto), 'DESKTOP_CODE_USED', 401);
  });

  it('already used code -> DESKTOP_CODE_USED without a second claim', async () => {
    const { service, tx } = exchangeSetup(1, { usedAt: new Date() });
    await expectCode(service.exchangeDesktopCode(dto), 'DESKTOP_CODE_USED', 401);
    expect(tx.desktopAuthCode.updateMany).not.toHaveBeenCalled();
  });
});

describe('AuthService.login identifier (Phase 3)', () => {
  it('looks up by username when the identifier has no @', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    const result = await service.login({ identifier: '  PROficio.ALI ', password: PASSWORD });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { username: { equals: 'proficio.ali', mode: 'insensitive' } },
      }),
    );
    expect(result.accessToken).toBe('access-token');
    expect(result.user.username).toBeDefined();
  });

  it('both identifier and email -> 400 VALIDATION_ERROR (no lookup)', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    await expectCode(
      service.login({ identifier: 'proficio.ali', email: 'ali@example.com', password: PASSWORD }),
      'VALIDATION_ERROR',
      400,
    );
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('neither identifier nor email -> 400 VALIDATION_ERROR', async () => {
    const prisma = basePrisma();
    const { service } = makeService(prisma);
    await expectCode(service.login({ password: PASSWORD }), 'VALIDATION_ERROR', 400);
    await expectCode(
      service.login({ identifier: '   ', password: PASSWORD }),
      'VALIDATION_ERROR',
      400,
    );
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('center logoUrl is built from centerId + logoKey, else null', async () => {
    const prisma = basePrisma();
    const center = {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Proficio',
      slug: 'proficio',
      status: 'active',
      timezone: 'Asia/Tashkent',
      locale: 'uz',
      phone: null,
      address: null,
      telegramUrl: null,
      instagramUrl: null,
      logoKey: 'centers/c1/logo.png',
      setupCompletedAt: null,
    };
    prisma.user.findFirst.mockResolvedValue(makeUser({ center }));
    const { service } = makeService(prisma);
    const withLogo = await service.login({ identifier: 'proficio.ali', password: PASSWORD });
    expect(withLogo.user.center?.logoUrl).toBe(
      '/api/backend/centers/00000000-0000-4000-8000-000000000001/logo',
    );

    prisma.user.findFirst.mockResolvedValue(makeUser({ center: { ...center, logoKey: null } }));
    const withoutLogo = await service.login({ identifier: 'proficio.ali', password: PASSWORD });
    expect(withoutLogo.user.center?.logoUrl).toBeNull();
  });

  it('legacy {email} alias still works for installed builds', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    const result = await service.login({ email: 'ali@example.com', password: PASSWORD });
    expect(result.accessToken).toBe('access-token');
  });

  it('rate-limits after 10 failures per identifier+ip with 429', async () => {
    const prisma = basePrisma();
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const { service } = makeService(prisma);
    const meta = { ip: '203.0.113.7' } as never;
    for (let i = 0; i < 10; i++) {
      await expectCode(
        service.login({ identifier: 'proficio.ali', password: 'wrong-password' }, meta),
        'INVALID_CREDENTIALS',
        401,
      );
    }
    await expectCode(
      service.login({ identifier: 'proficio.ali', password: 'wrong-password' }, meta),
      'LOGIN_RATE_LIMITED',
      429,
    );
    // A different ip is not limited.
    await expectCode(
      service.login({ identifier: 'proficio.ali', password: 'wrong-password' }, { ip: '198.51.100.9' } as never),
      'INVALID_CREDENTIALS',
      401,
    );
  });
});

describe('platform own-account token flows (reset/verify)', () => {
  function setupPlatformUser() {
    const prisma = basePrisma();
    const made = makeService(prisma);
    const seenModes: string[] = [];
    prisma.user.findUnique.mockResolvedValue(
      makeUser({ role: 'super_admin', centerId: null, center: null, email: 'root@platform.test' }),
    );
    (prisma.user.update as any).mockImplementation(async () => {
      seenModes.push(made.tenant.current()?.mode ?? 'none');
      return {};
    });
    const tx: any = {
      user: { update: prisma.user.update },
      emailToken: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    };
    prisma.$transaction.mockImplementation(async (arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(tx),
    );
    (made.emailTokens as any).consume = vi
      .fn()
      .mockResolvedValue({ userId: 'u1', email: 'root@platform.test' });
    return { ...made, prisma, seenModes };
  }

  it('resetPassword works for platform super_admin (system-scoped own-account write)', async () => {
    const { service, seenModes, prisma } = setupPlatformUser();
    const out = await service.resetPassword({ token: 'tok', password: 'NewPass123!' } as never);
    expect(out).toEqual({ reset: true });
    expect(seenModes).toContain('system');
    expect(prisma.user.update).toHaveBeenCalled();
  });

  it('verifyEmail works for platform super_admin', async () => {
    const { service, seenModes } = setupPlatformUser();
    const out = await service.verifyEmail({ token: 'tok' } as never);
    expect(out.verified).toBe(true);
    expect(seenModes).toContain('system');
  });

  it('me() for an acting super_admin runs system-scoped (own NULL-center row stays visible)', async () => {
    const prisma = basePrisma();
    const made = makeService(prisma);
    const seenModes: string[] = [];
    prisma.user.findUnique.mockImplementation(async () => {
      seenModes.push(made.tenant.current()?.mode ?? 'none');
      return makeUser({ role: 'super_admin', centerId: null, center: null });
    });
    (prisma as any).notification = { count: vi.fn().mockResolvedValue(0) };

    const out: any = await made.tenant.runInCenter(
      '00000000-0000-4000-8000-000000000001',
      async () => made.service.me({ id: 'u1' } as never),
      { actorIsPlatform: true },
    );
    expect(out.user.username).toBe('proficio.ali');
    expect(seenModes).toContain('system');
  });

  it('resetPassword still runs in center context for center users', async () => {
    const prisma = basePrisma();
    prisma.user.findUnique.mockResolvedValue(makeUser());
    prisma.$transaction.mockImplementation(async (arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(prisma),
    );
    const made = makeService(prisma);
    const seen: string[] = [];
    (prisma.user.update as any).mockImplementation(async () => {
      seen.push(made.tenant.current()?.mode ?? 'none');
      return {};
    });
    (made.emailTokens as any).consume = vi
      .fn()
      .mockResolvedValue({ userId: 'u1', email: 'ali@example.com' });

    const out = await made.service.resetPassword({ token: 'tok', password: 'NewPass123!' } as never);
    expect(out).toEqual({ reset: true });
    expect(seen).toContain('center');
  });
});
