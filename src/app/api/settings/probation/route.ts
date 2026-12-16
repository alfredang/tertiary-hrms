import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { getProbationMonths } from "@/lib/probation-store";

export const dynamic = "force-dynamic";

// The default probation period for new staff, in months from the start date (Alfred, 16 Dec 2026).
// Changing it does not move anyone already on file: edit their own dates on the staff page.
async function adminOnly(): Promise<NextResponse | null> {
  if (isDevAuthSkipped()) return null;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "ADMIN") return NextResponse.json({ error: "Only an admin can change the probation period." }, { status: 403 });
  return null;
}

export async function GET() {
  const refused = await adminOnly();
  if (refused) return refused;
  return NextResponse.json({ probationMonths: await getProbationMonths() });
}

const schema = z.object({ probationMonths: z.number().int().min(0).max(24) });

export async function PATCH(req: NextRequest) {
  const refused = await adminOnly();
  if (refused) return refused;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Give a whole number of months from 0 to 24." }, { status: 400 });
  const settings = await prisma.companySettings.upsert({
    where: { id: "company_settings" },
    update: { probationMonths: parsed.data.probationMonths, updatedAt: new Date() },
    create: { id: "company_settings", probationMonths: parsed.data.probationMonths },
  });
  return NextResponse.json({ probationMonths: settings.probationMonths });
}
