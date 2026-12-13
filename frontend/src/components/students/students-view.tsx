"use client";

import * as React from "react";
import { Ban, BookOpen, Check, ChevronRight, KeyRound, MailCheck, MailWarning, Plus, Search, Star, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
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
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { PageHeader } from "@/components/app/page-header";
import { ExportButton } from "@/components/app/export-button";
import { UserFormDialog } from "@/components/users/user-form-dialog";
import { BulkImportLauncher } from "@/components/users/bulk-import-dialog";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import { EmailCoverageCard } from "@/components/users/email-coverage-card";
import { useStudents, useApproveStudent, useDeactivateUser, useDebouncedValue, useResetUserPassword } from "@/hooks/use-users";
import { useGroups } from "@/hooks/use-groups";
import { useMe } from "@/hooks/use-me";
import { ApiError } from "@/lib/api-client";
import type { CredentialsEntry, EmailStatusFilter } from "@/lib/types";

export function StudentsView() {
  const t = useTranslations("common");
  const ts = useTranslations("student");
  const tst = useTranslations("staff");
  const tp = useTranslations("platform");
  const { data: me } = useMe();
  const isSuper = me?.user.role === "super_admin";
  const [search, setSearch] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [emailStatus, setEmailStatus] = React.useState<EmailStatusFilter | "all">("all");
  const debounced = useDebouncedValue(search);
  const { data, isLoading, isError, refetch } = useStudents(
    debounced,
    emailStatus === "all" ? undefined : emailStatus,
  );
  const groupsQ = useGroups();
  const approve = useApproveStudent();
  const deactivate = useDeactivateUser();
  const resetPassword = useResetUserPassword();
  const [credentials, setCredentials] = React.useState<CredentialsEntry[] | null>(null);

  const students = data ?? [];

  function onApprove(id: string) {
    approve.mutate(id, {
      onSuccess: () => toast.success(ts("approved")),
      onError: () => toast.error(t("unknownError")),
    });
  }

  function onResetPassword(id: string, name: string) {
    if (!confirm(tp("resetPasswordConfirm"))) return;
    resetPassword.mutate(id, {
      onSuccess: (data) =>
        setCredentials([
          {
            name,
            role: "student",
            username: data.credentials.username,
            temporaryPassword: data.credentials.temporaryPassword,
          },
        ]),
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : t("unknownError")),
    });
  }

  function onDeactivate(id: string) {
    if (!confirm(tst("deactivateConfirm"))) return;
    deactivate.mutate(id, {
      onSuccess: () => toast.success(tst("deactivated")),
      onError: () => toast.error(t("unknownError")),
    });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("students")}
        actions={
          <>
            <BulkImportLauncher />
            <ExportButton path="/stats/export/students" />
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus />
              {t("add")}
            </Button>
          </>
        }
      />

      <EmailCoverageCard />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("search")}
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
            <SelectItem value="all">{tst("coverage.allEmails")}</SelectItem>
            <SelectItem value="verified">{tst("coverage.verifiedOnly")}</SelectItem>
            <SelectItem value="unverified">{tst("coverage.unverifiedOnly")}</SelectItem>
            <SelectItem value="missing">{tst("coverage.missingOnly")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isError ? (
        <ErrorState
          title={t("error")}
          action={
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              {t("retry")}
            </Button>
          }
        />
      ) : isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : students.length === 0 ? (
        <EmptyState icon={Users} title={t("empty")} />
      ) : (
        <div className="space-y-2">
          {students.map((s) => (
            <Card key={s.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
              <Link
                href={`/students/${s.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80"
              >
                <Avatar name={s.name} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-fg">{s.name}</p>
                  <p className="truncate text-sm text-fg-muted">{s.email}</p>
                  <p className="flex items-center gap-1 text-xs text-fg-subtle">
                    {s.emailVerified && (
                      <MailCheck className="size-3 shrink-0 text-success" aria-label={tst("emailVerified")} />
                    )}
                    {s.email && !s.emailVerified && (
                      <MailWarning className="size-3 shrink-0 text-warning" aria-label={tst("emailUnverified")} />
                    )}
                    <span className="truncate">{s.email ?? tst("emailMissing")}</span>
                  </p>
                </div>
              </Link>
              <div className="flex flex-wrap items-center justify-end gap-2 sm:shrink-0 sm:gap-3">
                {s.student?.groupName && (
                  <span className="hidden items-center gap-1 text-xs text-fg-muted sm:flex">
                    <BookOpen className="size-3.5" />
                    {s.student.groupName}
                  </span>
                )}
                <span className="flex items-center gap-1 text-sm font-semibold text-fg tabular-nums">
                  <Star className="size-3.5 text-brand" />
                  {s.student?.currentPoints ?? 0}
                </span>
                {s.student?.isApproved ? (
                  <Badge variant="success">
                    <Check /> <span className="hidden sm:inline">{ts("approved")}</span>
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="subtle"
                    className="h-7"
                    loading={approve.isPending && approve.variables === s.id}
                    onClick={() => onApprove(s.id)}
                  >
                    {t("confirm")}
                  </Button>
                )}
                {!s.isActive && <Badge variant="danger">{tst("inactive")}</Badge>}
                {s.isActive && s.id !== me?.user.id && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tp("resetPassword")}
                    title={tp("resetPassword")}
                    loading={resetPassword.isPending && resetPassword.variables === s.id}
                    onClick={() => onResetPassword(s.id, s.name)}
                    className="shrink-0"
                  >
                    <KeyRound />
                  </Button>
                )}
                {(isSuper || me?.user.role === "admin") && s.isActive && s.id !== me?.user.id && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tst("deactivate")}
                    onClick={() => onDeactivate(s.id)}
                    className="shrink-0"
                  >
                    <Ban className="text-danger" />
                  </Button>
                )}
                <Link href={`/students/${s.id}`} aria-label={s.name}>
                  <ChevronRight className="size-4 text-fg-subtle" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      <UserFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        roleOptions={["student"]}
        groups={groupsQ.data ?? []}
      />
      <CredentialsSheet credentials={credentials} onClose={() => setCredentials(null)} />
    </div>
  );
}
