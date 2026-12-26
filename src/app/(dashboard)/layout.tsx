import { SESSION_ENDED_URL } from "@/lib/session-ended";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { PullToRefresh } from "@/components/layout/pull-to-refresh";
import { ViewModeProvider } from "@/components/layout/view-mode-context";
import { ViewSwitchOverlay } from "@/components/layout/view-switch-overlay";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { hasAdminAccess } from "@/lib/utils";
import { getViewMode } from "@/lib/view-mode";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Resolve session + view mode + company settings in parallel — they're all
  // independent. Total wall time = max(query time), not sum.
  const [session, currentView, companySettings] = await Promise.all([
    auth(),
    getViewMode(),
    prisma.companySettings.findUnique({
      where: { id: "company_settings" },
      select: { shortName: true, name: true, logo: true },
    }),
  ]);

  // No session although the browser holds a token: the account left, or its password was changed.
  if (!session?.user && !isDevAuthSkipped()) redirect(SESSION_ENDED_URL);

  const role = isDevAuthSkipped() ? "ADMIN" : session?.user?.role;
  const isAdmin = hasAdminAccess(role);
  const companyShortName = companySettings?.shortName || companySettings?.name || "TIA HRMS";
  const companyFullName = companySettings?.name || "Tertiary Infotech Academy Pte Ltd";
  const companyLogo = companySettings?.logo || null;

  // User-record lookup depends on session, so it runs after the parallel batch.
  let userName = session?.user?.name;
  let userEmail = session?.user?.email;
  let userAvatarUrl: string | null = null;
  let userGender: "MALE" | "FEMALE" | "OTHER" | null = null;
  const lookupEmail = userEmail || (isDevAuthSkipped() ? "admin@tertiaryinfotech.com" : null);
  if (lookupEmail) {
    const u = await prisma.user.findUnique({
      where: { email: lookupEmail },
      include: { employee: { select: { name: true, avatarUrl: true, gender: true } } },
    });
    if (!userName) userName = u?.employee?.name || (isDevAuthSkipped() ? "Admin" : userName);
    if (!userEmail) userEmail = u?.email ?? undefined;
    userAvatarUrl = u?.employee?.avatarUrl ?? null;
    userGender = u?.employee?.gender ?? null;
  }

  return (
    <ViewModeProvider initial={currentView}>
      <div className="min-h-screen bg-background">
        {/* Sidebar - desktop only */}
        <div className="hidden lg:fixed lg:inset-y-0 lg:z-50 lg:flex lg:flex-col transition-[width] duration-200 lg:w-[var(--sidebar-w,18rem)]">
          <div className="flex grow flex-col gap-y-5 overflow-y-auto border-r border-gray-800 bg-card">
            <Sidebar role={role} companyShortName={companyShortName} companyLogo={companyLogo} />
          </div>
        </div>

        {/* Main content — flex column so the footer sticks to the bottom on short pages */}
        <div className="flex min-h-screen flex-col transition-[padding] duration-200 lg:pl-[var(--sidebar-w,18rem)]">
          <Header isAdmin={isAdmin} fallbackName={userName} fallbackEmail={userEmail} avatarUrl={userAvatarUrl} gender={userGender} currentView={currentView} companyShortName={companyShortName} companyLogo={companyLogo} />
          <PullToRefresh>
            <main className="py-6 px-4 pb-20 sm:px-6 lg:px-8 lg:pb-6">
              {children}
            </main>
          </PullToRefresh>
          <footer className="mt-auto px-4 sm:px-6 lg:px-8 pb-24 lg:pb-6 pt-2 text-center text-xs text-gray-500">
            Powered by <span className="text-gray-400">{companyFullName}</span>
          </footer>
        </div>

        {/* Mobile bottom navigation */}
        <MobileBottomNav />

        {/* Loading overlay over the content while switching role views */}
        <ViewSwitchOverlay />
      </div>
    </ViewModeProvider>
  );
}
