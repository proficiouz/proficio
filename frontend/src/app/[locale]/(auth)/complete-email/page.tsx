import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { CompleteEmailForm } from "@/components/auth/complete-email-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email" });
  return { title: t("completeTitle") };
}

export default async function CompleteEmailPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("email");

  return (
    <Card className="elevated-lg border-border/70 bg-surface/95 p-6 backdrop-blur-sm sm:p-8">
      <div className="mb-6 text-center">
        <h1 className="text-xl font-bold tracking-tight text-fg">{t("completeTitle")}</h1>
        <p className="mt-1.5 text-sm text-fg-muted">{t("completeSubtitle")}</p>
      </div>
      <CompleteEmailForm />
    </Card>
  );
}
