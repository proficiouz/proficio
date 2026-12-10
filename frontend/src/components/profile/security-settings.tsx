"use client";

import * as React from "react";
import {
  Check,
  History,
  KeyRound,
  Mail,
  ShieldCheck,
  Send,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/input";
import {
  useChangePassword,
  useLoginEvents,
  useMe,
  useNotificationPrefs,
  useResendVerification,
  useRevokeAllSessions,
  useSetEmail,
} from "@/hooks/use-me";
import { authApi, ApiError } from "@/lib/api-client";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SecuritySettings() {
  const t = useTranslations("email");
  const { data: me, isLoading } = useMe();

  if (isLoading || !me) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <EmailCard me={me} />
      <PasswordCard />
      <PreferencesCard me={me} />
      <LoginHistoryCard />
      <p className="px-1 text-xs text-fg-subtle">{t("securityHint")}</p>
    </div>
  );
}

function EmailCard({ me }: { me: Me }) {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const saveEmail = useSetEmail();
  const resend = useResendVerification();
  const [editing, setEditing] = React.useState(false);
  const [emailInput, setEmailInput] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  // Server qiymati — foydalanuvchi yozganda override qilinadi.
  const email = emailInput ?? me.user.pendingEmail ?? me.user.email ?? "";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError(t("invalidEmail"));
      return;
    }
    if (!password) {
      setError(t("passwordRequired"));
      return;
    }
    saveEmail.mutate(
      { email: normalized, password },
      {
        onSuccess: (result) => {
          setPassword("");
          setEditing(false);
          setEmailInput(null);
          toast.success(result.alreadyVerified ? t("alreadyVerified") : t("emailSent"));
        },
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : tc("unknownError")),
      },
    );
  }

  function onResend() {
    resend.mutate(undefined, {
      onSuccess: () => toast.success(t("resent")),
      onError: (err) =>
        toast.error(err instanceof ApiError ? err.message : tc("unknownError")),
    });
  }

  const unverified = Boolean(me.user.email && !me.user.emailVerified);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Mail className="size-4 text-brand" />
          {t("emailCard")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {me.user.email ? (
              <p className="truncate text-sm font-medium text-fg">{me.user.email}</p>
            ) : (
              <p className="text-sm text-fg-muted">{t("noEmail")}</p>
            )}
            {me.user.pendingEmail && (
              <p className="mt-1 truncate text-xs text-warning">
                {t("pendingEmail")}: {me.user.pendingEmail}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {me.user.emailVerified ? (
              <Badge variant="success">
                <Check /> {t("verifiedBadge")}
              </Badge>
            ) : me.user.pendingEmail ? (
              <Badge variant="warning">{t("pendingBadge")}</Badge>
            ) : me.user.email ? (
              <Badge variant="warning">{t("unverifiedBadge")}</Badge>
            ) : (
              <Badge variant="danger">{t("emailMissing")}</Badge>
            )}
          </div>
        </div>

        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              {me.user.email ? t("changeEmail") : t("setEmail")}
            </Button>
            {unverified && (
              <Button
                size="sm"
                variant="ghost"
                loading={resend.isPending}
                onClick={onResend}
              >
                <Send />
                {t("resend")}
              </Button>
            )}
          </div>
        )}

        {editing && (
          <form onSubmit={submit} className="space-y-3" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger"
              >
                {error}
              </div>
            )}
            <Field
              label={t("emailLabel")}
              hint={t("emailRequiredHint")}
              htmlFor="profile-email"
            >
              <Input
                id="profile-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmailInput(e.target.value)}
                disabled={saveEmail.isPending}
              />
            </Field>
            <Field
              label={t("passwordLabel")}
              hint={t("passwordPromptHint")}
              htmlFor="profile-email-password"
            >
              <Input
                id="profile-email-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={saveEmail.isPending}
              />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={saveEmail.isPending}>
                {tc("save")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditing(false);
                  setPassword("");
                  setError(null);
                  setEmailInput(null);
                }}
                disabled={saveEmail.isPending}
              >
                {tc("cancel")}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function PasswordCard() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const change = useChangePassword();
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < 8) {
      setError(t("passwordShort"));
      return;
    }
    if (next !== confirm) {
      setError(t("passwordsMismatch"));
      return;
    }
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent("");
          setNext("");
          setConfirm("");
          toast.success(t("passwordChanged"));
        },
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : tc("unknownError")),
      },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <KeyRound className="size-4 text-brand" />
          {t("passwordCard")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-3" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger"
            >
              {error}
            </div>
          )}
          <Field label={t("currentPassword")} htmlFor="current-password">
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              disabled={change.isPending}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={t("newPasswordLabel")}
              hint={t("passwordShort")}
              htmlFor="new-password"
            >
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                disabled={change.isPending}
              />
            </Field>
            <Field label={t("confirmPassword")} htmlFor="confirm-password">
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                disabled={change.isPending}
              />
            </Field>
          </div>
          <Button type="submit" size="sm" loading={change.isPending}>
            {t("changePasswordButton")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PreferencesCard({ me }: { me: Me }) {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const prefs = useNotificationPrefs();
  const canNews = Boolean(me.user.email && me.user.emailVerified);

  function toggle(input: { securityAlerts?: boolean; newsOptIn?: boolean }) {
    prefs.mutate(input, {
      onSuccess: () => toast.success(t("prefsSaved")),
      onError: (err) =>
        toast.error(err instanceof ApiError ? err.message : tc("unknownError")),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4 text-brand" />
          {t("prefsTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <PreferenceToggle
          active={me.user.emailSecurityAlerts}
          disabled={prefs.isPending}
          title={t("securityAlerts")}
          hint={t("securityAlertsHint")}
          onClick={() => toggle({ securityAlerts: !me.user.emailSecurityAlerts })}
        />
        <PreferenceToggle
          active={me.user.emailNewsOptIn}
          disabled={prefs.isPending || !canNews}
          title={t("newsOptIn")}
          hint={canNews ? t("newsOptInHint") : t("newsNeedsVerified")}
          onClick={() => toggle({ newsOptIn: !me.user.emailNewsOptIn })}
        />
      </CardContent>
    </Card>
  );
}

function PreferenceToggle({
  active,
  disabled,
  title,
  hint,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{title}</p>
        <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={active}
        aria-label={title}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors",
          active ? "border-success bg-success" : "border-border bg-bg-subtle",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span
          className={cn(
            "absolute top-1 left-1 size-4 rounded-full bg-surface shadow transition-transform",
            active && "translate-x-5",
          )}
        />
      </button>
    </div>
  );
}

function LoginHistoryCard() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const format = useFormatter();
  const events = useLoginEvents();
  const revoke = useRevokeAllSessions();

  function onRevoke() {
    if (!confirm(t("revokeConfirm"))) return;
    revoke.mutate(undefined, {
      onSuccess: async () => {
        toast.success(t("revoked"));
        await authApi.logout();
        window.location.assign("/login");
      },
      onError: (err) =>
        toast.error(err instanceof ApiError ? err.message : tc("unknownError")),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <History className="size-4 text-brand" />
          {t("loginHistory")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-fg-muted">{t("loginHistoryHint")}</p>
        {events.isLoading ? (
          <Skeleton className="h-16" />
        ) : !events.data || events.data.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("noLogins")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {events.data.slice(0, 5).map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{event.device}</p>
                  <p className="text-xs text-fg-muted">
                    {event.ip}
                    {event.country ? ` · ${event.country}` : ""}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-fg-subtle">
                  {format.dateTime(new Date(event.createdAt), {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="outline"
          size="sm"
          className="text-danger"
          loading={revoke.isPending}
          onClick={onRevoke}
        >
          {t("revokeAll")}
        </Button>
      </CardContent>
    </Card>
  );
}
