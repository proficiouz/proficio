"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { Skeleton } from "@/components/ui/feedback";
import { useMe } from "@/hooks/use-me";
import { locales } from "@/i18n/routing";

/**
 * Phase 4 (§8.4): center admins who have not finished onboarding are sent
 * to /setup. Only the center's own `admin` role is gated — the platform
 * owner (incl. acting support access) and other roles are never forced
 * into the wizard. Backend PATCH/complete-setup enforce permissions.
 */
export function SetupGate({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe();
  const pathname = usePathname() ?? "";
  const router = useRouter();

  const segment = pathname.split("/")[1];
  const path = locales.includes(segment as (typeof locales)[number])
    ? pathname.slice(segment.length + 1) || "/"
    : pathname;
  const isSetupPath = path === "/setup" || path.startsWith("/setup/");

  const user = me?.user;
  const needsSetup = Boolean(
    user && user.role === "admin" && user.center && !user.center.setupCompletedAt,
  );

  React.useEffect(() => {
    if (needsSetup && !isSetupPath) {
      router.replace("/setup");
    }
  }, [needsSetup, isSetupPath, router]);

  if (needsSetup && !isSetupPath) {
    return (
      <div className="mx-auto max-w-3xl">
        <Skeleton className="h-64" />
      </div>
    );
  }

  return <>{children}</>;
}
