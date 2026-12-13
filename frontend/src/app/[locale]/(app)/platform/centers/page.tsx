import { setRequestLocale } from "next-intl/server";
import { CentersView } from "@/components/platform/centers-view";

export default async function PlatformCentersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CentersView />;
}
