"use client";

import * as React from "react";
import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useForgotPassword } from "@/hooks/use-email-auth";
import { ApiError } from "@/lib/api-client";

export function ForgotPasswordForm() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const forgot = useForgotPassword();
  const [identifier, setIdentifier] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = identifier.trim();
    if (value.length < 3) {
      setError(t("invalidEmail"));
      return;
    }
    forgot.mutate(value, {
      onSuccess: () => {
        setSent(true);
        toast.success(t("forgotSent"));
      },
      onError: (err) =>
        setError(err instanceof ApiError ? err.message : tc("unknownError")),
    });
  }

  if (sent) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-bg text-success">
          <MailCheck className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("forgotSent")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("checkInbox")}</p>
        </div>
        <Link href="/login">
          <Button className="w-full">{t("backToLogin")}</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-fg-muted">{t("forgotSubtitle")}</p>

      {error && (
        <div
          role="alert"
          className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger"
        >
          {error}
        </div>
      )}

      <Field label={t("identifier")} htmlFor="forgot-email">
        <Input
          id="forgot-email"
          type="text"
          autoComplete="username"
          placeholder={t("identifierPlaceholder")}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          disabled={forgot.isPending}
          autoFocus
        />
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={forgot.isPending}>
        {t("sendReset")}
      </Button>

      <p className="text-center text-sm text-fg-muted">
        <Link href="/login" className="font-medium text-brand hover:underline">
          {t("backToLogin")}
        </Link>
      </p>
    </form>
  );
}
