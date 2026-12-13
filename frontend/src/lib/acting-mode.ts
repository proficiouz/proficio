/**
 * Phase 4 (§8.2): client helpers for platform acting mode.
 * Enter/exit go through the Next route handlers (backend-verified),
 * then the TanStack cache is cleared and a FULL navigation happens —
 * cached queries from the other mode must never leak across (§8.7).
 */
export async function enterActingMode(centerId: string): Promise<void> {
  const res = await fetch("/api/platform/act-as", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ centerId }),
  });
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message ?? "Markazga kirib bo'lmadi");
  }
}

export async function exitActingMode(): Promise<void> {
  await fetch("/api/platform/act-as", { method: "DELETE" }).catch(() => undefined);
}
