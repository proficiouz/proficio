import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as start } from "./start/route";
import { GET as callback } from "./callback/route";
import { safeLoginNext } from "@/lib/login-redirect";

const { setCookie } = vi.hoisted(() => ({ setCookie: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: setCookie }) }));

const base = "http://localhost:3000";
const cookieName = "pf_google_oauth";
const config = { clientId: "client-id", redirectUri: `${base}/api/auth/google/callback` };

function json(data: unknown) {
  return Response.json({ success: true, data });
}

async function begin(next = "/en/mock?tab=full") {
  const res = await start(new NextRequest(`${base}/api/auth/google/start?${new URLSearchParams({ locale: "en", next })}`));
  const location = new URL(res.headers.get("location")!);
  const cookie = res.cookies.get(cookieName)!;
  const flow = JSON.parse(cookie.value);
  return { res, location, flow, cookie: `${cookieName}=${encodeURIComponent(cookie.value)}` };
}

function returnRequest(cookie: string, state: string, query = "code=google-code") {
  return new NextRequest(`${base}/api/auth/google/callback?state=${state}&${query}`, {
    headers: { cookie },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Google web login", () => {
  it("starts with state, nonce, PKCE and a short-lived HttpOnly cookie, then sets web session cookies", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json(config))
      .mockResolvedValueOnce(json({ accessToken: "access", refreshToken: "refresh", user: { role: "student" } }));
    vi.stubGlobal("fetch", fetch);
    const { res, location, flow, cookie } = await begin();
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("state")).toBe(flow.state);
    expect(location.searchParams.get("nonce")).toBe(flow.nonce);
    expect(location.searchParams.get("code_challenge")).toBe(createHash("sha256").update(flow.codeVerifier).digest("base64url"));
    expect(res.cookies.get(cookieName)).toMatchObject({ httpOnly: true, sameSite: "lax", maxAge: 600 });

    const result = await callback(returnRequest(cookie, flow.state));
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe("/en/mock?tab=full");
    expect(result.cookies.get(cookieName)).toMatchObject({ maxAge: 0 });
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("/auth/google"), expect.objectContaining({
      body: JSON.stringify({ code: "google-code", codeVerifier: flow.codeVerifier, nonce: flow.nonce }),
    }));
    expect(setCookie).toHaveBeenCalledWith("pf_at", "access", expect.objectContaining({ httpOnly: true }));
    expect(setCookie).toHaveBeenCalledWith("pf_rt", "refresh", expect.objectContaining({ httpOnly: true }));
    expect(setCookie).toHaveBeenCalledWith("pf_ac", "", expect.objectContaining({ maxAge: 0 }));
  });

  it("rejects a mismatched state before contacting the backend", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json(config));
    vi.stubGlobal("fetch", fetch);
    const { cookie } = await begin();
    const res = await callback(returnRequest(cookie, "invalid"));
    expect(res.headers.get("location")).toContain("/en/login?googleError=failed");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(setCookie).not.toHaveBeenCalled();
  });

  it("returns cancelled or rejected sign-ins to the same localized login page", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json(config));
    vi.stubGlobal("fetch", fetch);
    const { cookie, flow } = await begin();
    const cancelled = await callback(returnRequest(cookie, flow.state, "error=access_denied"));
    expect(cancelled.headers.get("location")).toContain("/en/login?googleError=cancelled");
    fetch.mockResolvedValueOnce(Response.json({ success: false, error: { code: "GOOGLE_ACCOUNT_UNAVAILABLE" } }, { status: 403 }));
    const rejected = await callback(returnRequest(cookie, flow.state));
    expect(rejected.headers.get("location")).toContain("/en/login?googleError=account");
    expect(setCookie).not.toHaveBeenCalled();
  });

  it.each(["https://other.example/path", "//other.example", "/\\other.example", "/a/..//other.example", "/\t/other.example"])(
    "rejects unsafe return address %s", (next) => expect(safeLoginNext(next)).toBeNull(),
  );
});
