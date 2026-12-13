"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Legal document table of contents with scroll-spy: the active section
 * (in the upper-middle band of the viewport) is highlighted in the
 * platform ink pill, matching the floating section nav.
 */
export function LegalToc({
  sections,
  label,
}: {
  sections: Array<{ id: string; heading: string }>;
  label: string;
}) {
  const [activeId, setActiveId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        }
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 },
    );
    for (const s of sections) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label={label}>
      <p className="section-eyebrow mb-3 px-3 text-fg-muted">{label}</p>
      <ul className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
        {sections.map((s) => {
          const active = activeId === s.id;
          return (
            <li key={s.id} className="shrink-0">
              <a
                href={`#${s.id}`}
                aria-current={active ? "true" : undefined}
                onClick={() => setActiveId(s.id)}
                className={cn(
                  "block rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
                  active
                    ? "bg-fg font-bold text-surface"
                    : "font-medium text-fg-muted hover:bg-surface-hover hover:text-fg",
                )}
              >
                {s.heading}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
