"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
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
  const reduce = useReducedMotion();

  const level = LEVELS[levelIdx]!;
  const headline = t(`heroLevels.headlines.${level}`);
  const subline = t(`heroLevels.sublines.${level}`, { level });

  return (
    <div className="w-full text-left">
      {/* Subline — announces the selected level */}
      <Reveal>
        <p
          className="text-sm font-medium text-fg sm:text-lg lg:text-xl"
          aria-live="polite"
        >
          {subline}
        </p>
      </Reveal>

      {/* Statement headline — large, left-aligned, occupies most of the width */}
      <Reveal delay={90}>
        <h1 className="mt-6 min-h-[4em] max-w-[1400px] text-[clamp(2.6rem,7vw,7.8rem)] leading-[1.04] font-extrabold tracking-[-0.065em] text-fg sm:min-h-[3.2em]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={headline}
              className="block"
              initial={{ opacity: 0, y: reduce ? 0 : 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -10 }}
              transition={{ duration: reduce ? 0 : 0.2 }}
            >
              {headline}
            </motion.span>
          </AnimatePresence>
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
          <div
            className="mt-1 flex justify-between"
            role="group"
            aria-label={t("heroLevels.sliderLabel")}
          >
            {LEVELS.map((lv, i) => (
              <button
                key={lv}
                type="button"
                aria-pressed={i === levelIdx}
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
                    i === levelIdx
                      ? "scale-x-100"
                      : "scale-x-0 group-hover:scale-x-50",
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
            <p className="text-base font-medium text-fg sm:text-lg lg:text-xl">
              {t("heroLevels.goalLabel")}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:gap-3">
              {GOALS.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={goal === g.key}
                  onClick={() => setGoal(g.key)}
                  className={cn(
                    "relative isolate overflow-hidden rounded-full border-2 px-4 py-3 text-[13px] font-semibold transition-colors duration-200 active:scale-95 sm:px-6 sm:text-base",
                    goal === g.key
                      ? "border-fg text-bg"
                      : "border-fg bg-transparent text-fg hover:bg-fg/10",
                  )}
                >
                  {goal === g.key && (
                    <motion.span
                      layoutId="hero-goal"
                      className="absolute inset-0 -z-10 rounded-full bg-fg"
                      transition={{
                        type: "spring",
                        stiffness: 350,
                        damping: 30,
                      }}
                    />
                  )}
                  {t(`heroLevels.goals.${g.key}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-start gap-5 xl:flex-row xl:items-center xl:gap-7">
            <Link
              href="/demo"
              className="text-sm font-medium text-fg underline underline-offset-4 transition-colors hover:text-brand sm:text-base"
            >
              {t("heroLevels.demoLink")}
            </Link>
            {!isLoggedIn && (
              <Link
                href="/register"
                className="pill-button bg-highlight text-fg"
              >
                {t(`heroLevels.cta.${goal}`)}
                <ArrowUpRight className="size-5" />
              </Link>
            )}
          </div>
        </div>
      </Reveal>
    </div>
  );
}
