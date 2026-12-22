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
import { loginDestination, safeLoginNext } from "@/lib/login-redirect";

function makeSchema(t: (k: string) => string) {
  return z.object({
    // Phase 3: username or email — no email-format gate on the identifier.
    identifier: z.string().trim().min(3, t("identifierRequired")).max(254, t("identifierRequired")),
    password: z.string().min(1, t("passwordRequired")),
  });
}

type Values = z.infer<ReturnType<typeof makeSchema>>;

const GOOGLE_ERRORS = {
  failed: "googleFailed",
  cancelled: "googleCancelled",
  unavailable: "googleUnavailable",
  account: "googleAccountUnavailable",
  unsupported: "googleEmailUnsupported",
  blocked: "googleAccountBlocked",
  suspended: "googleCenterSuspended",
} as const;

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const locale = useLocale();
  const params = useSearchParams();
  const [showPass, setShowPass] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(() => {
    const error = params.get("googleError");
    return error && Object.hasOwn(GOOGLE_ERRORS, error)
      ? t(GOOGLE_ERRORS[error as keyof typeof GOOGLE_ERRORS])
      : null;
  });
  const [agreed, setAgreed] = React.useState(false);
  const [googleSubmitting, setGoogleSubmitting] = React.useState(false);

  const schema = React.useMemo(() => makeSchema((k) => t(`errors.${k}`)), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    // Legal consent gate (best practice: explicit unticked checkbox).
    // The submit button is also disabled until agreed; this guards Enter-key submits.
    if (!agreed) {
      setServerError(t("agreeRequired"));
      return;
    }
    setServerError(null);
    try {
      const user = await authApi.login(values.identifier.trim(), values.password);
      toast.success(t("welcomeBack"));

      // Cookie'lar o'rnatildi — to'liq yangilanish bilan o'tamiz, shunda
      // middleware yangi rolni ko'radi va app qobig'i SSR'da to'g'ri render bo'ladi.
      window.location.assign(loginDestination(locale, params.get("next")));
      void user;
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : tc("unknownError");
      setServerError(message);
    }
  }

  function onGoogleSignIn() {
    if (!agreed || isSubmitting || googleSubmitting) return;
    setServerError(null);
    setGoogleSubmitting(true);
    const query = new URLSearchParams({ locale });
    const next = safeLoginNext(params.get("next"));
    if (next) query.set("next", next);
    // A full navigation is required for the route handler's OAuth redirect.
    window.location.assign(new URL(`/api/auth/google/start?${query}`, window.location.origin));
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

      <Field label={t("identifier")} error={errors.identifier?.message} htmlFor="identifier">
        <Input
          id="identifier"
          type="text"
          autoComplete="username"
          placeholder={t("identifierPlaceholder")}
          aria-invalid={!!errors.identifier}
          {...register("identifier")}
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

      <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-fg-muted select-none">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          aria-label={t("agreeAria")}
          className="mt-0.5 size-4 shrink-0 cursor-pointer"
          style={{ accentColor: "var(--color-brand, #175cd3)" }}
        />
        <span>
          {t.rich("agreeToTerms", {
            terms: (ch) => (
              <Link
                href="/terms"
                target="_blank"
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-brand hover:underline"
              >
                {ch}
              </Link>
            ),
            privacy: (ch) => (
              <Link
                href="/privacy"
                target="_blank"
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-brand hover:underline"
              >
                {ch}
              </Link>
            ),
          })}
        </span>
      </label>

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting || googleSubmitting || !agreed}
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

      {googleEnabled && (
        <>
          <div className="flex items-center gap-3 text-xs text-fg-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-fg/15" />
            {t("or")}
            <span className="h-px flex-1 bg-fg/15" />
          </div>
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={!agreed || isSubmitting || googleSubmitting}
            onClick={onGoogleSignIn}
            className="w-full border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f2f5f9]"
          >
            {googleSubmitting ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
                <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.91H24v7.4h11a9.4 9.4 0 0 1-4.08 6.17v5.11h6.62c3.87-3.57 6.07-8.83 6.07-14.77Z" />
                <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.51-4.96l-6.59-5.12c-1.83 1.23-4.16 1.96-6.92 1.96-5.33 0-9.85-3.6-11.47-8.43H5.72v5.28A20 20 0 0 0 24 44Z" />
                <path fill="#FBBC05" d="M12.53 27.45A12 12 0 0 1 11.9 24c0-1.2.21-2.36.61-3.45v-5.28H5.72A20 20 0 0 0 4 24c0 3.13.72 6.09 2 8.73l6.53-5.28Z" />
                <path fill="#EA4335" d="M24 12.12c3 0 5.7 1.04 7.82 3.08l5.87-5.87A19.27 19.27 0 0 0 24 4 20 20 0 0 0 5.72 15.27l6.81 5.28C14.15 15.72 18.67 12.12 24 12.12Z" />
              </svg>
            )}
            {t("googleLogin")}
          </Button>
        </>
      )}

      <p className="text-center text-sm text-fg-muted">{t("accountNote")}</p>
    </form>
  );
}
