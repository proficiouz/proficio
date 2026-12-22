"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  CenterAdminItem,
  CenterCreateResult,
  CenterSummary,
  CredentialsEntry,
  PlatformCenter,
} from "@/lib/types";

/** GET /centers — platform console list (paginated, search + status). Platform-mode only. */
export function useCenters(search = "", status?: string, page = 1, limit = 20, enabled = true) {
  return useQuery({
    queryKey: ["centers", search, status ?? "all", page, limit],
    queryFn: () =>
      api.getPaged<PlatformCenter[]>("/centers", {
        search: search || undefined,
        status,
        page,
        limit,
      }),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useCenter(id?: string) {
  return useQuery({
    queryKey: ["center", id],
    queryFn: () => api.get<PlatformCenter>(`/centers/${id}`),
    enabled: !!id,
  });
}

export function useSlugPreview(name: string) {
  return useQuery({
    queryKey: ["slug-preview", name],
    queryFn: () => api.get<{ slug: string; available: boolean }>("/centers/slug-preview", { name }),
    enabled: name.trim().length >= 2,
    retry: false,
  });
}

export function useCreateCenter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      name: string;
      slug?: string;
      adminName: string;
      adminEmail?: string;
    }) => api.post<CenterCreateResult>("/centers", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["centers"] }),
  });
}

export interface UpdateCenterInput {
  name?: string;
  phone?: string;
  address?: string;
  telegramUrl?: string;
  instagramUrl?: string;
  timezone?: string;
  locale?: string;
}

export function useUpdateCenter(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCenterInput) => api.patch<PlatformCenter>(`/centers/${id}`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["centers"] });
      qc.invalidateQueries({ queryKey: ["center", id] });
    },
  });
}

export function useSuspendCenter(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string) =>
      api.post<PlatformCenter>(`/centers/${id}/suspend`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["centers"] });
      qc.invalidateQueries({ queryKey: ["center", id] });
    },
  });
}

export function useResumeCenter(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PlatformCenter>(`/centers/${id}/resume`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["centers"] });
      qc.invalidateQueries({ queryKey: ["center", id] });
    },
  });
}

export function useCenterAdmins(centerId?: string) {
  return useQuery({
    queryKey: ["center-admins", centerId],
    queryFn: () => api.get<CenterAdminItem[]>(`/centers/${centerId}/admins`),
    enabled: !!centerId,
  });
}

export function useCreateCenterAdmin(centerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; email?: string }) =>
      api.post<{ user: CenterAdminItem; credentials: CredentialsEntry & { temporaryPassword: string } }>(
        `/centers/${centerId}/admins`,
        input,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["center-admins", centerId] }),
  });
}

export function useResetCenterAdminPassword(centerId: string) {
  return useMutation({
    mutationFn: (userId: string) =>
      api.post<{ credentials: { username: string; temporaryPassword: string } }>(
        `/centers/${centerId}/admins/${userId}/reset-password`,
      ),
  });
}

/** PATCH /centers/me — own center profile (center admin / acting super). */
export function useUpdateMyCenter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCenterInput) => api.patch<CenterSummary>("/centers/me", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-center"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

/** POST /centers/me/logo — multipart upload (field `file`, jpg/png/webp ≤5MB). */
export function useUploadCenterLogo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => api.post<CenterSummary>("/centers/me/logo", form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-center"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["acting-center"] });
    },
  });
}

/** POST /centers/me/complete-setup — onboarding wizard finish (§8.4). */
export function useCompleteSetup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CenterSummary>("/centers/me/complete-setup"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-center"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

/** Own center (badge/setup flows) — GET /centers/me in the caller's context. */
export function useMyCenter() {
  return useQuery({
    queryKey: ["my-center"],
    queryFn: () => api.get<CenterSummary>("/centers/me"),
    retry: false,
  });
}
