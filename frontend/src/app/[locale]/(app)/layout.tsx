import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ActingBanner } from "@/components/app/acting-banner";
import { CenterTitle } from "@/components/app/center-title";
import { AppSidebar } from "@/components/app/app-sidebar";
import { AppTopbar } from "@/components/app/app-topbar";
import { EmailGate } from "@/components/app/email-gate";
import { MobileNav } from "@/components/app/mobile-nav";
import { SetupGate } from "@/components/app/setup-gate";
import { getSessionRole } from "@/lib/auth";

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Middleware allaqachon tekshiradi, bu ikkilamchi himoya (rol cookie'siz kirilmasin)
  const role = await getSessionRole();
  if (!role) redirect("/login");

  return (
    <div className="app-shell flex min-h-dvh bg-bg">
      <AppSidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar role={role} />
        <ActingBanner />
        <CenterTitle />
        <main className="app-main flex-1 px-4 pt-6 pb-24 sm:px-6 lg:pb-8">
          <SetupGate>
            <EmailGate>{children}</EmailGate>
          </SetupGate>
        </main>
      </div>
      <MobileNav role={role} />
    </div>
  );
}
