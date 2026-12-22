import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { AppException } from '../common/app.exception';
import { GoogleLoginDto } from './dto/auth.dto';

export function getGoogleOAuthConfig(config: ConfigService) {
  const clientId = config.get<string>('GOOGLE_CLIENT_ID')?.trim();
  const clientSecret = config.get<string>('GOOGLE_CLIENT_SECRET')?.trim();
  const redirectUri = config.get<string>('GOOGLE_REDIRECT_URI')?.trim();
  if (!clientId || !clientSecret || !redirectUri) return null;

  try {
    const url = new URL(redirectUri);
    const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !localHttp) return null;
    if (url.pathname !== '/api/auth/google/callback' || url.search || url.hash || url.username || url.password) {
      return null;
    }
  } catch {
    return null;
  }

  return { clientId, clientSecret, redirectUri };
}

export async function exchangeGoogleIdentity(config: ConfigService, dto: GoogleLoginDto) {
  const google = getGoogleOAuthConfig(config);
  if (!google) {
    throw new AppException('GOOGLE_UNAVAILABLE', 'Google orqali kirish sozlanmagan', 503);
  }

  const client = new OAuth2Client(google.clientId, google.clientSecret, google.redirectUri);
  let payload;
  try {
    const { tokens } = await client.getToken({ code: dto.code, codeVerifier: dto.codeVerifier });
    if (!tokens.id_token) throw new Error('Missing identity token');
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: google.clientId });
    payload = ticket.getPayload();
  } catch {
    // Never include Google's response or credentials in the public error/logs.
    throw new AppException('GOOGLE_LOGIN_FAILED', 'Google orqali kirib bo‘lmadi', 401);
  }

  if (!payload?.sub || payload.nonce !== dto.nonce) {
    throw new AppException('GOOGLE_LOGIN_FAILED', 'Google orqali kirib bo‘lmadi', 401);
  }
  const email = payload.email?.trim().toLowerCase();
  // Google is authoritative for Gmail and verified Workspace addresses. For
  // third-party email addresses, Google's historic verification may be stale.
  if (!email || payload.email_verified !== true || (!email.endsWith('@gmail.com') && !payload.hd)) {
    throw new AppException('GOOGLE_EMAIL_UNSUPPORTED', 'Google emailingiz orqali kirib bo‘lmadi', 403);
  }

  return { subject: payload.sub, email };
}
