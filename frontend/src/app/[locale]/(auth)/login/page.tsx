import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { LoginForm } from "@/components/auth/login-form";
import { getGoogleWebConfig } from "@/lib/google-oauth";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("loginTitle") };
}

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  const googleEnabled = Boolean(await getGoogleWebConfig());

  return (
    <Card className="auth-card border-fg bg-surface p-7 sm:p-10">
      <div className="mb-8 text-left">
        <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-fg sm:text-4xl">{t("loginTitle")}</h1>
        <p className="mt-1.5 text-sm text-fg-muted">{t("loginSubtitle")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <LoginForm googleEnabled={googleEnabled} />
      </Suspense>
    </Card>
  );
}
