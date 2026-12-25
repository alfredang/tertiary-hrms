/**
 * CPF → Payroll → Payslip (Alfred, 26 Dec 2026): payroll tallies every staff payslip with the CPF statement
 * filed for the same month, and the Monthly Payslip workflow emails only what tallies. This is the loader:
 * the month's payslips against the statement in Drive. The rules are pure, in payroll-cpf-recon.ts.
 * Reads only; it never changes a payslip.
 */
import { prisma } from "@/lib/prisma";
import { downloadCpfSubmissionFile, listCpfSubmissionFiles } from "@/lib/cpf-submission-files";
import { readCpfStatementPdf } from "@/lib/cpf-statement-text";
import { isInternEmployee } from "@/lib/leave-policy";
import { monthRange } from "@/lib/month-names";
import { reconcilePayrollWithCpf, tallyResult, type CpfTally } from "@/lib/payroll-cpf-recon";

/** Never throws: a statement that cannot be found out about is UNREADABLE, so nothing passes by accident. */
export async function loadCpfTally(month: number, year: number): Promise<CpfTally> {
  try {
    const file = (await listCpfSubmissionFiles()).find((f) => f.month === month && f.year === year);
    if (!file) return { state: "NO_STATEMENT" };

    const pdf = await downloadCpfSubmissionFile(file.id);
    const submission = pdf ? await readCpfStatementPdf(pdf.buffer) : null;
    if (!submission) return { state: "UNREADABLE", reason: `The CPF statement ${file.name} could not be read` };
    if (submission.month !== month || submission.year !== year) {
      return { state: "UNREADABLE", reason: `${file.name} holds the statement for ${submission.month}/${submission.year}, not ${month}/${year}` };
    }

    const period = monthRange(month, year);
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
            { endDate: { gte: new Date(Date.UTC(year, month - 1, 1)) } },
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
    return { state: "READ", statement: { name: file.name, webViewLink: file.webViewLink }, recon };
  } catch (err) {
    console.error("[payroll-cpf-tally] failed:", err);
    return { state: "UNREADABLE", reason: `The CPF statement could not be checked: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/** The tally as a payroll run records it (Execution tab of Month-End Payroll). No pay figures. */
export async function payrollTallyDetails(month: number, year: number) {
  const { state, line, issues } = tallyResult(await loadCpfTally(month, year));
  return { payrollTallyState: state, payrollTally: line, payrollTallyIssues: issues };
}
