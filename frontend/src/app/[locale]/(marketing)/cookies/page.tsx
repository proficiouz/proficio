import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalPage } from "@/components/legal/legal-page";
import { getLegalDoc } from "@/lib/legal-content";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return { title: t("cookiesTitle"), description: t("cookiesDesc") };
}

export default async function CookiesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("legal");

  return (
    <LegalPage
      doc={getLegalDoc(locale, "cookies")}
      labels={{
        eyebrow: t("eyebrow"),
        updatedLabel: t("lastUpdated"),
        contents: t("contents"),
        contactTitle: t("contactTitle"),
        contactText: t("contactText"),
      }}
    />
  );
}
