"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Cookie, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Cookie consent banner (bottom-right, site-wide).
 * Best practice (2026): Accept all and Essential-only are equally
 * prominent one-click choices; Customize opens granular toggles with
 * optional categories OFF by default (essential always on). The choice
 * is persisted in localStorage (versioned) and can be changed anytime
 * via the footer's "Cookie settings" link (custom window event).
 * No non-essential cookies are set by this site itself today, so the
 * banner currently records consent for future preferences features.
 */
const CONSENT_KEY = "proficio-cookie-consent";
const CONSENT_VERSION = 1;

interface StoredConsent {
  version: number;
  essential: true;
  preferences: boolean;
  ts: number;
}

function readConsent(): StoredConsent | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredConsent;
    return parsed.version === CONSENT_VERSION ? parsed : null;
  } catch {
    return null;
  }
}

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange?: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors",
        checked ? "border-fg bg-brand" : "border-border bg-surface-hover",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-white shadow transition-all",
          checked ? "left-[22px]" : "left-[2px]",
        )}
      />
    </button>
  );
}

export function CookieConsent() {
  const t = useTranslations("legal");
  const [visible, setVisible] = React.useState(false);
  const [customizing, setCustomizing] = React.useState(false);
  const [preferences, setPreferences] = React.useState(false);

  React.useEffect(() => {
    if (readConsent()) return;
    const timer = window.setTimeout(() => setVisible(true), 800);
    return () => window.clearTimeout(timer);
  }, []);

  React.useEffect(() => {
    const reopen = () => {
      setCustomizing(true);
      setVisible(true);
    };
    window.addEventListener("proficio:open-cookie-settings", reopen);
    return () => window.removeEventListener("proficio:open-cookie-settings", reopen);
  }, []);

  function save(withPreferences: boolean) {
    const record: StoredConsent = {
      version: CONSENT_VERSION,
      essential: true,
      preferences: withPreferences,
      ts: Date.now(),
    };
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify(record));
    } catch {
      /* private mode — session-only choice */
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={t("consentTitle")}
      className="anim-scale-in fixed right-4 bottom-4 z-[70] w-[calc(100vw-2rem)] max-w-sm rounded-3xl border-2 border-fg bg-surface p-5 shadow-[6px_6px_0_0_var(--fg)] sm:right-6 sm:bottom-6"
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-subtle text-brand-subtle-fg">
          <Cookie className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-bold tracking-tight text-fg">{t("consentTitle")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-fg-muted">
            {t("consentText")}{" "}
            <Link href="/cookies" className="font-semibold text-brand hover:underline">
              {t("cookiesTitle")}
            </Link>
          </p>
        </div>
      </div>

      {customizing ? (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-fg">{t("essentialLabel")}</p>
              <p className="text-xs leading-relaxed text-fg-muted">{t("essentialDesc")}</p>
            </div>
            <Toggle checked disabled label={t("essentialLabel")} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-fg">{t("preferencesLabel")}</p>
              <p className="text-xs leading-relaxed text-fg-muted">{t("preferencesDesc")}</p>
            </div>
            <Toggle
              checked={preferences}
              onChange={setPreferences}
              label={t("preferencesLabel")}
            />
          </div>
          <Button size="sm" className="w-full" onClick={() => save(preferences)}>
            <ShieldCheck />
            {t("saveChoices")}
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" onClick={() => save(true)}>
              {t("acceptAll")}
            </Button>
            <Button variant="outline" size="sm" className="flex-1" onClick={() => save(false)}>
              {t("essentialOnly")}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setCustomizing(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {t("customize")}
          </button>
        </div>
      )}
    </div>
  );
}
