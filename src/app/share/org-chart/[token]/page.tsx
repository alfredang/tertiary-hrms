import { Download } from "lucide-react";
import { verifyOrgShareToken } from "@/lib/org-chart-share";
import { loadOrgChart } from "@/lib/org-chart-store";
import { getCompanyBranding } from "@/lib/company-settings";
import { OrgChartView } from "@/components/org-chart/org-chart-view";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** View-only organisation chart for a link an admin shared (src/lib/org-chart-share.ts). No sign-in. */
export default async function SharedOrgChartPage({ params }: { params: { token: string } }) {
  const expires = await verifyOrgShareToken(params.token);
  const branding = await getCompanyBranding().catch(() => null);
  const company = branding?.name || "Organisation";

  if (!expires) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-bold text-white">This link has expired</h1>
          <p className="mt-2 text-sm text-gray-400">Ask for a new link to the {company} organisation chart.</p>
        </div>
      </main>
    );
  }

  const chart = await loadOrgChart();
  const until = expires.toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });
  return (
    <main className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{company}</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Organisation Chart</h1>
          <p className="mt-1 text-xs text-gray-400">View-only link, valid until {until}.</p>
        </div>
        <a
          href={`/api/public/org-chart/pdf?token=${encodeURIComponent(params.token)}`}
          download
          className="inline-flex h-9 items-center rounded-md border border-gray-700 px-3 text-sm text-gray-200 hover:border-primary/60"
        >
          <Download className="mr-1.5 h-4 w-4" /> Download PDF
        </a>
      </div>
      <OrgChartView chart={chart} shared />
    </main>
  );
}
