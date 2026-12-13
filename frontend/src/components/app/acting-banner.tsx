"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, ShieldAlert } from "lucide-react";
import { useMe } from "@/hooks/use-me";
import { useActingCenter } from "@/hooks/use-acting-center";
import { exitActingMode } from "@/lib/acting-mode";
import { routing } from "@/i18n/routing";

/**
 * Phase 4 (§8.2): persistent "Acting as <center> — Exit" banner.
 * Visible only to a super_admin with an active acting context.
 * Suspended centers stay visible/usable for support (A7) and are badged.
 */
export function ActingBanner() {
  const t = useTranslations("platform");
  const locale = useLocale();
  const qc = useQueryClient();
  const me = useMe();
  const isPlatform = me.data?.user.role === "super_admin";
  const acting = useActingCenter(isPlatform);
  const [exiting, setExiting] = React.useState(false);

  const center = acting.data;
  if (!isPlatform || !center) return null;

  async function handleExit() {
    setExiting(true);
    await exitActingMode();
    qc.clear();
    const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
    window.location.replace(`${prefix}/platform/centers`);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning-border bg-warning-bg px-4 py-2 text-sm text-fg sm:px-6">
      <ShieldAlert className="size-4 shrink-0 text-warning" aria-hidden />
      <span className="font-medium">{t("actingAs", { center: center.name })}</span>
      <span className="text-fg-muted">({center.slug})</span>
      {center.status === "suspended" && (
        <span className="rounded-full bg-danger-bg px-2 py-0.5 text-xs font-semibold text-danger">
          {t("suspended")}
        </span>
      )}
      <button
        type="button"
        onClick={handleExit}
        disabled={exiting}
        className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-warning-border px-2.5 py-1 text-xs font-semibold hover:bg-warning-bg disabled:opacity-50"
      >
        <LogOut className="size-3.5" aria-hidden />
        {t("exitActing")}
      </button>
    </div>
  );
}
