import "server-only";

import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { API_URL } from "@/lib/config";
import { isSecureRequest, sessionCookieOptions } from "@/lib/auth";
import { loginLocale, loginPath, safeLoginNext } from "@/lib/login-redirect";
import type { ApiResponse } from "@/lib/types";

interface GoogleConfig {
  clientId: string;
  redirectUri: string;
}

const STATE_TTL_SECONDS = 10 * 60;
const RANDOM_VALUE = /^[A-Za-z0-9_-]{43}$/;

interface GoogleState {
  state: string;
  nonce: string;
  codeVerifier: string;
  next: string | null;
  locale: string;
  expiresAt: number;
}

export async function getGoogleWebConfig(): Promise<GoogleConfig | null> {
  try {
    const res = await fetch(`${API_URL}/auth/google/config`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiResponse<GoogleConfig | null>;
    return json.success ? json.data : null;
  } catch {
    return null;
  }
}

function stateCookieName(req: NextRequest) {
  return isSecureRequest(req) ? "__Host-pf_google_oauth" : "pf_google_oauth";
}

export function createGoogleState(locale: string | null, next: string | null): GoogleState {
  const destination = safeLoginNext(next);
  return {
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    codeVerifier: randomBytes(32).toString("base64url"),
    locale: loginLocale(locale),
    // Leave room for the state, verifier and browser cookie encoding.
    next: destination && encodeURIComponent(destination).length <= 1800 ? destination : null,
    expiresAt: Date.now() + STATE_TTL_SECONDS * 1000,
  };
}

export function googleAuthorizationUrl(config: GoogleConfig, flow: GoogleState) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash("sha256").update(flow.codeVerifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url;
}

export function rememberGoogleState(req: NextRequest, res: NextResponse, flow: GoogleState) {
  res.cookies.set(stateCookieName(req), JSON.stringify(flow), sessionCookieOptions(req, STATE_TTL_SECONDS));
}

export function readGoogleState(req: NextRequest): GoogleState | null {
  try {
    const raw = req.cookies.get(stateCookieName(req))?.value;
    if (!raw) return null;
    const flow = JSON.parse(raw) as GoogleState;
    if (
      !RANDOM_VALUE.test(flow.state) || !RANDOM_VALUE.test(flow.nonce) ||
      !RANDOM_VALUE.test(flow.codeVerifier) || !Number.isFinite(flow.expiresAt) ||
      flow.expiresAt <= Date.now()
    ) return null;
    return { ...flow, locale: loginLocale(flow.locale), next: safeLoginNext(flow.next) };
  } catch {
    return null;
  }
}

export function clearGoogleState(req: NextRequest, res: NextResponse) {
  res.cookies.set(stateCookieName(req), "", sessionCookieOptions(req, 0));
}

export function oauthRedirect(location: string | URL) {
  // Relative redirects keep the public hostname even behind a reverse proxy.
  return new NextResponse(null, {
    status: 303,
    headers: { location: location.toString(), "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}

export function googleLoginError(locale: string, next: string | null, error: string) {
  const params = new URLSearchParams({ googleError: error });
  if (next) params.set("next", next);
  return oauthRedirect(`${loginPath(locale, "/login")}?${params}`);
}
