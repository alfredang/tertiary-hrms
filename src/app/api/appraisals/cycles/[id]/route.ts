import { NextRequest } from "next/server";
import * as z from "zod";
import { appraisalRoute } from "@/lib/appraisal-access";
import { datesSchema, firstError, templateSchema } from "@/lib/appraisal-schema";
import { addPeople, AppraisalError, launchCycle, sendForms, sendReminders, setCycleStatus, updateCycle } from "@/lib/appraisal-store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// One appraisal year (role ADMIN).
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SETTINGS"), dates: datesSchema, template: templateSchema.optional() }),
  z.object({ action: z.literal("ADD"), employeeIds: z.array(z.string()).min(1).max(200) }),
  z.object({ action: z.literal("LAUNCH") }),
  z.object({ action: z.literal("REMIND") }),
  z.object({ action: z.literal("CLOSE") }),
  z.object({ action: z.literal("REOPEN") }),
  z.object({ action: z.literal("DELETE") }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return appraisalRoute(async (v) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new AppraisalError(firstError(p.error));
    const b = p.data;
    switch (b.action) {
      case "SETTINGS": return updateCycle(id, b, v.by);
      // Added after the forms went out: theirs goes now.
      case "ADD": return { added: await addPeople(id, v.by, b.employeeIds), forms: await sendForms() };
      case "LAUNCH": return { forms: await launchCycle(id, v.by) };
      case "REMIND": return { reminders: await sendReminders(new Date(), { cycleId: id }) };
      default: return setCycleStatus(id, b.action, v.by);
    }
  }, { admin: true });
}
