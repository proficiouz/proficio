import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email" });
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage({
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
        <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-fg sm:text-4xl">{t("forgotTitle")}</h1>
        <p className="mt-1.5 text-sm text-fg-muted">{t("forgotSubtitle")}</p>
      </div>
      <ForgotPasswordForm />
    </Card>
  );
}
