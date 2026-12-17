import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { sendMonthlyPayslipEmails } from "@/lib/monthly-payslip-email";

export const dynamic = "force-dynamic";

// POST /api/workflows/monthly-payslip — Agentic Workflow "Monthly Payslip" (Alfred, 17 Dec 2026):
// email a month's payslips now. { month: "YYYY-MM", employeeId?, resend? }. Role ADMIN only.
// Without resend only the payslips not emailed yet go out.
const schema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM"),
  employeeId: z.string().min(1).optional(),
  resend: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) return NextResponse.json({ error: "Only an admin can send payslips." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Send month as YYYY-MM." }, { status: 400 });
  const [year, month] = parsed.data.month.split("-").map(Number);
  const run = await sendMonthlyPayslipEmails({ month, year, employeeId: parsed.data.employeeId, resend: parsed.data.resend === true && !!parsed.data.employeeId });
  return NextResponse.json(run);
}
