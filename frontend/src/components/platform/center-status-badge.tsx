"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Phase 4 (§8.1): active / suspended badge for a center. */
export function CenterStatusBadge({ status }: { status: string }) {
  const t = useTranslations("platform");
  const suspended = status === "suspended";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold",
        suspended ? "bg-danger-bg text-danger" : "bg-brand-subtle text-brand-subtle-fg",
      )}
    >
      {suspended ? t("statusSuspended") : t("statusActive")}
    </span>
  );
}
