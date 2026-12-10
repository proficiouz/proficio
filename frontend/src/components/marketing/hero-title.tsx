"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type HeroTitleProps = {
  text: string;
  className?: string;
};

/**
 * Hero H1 — the PROFICIO slogan as a three-step climb: "Learn. Prove. Advance."
 *
 * Each word lands one after another (staggered rise, see `.hero-step` in
 * globals.css), growing in emphasis: plain → gradient → plain with a gradient
 * underline that draws itself in last. The period after every word is the
 * brand dot. Motion is disabled under `prefers-reduced-motion`, where the
 * words simply render static.
 *
 * The full slogan stays available to screen readers / SEO via an sr-only
 * span; the animated visual copy is aria-hidden.
 */
const STEP_TONES = ["text-fg", "text-gradient-brand", "text-fg"] as const;

export function HeroTitle({ text, className = "" }: HeroTitleProps) {
  const words = React.useMemo(
    () =>
      text
        .split(".")
        .map((w) => w.trim())
        .filter(Boolean),
    [text],
  );

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className={cn("inline-flex flex-wrap items-baseline gap-x-[0.32em] gap-y-1", className)}>
        {words.map((word, i) => (
          <span
            key={`${word}-${i}`}
            className={cn("hero-step", STEP_TONES[i] ?? "text-fg", i === words.length - 1 && "hero-step--last")}
            style={{ "--hero-step-delay": `${i * 180}ms` } as React.CSSProperties}
          >
            {word}
            <span className="text-brand">.</span>
          </span>
        ))}
      </span>
    </>
  );
}
