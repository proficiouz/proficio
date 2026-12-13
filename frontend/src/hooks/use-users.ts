"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  BulkUserRow,
  BulkUsersResult,
  CreateUserInput,
  CreateUserResult,
  EmailCoverage,
  EmailStatusFilter,
  Role,
  UpdateUserInput,
  UserDetail,
  UserListItem,
} from "@/lib/types";

/** Qiymatni kechiktirib qaytaradi — qidiruvda har bosishda so'rov ketmasin */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** GET /users?role=&search=&emailStatus= */
export function useUsersList(
  role: Role | undefined,
  search = "",
  groupId?: string,
  emailStatus?: EmailStatusFilter,
) {
  return useQuery({
    queryKey: ["users", role ?? "all", search, groupId ?? null, emailStatus ?? null],
    queryFn: () =>
      api.get<UserListItem[]>("/users", {
        role,
        search: search || undefined,
        groupId,
        emailStatus,
        limit: 100,
      }),
    placeholderData: (prev) => prev,
  });
}

export function useStudents(search: string, emailStatus?: EmailStatusFilter) {
  return useUsersList("student", search, undefined, emailStatus);
}

/** O'qituvchilar ro'yxati (guruhga biriktirish uchun) */
export function useTeachers() {
  return useQuery({
    queryKey: ["users", "teacher", "", null],
    queryFn: () => api.get<UserListItem[]>("/users", { role: "teacher", limit: 100 }),
    staleTime: 60_000,
  });
}

/** GET /users/:id — bitta foydalanuvchi tafsiloti */
export function useUserDetail(id?: string) {
  return useQuery({
    queryKey: ["user", id],
    queryFn: () => api.get<UserDetail>(`/users/${id}`),
    enabled: !!id,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => api.post<CreateUserResult>("/users", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateUserInput) => api.patch<UserDetail>(`/users/${id}`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["user", id] });
    },
  });
}

export function useDeactivateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/users/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

/** PATCH /users/:id { isApproved: true } — tez tasdiqlash */
export function useApproveStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/users/${id}`, { isApproved: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

/** POST /users/bulk — dry-run validation or all-or-nothing commit (§7.5) */
export function useBulkCreateUsers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { rows: BulkUserRow[]; dryRun?: boolean; createMissingGroups?: boolean }) =>
      api.post<BulkUsersResult>("/users/bulk", input),
    onSuccess: (data) => {
      if (!data.dryRun) {
        qc.invalidateQueries({ queryKey: ["users"] });
        qc.invalidateQueries({ queryKey: ["groups"] });
      }
    },
  });
}

/** POST /users/:id/reset-password — staff temp-password reset (§7.5) */
export function useResetUserPassword() {
  return useMutation({
    mutationFn: (id: string) =>
      api.post<{ credentials: { username: string; temporaryPassword: string } }>(
        `/users/${id}/reset-password`,
      ),
  });
}

/** GET /users/email-coverage — faol foydalanuvchilarda email qamrovi */
export function useEmailCoverage() {
  return useQuery({
    queryKey: ["users", "email-coverage"],
    queryFn: () => api.get<EmailCoverage>("/users/email-coverage"),
    staleTime: 60_000,
  });
}

/** POST /users/:id/send-verification — admin tasdiqlash havolasini qayta yuboradi */
export function useSendUserVerification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<{ sent: boolean; email: string }>(`/users/${id}/send-verification`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["user"] });
    },
  });
}

/** POST /users/:id/verify-email — super_admin emailni qo'lda tasdiqlangan deb belgilaydi */
export function useManualVerifyUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<{ verified: true; email: string }>(`/users/${id}/verify-email`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["user"] });
    },
  });
}
