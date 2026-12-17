import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { verifyOrgShareToken } from "@/lib/org-chart-share";
import { loadOrgChart } from "@/lib/org-chart-store";
import { buildOrgChartPdf } from "@/lib/org-chart-pdf";
import { getCompanyBranding } from "@/lib/company-settings";

export const dynamic = "force-dynamic";

/**
 * Organisation chart PDF (Alfred, 17 Dec 2026). Signed-in users get the full chart; a view-only
 * link (?token=, src/lib/org-chart-share.ts) gets it without server names. Nothing else is served.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  let shared = false;
  const signedIn = isDevAuthSkipped() || Boolean((await auth())?.user);
  if (!signedIn) {
    if (!(await verifyOrgShareToken(token))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    shared = true;
  }

  const [chart, branding] = await Promise.all([loadOrgChart(), getCompanyBranding().catch(() => null)]);
  const day = new Date().toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });
  const pdf = buildOrgChartPdf(chart, { companyName: branding?.name ?? undefined, generatedOn: day, showHosts: !shared });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Organisation-Chart-${stamp}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
