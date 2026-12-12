import { describe, expect, it, vi } from 'vitest';
import { AppException } from '../common/app.exception';
import { TenantService } from '../tenancy/tenant.service';
import {
  EmailTokenService,
  generateEmailToken,
  hashEmailToken,
} from './email-token.service';

function makePrisma() {
  return {
    emailToken: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      create: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn(),
    },
  };
}

function expectAppError(error: unknown, code: string, status: number) {
  expect(error).toBeInstanceOf(AppException);
  const exception = error as AppException;
  expect(exception.getStatus()).toBe(status);
  expect((exception.getResponse() as { code: string }).code).toBe(code);
}

describe('EmailTokenService', () => {
  it('generates 256-bit base64url tokens', () => {
    const token = generateEmailToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateEmailToken()).not.toBe(token);
  });

  it('stores only the SHA-256 hash when issuing', async () => {
    const prisma = makePrisma();
    const service = new EmailTokenService(prisma as never, new TenantService());
    const raw = await service.issue('u1', 'verify_email', 'a@b.uz', 60_000);

    expect(raw).toBeTruthy();
    const createArg = prisma.emailToken.create.mock.calls[0][0];
    expect(createArg.data.tokenHash).toBe(hashEmailToken(raw));
    expect(createArg.data.tokenHash).not.toBe(raw);
    expect(createArg.data.tokenHash).toHaveLength(64);
    expect(createArg.data.email).toBe('a@b.uz');
    expect(createArg.data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(prisma.emailToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', type: 'verify_email', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
  });

  it('consumes a valid token exactly once', async () => {
    const prisma = makePrisma();
    const row = {
      id: 't1',
      userId: 'u1',
      type: 'verify_email',
      tokenHash: hashEmailToken('raw'),
      email: 'a@b.uz',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      createdAt: new Date(),
    };
    prisma.emailToken.findUnique.mockResolvedValue(row);
    prisma.emailToken.updateMany.mockResolvedValue({ count: 1 });
    const service = new EmailTokenService(prisma as never, new TenantService());

    await expect(service.consume('raw', ['verify_email'])).resolves.toEqual(row);
    expect(prisma.emailToken.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });

    prisma.emailToken.updateMany.mockResolvedValue({ count: 0 });
    try {
      await service.consume('raw', ['verify_email']);
      throw new Error('should have thrown');
    } catch (error) {
      expectAppError(error, 'INVALID_EMAIL_TOKEN', 400);
    }
  });

  it('rejects used and expired tokens with distinct codes', async () => {
    const prisma = makePrisma();
    const base = {
      id: 't1',
      userId: 'u1',
      type: 'reset_password',
      tokenHash: hashEmailToken('raw'),
      email: null,
      createdAt: new Date(),
    };
    const service = new EmailTokenService(prisma as never, new TenantService());

    prisma.emailToken.findUnique.mockResolvedValue({
      ...base,
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
    });
    try {
      await service.consume('raw', ['reset_password']);
      throw new Error('should have thrown');
    } catch (error) {
      expectAppError(error, 'INVALID_EMAIL_TOKEN', 400);
    }

    prisma.emailToken.findUnique.mockResolvedValue({
      ...base,
      expiresAt: new Date(Date.now() - 60_000),
      usedAt: null,
    });
    try {
      await service.consume('raw', ['reset_password']);
      throw new Error('should have thrown');
    } catch (error) {
      expectAppError(error, 'EMAIL_TOKEN_EXPIRED', 400);
    }
  });

  it('rejects a token used for another purpose', async () => {
    const prisma = makePrisma();
    prisma.emailToken.findUnique.mockResolvedValue({
      id: 't1',
      userId: 'u1',
      type: 'reset_password',
      tokenHash: hashEmailToken('raw'),
      email: null,
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      createdAt: new Date(),
    });
    const service = new EmailTokenService(prisma as never, new TenantService());
    try {
      await service.consume('raw', ['verify_email']);
      throw new Error('should have thrown');
    } catch (error) {
      expectAppError(error, 'INVALID_EMAIL_TOKEN', 400);
    }
  });
});
