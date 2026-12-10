"use client";

import * as React from "react";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/feedback";
import { CountUp } from "@/components/marketing/count-up";
import { useMe } from "@/hooks/use-me";

const SECTIONS = [
  { hash: "courses", key: "navCourses" },
  { hash: "teachers", key: "navTeachers" },
  { hash: "why", key: "navWhy" },
  { hash: "news", key: "navNews" },
] as const;

/**
 * Reference header: bold ink "Proficio" wordmark left; right cluster —
 * "500+ students, 20+ teachers", EN language, Sign in. Section navigation
 * lives in the floating bottom pill (FloatingNav). Mobile gets a menu panel.
 */
export function SiteHeader() {
  const t = useTranslations("marketing");
  const router = useRouter();
  const { data: me, isLoading: meLoading } = useMe();
  const isLoggedIn = !!me?.user;
  const [open, setOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="site-header sticky top-0 z-40" data-scrolled={scrolled}>
      <div className="site-container flex h-20 items-center justify-between gap-2 sm:h-24">
        <Link
          href="/"
          aria-label="Proficio"
          className="shrink-0 text-3xl font-extrabold tracking-tight text-fg transition-transform hover:scale-[1.03] lg:text-4xl"
        >
          Proficio
        </Link>

        <div className="flex shrink-0 items-center gap-2 sm:gap-6">
          <p className="hidden text-base font-medium text-fg md:block lg:text-lg">
            <CountUp end={500} suffix="+ " duration={1200} />
            {t("statsStudents")},{" "}
            <CountUp end={20} suffix="+ " duration={1200} />
            {t("statsTeachers")}
          </p>
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          {meLoading ? (
            <Skeleton className="hidden size-9 rounded-full sm:inline-flex" />
          ) : isLoggedIn ? (
            <Link
              href="/dashboard"
              aria-label={me.user.name}
              className="hidden items-center gap-2 rounded-full p-1 transition-colors hover:bg-surface-hover sm:inline-flex"
            >
              <Avatar name={me.user.name} size="sm" />
            </Link>
          ) : (
            <Link
              href="/login"
              className="hidden rounded-full border-2 border-transparent px-4 py-2 text-base font-bold text-fg transition-all hover:border-fg hover:bg-surface/40 active:scale-95 sm:inline-flex lg:text-lg"
            >
              {t("login")}
            </Link>
          )}

          <Button
            variant="ghost"
            size="icon-sm"
            className="text-fg sm:hidden"
            aria-label={t(open ? "closeMenu" : "openMenu")}
            aria-expanded={open}
            aria-controls="mobile-site-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>

      {open && (
        <div
          id="mobile-site-menu"
          className="anim-fade absolute inset-x-0 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain border-y-2 border-fg bg-surface shadow-xl sm:hidden"
          data-state="open"
        >
          <nav className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3 text-fg sm:px-6">
            <p className="px-3 pt-1 pb-2 text-sm font-medium text-fg-muted md:hidden">
              <CountUp end={500} suffix="+ " duration={1200} />
              {t("statsStudents")},{" "}
              <CountUp end={20} suffix="+ " duration={1200} />
              {t("statsTeachers")}
            </p>
            {SECTIONS.map((s) => (
              <Link
                key={s.hash}
                href={`/#${s.hash}`}
                onClick={() => setOpen(false)}
                className="rounded-full px-3 py-2.5 text-sm font-bold text-fg hover:bg-surface-hover"
              >
                {t(s.key)}
              </Link>
            ))}
            <div className="my-2 h-0.5 bg-fg/15" />
            <div className="flex items-center justify-between px-1">
              <div className="sm:hidden [&_button]:text-fg">
                <LanguageSwitcher />
              </div>
              {meLoading ? (
                <Skeleton className="size-9 rounded-full" />
              ) : isLoggedIn ? (
                <Link
                  href="/dashboard"
                  aria-label={me.user.name}
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-2 rounded-full p-1"
                >
                  <Avatar name={me.user.name} size="sm" />
                  <span className="pr-2 text-sm font-medium text-fg">
                    {me.user.name}
                  </span>
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push("/login");
                    }}
                    className="rounded-full border-2 border-fg px-4 py-1.5 text-sm font-bold text-fg active:scale-95"
                  >
                    {t("login")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push("/register");
                    }}
                    className="rounded-full border-2 border-fg bg-orange px-4 py-1.5 text-sm font-bold text-orange-fg active:scale-95"
                  >
                    {t("heroCta")}
                  </button>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
