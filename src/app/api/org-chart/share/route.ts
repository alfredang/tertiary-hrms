import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { hasAdminAccess } from "@/lib/utils";
import { getBaseUrl } from "@/lib/webhooks";
import { makeOrgShareToken } from "@/lib/org-chart-share";

export const dynamic = "force-dynamic";

/** POST: an admin makes a view-only link to the organisation chart, valid 30 days (Alfred, 17 Dec 2026). */
export async function POST() {
  if (!isDevAuthSkipped()) {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasAdminAccess((session.user as { role?: string }).role ?? "STAFF")) {
      return NextResponse.json({ error: "Only admins can make a view-only link" }, { status: 403 });
    }
  }
  const { token, expires } = await makeOrgShareToken();
  return NextResponse.json({ url: `${getBaseUrl()}/share/org-chart/${token}`, expires: expires.toISOString() });
}
