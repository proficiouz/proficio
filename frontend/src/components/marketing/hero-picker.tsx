"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/reveal";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
const GOALS = [
  { key: "general", href: "/register" },
  { key: "ielts", href: "/register" },
  { key: "multilevel", href: "/register" },
] as const;

type GoalKey = (typeof GOALS)[number]["key"];

/**
 * Reference hero picker — LEFT-aligned on the periwinkle field:
 * subline, large two-line statement headline that follows the level,
 * a near-full-width CEFR slider (blue thumb dot + ink underline on the
 * active level), then one row: purpose pills left, demo link + yellow
 * CTA right. All interactions (slider drag/click, goal pills, CTA label)
 * are preserved.
 */
export function HeroPicker() {
  const t = useTranslations("marketing");
  const { data: me } = useMe();
  const isLoggedIn = !!me?.user;
  const [levelIdx, setLevelIdx] = React.useState(2); // B1 — matches reference
  const [goal, setGoal] = React.useState<GoalKey>("general");

  const level = LEVELS[levelIdx]!;
  const headline = t(`heroLevels.headlines.${level}`);
  const subline = t(`heroLevels.sublines.${level}`, { level });

  return (
    <div className="w-full text-left">
      {/* Subline — announces the selected level */}
      <Reveal>
        <p key={subline} className="anim-scale-in text-base font-medium text-fg sm:text-xl lg:text-2xl">
          {subline}
        </p>
      </Reveal>

      {/* Statement headline — large, left-aligned, occupies most of the width */}
      <Reveal delay={90}>
        <h1
          key={headline}
          className="anim-scale-in mt-5 max-w-none text-[2.6rem] leading-[1.02] font-extrabold tracking-tight text-pretty text-fg sm:text-[clamp(3.5rem,7vw,7rem)] lg:text-[clamp(5rem,7.2vw,8.5rem)] xl:text-[clamp(6rem,7.5vw,10rem)]"
        >
          {headline}
        </h1>
      </Reveal>

      {/* Level slider — stretches across almost the entire content width */}
      <Reveal delay={180}>
        <div className="mt-8 w-full sm:mt-16 lg:mt-20">
          <label htmlFor="pf-level-range" className="sr-only">
            {t("heroLevels.sliderLabel")}
          </label>
          <input
            id="pf-level-range"
            type="range"
            min={0}
            max={LEVELS.length - 1}
            step={1}
            value={levelIdx}
            onChange={(e) => setLevelIdx(Number(e.target.value))}
            className="pf-range"
            aria-valuetext={level}
          />
          <div className="mt-1 flex justify-between" role="tablist" aria-label={t("heroLevels.sliderLabel")}>
            {LEVELS.map((lv, i) => (
              <button
                key={lv}
                type="button"
                role="tab"
                aria-selected={i === levelIdx}
                onClick={() => setLevelIdx(i)}
                className={cn(
                  "group relative px-2 pt-3 pb-2 text-base font-bold transition-colors sm:text-xl lg:text-2xl",
                  i === levelIdx ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {lv}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-1 -bottom-0.5 h-[3px] origin-left rounded-full bg-fg transition-transform duration-300",
                    i === levelIdx ? "scale-x-100" : "scale-x-0 group-hover:scale-x-50",
                  )}
                />
              </button>
            ))}
          </div>
        </div>
      </Reveal>

      {/* One row: purpose selector left; demo link + yellow CTA right */}
      <Reveal delay={270}>
        <div className="mt-8 flex flex-col gap-6 sm:mt-16 lg:mt-20 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-base font-medium text-fg sm:text-lg lg:text-xl">{t("heroLevels.goalLabel")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {GOALS.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={goal === g.key}
                  onClick={() => setGoal(g.key)}
                  className={cn(
                    "rounded-full border-2 px-6 py-3 text-base font-semibold transition-all duration-200 hover:-translate-y-0.5 active:scale-95 sm:px-7 sm:py-3.5 sm:text-lg lg:px-8 lg:py-4 lg:text-xl",
                    goal === g.key
                      ? "border-fg bg-fg text-surface shadow-[0_6px_16px_-6px_rgba(10,16,48,0.5)]"
                      : "border-fg bg-transparent text-fg hover:bg-fg/10",
                  )}
                >
                  {t(`heroLevels.goals.${g.key}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-8 lg:pb-1">
            <Link
              href="/demo"
              className="text-base font-semibold text-fg underline decoration-2 underline-offset-4 transition-colors hover:text-surface sm:text-lg lg:text-xl"
            >
              {t("heroLevels.demoLink")}
            </Link>
            {!isLoggedIn && (
              <Link
                href="/register"
                className="rounded-full border-2 border-fg bg-orange px-8 py-3.5 text-lg font-bold text-orange-fg shadow-[0_8px_20px_-8px_rgba(10,16,48,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(10,16,48,0.55)] active:scale-95 sm:px-9 sm:py-4 lg:px-10 lg:py-5 lg:text-xl"
              >
                {t(`heroLevels.cta.${goal}`)}
              </Link>
            )}
          </div>
        </div>
      </Reveal>
    </div>
  );
}
