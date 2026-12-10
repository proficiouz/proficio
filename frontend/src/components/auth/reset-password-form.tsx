"use client";

import * as React from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useResetPassword } from "@/hooks/use-email-auth";
import { ApiError } from "@/lib/api-client";

function readHashToken(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.replace(/^#/, "");
  const value = new URLSearchParams(hash).get("token") ?? "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Hech qachon o'zgarmaydigan "store": faqat bir marta o'qiladigan brauzer qiymatlari uchun. */
const subscribeNoop = () => () => {};

export function ResetPasswordForm() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const reset = useResetPassword();
  // SSR paytida "" — mounted bo'lgach haqiqiy token ishlatiladi.
  const [token] = React.useState(readHashToken);
  const mounted = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(t("passwordShort"));
      return;
    }
    if (password !== confirm) {
      setError(t("passwordsMismatch"));
      return;
    }
    reset.mutate(
      { token, password },
      {
        onSuccess: () => setDone(true),
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : tc("unknownError")),
      },
    );
  }

  if (!mounted) return null;

  if (!token) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-danger">{t("missingToken")}</p>
        <p className="text-sm text-fg-muted">{t("verifyFailedBody")}</p>
        <Link href="/forgot-password">
          <Button className="w-full">{t("sendReset")}</Button>
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-bg text-success">
          <KeyRound className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("resetSuccess")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("resetSuccessBody")}</p>
        </div>
        <Link href="/login">
          <Button className="w-full">{t("goToLogin")}</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-fg-muted">{t("resetSubtitle")}</p>

      {error && (
        <div
          role="alert"
          className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger"
        >
          {error}
        </div>
      )}

      <Field
        label={t("newPassword")}
        hint={t("passwordShort")}
        htmlFor="reset-password"
      >
        <div className="relative">
          <Input
            id="reset-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={reset.isPending}
            className="pr-10"
            autoFocus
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

      <Field label={t("confirmPassword")} htmlFor="reset-confirm">
        <Input
          id="reset-confirm"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          disabled={reset.isPending}
        />
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={reset.isPending}>
        {t("resetButton")}
      </Button>

      <p className="text-center text-sm text-fg-muted">
        <Link href="/login" className="font-medium text-brand hover:underline">
          {t("backToLogin")}
        </Link>
      </p>
    </form>
  );
}
