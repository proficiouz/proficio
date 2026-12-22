"use client";

import { useTranslations } from "next-intl";
import { Building2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { PageHeader } from "@/components/app/page-header";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import { CenterStatusBadge } from "@/components/platform/center-status-badge";
import { useActingCenter } from "@/hooks/use-acting-center";
import { useCenters } from "@/hooks/use-centers";
import { useMe } from "@/hooks/use-me";

/**
 * Phase 4 (§8.3): super_admin landing.
 * - Acting on a center -> that center's admin dashboard (tenant stats).
 * - Platform mode -> centers overview (never /stats/dashboard, which is
 *   center-scoped and would 409 / show another tenant's numbers).
 */
export function PlatformDashboard() {
  const t = useTranslations("platform");
  const me = useMe();
  const isPlatform = me.data?.user.role === "super_admin";
  const acting = useActingCenter(isPlatform);
  // Platform list only in platform mode — while acting it would 409 (center mode).
  const centersQ = useCenters("", undefined, 1, 100, acting.isSuccess && !acting.data);

  if (me.isLoading || acting.isLoading) {
    return <Skeleton className="h-64" />;
  }

  if (acting.data) {
    return <AdminDashboard />;
  }

  const rows = centersQ.data?.data ?? [];
  const total = centersQ.data?.meta?.total ?? rows.length;
  const active = rows.filter((c) => c.status === "active").length;
  const suspended = rows.filter((c) => c.status === "suspended").length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("overviewTitle")}
        description={t("overviewSubtitle")}
        actions={
          <Button asChild size="sm">
            <Link href="/platform/centers">{t("viewCenters")}</Link>
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          { label: t("totalCenters"), value: total },
          { label: t("statusActive"), value: active },
          { label: t("statusSuspended"), value: suspended },
        ].map((s) => (
          <Card key={s.label} className="p-5">
            <p className="text-sm text-fg-muted">{s.label}</p>
            <p className="mt-1 text-3xl font-bold text-fg">{centersQ.isLoading ? "–" : s.value}</p>
          </Card>
        ))}
      </div>

      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-fg">
        <Building2 className="size-4" aria-hidden />
        {t("centersTitle")}
      </h2>
      {centersQ.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("noCenters")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.slice(0, 9).map((c) => (
            <Card key={c.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-fg">{c.name}</p>
                  <p className="font-mono text-xs text-fg-muted">{c.slug}</p>
                </div>
                <CenterStatusBadge status={c.status} />
              </div>
              <div className="mt-3">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/platform/centers/${c.id}`}>{t("details")}</Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
