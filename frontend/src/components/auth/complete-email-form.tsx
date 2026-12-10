"use client";

import * as React from "react";
import { MailCheck, MailWarning, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/input";
import { useMe, useResendVerification, useSetEmail } from "@/hooks/use-me";
import { authApi, ApiError } from "@/lib/api-client";

export function CompleteEmailForm() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const { data: me, isLoading } = useMe();
  const saveEmail = useSetEmail();
  const resend = useResendVerification();

  const [emailInput, setEmailInput] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState("");
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const currentEmail = me?.user.email ?? null;
  const pendingEmail = me?.user.pendingEmail ?? null;
  // Serverdan kelgan qiymat — foydalanuvchi yozganda override qilinadi.
  const email = emailInput ?? pendingEmail ?? currentEmail ?? "";

  async function onLogout() {
    await authApi.logout();
    window.location.assign("/login");
  }

  function onSubmit(e: React.FormEvent) {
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
          setEmailInput(null);
          if (result.alreadyVerified) {
            toast.success(t("alreadyVerified"));
            setSentTo(null);
            return;
          }
          setSentTo(result.email);
          setPassword("");
          toast.success(t("emailSent"));
        },
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : tc("unknownError")),
      },
    );
  }

  function onResend() {
    setError(null);
    resend.mutate(undefined, {
      onSuccess: (result) => {
        setSentTo(result.email ?? pendingEmail ?? currentEmail);
        toast.success(t("resent"));
      },
      onError: (err) =>
        setError(err instanceof ApiError ? err.message : tc("unknownError")),
    });
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
      </div>
    );
  }

  if (!me) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-fg-muted">{t("sessionExpired")}</p>
        <Link href="/login">
          <Button className="w-full">{t("goToLogin")}</Button>
        </Link>
      </div>
    );
  }

  const verified = me.user.emailVerified;

  return (
    <div className="space-y-4">
      <div className="rounded-[10px] border border-border bg-bg-subtle px-3 py-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-fg-muted">{t("currentEmail")}</span>
          {currentEmail ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium text-fg">{currentEmail}</span>
              <Badge variant={verified ? "success" : "warning"}>
                {verified ? t("verifiedBadge") : t("unverifiedBadge")}
              </Badge>
            </span>
          ) : (
            <Badge variant="danger">{t("emailMissing")}</Badge>
          )}
        </div>
        {pendingEmail && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
            <span className="text-fg-muted">{t("pendingEmail")}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium text-fg">{pendingEmail}</span>
              <Badge variant="warning">{t("pendingBadge")}</Badge>
            </span>
          </div>
        )}
      </div>

      {verified && !pendingEmail && !sentTo ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-bg text-success">
            <MailCheck className="size-6" />
          </div>
          <div>
            <p className="font-medium text-fg">{t("alreadyVerified")}</p>
            <p className="mt-1 text-sm text-fg-muted">{t("verifySuccessBody")}</p>
          </div>
          <Link href="/dashboard">
            <Button className="w-full">{t("goToApp")}</Button>
          </Link>
          <Button variant="ghost" className="w-full" onClick={onLogout}>
            {t("logout")}
          </Button>
        </div>
      ) : sentTo ? (
        <div className="space-y-4">
          <div className="rounded-[10px] border border-info-border bg-info-bg px-3 py-3 text-sm text-info">
            <div className="flex items-start gap-2">
              <Send className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-medium">{t("sentTo", { email: sentTo })}</p>
                <p className="mt-1 text-info">{t("checkInbox")}</p>
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            className="w-full"
            loading={resend.isPending}
            onClick={onResend}
          >
            {t("resend")}
          </Button>
          <Button variant="ghost" className="w-full" onClick={onLogout}>
            {t("logout")}
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="flex items-start gap-2 rounded-[10px] border border-warning-border bg-warning-bg px-3 py-2.5 text-sm text-warning">
            <MailWarning className="mt-0.5 size-4 shrink-0" />
            <p>{t("completeSubtitle")}</p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger"
            >
              {error}
            </div>
          )}

          <Field
            label={t("emailLabel")}
            hint={t("emailRequiredHint")}
            htmlFor="complete-email"
          >
            <Input
              id="complete-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
              value={email}
              onChange={(e) => setEmailInput(e.target.value)}
              disabled={saveEmail.isPending}
            />
          </Field>

          <Field
            label={t("passwordLabel")}
            hint={t("passwordPromptHint")}
            htmlFor="complete-password"
          >
            <Input
              id="complete-password"
              type="password"
              autoComplete="current-password"
              placeholder={t("passwordPlaceholder")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={saveEmail.isPending}
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={saveEmail.isPending}>
            {t("saveEmail")}
          </Button>

          {(currentEmail || pendingEmail) && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              loading={resend.isPending}
              onClick={onResend}
            >
              {t("resend")}
            </Button>
          )}

          <Button type="button" variant="ghost" className="w-full" onClick={onLogout}>
            {t("logout")}
          </Button>
        </form>
      )}
    </div>
  );
}
