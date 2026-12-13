import { setRequestLocale } from "next-intl/server";
import { CenterDetailView } from "@/components/platform/center-detail-view";

export default async function PlatformCenterDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <CenterDetailView centerId={id} />;
}
