"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import type { LoginEventItem, Me } from "@/lib/types";

/** Joriy foydalanuvchi profili — proxy orqali (token avtomatik yangilanadi) */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.get<Me>("/auth/me");
      } catch (err) {
        // 401 = not logged in, return null instead of throwing
        if (err instanceof ApiError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

/** PATCH /auth/me — o'z ismini tahrirlash (barcha rollar) */
export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string }) => api.patch<Me>("/auth/me", input),
    onSuccess: (me) => {
      qc.setQueryData(["me"], me);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export interface SetEmailResult {
  sent: boolean;
  email: string;
  alreadyVerified: boolean;
  pending: boolean;
}

/** PATCH /auth/me/email — email o'rnatish yoki almashtirish (joriy parol bilan) */
export function useSetEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      api.patch<SetEmailResult>("/auth/me/email", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}

/** POST /auth/email/resend — tasdiqlash havolasini qayta yuborish */
export function useResendVerification() {
  return useMutation({
    mutationFn: () => api.post<{ sent: boolean; email?: string }>("/auth/email/resend"),
  });
}

/** PATCH /auth/me/password — parolni almashtirish (barcha sessiyalar bekor qilinadi) */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api.patch<{ changed: boolean }>("/auth/me/password", input),
  });
}

/** PATCH /auth/me/notifications — xavfsizlik xatlari va yangiliklar obunasi */
export function useNotificationPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { securityAlerts?: boolean; newsOptIn?: boolean }) =>
      api.patch<{ emailSecurityAlerts: boolean; emailNewsOptIn: boolean }>(
        "/auth/me/notifications",
        input,
      ),
    onSuccess: (prefs) => {
      qc.setQueryData<Me | null>(["me"], (prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                emailSecurityAlerts: prefs.emailSecurityAlerts,
                emailNewsOptIn: prefs.emailNewsOptIn,
              },
            }
          : prev,
      );
      qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["login-events"] });
    },
  });
}

/** GET /auth/login-events — oxirgi kirishlar */
export function useLoginEvents() {
  return useQuery({
    queryKey: ["login-events"],
    queryFn: () => api.get<LoginEventItem[]>("/auth/login-events"),
  });
}

/** POST /auth/sessions/revoke-all — barcha refresh tokenlarni bekor qilish */
export function useRevokeAllSessions() {
  return useMutation({
    mutationFn: () => api.post<{ revoked: boolean }>("/auth/sessions/revoke-all"),
  });
}
