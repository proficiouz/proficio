"use client";

import * as React from "react";
import { CheckCircle2, Loader2, MailX, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api-client";

export function NewsUnsubscribeClient() {
  const t = useTranslations("email");
  const tc = useTranslations("common");
  const params = useSearchParams();
  const token = (params.get("token") ?? "").trim();
  const started = React.useRef(false);
  const [state, setState] = React.useState<"loading" | "success" | "error">("loading");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api
      .post<{ unsubscribed: true }>("/mail/unsubscribe", { token })
      .then(() => setState("success"))
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : tc("unknownError"));
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-danger-bg text-danger">
          <MailX className="size-6" />
        </div>
        <div>
          <p className="font-medium text-fg">{t("unsubscribeFailed")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("unsubscribeFailedBody")}</p>
        </div>
        <Link href="/">
          <Button variant="outline" className="w-full">
            {t("goToSite")}
          </Button>
        </Link>
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="text-sm text-fg-muted">{t("unsubscribing")}</p>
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
          <p className="font-medium text-fg">{t("unsubscribeSuccess")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("unsubscribeSuccessBody")}</p>
        </div>
        <Link href="/">
          <Button className="w-full">{t("goToSite")}</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-danger-bg text-danger">
        <XCircle className="size-6" />
      </div>
      <div>
        <p className="font-medium text-fg">{t("unsubscribeFailed")}</p>
        <p className="mt-1 text-sm text-fg-muted">{error ?? t("unsubscribeFailedBody")}</p>
      </div>
      <Link href="/">
        <Button variant="outline" className="w-full">
          {t("goToSite")}
        </Button>
      </Link>
    </div>
  );
}
