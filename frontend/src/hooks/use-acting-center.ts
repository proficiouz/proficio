"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import { useMe } from "@/hooks/use-me";
import type { CenterSummary, Role } from "@/lib/types";

/**
 * Phase 4 (§8.2): the center a super_admin is currently ACTING on, if any.
 * Resolved through the backend (GET /centers/me runs in the acting context
 * the proxy derived from pf_ac) — never from client-readable state.
 * Platform super_admin without pf_ac gets 409 -> null (not acting).
 */
export function useActingCenter(isPlatform: boolean | undefined) {
  return useQuery({
    queryKey: ["acting-center"],
    enabled: Boolean(isPlatform),
    queryFn: async (): Promise<CenterSummary | null> => {
      try {
        return await api.get<CenterSummary>("/centers/me");
      } catch (err) {
        if (err instanceof ApiError && (err.status === 409 || err.status === 401)) {
          return null;
        }
        throw err;
      }
    },
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * Phase 4 (§8.3/§8.6): platform-idle detection + branding name.
 * `idle` = super_admin NOT acting on any center (tenant nav hidden,
 * dashboard shows the platform overview). `displayName`/`logoUrl`/`center`
 * = acting center, else own center, else null (platform branding applies).
 */
export function usePlatformBranding(role: Role | undefined) {
  const me = useMe();
  const acting = useActingCenter(role === "super_admin");
  // Acting center wins over the user's own center (platform support mode).
  const center: CenterSummary | null =
    acting.data ?? me.data?.user.center ?? null;
  const displayName = center?.name ?? null;
  const logoUrl = center?.logoUrl ?? null;
  const idle = Boolean(
    role === "super_admin" &&
      me.data?.user.role === "super_admin" &&
      !acting.data &&
      !acting.isLoading,
  );
  return { idle, displayName, logoUrl, center };
}
