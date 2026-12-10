"use client";

import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { useEmailCoverage } from "@/hooks/use-users";

/** Admin uchun email qamrovi: faol foydalanuvchilarning necha foizida tasdiqlangan email bor. */
export function EmailCoverageCard() {
  const t = useTranslations("staff");
  const { data, isLoading } = useEmailCoverage();

  if (isLoading) return <Skeleton className="mb-4 h-24" />;
  if (!data || data.total === 0) return null;

  return (
    <Card className="mb-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-brand-subtle text-brand">
            <MailCheck className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium text-fg">{t("coverage.title")}</p>
            <p className="text-xs text-fg-muted">{t("coverage.hint")}</p>
          </div>
        </div>
        <span className="text-lg font-bold text-fg tabular-nums">{data.percent}%</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg-subtle">
        <div
          className="h-full rounded-full bg-success transition-all"
          style={{ width: `${Math.min(100, data.percent)}%` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span>
          {t("coverage.verified")}: <b className="text-success">{data.verified}</b>
        </span>
        <span>
          {t("coverage.unverified")}: <b className="text-warning">{data.unverified}</b>
        </span>
        <span>
          {t("coverage.missing")}: <b className="text-danger">{data.missing}</b>
        </span>
        <span>
          {t("coverage.total")}: <b className="text-fg">{data.total}</b>
        </span>
      </div>
    </Card>
  );
}
