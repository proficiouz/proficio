"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authApi, ApiError } from "@/lib/api-client";
import { routing } from "@/i18n/routing";

function makeSchema(t: (k: string) => string) {
  return z.object({
    email: z
      .string()
      .min(1, t("emailRequired"))
      .email(t("emailInvalid"))
      .max(254, t("emailInvalid")),
    password: z.string().min(1, t("passwordRequired")),
  });
}

type Values = z.infer<ReturnType<typeof makeSchema>>;

export function LoginForm() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const locale = useLocale();
  const params = useSearchParams();
  const [showPass, setShowPass] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const schema = React.useMemo(() => makeSchema((k) => t(`errors.${k}`)), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    setServerError(null);
    try {
      const user = await authApi.login(
        values.email.trim().toLowerCase(),
        values.password,
      );
      toast.success(t("welcomeBack"));

      // Cookie'lar o'rnatildi — to'liq yangilanish bilan o'tamiz, shunda
      // middleware yangi rolni ko'radi va app qobig'i SSR'da to'g'ri render bo'ladi.
      const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
      let target = `${prefix}/dashboard`;
      const next = params.get("next");
      if (next) {
        const normalized = next.replace(/\\/g, "/");
        if (normalized.startsWith("/") && !normalized.startsWith("//")) {
          const resolved = new URL(normalized, window.location.origin);
          if (resolved.origin === window.location.origin) target = normalized;
        }
      }
      window.location.assign(target);
      void user;
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : tc("unknownError");
      setServerError(message);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && (
        <div
          role="alert"
          className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger"
        >
          {serverError}
        </div>
      )}

      <Field label={t("email")} error={errors.email?.message} htmlFor="email">
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={t("emailPlaceholder")}
          aria-invalid={!!errors.email}
          {...register("email")}
        />
      </Field>

      <Field
        label={t("password")}
        error={errors.password?.message}
        htmlFor="password"
      >
        <div className="relative">
          <Input
            id="password"
            type={showPass ? "text" : "password"}
            autoComplete="current-password"
            placeholder={t("passwordPlaceholder")}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
            className="pr-10"
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-fg-subtle hover:text-fg"
            aria-label={t(showPass ? "hidePassword" : "showPassword")}
            title={t(showPass ? "hidePassword" : "showPassword")}
          >
            {showPass ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>
      </Field>

      <div className="-mt-2 flex justify-end">
        <Link
          href="/forgot-password"
          className="text-xs font-medium text-brand hover:underline"
        >
          {t("forgotPassword")}
        </Link>
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting}
        className="w-full"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {t("loggingIn")}
          </>
        ) : (
          <>
            {t("loginButton")}
            <ArrowUpRight className="size-5" />
          </>
        )}
      </Button>

      <p className="text-center text-sm text-fg-muted">
        {t("noAccount")}{" "}
        <Link
          href="/register"
          className="font-medium text-brand hover:underline"
        >
          {t("registerButton")}
        </Link>
      </p>
    </form>
  );
}
