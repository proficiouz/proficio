"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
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
  const router = useRouter();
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
      let idx = 0;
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
  }, []);

  return (
    <nav
      aria-label="Main navigation"
      className="anim-scale-in fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 sm:bottom-6"
    >
      <div className="flex items-center gap-1.5 rounded-full border-2 border-fg bg-surface p-2 shadow-[0_10px_30px_-10px_rgba(10,16,48,0.45)] sm:p-2.5">
        {SECTIONS.map((s, i) => {
          const isActive = i === activeIdx;
          return (
            <Link
              key={s.hash}
              href={`/#${s.hash}`}
              aria-current={isActive ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setActiveIdx(i);
                router.push(`/#${s.hash}`);
              }}
              className={cn(
                "rounded-full px-3 py-2 text-[13px] whitespace-nowrap transition-all duration-200 active:scale-95 sm:px-7 sm:py-3 sm:text-base lg:px-9 lg:py-3.5 lg:text-lg",
                isActive
                  ? "bg-fg font-bold text-surface"
                  : "font-medium text-fg-muted hover:bg-surface-hover hover:text-fg",
              )}
            >
              {t(s.key)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
