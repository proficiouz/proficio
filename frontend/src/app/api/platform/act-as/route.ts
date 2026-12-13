import { NextRequest, NextResponse } from "next/server";
import { API_URL } from "@/lib/config";
import {
  clearActingCenterCookie,
  getAccessToken,
  setActingCenterCookie,
} from "@/lib/auth";
import type { ApiResponse } from "@/lib/types";

/**
 * Phase 4 (§8.2): acting-mode enter/exit.
 *
 * The caller is verified through the BACKEND (GET /auth/me role +
 * GET /centers/:id reachability) — the unsigned pf_role cookie is never
 * trusted for this. On success an httpOnly pf_ac cookie carries the center
 * id; the /api/backend proxy forwards it as X-Acting-Center and the backend
 * re-validates (super_admin-only) on every request.
 *
 * POST   { centerId } -> set pf_ac
 * DELETE              -> clear pf_ac
 */

interface MeEnvelope {
  user?: { role?: string };
}

async function backendGet(
  token: string,
  path: string,
): Promise<{ ok: boolean; status: number; json: ApiResponse<unknown> }> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as ApiResponse<unknown> | null;
    return {
      ok: res.ok,
      status: res.status,
      json: json ?? {
        success: false,
        error: { code: "BAD_BACKEND_RESPONSE", message: "Server javobi tushunarsiz" },
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      json: {
        success: false,
        error: { code: "BACKEND_UNREACHABLE", message: "Server bilan aloqa yo'q" },
      } as ApiResponse<unknown>,
    };
  }
}

export async function POST(req: NextRequest) {
  const token = await getAccessToken();
  if (!token) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Avval kiring" } },
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => null)) as { centerId?: unknown } | null;
  const centerId = typeof body?.centerId === "string" ? body.centerId.trim() : "";
  if (!centerId) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "centerId kerak" } },
      { status: 400 },
    );
  }

  const me = await backendGet(token, "/auth/me");
  const meUser = me.json.success
    ? (me.json.data as MeEnvelope | undefined)?.user
    : undefined;
  if (!me.ok || meUser?.role !== "super_admin") {
    return NextResponse.json(
      {
        success: false,
        error: { code: "FORBIDDEN", message: "Faqat platform egasi markazga kira oladi" },
      },
      { status: 403 },
    );
  }

  const center = await backendGet(token, `/centers/${encodeURIComponent(centerId)}`);
  if (!center.ok) {
    return NextResponse.json(center.json, { status: center.status });
  }

  await setActingCenterCookie(centerId, req);
  return NextResponse.json({ success: true, data: center.json.success ? center.json.data : null });
}

export async function DELETE(req: NextRequest) {
  await clearActingCenterCookie(req);
  return NextResponse.json({ success: true, data: { cleared: true } });
}
