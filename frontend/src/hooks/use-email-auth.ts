"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

/** POST /auth/forgot-password — javob doim bir xil (akkaunt bor-yo'qligi oshkor bo'lmaydi) */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (identifier: string) =>
      api.post<{ sent: true }>("/auth/forgot-password", { identifier }),
  });
}

/** POST /auth/reset-password — token bilan yangi parol */
export function useResetPassword() {
  return useMutation({
    mutationFn: (input: { token: string; password: string }) =>
      api.post<{ reset: true }>("/auth/reset-password", input),
  });
}

/** POST /auth/email/verify — token bilan emailni tasdiqlash */
export function useVerifyEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      api.post<{ verified: true; email: string }>("/auth/email/verify", { token }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}
