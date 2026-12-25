import { NextRequest, NextResponse } from "next/server";
import { requirePayEditor } from "@/lib/pay-edit-gate";
import { loadCpfTally } from "@/lib/payroll-cpf-tally";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/payroll/cpf-submission/reconcile?month=12&year=2026 — the month's payslips against the
// CPF statement filed for it. Admins only; reads only. No NRIC is returned.
export async function GET(req: NextRequest) {
  const refused = await requirePayEditor();
  if (refused) return refused;

  const month = Number(req.nextUrl.searchParams.get("month"));
  const year = Number(req.nextUrl.searchParams.get("year"));
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ error: "Pick a month and a year" }, { status: 400 });
  }

  const tally = await loadCpfTally(month, year);
  if (tally.state === "UNREADABLE") return NextResponse.json({ error: tally.reason }, { status: 422 });
  if (tally.state === "NO_STATEMENT") return NextResponse.json({ statement: null, recon: null });
  return NextResponse.json({ statement: tally.statement, recon: tally.recon });
}
