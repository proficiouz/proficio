import { describe, expect, it, vi } from 'vitest';
import { AppException } from './app.exception';
import { ALLOW_UNVERIFIED_KEY, IS_PUBLIC_KEY, OPTIONAL_AUTH_KEY } from './decorators';
import { JwtAuthGuard } from './jwt-auth.guard';

const verifiedUser = {
  id: 'u1',
  name: 'Ali',
  phone: '+998901112233',
  role: 'student' as const,
  isActive: true,
  email: 'ali@example.com',
  emailVerifiedAt: new Date() as Date | null,
  studentProfile: null,
};

const unverifiedUser = { ...verifiedUser, emailVerifiedAt: null };

function makeGuard(options: {
  flag?: string;
  user?: typeof verifiedUser | null;
  metadata?: Record<string, boolean>;
  jwtError?: boolean;
}) {
  const metadata = options.metadata ?? {};
  const jwt = {
    verifyAsync: options.jwtError
      ? vi.fn().mockRejectedValue(new Error('expired'))
      : vi.fn().mockResolvedValue({ sub: 'u1' }),
  };
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(options.user ?? verifiedUser) },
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
  );
  const request: { headers: Record<string, string>; user?: unknown } = {
    headers: { authorization: 'Bearer token' },
  };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return { guard, context, request, prisma };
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
});
