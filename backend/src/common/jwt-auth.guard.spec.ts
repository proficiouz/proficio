import { describe, expect, it, vi } from 'vitest';
import { AppException } from './app.exception';
import {
  ALLOW_MUST_CHANGE_KEY,
  ALLOW_UNVERIFIED_KEY,
  IS_PUBLIC_KEY,
  OPTIONAL_AUTH_KEY,
} from './decorators';
import { JwtAuthGuard } from './jwt-auth.guard';

const CENTER_ID = '00000000-0000-4000-8000-000000000001';
const verifiedUser = {
  id: 'u1',
  name: 'Ali',
  role: 'student' as const,
  isActive: true,
  email: 'ali@example.com' as string | null,
  username: 'proficio.ali',
  centerId: CENTER_ID as string | null,
  mustChangePassword: false,
  center: { id: CENTER_ID, status: 'active' } as { id: string; status: string } | null,
  emailVerifiedAt: new Date() as Date | null,
  studentProfile: null,
};

const unverifiedUser = { ...verifiedUser, emailVerifiedAt: null };

function makeGuard(options: {
  flag?: string;
  user?: (typeof verifiedUser | Record<string, unknown>) | null;
  metadata?: Record<string, boolean>;
  jwtError?: boolean;
  headers?: Record<string, string>;
  actingCenterStatus?: string;
}) {
  const metadata = options.metadata ?? {};
  const jwt = {
    verifyAsync: options.jwtError
      ? vi.fn().mockRejectedValue(new Error('expired'))
      : vi.fn().mockResolvedValue({ sub: 'u1' }),
  };
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(options.user ?? verifiedUser) },
    center: {
      findUnique: vi.fn().mockResolvedValue({
        id: CENTER_ID,
        status: options.actingCenterStatus ?? 'active',
      }),
    },
  };
  const tenant = {
    runAsSystem: vi.fn(async (_reason: string, fn: () => Promise<unknown>) => fn()),
    enter: vi.fn(),
  };
  const reflector = {
    getAllAndOverride: (key: string) => metadata[key],
  };
  const config = {
    get: (key: string) =>
      key === 'AUTH_REQUIRE_VERIFIED_EMAIL' ? options.flag : undefined,
  };
  const guard = new JwtAuthGuard(
    jwt as never,
    prisma as never,
    reflector as never,
    config as never,
    tenant as never,
  );
  const request: { headers: Record<string, string>; user?: unknown } = {
    headers: { authorization: 'Bearer token', ...(options.headers ?? {}) },
  };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return { guard, context, request, prisma, tenant };
}

async function expectGateError(guard: JwtAuthGuard, context: never) {
  try {
    await guard.canActivate(context);
    throw new Error('should have thrown');
  } catch (error) {
    expect(error).toBeInstanceOf(AppException);
    const exception = error as AppException;
    expect(exception.getStatus()).toBe(403);
    expect((exception.getResponse() as { code: string }).code).toBe(
      'EMAIL_VERIFICATION_REQUIRED',
    );
  }
}

describe('JwtAuthGuard email gate', () => {
  it('allows an unverified user when the flag is off', async () => {
    const { guard, context } = makeGuard({ flag: 'false', user: unverifiedUser });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('rejects an unverified user with 403 (not 401) when the flag is on', async () => {
    const { guard, context, request } = makeGuard({ flag: 'true', user: unverifiedUser });
    await expectGateError(guard, context as never);
    // The user is still attached so controllers that are allowlisted can use it.
    expect(request.user).toMatchObject({ id: 'u1' });
  });

  it('allows a verified user when the flag is on', async () => {
    const { guard, context } = makeGuard({ flag: 'true', user: verifiedUser });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('allows the onboarding allowlist even when unverified', async () => {
    const { guard, context } = makeGuard({
      flag: 'true',
      user: unverifiedUser,
      metadata: { [ALLOW_UNVERIFIED_KEY]: true },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('never gates public endpoints', async () => {
    const { guard, context } = makeGuard({
      flag: 'true',
      user: null,
      jwtError: true,
      metadata: { [IS_PUBLIC_KEY]: true },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('never gates optional-auth endpoints', async () => {
    const { guard, context } = makeGuard({
      flag: 'true',
      user: null,
      metadata: { [OPTIONAL_AUTH_KEY]: true },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('treats only the literal true (case-insensitive) as enabled', async () => {
    const { guard, context } = makeGuard({ flag: 'yes', user: unverifiedUser });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('rejects an invalid token with 401 on a normal endpoint', async () => {
    const { guard, context } = makeGuard({ flag: 'false', jwtError: true });
    try {
      await guard.canActivate(context as never);
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(401);
    }
  });

  it('does not gate users without an email (Phase 2 §6.4)', async () => {
    const { guard, context, request } = makeGuard({
      flag: 'true',
      user: { ...unverifiedUser, email: null },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    // Phase 3: AuthUser.email is the DB value (null), not a '' fallback.
    expect(request.user).toMatchObject({ email: null });
  });
});

describe('JwtAuthGuard tenant context (Phase 2)', () => {
  it('center user enters center mode and AuthUser carries tenant fields', async () => {
    const { guard, context, tenant, request } = makeGuard({ flag: 'false' });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({
      mode: 'center',
      centerId: CENTER_ID,
      actorIsPlatform: false,
    });
    expect(request.user).toMatchObject({
      username: 'proficio.ali',
      centerId: CENTER_ID,
      mustChangePassword: false,
      isPlatform: false,
      actingCenterId: null,
    });
  });

  it('super_admin without acting header enters platform mode', async () => {
    const superUser = {
      ...verifiedUser,
      role: 'super_admin' as const,
      centerId: null,
      center: null,
    };
    const { guard, context, tenant } = makeGuard({ flag: 'false', user: superUser });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({ mode: 'platform' });
  });

  it('super_admin with a valid X-Acting-Center enters acting center mode', async () => {
    const superUser = {
      ...verifiedUser,
      role: 'super_admin' as const,
      centerId: null,
      center: null,
    };
    const { guard, context, tenant, request } = makeGuard({
      flag: 'false',
      user: superUser,
      headers: { 'x-acting-center': CENTER_ID },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({
      mode: 'center',
      centerId: CENTER_ID,
      actorIsPlatform: true,
    });
    expect(request.user).toMatchObject({ isPlatform: true, actingCenterId: CENTER_ID });
  });

  it('non-super_admin sending X-Acting-Center is ignored (own center)', async () => {
    const { guard, context, tenant } = makeGuard({
      flag: 'false',
      headers: { 'x-acting-center': 'some-other-center' },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({
      mode: 'center',
      centerId: CENTER_ID,
      actorIsPlatform: false,
    });
  });

  it('suspended center blocks with 403 CENTER_SUSPENDED', async () => {
    const { guard, context } = makeGuard({
      flag: 'false',
      user: { ...verifiedUser, center: { id: CENTER_ID, status: 'suspended' } },
    });
    try {
      await guard.canActivate(context as never);
      throw new Error('should have thrown');
    } catch (error) {
      expect((error as AppException).getResponse()).toMatchObject({
        code: 'CENTER_SUSPENDED',
      });
      expect((error as AppException).getStatus()).toBe(403);
    }
  });

  it('super_admin acting on a SUSPENDED center is allowed (support exception, A7)', async () => {
    const superUser = {
      ...verifiedUser,
      role: 'super_admin' as const,
      centerId: null,
      center: null,
    };
    const { guard, context, tenant, request } = makeGuard({
      flag: 'false',
      user: superUser,
      headers: { 'x-acting-center': CENTER_ID },
      actingCenterStatus: 'suspended',
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({
      mode: 'center',
      centerId: CENTER_ID,
      actorIsPlatform: true,
    });
    expect(request.user).toMatchObject({ isPlatform: true, actingCenterId: CENTER_ID });
  });

  it('mustChangePassword blocks normal routes but allows decorated ones', async () => {
    const blocked = makeGuard({
      flag: 'false',
      user: { ...verifiedUser, mustChangePassword: true },
    });
    try {
      await blocked.guard.canActivate(blocked.context as never);
      throw new Error('should have thrown');
    } catch (error) {
      expect((error as AppException).getResponse()).toMatchObject({
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    const allowed = makeGuard({
      flag: 'false',
      user: { ...verifiedUser, mustChangePassword: true },
      metadata: { [ALLOW_MUST_CHANGE_KEY]: true },
    });
    await expect(allowed.guard.canActivate(allowed.context as never)).resolves.toBe(true);
  });

  it('anonymous context is entered for public routes without a token', async () => {
    const { guard, context, tenant } = makeGuard({
      flag: 'false',
      user: null,
      jwtError: true,
      metadata: { [IS_PUBLIC_KEY]: true },
    });
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(tenant.enter).toHaveBeenCalledWith({ mode: 'anonymous' });
  });
});
