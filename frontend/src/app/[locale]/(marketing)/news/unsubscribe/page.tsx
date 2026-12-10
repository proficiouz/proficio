import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { NewsUnsubscribeClient } from "@/components/marketing/news-unsubscribe-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email" });
  return { title: t("unsubscribeTitle") };
}

export default async function NewsUnsubscribePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("email");

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <Card className="p-6 sm:p-8">
        <div className="mb-6 text-center">
          <h1 className="text-xl font-bold tracking-tight text-fg">{t("unsubscribeTitle")}</h1>
          <p className="mt-1.5 text-sm text-fg-muted">{t("unsubscribeSubtitle")}</p>
        </div>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <NewsUnsubscribeClient />
        </Suspense>
      </Card>
    </div>
  );
}
