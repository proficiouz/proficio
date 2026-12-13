"use client";

import * as React from "react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { hash: "courses", key: "navCourses" },
  { hash: "teachers", key: "navTeachers" },
  { hash: "why", key: "navWhy" },
  { hash: "news", key: "navNews" },
] as const;

/** Floating white pill nav (reference design) — fixed bottom-center, scroll-spy active item. Always visible, like the reference. */
export function FloatingNav() {
  const t = useTranslations("marketing");
  const pathname = usePathname();
  const [activeIdx, setActiveIdx] = React.useState(-1);

  React.useEffect(() => {
    const fromHash = () => {
      const hash = window.location.hash.replace(/^#/, "");
      const idx = SECTIONS.findIndex((s) => s.hash === hash);
      if (idx >= 0) setActiveIdx(idx);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);

    let ticking = false;
    const update = () => {
      const existing = SECTIONS.filter((s) => document.getElementById(s.hash));
      if (existing.length === 0) {
        setActiveIdx(-1);
        return;
      }
      const line = window.scrollY + window.innerHeight * 0.4;
      let idx = -1;
      existing.forEach((s) => {
        const el = document.getElementById(s.hash);
        if (el && el.getBoundingClientRect().top + window.scrollY <= line) {
          idx = SECTIONS.indexOf(s);
        }
      });
      setActiveIdx(idx);
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        update();
      });
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  if (pathname !== "/") return null;

  return (
    <nav
      aria-label={t("mainNavigation")}
      className="floating-nav anim-scale-in pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3 sm:bottom-6 lg:hidden"
    >
      <div className="floating-nav-inner pointer-events-auto flex max-w-full items-center gap-1 rounded-full border-2 border-fg bg-surface p-1.5 sm:p-2">
        {SECTIONS.map((s, i) => {
          const isActive = i === activeIdx;
          return (
            <Link
              key={s.hash}
              href={`/#${s.hash}`}
              aria-current={isActive ? "true" : undefined}
              onClick={() => setActiveIdx(i)}
              className={cn(
                "relative isolate rounded-full px-3 py-3 text-xs whitespace-nowrap transition-colors duration-200 active:scale-95 sm:px-7 sm:py-3 sm:text-sm lg:px-9 lg:py-3.5 lg:text-base",
                isActive
                  ? "font-bold text-surface"
                  : "font-medium text-fg-muted hover:bg-surface-hover hover:text-fg",
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="section-nav"
                  className="absolute inset-0 -z-10 rounded-full bg-fg"
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                />
              )}
              {t(s.key)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
