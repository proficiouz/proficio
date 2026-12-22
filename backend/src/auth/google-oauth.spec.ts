import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeGoogleIdentity, getGoogleOAuthConfig } from './google-oauth';

const { getToken, verifyIdToken } = vi.hoisted(() => ({ getToken: vi.fn(), verifyIdToken: vi.fn() }));

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    getToken = getToken;
    verifyIdToken = verifyIdToken;
  },
}));

const config = new ConfigService({
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
});
const dto = { code: 'code', codeVerifier: 'verifier', nonce: 'nonce' };

function mockPayload(overrides: Record<string, unknown> = {}) {
  verifyIdToken.mockResolvedValue({
    getPayload: () => ({
      sub: 'google-subject', nonce: 'nonce', email: 'ALI@gmail.com', email_verified: true, ...overrides,
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  getToken.mockResolvedValue({ tokens: { id_token: 'id-token' } });
  mockPayload();
});

describe('Google authorization code exchange', () => {
  it('uses the code verifier and validates the ID token against the configured audience', async () => {
    await expect(exchangeGoogleIdentity(config, dto)).resolves.toEqual({
      subject: 'google-subject', email: 'ali@gmail.com',
    });
    expect(getToken).toHaveBeenCalledWith({ code: 'code', codeVerifier: 'verifier' });
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: 'id-token', audience: 'client-id' });
  });

  it('accepts verified Google Workspace emails', async () => {
    mockPayload({ email: 'ali@school.example', hd: 'school.example' });
    await expect(exchangeGoogleIdentity(config, dto)).resolves.toMatchObject({ email: 'ali@school.example' });
  });

  it.each([
    [{ nonce: 'wrong' }, 'GOOGLE_LOGIN_FAILED'],
    [{ email_verified: false }, 'GOOGLE_EMAIL_UNSUPPORTED'],
    [{ email: 'ali@example.com' }, 'GOOGLE_EMAIL_UNSUPPORTED'],
    [{ sub: undefined }, 'GOOGLE_LOGIN_FAILED'],
  ] as const)('rejects invalid identity claims %j', async (claims, code) => {
    mockPayload(claims);
    await expect(exchangeGoogleIdentity(config, dto)).rejects.toMatchObject({ code });
  });

  it('does not expose an invalid Google code or identity token', async () => {
    verifyIdToken.mockRejectedValue(new Error('provider response containing private data'));
    await expect(exchangeGoogleIdentity(config, dto)).rejects.toMatchObject({
      code: 'GOOGLE_LOGIN_FAILED',
      message: 'Google orqali kirib bo‘lmadi',
    });
  });

  it('requires a configured secret and a valid callback address', () => {
    expect(getGoogleOAuthConfig(config)).toMatchObject({ clientId: 'client-id' });
    expect(getGoogleOAuthConfig(new ConfigService({ GOOGLE_CLIENT_ID: 'client-id' }))).toBeNull();
    expect(getGoogleOAuthConfig(new ConfigService({
      GOOGLE_CLIENT_ID: 'client-id', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'http://example.com/api/auth/google/callback',
    }))).toBeNull();
  });
});
