"use client";

import * as React from "react";
import { CheckCircle2, Loader2, MailWarning, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { useVerifyEmail } from "@/hooks/use-email-auth";
import { useMe } from "@/hooks/use-me";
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

export function VerifyEmailClient() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const verify = useVerifyEmail();
  const { data: me } = useMe();
  const started = React.useRef(false);
  // SSR paytida "" — mounted bo'lgach haqiqiy token ishlatiladi.
  const [token] = React.useState(readHashToken);
  const mounted = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [state, setState] = React.useState<"loading" | "success" | "error">("loading");
  const [error, setError] = React.useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!mounted || !token || started.current) return;
    started.current = true;
    // Token URL fragmentida — server loglariga tushmaydi; tasdiqlashdan keyin tozalanadi.
    window.history.replaceState(null, "", window.location.pathname);
    verify.mutate(token, {
      onSuccess: (result) => {
        setVerifiedEmail(result.email);
        setState("success");
      },
      onError: (err) => {
        setError(err instanceof ApiError ? err.message : tc("unknownError"));
        setState("error");
      },
    });
    // verify mutation obyekti barqaror emas — faqat bir marta ishga tushamiz
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, token]);

  if (!mounted) return null;

  if (!token) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-bg text-warning">
          <MailWarning className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("missingToken")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("verifyFailedBody")}</p>
        </div>
        <Link href={me ? "/complete-email" : "/login"}>
          <Button className="w-full">
            {me ? t("resend") : t("goToLogin")}
          </Button>
        </Link>
      </div>
    );
  }

  if (state === "success") {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-bg text-success">
          <CheckCircle2 className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("verifySuccess")}</p>
          <p className="mt-1 text-sm text-fg-muted">
            {verifiedEmail ? `${verifiedEmail}. ` : ""}
            {t("verifySuccessBody")}
          </p>
        </div>
        {me ? (
          <Link href="/dashboard">
            <Button className="w-full">{t("goToApp")}</Button>
          </Link>
        ) : (
          <Link href="/login">
            <Button className="w-full">{t("goToLogin")}</Button>
          </Link>
        )}
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="text-sm text-fg-muted">{t("verifying")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-danger-bg text-danger">
        <XCircle className="size-6" />
      </div>
      <div>
        <p className="font-medium text-fg">{t("verifyFailed")}</p>
        <p className="mt-1 text-sm text-fg-muted">{error ?? t("verifyFailedBody")}</p>
      </div>
      <Link href={me ? "/complete-email" : "/forgot-password"}>
        <Button className="w-full">
          {me ? t("resend") : t("backToLogin")}
        </Button>
      </Link>
    </div>
  );
}
