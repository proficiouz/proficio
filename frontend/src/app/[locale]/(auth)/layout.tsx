import { ArrowLeft, ArrowUpRight, Check } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Reveal } from "@/components/marketing/reveal";

export default async function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  return (
    <div className="auth-shell flex min-h-dvh flex-col bg-bg text-fg">
      <header className="site-container flex w-full items-center justify-between py-6 sm:py-8">
        <Link
          href="/"
          className="text-3xl font-extrabold tracking-tight sm:text-4xl"
        >
          Proficio
        </Link>
        <div className="flex items-center gap-4 sm:gap-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium"
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">{t("backHome")}</span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>
      <main className="site-container grid w-full flex-1 items-center gap-10 py-8 sm:py-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
        <Reveal className="auth-story">
          <p className="section-eyebrow">
            <span className="size-2 rounded-full bg-current" />
            {t("storyEyebrow")}
          </p>
          <h2 className="mt-6 max-w-2xl text-5xl leading-[1.02] font-extrabold tracking-[-0.06em] sm:text-6xl xl:text-7xl">
            {t("storyTitle")}
            <span className="auth-title-dot">.</span>
          </h2>
          <p className="mt-6 max-w-md text-base leading-relaxed text-fg-muted sm:text-lg">
            {t("storyText")}
          </p>
          <div
            className="auth-levels my-10 hidden max-w-md items-end gap-2 sm:flex"
            aria-hidden="true"
          >
            {["A1", "A2", "B1", "B2", "C1"].map((level, i) => (
              <div
                key={level}
                className="auth-level-step"
                style={{
                  height: `${64 + i * 23}px`,
                  animationDelay: `${i * 110}ms`,
                }}
              >
                <span>{level}</span>
                {i === 4 && <ArrowUpRight className="size-7" />}
              </div>
            ))}
          </div>
          <ul className="mt-7 hidden space-y-3 text-sm font-medium lg:block">
            {["storyBenefit1", "storyBenefit2", "storyBenefit3"].map((key) => (
              <li key={key} className="flex items-center gap-3">
                <span className="flex size-5 items-center justify-center rounded-full bg-fg text-bg">
                  <Check className="size-3" />
                </span>
                {t(key)}
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={140} className="auth-content mx-auto w-full max-w-lg">
          {children}
        </Reveal>
      </main>
      <footer className="site-container flex w-full flex-wrap justify-between gap-3 py-7 text-xs text-fg-muted">
        <p>© {new Date().getFullYear()} Proficio</p>
        <Link
          href="/demo"
          className="inline-flex items-center gap-2 font-semibold text-fg"
        >
          {t("tryFirst")}
          <ArrowUpRight className="size-4" />
        </Link>
      </footer>
    </div>
  );
}
