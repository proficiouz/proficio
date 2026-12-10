import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";

export default async function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="pf-light relative flex min-h-dvh flex-col overflow-hidden bg-bg text-fg">
      {/* dekorativ fon — marketing sayti bilan uyg'un (solid periwinkle, reference) */}

      <header className="flex items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label="PROFICIO EC" className="transition-transform hover:scale-[1.02]">
          <Brand />
        </Link>
        <div className="flex items-center gap-1.5">
          <LanguageSwitcher />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
