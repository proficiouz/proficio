"use client";

/** Footer link that reopens the cookie consent banner (customize view). */
export function CookieSettingsLink({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="footer-link cursor-pointer"
      onClick={() => window.dispatchEvent(new Event("proficio:open-cookie-settings"))}
    >
      {label}
    </button>
  );
}
