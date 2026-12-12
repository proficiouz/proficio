"use client";

import * as React from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useChangePassword } from "@/hooks/use-me";
import { ApiError } from "@/lib/api-client";

/**
 * Forced password change (Phase 3 §7.6): lands here after login with a
 * temporary password (403 PASSWORD_CHANGE_REQUIRED elsewhere). The backend
 * allows only me / me/password / logout in this state.
 */
export function ChangePasswordForm() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const router = useRouter();
  const qc = useQueryClient();
  const change = useChangePassword();
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  function onSubmit(e: React.FormEvent) {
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
        onSuccess: async () => {
          await qc.invalidateQueries({ queryKey: ["me"] });
          setDone(true);
        },
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : tc("unknownError")),
      },
    );
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-bg text-success">
          <KeyRound className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("passwordChanged")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("changePasswordDoneBody")}</p>
        </div>
        <Button className="w-full" onClick={() => router.push("/dashboard")}>
          {t("goToDashboard")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-fg-muted">{t("changePasswordSubtitle")}</p>

      {error && (
        <div
          role="alert"
          className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger"
        >
          {error}
        </div>
      )}

      <Field label={t("currentPassword")} htmlFor="cp-current">
        <Input
          id="cp-current"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          disabled={change.isPending}
          autoFocus
        />
      </Field>

      <Field label={t("newPassword")} hint={t("passwordShort")} htmlFor="cp-next">
        <div className="relative">
          <Input
            id="cp-next"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={change.isPending}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-fg-subtle hover:text-fg"
            aria-label={show ? t("hidePassword") : t("showPassword")}
            tabIndex={-1}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>

      <Field label={t("confirmPassword")} htmlFor="cp-confirm">
        <Input
          id="cp-confirm"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          disabled={change.isPending}
        />
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={change.isPending}>
        {t("changePasswordButton")}
      </Button>

      <p className="text-center text-sm text-fg-muted">
        <Link href="/login" className="font-medium text-brand hover:underline">
          {t("backToLogin")}
        </Link>
      </p>
    </form>
  );
}
