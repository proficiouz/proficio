import { MapPin, Phone, Scale, Send } from "lucide-react";
import { CENTER } from "@/lib/config";
import type { LegalDoc } from "@/lib/legal-content";
import { Reveal } from "@/components/marketing/reveal";
import { Card } from "@/components/ui/card";
import { LegalToc } from "./legal-toc";

export interface LegalLabels {
  eyebrow: string;
  updatedLabel: string;
  contents: string;
  contactTitle: string;
  contactText: string;
}

/** Shared layout for Privacy / Terms / Cookies: hero, sticky scroll-spy
 *  TOC (horizontal chips on mobile), numbered sections, contact card. */
export function LegalPage({ doc, labels }: { doc: LegalDoc; labels: LegalLabels }) {
  return (
    <div className="relative overflow-x-clip">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden">
        <div className="bg-grid absolute inset-0 h-[420px] opacity-40" />
        <div className="anim-float absolute -top-20 left-[8%] size-52 rounded-full bg-brand/10 blur-3xl sm:size-64" />
        <div className="anim-float-slow absolute top-10 right-[6%] hidden size-72 rounded-full bg-accent/10 blur-3xl sm:block" />
      </div>

      <div className="public-page site-container section-space">
        <div className="mx-auto max-w-3xl text-center">
          <Reveal>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-fg-muted">
              <Scale className="size-3.5 text-brand" aria-hidden />
              {labels.eyebrow}
            </span>
          </Reveal>
          <Reveal delay={90}>
            <h1 className="public-page-title mt-4">{doc.title}</h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-4 text-pretty text-fg-muted sm:text-lg">{doc.intro}</p>
            <p className="mt-4 text-sm text-fg-subtle">
              <span className="font-semibold text-fg-muted">{labels.updatedLabel}:</span>{" "}
              {doc.updatedAt}
            </p>
          </Reveal>
        </div>

        <div className="mx-auto mt-12 grid max-w-6xl items-start gap-8 lg:mt-16 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-12">
          <aside className="lg:sticky lg:top-32">
            <Reveal>
              <LegalToc sections={doc.sections} label={labels.contents} />
            </Reveal>
          </aside>

          <article>
            {doc.sections.map((section, i) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-32 border-b border-border/70 py-8 first:pt-0 last:border-b-0"
              >
                <div className="flex items-baseline gap-3">
                  <span className="text-sm font-extrabold tracking-wide text-brand tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h2 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">
                    {section.heading}
                  </h2>
                </div>
                {section.paragraphs.map((p, j) => (
                  <p key={j} className="mt-3 leading-relaxed text-fg-muted">
                    {p}
                  </p>
                ))}
                {section.list && section.list.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {section.list.map((item, j) => (
                      <li key={j} className="flex gap-2.5 leading-relaxed text-fg-muted">
                        <span
                          aria-hidden
                          className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>
        </div>

        <Reveal delay={120}>
          <Card className="mx-auto mt-12 flex max-w-6xl flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-fg">{labels.contactTitle}</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-fg-muted">{labels.contactText}</p>
              <p className="mt-3 flex items-center gap-2 text-sm text-fg-muted">
                <MapPin className="size-4 shrink-0 text-brand" aria-hidden />
                {CENTER.address}
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm text-fg-muted">
                <Phone className="size-4 shrink-0 text-brand" aria-hidden />
                {CENTER.phone}
              </p>
            </div>
            <a
              href={CENTER.telegram}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border-2 border-fg bg-surface px-5 py-2.5 text-sm font-bold text-fg transition-all hover:bg-surface-hover active:scale-95"
            >
              <Send className="size-4" aria-hidden />
              {CENTER.telegramHandle}
            </a>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
