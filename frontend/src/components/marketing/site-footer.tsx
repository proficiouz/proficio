import { ArrowUpRight, MapPin, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CENTER } from "@/lib/config";
import { CookieSettingsLink } from "@/components/legal/cookie-settings-link";
import { Reveal } from "./reveal";

export function SiteFooter() {
  const t = useTranslations("marketing");
  const tl = useTranslations("legal");
  return (
    <footer className="site-footer section-ink">
      <div className="site-container pt-16 pb-28 sm:pt-20 sm:pb-32">
        <Reveal>
          <div className="grid gap-12 border-b border-current/20 pb-14 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <Link href="/" className="text-4xl font-extrabold tracking-tight">
                Proficio<span className="text-highlight">.</span>
              </Link>
              <p className="mt-5 max-w-xs text-base leading-relaxed opacity-65">
                {t("footerDescription")}
              </p>
              <p className="mt-6 text-sm font-semibold">{t("heroBadge")}</p>
            </div>
            <div>
              <h3 className="section-eyebrow opacity-50">
                {t("footerExplore")}
              </h3>
              <ul className="mt-5 space-y-3">
                {[
                  { href: "/#courses", key: "navCourses" },
                  { href: "/demo", key: "demoTitle" },
                  { href: "/news", key: "navNews" },
                  { href: "/desktop", key: "desktopApp" },
                ].map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className="footer-link">
                      {t(item.key)}
                      <ArrowUpRight className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="section-eyebrow opacity-50">{tl("footerLegal")}</h3>
              <ul className="mt-5 space-y-3">
                {[
                  { href: "/privacy", key: "privacyTitle" },
                  { href: "/terms", key: "termsTitle" },
                  { href: "/cookies", key: "cookiesTitle" },
                ].map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className="footer-link">
                      {tl(item.key)}
                      <ArrowUpRight className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="section-eyebrow opacity-50">
                {t("contactTitle")}
              </h3>
              <a
                href={CENTER.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 flex max-w-xs items-start gap-3 text-base leading-relaxed transition-opacity hover:opacity-70"
              >
                <MapPin className="mt-1 size-5 shrink-0 text-highlight" />
                {CENTER.address}
              </a>
              <a
                href={CENTER.telegram}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-3"
              >
                <Send className="size-5 text-highlight" />
                <span className="footer-link">
                  {CENTER.telegramHandle}
                  <ArrowUpRight className="size-4" />
                </span>
              </a>
              <p className="mt-6 max-w-xs text-sm leading-relaxed opacity-50">
                {t("footerContactHint")}
              </p>
            </div>
          </div>
        </Reveal>
        <div aria-hidden="true" className="footer-wordmark">
          Proficio<span>.</span>
        </div>
        <div className="flex flex-col justify-between gap-5 border-t border-current/20 pt-6 text-xs sm:flex-row sm:items-center">
          <p className="opacity-50">
            © {new Date().getFullYear()} Proficio. {t("footerRights")}
          </p>
          <div className="flex flex-wrap gap-6">
            <CookieSettingsLink label={tl("cookieSettings")} />
            <Link href="/login" className="footer-link">
              {t("login")}
            </Link>
            <a href="#top" className="footer-link">
              {t("backToTop")} ↑
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
