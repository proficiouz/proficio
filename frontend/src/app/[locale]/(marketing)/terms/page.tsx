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
  return { title: t("termsTitle"), description: t("termsDesc") };
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("legal");

  return (
    <LegalPage
      doc={getLegalDoc(locale, "terms")}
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
