import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { VerifyEmailClient } from "@/components/auth/verify-email-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email" });
  return { title: t("verifyTitle") };
}

export default async function VerifyEmailPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("email");

  return (
    <Card className="auth-card border-fg bg-surface p-7 sm:p-10">
      <div className="mb-8 text-left">
        <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-fg sm:text-4xl">{t("verifyTitle")}</h1>
      </div>
      <VerifyEmailClient />
    </Card>
  );
}
