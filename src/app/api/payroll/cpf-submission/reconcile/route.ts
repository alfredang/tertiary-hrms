import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePayEditor } from "@/lib/pay-edit-gate";
import { downloadCpfSubmissionFile, listCpfSubmissionFiles } from "@/lib/cpf-submission-files";
import { readCpfStatementPdf } from "@/lib/cpf-statement-text";
import { isInternEmployee } from "@/lib/leave-policy";
import { reconcilePayrollWithCpf } from "@/lib/payroll-cpf-recon";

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

  try {
    const start = new Date(year, month - 1, 1);
    const period = { gte: start, lt: new Date(year, month, 1) };

    const file = (await listCpfSubmissionFiles()).find((f) => f.month === month && f.year === year);
    if (!file) return NextResponse.json({ statement: null, recon: null });

    const pdf = await downloadCpfSubmissionFile(file.id);
    const submission = pdf ? await readCpfStatementPdf(pdf.buffer) : null;
    if (!submission) {
      return NextResponse.json({ error: `The CPF statement ${file.name} could not be read` }, { status: 422 });
    }
    if (submission.month !== month || submission.year !== year) {
      return NextResponse.json(
        { error: `${file.name} holds the statement for ${submission.month}/${submission.year}, not ${month}/${year}` },
        { status: 422 },
      );
    }

    const [payslips, candidates] = await Promise.all([
      prisma.payslip.findMany({
        where: { payPeriodStart: period },
        select: {
          employeeId: true,
          grossSalary: true,
          cpfEmployee: true,
          cpfEmployer: true,
          netSalary: true,
          employee: { select: { name: true, employmentType: true, user: { select: { roles: true } } } },
        },
      }),
      // The upload's rule, plus anyone paid that month.
      prisma.employee.findMany({
        where: {
          OR: [
            { status: "ACTIVE" },
            { endDate: { gte: start } },
            { payslips: { some: { payPeriodStart: period } } },
          ],
        },
        select: { id: true, name: true, nric: true },
      }),
    ]);

    const recon = reconcilePayrollWithCpf(
      submission.employees,
      payslips.map((p) => ({
        employeeId: p.employeeId,
        name: p.employee.name,
        intern: isInternEmployee({ employmentType: p.employee.employmentType, roles: p.employee.user?.roles }),
        gross: Number(p.grossSalary),
        cpfEmployee: Number(p.cpfEmployee),
        cpfEmployer: Number(p.cpfEmployer),
        net: Number(p.netSalary),
      })),
      candidates,
    );
    return NextResponse.json({ statement: { name: file.name, webViewLink: file.webViewLink }, recon });
  } catch (err) {
    console.error("Payroll vs CPF reconciliation failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not compare payroll with CPF" },
      { status: 502 },
    );
  }
}
