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
 * Reference hero picker: subline + statement headline that changes with the
 * level slider, drag/click level selector (thumb dot + ink underline),
 * goal pills, demo-test link and the yellow CTA.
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
    <div className="mx-auto w-full max-w-4xl text-center">
      {/* Subline — announces the selected level */}
      <Reveal>
        <p key={subline} className="anim-scale-in text-base text-fg sm:text-lg">
          {subline}
        </p>
      </Reveal>

      {/* Statement headline — swaps per level */}
      <Reveal delay={90}>
        <h1
          key={headline}
          className="anim-scale-in mx-auto mt-3 max-w-3xl text-[1.9rem] leading-[1.08] font-extrabold tracking-tight text-balance text-fg sm:text-6xl"
        >
          {headline}
        </h1>
      </Reveal>

      {/* Level slider — A1..C1, draggable range + clickable labels */}
      <Reveal delay={180}>
        <div className="mx-auto mt-6 max-w-xl">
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
                  "group relative px-2 pt-2 pb-1.5 text-sm font-bold transition-colors sm:text-base",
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

      {/* Goal pills + demo link + yellow CTA */}
      <Reveal delay={270}>
        <div className="mt-6">
          <p className="text-sm font-medium text-fg-muted">{t("heroLevels.goalLabel")}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {GOALS.map((g) => (
              <button
                key={g.key}
                type="button"
                aria-pressed={goal === g.key}
                onClick={() => setGoal(g.key)}
                className={cn(
                  "rounded-full border-2 px-5 py-2.5 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 active:scale-95",
                  goal === g.key
                    ? "border-fg bg-fg text-surface shadow-[0_6px_16px_-6px_rgba(10,16,48,0.5)]"
                    : "border-fg bg-transparent text-fg hover:bg-fg/10",
                )}
              >
                {t(`heroLevels.goals.${g.key}`)}
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6">
            <Link
              href="/demo"
              className="text-sm font-semibold text-fg underline decoration-2 underline-offset-4 transition-colors hover:text-surface"
            >
              {t("heroLevels.demoLink")}
            </Link>
            {!isLoggedIn && (
              <Link
                href="/register"
                className="rounded-full border-2 border-fg bg-orange px-7 py-3 text-base font-bold text-orange-fg shadow-[0_8px_20px_-8px_rgba(10,16,48,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(10,16,48,0.55)] active:scale-95"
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
