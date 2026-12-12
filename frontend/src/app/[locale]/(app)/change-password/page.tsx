import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { ChangePasswordForm } from "@/components/auth/change-password-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email" });
  return { title: t("changePasswordTitle") };
}

export default async function ChangePasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("email");

  return (
    <div className="mx-auto w-full max-w-md py-10">
      <Card className="border-fg bg-surface p-7 sm:p-10">
        <div className="mb-8 text-left">
          <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-fg sm:text-4xl">
            {t("changePasswordTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-fg-muted">{t("changePasswordSubtitle")}</p>
        </div>
        <ChangePasswordForm />
      </Card>
    </div>
  );
}
