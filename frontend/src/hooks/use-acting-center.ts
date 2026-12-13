"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import type { CenterSummary } from "@/lib/types";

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
