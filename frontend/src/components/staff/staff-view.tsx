"use client";

import * as React from "react";
import { Ban, KeyRound, MailCheck, MailWarning, Pencil, Plus, Search, UserCog, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { PageHeader } from "@/components/app/page-header";
import { EmailCoverageCard } from "@/components/users/email-coverage-card";
import { BulkImportLauncher } from "@/components/users/bulk-import-dialog";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import { UserFormDialog } from "@/components/users/user-form-dialog";
import {
  useUsersList,
  useDeactivateUser,
  useDebouncedValue,
  useResetUserPassword,
} from "@/hooks/use-users";
import { useMe } from "@/hooks/use-me";
import { ApiError } from "@/lib/api-client";
import type { CredentialsEntry, EmailStatusFilter, Role, UserListItem } from "@/lib/types";

type StaffRole = "teacher" | "admin" | "parent";

export function StaffView() {
  const t = useTranslations("staff");
  const tc = useTranslations("common");
  const tp = useTranslations("platform");
  const { data: me } = useMe();
  const isSuper = me?.user.role === "super_admin";

  const [tab, setTab] = React.useState<StaffRole>("teacher");
  const [search, setSearch] = React.useState("");
  const [emailStatus, setEmailStatus] = React.useState<EmailStatusFilter | "all">("all");
  const debounced = useDebouncedValue(search);
  const listQ = useUsersList(
    tab as Role,
    debounced,
    undefined,
    emailStatus === "all" ? undefined : emailStatus,
  );
  const deactivate = useDeactivateUser();
  const resetPassword = useResetUserPassword();
  const [credentials, setCredentials] = React.useState<CredentialsEntry[] | null>(null);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editUser, setEditUser] = React.useState<UserListItem | null>(null);

  const users = listQ.data ?? [];
  // Phase 3: center admins may also create other admins (A2, audited);
  // teachers create students/parents from group views (Phase 4 entry points).
  const roleOptions: ("teacher" | "admin" | "parent")[] = ["teacher", "admin", "parent"];

  function onResetPassword(u: UserListItem) {
    if (!confirm(tp("resetPasswordConfirm"))) return;
    resetPassword.mutate(u.id, {
      onSuccess: (data) =>
        setCredentials([
          {
            name: u.name,
            role: u.role,
            username: data.credentials.username,
            temporaryPassword: data.credentials.temporaryPassword,
          },
        ]),
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  function onDeactivate(u: UserListItem) {
    if (!confirm(t("deactivateConfirm"))) return;
    deactivate.mutate(u.id, {
      onSuccess: () => toast.success(t("deactivated")),
      onError: () => toast.error(tc("unknownError")),
    });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("title")}
        actions={
          <>
            <BulkImportLauncher />
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus />
              {t("create")}
            </Button>
          </>
        }
      />

      <EmailCoverageCard />

      <Tabs value={tab} onValueChange={(v) => setTab(v as StaffRole)} className="mb-4">
        <TabsList>
          <TabsTrigger value="teacher">{t("tabs.teacher")}</TabsTrigger>
          <TabsTrigger value="admin">{t("tabs.admin")}</TabsTrigger>
          <TabsTrigger value="parent">{t("tabs.parent")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tc("search")}
            className="pl-9"
          />
        </div>
        <Select
          value={emailStatus}
          onValueChange={(v) => setEmailStatus(v as EmailStatusFilter | "all")}
        >
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("coverage.allEmails")}</SelectItem>
            <SelectItem value="verified">{t("coverage.verifiedOnly")}</SelectItem>
            <SelectItem value="unverified">{t("coverage.unverifiedOnly")}</SelectItem>
            <SelectItem value="missing">{t("coverage.missingOnly")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {listQ.isError ? (
        <ErrorState
          title={tc("error")}
          action={
            <Button variant="outline" size="sm" onClick={() => listQ.refetch()}>
              {tc("retry")}
            </Button>
          }
        />
      ) : listQ.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <EmptyState icon={tab === "parent" ? Users : UserCog} title={t("empty")} />
      ) : (
        <div className="space-y-2">
          {users.map((u) => (
            <Card key={u.id} className="flex items-center gap-3 p-3">
              <Avatar name={u.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-fg">{u.name}</p>
                <p className="truncate text-sm text-fg-muted">{u.email}</p>
                <p className="flex items-center gap-1 text-xs text-fg-subtle">
                  {u.emailVerified && (
                    <MailCheck className="size-3 shrink-0 text-success" aria-label={t("emailVerified")} />
                  )}
                  {u.email && !u.emailVerified && (
                    <MailWarning className="size-3 shrink-0 text-warning" aria-label={t("emailUnverified")} />
                  )}
                  <span className="truncate">{u.email ?? t("emailMissing")}</span>
                </p>
              </div>
              {!u.isActive && <Badge variant="danger">{t("inactive")}</Badge>}
              {u.isActive && u.id !== me?.user.id && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={tp("resetPassword")}
                  title={tp("resetPassword")}
                  loading={resetPassword.isPending && resetPassword.variables === u.id}
                  onClick={() => onResetPassword(u)}
                >
                  <KeyRound />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={tc("edit")}
                onClick={() => setEditUser(u)}
              >
                <Pencil />
              </Button>
              {(isSuper || me?.user.role === "admin") && u.isActive && u.id !== me?.user.id && u.role !== "super_admin" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("deactivate")}
                  onClick={() => onDeactivate(u)}
                >
                  <Ban className="text-danger" />
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}

      <UserFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        roleOptions={roleOptions}
      />
      <UserFormDialog
        open={!!editUser}
        onClose={() => setEditUser(null)}
        editUser={editUser}
        roleOptions={roleOptions}
      />
      <CredentialsSheet credentials={credentials} onClose={() => setCredentials(null)} />
    </div>
  );
}
