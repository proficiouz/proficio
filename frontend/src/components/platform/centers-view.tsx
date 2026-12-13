"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, LogIn, Plus, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/page-header";
import { CenterStatusBadge } from "@/components/platform/center-status-badge";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import { useCreateCenter, useCenters, useSlugPreview } from "@/hooks/use-centers";
import { useDebouncedValue } from "@/hooks/use-users";
import { enterActingMode } from "@/lib/acting-mode";
import { ApiError } from "@/lib/api-client";
import type { CenterCreateResult, CredentialsEntry, PlatformCenter } from "@/lib/types";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | "active" | "suspended";

export function CentersView() {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const locale = useLocale();
  const qc = useQueryClient();

  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState<StatusFilter>("all");
  const [page, setPage] = React.useState(1);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [credentials, setCredentials] = React.useState<CredentialsEntry[] | null>(null);
  const [credentialsCenter, setCredentialsCenter] = React.useState<string | undefined>(undefined);
  const [openingId, setOpeningId] = React.useState<string | null>(null);

  const centersQ = useCenters(
    debouncedSearch,
    status === "all" ? undefined : status,
    page,
  );
  const rows = centersQ.data?.data ?? [];
  const meta = centersQ.data?.meta;
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  async function openAsCenter(center: PlatformCenter) {
    setOpeningId(center.id);
    try {
      await enterActingMode(center.id);
      qc.clear();
      const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
      window.location.replace(`${prefix}/dashboard`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tc("unknownError"));
      setOpeningId(null);
    }
  }

  function handleCreated(result: CenterCreateResult, adminName: string) {
    setCreateOpen(false);
    setCredentialsCenter(result.center.name);
    setCredentials([
      {
        name: adminName,
        role: "admin",
        username: result.admin.credentials.username,
        temporaryPassword: result.admin.credentials.temporaryPassword,
      },
    ]);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("centersTitle")}
        description={t("centersSubtitle")}
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus />
            {t("createCenter")}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("searchPlaceholder")}
            className="pl-9"
            aria-label={t("searchPlaceholder")}
          />
        </div>
        {(["all", "active", "suspended"] as StatusFilter[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium",
              status === s
                ? "border-fg bg-highlight text-fg"
                : "border-border text-fg-muted hover:bg-surface",
            )}
          >
            {s === "all" ? t("statusAll") : s === "active" ? t("statusActive") : t("statusSuspended")}
          </button>
        ))}
      </div>

      {centersQ.isError ? (
        <ErrorState
          title={tc("error")}
          action={
            <Button variant="outline" size="sm" onClick={() => centersQ.refetch()}>
              {tc("retry")}
            </Button>
          }
        />
      ) : centersQ.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t("noCenters")}
          description={t("noCentersHint")}
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus />
              {t("createCenter")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((c) => (
              <Card key={c.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-fg">{c.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-fg-muted">{c.slug}</p>
                  </div>
                  <CenterStatusBadge status={c.status} />
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
                  <span>{t("countsAdmins", { count: c.counts?.admin ?? 0 })}</span>
                  <span>{t("countsTeachers", { count: c.counts?.teacher ?? 0 })}</span>
                  <span>{t("countsStudents", { count: c.counts?.student ?? 0 })}</span>
                </div>
                {!c.setupCompletedAt && (
                  <p className="mt-2 text-xs font-medium text-warning">{t("setupPending")}</p>
                )}

                <div className="mt-4 flex gap-2 border-t border-border pt-3">
                  <Button asChild variant="outline" size="sm" className="flex-1">
                    <Link href={`/platform/centers/${c.id}`}>{t("details")}</Link>
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={openingId === c.id}
                    onClick={() => openAsCenter(c)}
                  >
                    <LogIn />
                    {t("openAsCenter")}
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          {pages > 1 && (
            <div className="mt-5 flex items-center justify-center gap-3 text-sm text-fg-muted">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t("prevPage")}
              </Button>
              <span>
                {t("pageInfo", { page, pages })}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              >
                {t("nextPage")}
              </Button>
            </div>
          )}
        </>
      )}

      <CreateCenterDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />
      <CredentialsSheet
        credentials={credentials}
        centerName={credentialsCenter}
        onClose={() => setCredentials(null)}
      />
    </div>
  );
}

function CreateCenterDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (result: CenterCreateResult, adminName: string) => void;
}) {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const create = useCreateCenter();

  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [adminName, setAdminName] = React.useState("");
  const [adminEmail, setAdminEmail] = React.useState("");

  const previewQ = useSlugPreview(name.trim());
  const preview = previewQ.data;

  function submit() {
    if (name.trim().length < 2 || adminName.trim().length < 2) return;
    create.mutate(
      {
        name: name.trim(),
        slug: slug.trim() || undefined,
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim() || undefined,
      },
      {
        onSuccess: (result) => {
          toast.success(t("centerCreated"));
          onCreated(result, adminName.trim());
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("createCenter")}</DialogTitle>
        </DialogHeader>
        {open && (
          <>
            <DialogBody className="space-y-4">
              <Field label={t("centerName")} htmlFor="center-name">
                <Input
                  id="center-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("centerNamePlaceholder")}
                  autoFocus
                />
              </Field>
              <Field label={t("slugOptional")} htmlFor="center-slug" hint={t("slugHint")}>
                <Input
                  id="center-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  placeholder={t("slugPlaceholder")}
                  className="font-mono"
                />
              </Field>
              {!slug.trim() && preview && (
                <p className={cn("text-xs", preview.available ? "text-fg-muted" : "text-danger")}>
                  {preview.available
                    ? t("slugFree", { slug: preview.slug })
                    : t("slugBusy", { slug: preview.slug })}
                </p>
              )}
              <Field label={t("adminName")} htmlFor="center-admin-name">
                <Input
                  id="center-admin-name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder={t("adminNamePlaceholder")}
                />
              </Field>
              <Field label={t("adminEmailOptional")} htmlFor="center-admin-email">
                <Input
                  id="center-admin-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@example.com"
                />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={onClose} disabled={create.isPending}>
                {tc("cancel")}
              </Button>
              <Button
                size="sm"
                onClick={submit}
                loading={create.isPending}
                disabled={name.trim().length < 2 || adminName.trim().length < 2}
              >
                {t("createCenter")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
