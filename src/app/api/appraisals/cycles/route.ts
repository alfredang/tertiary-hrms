import { NextRequest } from "next/server";
import * as z from "zod";
import { appraisalRoute } from "@/lib/appraisal-access";
import { AppraisalError, createCycle } from "@/lib/appraisal-store";

export const dynamic = "force-dynamic";

// POST { year }: prepare a year's appraisal (role ADMIN). Nothing is sent until it is launched.
export async function POST(req: NextRequest) {
  return appraisalRoute(async (v) => {
    const p = z.object({ year: z.number().int().min(2024).max(2100) }).safeParse(await req.json().catch(() => null));
    if (!p.success) throw new AppraisalError("Choose the year.");
    return { id: await createCycle(p.data.year, v.by) };
  }, { admin: true });
}
