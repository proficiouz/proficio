import { NextRequest } from "next/server";
import { API_URL } from "@/lib/config";
import { clearActingCenterCookie, setSessionCookies } from "@/lib/auth";
import {
  clearGoogleState,
  googleLoginError,
  oauthRedirect,
  readGoogleState,
} from "@/lib/google-oauth";
import { loginDestination } from "@/lib/login-redirect";
import type { ApiResponse, AuthTokens } from "@/lib/types";

const ERROR_MESSAGES: Record<string, string> = {
  GOOGLE_UNAVAILABLE: "unavailable",
  GOOGLE_ACCOUNT_UNAVAILABLE: "account",
  GOOGLE_EMAIL_UNSUPPORTED: "unsupported",
  USER_DEACTIVATED: "blocked",
  CENTER_SUSPENDED: "suspended",
};

export async function GET(req: NextRequest) {
  const flow = readGoogleState(req);
  const params = req.nextUrl.searchParams;
  const fail = (error: string) => {
    const res = googleLoginError(flow?.locale ?? "uz", flow?.next ?? null, error);
    clearGoogleState(req, res);
    return res;
  };

  if (!flow || params.get("state") !== flow.state) return fail("failed");
  if (params.has("error")) return fail(params.get("error") === "access_denied" ? "cancelled" : "failed");
  const code = params.get("code");
  if (!code) return fail("failed");

  try {
    const headers = new Headers({ "content-type": "application/json" });
    for (const name of ["user-agent", "cf-connecting-ip", "cf-ipcountry", "x-forwarded-for"]) {
      const value = req.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await fetch(`${API_URL}/auth/google`, {
      method: "POST",
      headers,
      body: JSON.stringify({ code, codeVerifier: flow.codeVerifier, nonce: flow.nonce }),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const json = (await upstream.json()) as ApiResponse<AuthTokens>;
    if (!upstream.ok || !json.success) {
      return fail(json.success ? "failed" : ERROR_MESSAGES[json.error.code] ?? "failed");
    }

    const { accessToken, refreshToken, user } = json.data;
    await setSessionCookies({ accessToken, refreshToken, role: user.role }, req);
    await clearActingCenterCookie(req);
    const res = oauthRedirect(loginDestination(flow.locale, flow.next));
    clearGoogleState(req, res);
    return res;
  } catch {
    return fail("failed");
  }
}
