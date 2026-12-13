"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, KeyRound, LogIn, Plus } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/page-header";
import { CenterStatusBadge } from "@/components/platform/center-status-badge";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import {
  useCenter,
  useCenterAdmins,
  useCreateCenterAdmin,
  useResetCenterAdminPassword,
  useResumeCenter,
  useSuspendCenter,
  useUpdateCenter,
  type UpdateCenterInput,
} from "@/hooks/use-centers";
import { enterActingMode } from "@/lib/acting-mode";
import { ApiError } from "@/lib/api-client";
import type { CredentialsEntry, PlatformCenter } from "@/lib/types";

export function CenterDetailView({ centerId }: { centerId: string }) {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const locale = useLocale();
  const qc = useQueryClient();
  const centerQ = useCenter(centerId);
  const [opening, setOpening] = React.useState(false);

  async function openAsCenter(center: PlatformCenter) {
    setOpening(true);
    try {
      await enterActingMode(center.id);
      qc.clear();
      const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
      window.location.replace(`${prefix}/dashboard`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tc("unknownError"));
      setOpening(false);
    }
  }

  if (centerQ.isError) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState
          title={tc("error")}
          action={
            <Button variant="outline" size="sm" onClick={() => centerQ.refetch()}>
              {tc("retry")}
            </Button>
          }
        />
      </div>
    );
  }

  if (centerQ.isLoading || !centerQ.data) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  const center = centerQ.data;

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/platform/centers"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        {t("backToCenters")}
      </Link>

      <PageHeader
        title={center.name}
        description={center.slug}
        actions={
          <>
            <CenterStatusBadge status={center.status} />
            <Button size="sm" onClick={() => openAsCenter(center)} loading={opening}>
              <LogIn />
              {t("openAsCenter")}
            </Button>
          </>
        }
      />

      <LifecycleCard center={center} />
      <InfoFormCard key={center.updatedAt} center={center} />
      <AdminsCard center={center} />
    </div>
  );
}

function LifecycleCard({ center }: { center: PlatformCenter }) {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const suspend = useSuspendCenter(center.id);
  const resume = useResumeCenter(center.id);
  const [reason, setReason] = React.useState("");

  function handleSuspend() {
    if (!confirm(t("suspendConfirm"))) return;
    suspend.mutate(reason.trim() || undefined, {
      onSuccess: () => toast.success(t("suspendedDone")),
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  function handleResume() {
    resume.mutate(undefined, {
      onSuccess: () => toast.success(t("resumedDone")),
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  return (
    <Card className="mb-4 p-5">
      <h2 className="mb-3 text-base font-semibold text-fg">{t("lifecycleTitle")}</h2>
      {center.status === "suspended" ? (
        <div className="space-y-3">
          {center.suspendedReason && (
            <p className="text-sm text-fg-muted">
              {t("suspendReasonLabel")}: {center.suspendedReason}
            </p>
          )}
          <Button variant="outline" size="sm" onClick={handleResume} loading={resume.isPending}>
            {t("resume")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <Field label={t("suspendReasonOptional")} htmlFor="suspend-reason">
              <Input
                id="suspend-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("suspendReasonPlaceholder")}
              />
            </Field>
          </div>
          <Button variant="danger" size="sm" onClick={handleSuspend} loading={suspend.isPending}>
            {t("suspend")}
          </Button>
        </div>
      )}
    </Card>
  );
}

function InfoFormCard({ center }: { center: PlatformCenter }) {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const update = useUpdateCenter(center.id);

  const [name, setName] = React.useState(center.name);
  const [phone, setPhone] = React.useState(center.phone ?? "");
  const [address, setAddress] = React.useState(center.address ?? "");
  const [telegramUrl, setTelegramUrl] = React.useState(center.telegramUrl ?? "");
  const [instagramUrl, setInstagramUrl] = React.useState(center.instagramUrl ?? "");
  const [timezone, setTimezone] = React.useState(center.timezone ?? "Asia/Tashkent");
  const [localeField, setLocaleField] = React.useState(center.locale ?? "uz");

  function submit() {
    const input: UpdateCenterInput = {
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      telegramUrl: telegramUrl.trim(),
      instagramUrl: instagramUrl.trim(),
      timezone: timezone.trim(),
      locale: localeField.trim(),
    };
    update.mutate(input, {
      onSuccess: () => toast.success(t("saved")),
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  return (
    <Card className="mb-4 p-5">
      <h2 className="mb-3 text-base font-semibold text-fg">{t("editCenter")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("centerName")} htmlFor="center-edit-name">
          <Input id="center-edit-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("timezone")} htmlFor="center-timezone">
          <Input id="center-timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
        </Field>
        <Field label={t("phone")} htmlFor="center-phone">
          <Input id="center-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={t("locale")} htmlFor="center-locale">
          <Input id="center-locale" value={localeField} onChange={(e) => setLocaleField(e.target.value)} />
        </Field>
        <Field label={t("address")} htmlFor="center-address">
          <Input id="center-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label={t("telegramUrl")} htmlFor="center-telegram">
          <Input id="center-telegram" value={telegramUrl} onChange={(e) => setTelegramUrl(e.target.value)} />
        </Field>
        <Field label={t("instagramUrl")} htmlFor="center-instagram">
          <Input id="center-instagram" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} />
        </Field>
        <Field label={t("slug")} htmlFor="center-slug-ro">
          <Input id="center-slug-ro" value={center.slug} disabled className="font-mono" />
        </Field>
      </div>
      <div className="mt-4">
        <Button size="sm" onClick={submit} loading={update.isPending}>
          {t("saveChanges")}
        </Button>
      </div>
    </Card>
  );
}

function AdminsCard({ center }: { center: PlatformCenter }) {
  const t = useTranslations("platform");
  const tc = useTranslations("common");
  const adminsQ = useCenterAdmins(center.id);
  const createAdmin = useCreateCenterAdmin(center.id);
  const resetPassword = useResetCenterAdminPassword(center.id);

  const [credentials, setCredentials] = React.useState<CredentialsEntry[] | null>(null);
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");

  function handleCreate() {
    if (newName.trim().length < 2) return;
    createAdmin.mutate(
      { name: newName.trim(), email: newEmail.trim() || undefined },
      {
        onSuccess: (result) => {
          toast.success(t("adminCreated"));
          setNewName("");
          setNewEmail("");
          setCredentials([
            {
              name: result.user.name,
              role: "admin",
              username: result.credentials.username,
              temporaryPassword: result.credentials.temporaryPassword,
            },
          ]);
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  function handleReset(userId: string, userName: string) {
    if (!confirm(t("resetPasswordConfirm"))) return;
    resetPassword.mutate(userId, {
      onSuccess: (result) => {
        setCredentials([
          {
            name: userName,
            role: "admin",
            username: result.credentials.username,
            temporaryPassword: result.credentials.temporaryPassword,
          },
        ]);
      },
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  const admins = adminsQ.data ?? [];

  return (
    <Card className="p-5">
      <h2 className="mb-3 text-base font-semibold text-fg">{t("adminsTitle")}</h2>

      {adminsQ.isLoading ? (
        <Skeleton className="h-20" />
      ) : admins.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("noAdmins")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {admins.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">{a.name}</p>
                <p className="truncate font-mono text-xs text-fg-muted">
                  {a.username}
                  {a.email ? ` · ${a.email}` : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleReset(a.id, a.name)}
                loading={resetPassword.isPending}
              >
                <KeyRound />
                {t("resetPassword")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-border pt-4">
        <p className="mb-2 text-sm font-semibold text-fg">{t("addAdmin")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-44 flex-1">
            <Field label={t("adminName")} htmlFor="new-admin-name">
              <Input
                id="new-admin-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("adminNamePlaceholder")}
              />
            </Field>
          </div>
          <div className="min-w-44 flex-1">
            <Field label={t("adminEmailOptional")} htmlFor="new-admin-email">
              <Input
                id="new-admin-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="admin@example.com"
              />
            </Field>
          </div>
          <Button
            size="sm"
            onClick={handleCreate}
            loading={createAdmin.isPending}
            disabled={newName.trim().length < 2}
          >
            <Plus />
            {t("addAdmin")}
          </Button>
        </div>
      </div>

      <CredentialsSheet
        credentials={credentials}
        centerName={center.name}
        onClose={() => setCredentials(null)}
      />
    </Card>
  );
}
