"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NotificationsBell } from "./notifications-bell";
import { UserMenu } from "./user-menu";
import { visibleNavForRole, isActive } from "@/lib/nav";
import { usePlatformBranding } from "@/hooks/use-acting-center";
import { CENTER } from "@/lib/config";
import type { Role } from "@/lib/types";

export function AppTopbar({ role }: { role: Role }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { idle, displayName, logoUrl } = usePlatformBranding(role);
  const current = visibleNavForRole(role, idle).find((i) => isActive(pathname, i.href));

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b-2 border-fg/15 bg-bg/95 px-4 backdrop-blur sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/" className="lg:hidden" aria-label={displayName ?? CENTER.name}>
          <Brand showText={false} centerName={displayName} logoUrl={logoUrl} />
        </Link>
        <div className="hidden min-w-0 flex-col justify-center leading-tight lg:flex">
          <h1 className="truncate text-base font-semibold text-fg">
            {current ? t(current.key) : ""}
          </h1>
          {displayName && (
            <span className="truncate text-xs text-fg-muted">{displayName}</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="hidden items-center gap-1.5 sm:flex">
          <LanguageSwitcher />
        </div>
        <NotificationsBell />
        <UserMenu />
      </div>
    </header>
  );
}
