"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";
import { useMe } from "@/hooks/use-me";

/**
 * AUTH_REQUIRE_VERIFIED_EMAIL yoqilganda email tasdiqlanmagan foydalanuvchini
 * onboarding sahifasiga yo'naltiradi. Backend baribir 403 qaytaradi — bu
 * qatlam esa foydalanuvchiga "xatolik" o'rniga tushunarli yo'l ko'rsatadi.
 */
export function EmailGate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("email");
  const router = useRouter();
  const { data: me, isLoading } = useMe();

  const shouldRedirect = Boolean(
    !isLoading && me?.emailVerificationRequired && !me.user.emailVerified,
  );

  React.useEffect(() => {
    if (!shouldRedirect) return;
    router.replace("/complete-email");
  }, [shouldRedirect, router]);

  if (shouldRedirect) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <Loader2 className="size-6 animate-spin text-brand" />
        <div>
          <p className="font-medium text-fg">{t("gateTitle")}</p>
          <p className="mt-1 text-sm text-fg-muted">{t("gateBody")}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
