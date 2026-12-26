import { SESSION_ENDED_URL } from "@/lib/session-ended";
import { redirect } from "next/navigation";
import { Bot, Building2, Users } from "lucide-react";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { hasAdminAccess } from "@/lib/utils";
import { loadOrgChart } from "@/lib/org-chart-store";
import { OrgChartView } from "@/components/org-chart/org-chart-view";
import { OrgChartActions } from "@/components/org-chart/org-chart-actions";

export const dynamic = "force-dynamic";

/**
 * Organisation chart (Alfred, 17 Dec 2026): CEO → Director → departments, people and AI agents
 * together. Everyone signed in can see it; admins can open a person's page from it and make a
 * view-only link. The structure lives in src/lib/org-chart.ts.
 */
export default async function OrgChartPage() {
  let isAdmin = true;
  if (!isDevAuthSkipped()) {
    const session = await auth();
    if (!session?.user) redirect(SESSION_ENDED_URL);
    isAdmin = hasAdminAccess((session.user as { role?: string }).role ?? "STAFF");
  }
  const chart = await loadOrgChart();
  const { totals } = chart;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">People</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Organisation Chart</h1>
          <div className="mt-1.5 flex flex-wrap gap-2 text-xs">
            <Stat icon={Users} label="People" value={totals.people} />
            <Stat icon={Bot} label="AI agents" value={totals.agents} />
            <Stat icon={Building2} label="Departments" value={totals.departments} />
          </div>
        </div>
        <OrgChartActions pdfHref="/api/public/org-chart/pdf" canMakePublicLink={isAdmin} />
      </div>
      <OrgChartView chart={chart} canOpen={isAdmin} />
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-800 bg-gray-950 px-2.5 py-1 text-gray-300">
      <Icon className="h-3.5 w-3.5 text-gray-500" />
      <span className="font-semibold text-white">{value}</span> {label}
    </span>
  );
}
