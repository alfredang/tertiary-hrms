import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { isInternEmployee } from "@/lib/leave-policy";
import { WorkflowSteps } from "@/components/workflows/workflow-steps";
import { SendPayslipsButton } from "@/components/workflows/send-payslips-button";
import { MONTH_NAMES, monthRange, monthlyPayslipTarget } from "@/lib/monthly-payslip-email";

export const dynamic = "force-dynamic";

// Agentic Workflow: Monthly Payslip (Alfred, 17 Dec 2026). The sending is sendMonthlyPayslipEmails().

const STEPS = [
  "On the 1st to 3rd of each month the HRMS makes the payslips for the month just ended (from the CPF statement, or from base salary).",
  "From the 3rd, the 08:30 run emails every staff member and intern their payslip PDF, Cc the directors (tansc@, angch@).",
  "The email has a summary of the month: Paid Leave (taken, of the prorated total) and balance, No Pay Leave and balance, Paid MC, Unpaid MC, Time Off, Payback and Clock In days, then gross and take-home pay.",
  "Each payslip is emailed once. A payslip made later (a CPF statement uploaded after the 7th) is sent from this page.",
  "The NRIC on the attached payslip is masked. People who have left are not emailed.",
];

function lastMonth(): string {
  const now = new Date(Date.now() + 8 * 3600_000);
  const m = now.getUTCMonth();
  return m === 0 ? `${now.getUTCFullYear() - 1}-12` : `${now.getUTCFullYear()}-${String(m).padStart(2, "0")}`;
}

const sgDay = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Singapore" });

export default async function MonthlyPayslipPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const { month: monthParam } = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam ?? "") ? monthParam! : lastMonth();
  const [year, m] = month.split("-").map(Number);
  const label = `${MONTH_NAMES[m - 1]} ${year}`;

  const payslips = await prisma.payslip.findMany({
    where: { payPeriodStart: monthRange(m, year) },
    select: {
      id: true, emailedAt: true, grossSalary: true, netSalary: true, source: true,
      employee: { select: { id: true, name: true, email: true, status: true, employmentType: true, user: { select: { roles: true } } } },
    },
    orderBy: { employee: { name: "asc" } },
  });
  const active = (s: string) => s === "ACTIVE" || s === "ON_LEAVE";
  const notSent = payslips.filter((p) => !p.emailedAt && active(p.employee.status)).length;
  const sent = payslips.filter((p) => p.emailedAt).length;
  const auto = monthlyPayslipTarget();

  // Month choices: the last 12 months.
  const months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(Number(lastMonth().slice(0, 4)), Number(lastMonth().slice(5)) - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Agentic Workflows</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">Monthly Payslip</h1>
        <p className="text-sm sm:text-base text-gray-400 mt-1">Email each person their payslip and a summary of their month, after payroll.</p>
      </div>

      <WorkflowSteps
        steps={STEPS}
        schedule={auto ? `Sending ${MONTH_NAMES[auto.month - 1]} ${auto.year} payslips this week, 08:30 each day` : "Runs at 08:30 (Singapore) on the 3rd to 7th of each month"}
      />

      <Card className="bg-gray-950 border-gray-800 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-2">
          <form method="get" className="flex items-center gap-2">
            <label htmlFor="month" className="text-sm font-semibold text-white">Payslips for</label>
            <select
              id="month" name="month" defaultValue={month}
              className="rounded-xl border border-gray-800 bg-gray-950 px-3 py-1.5 text-sm text-white"
            >
              {months.map((v) => (
                <option key={v} value={v}>{MONTH_NAMES[Number(v.slice(5)) - 1]} {v.slice(0, 4)}</option>
              ))}
            </select>
            <button type="submit" className="rounded-xl border border-gray-800 px-3 py-1.5 text-sm text-white hover:border-gray-700">Show</button>
          </form>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-400">{sent} of {payslips.length} emailed</span>
            <SendPayslipsButton month={month} label={notSent ? `Send ${notSent} not sent yet` : "All sent"} disabled={!notSent} />
          </div>
        </div>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-400 border-b border-gray-800">
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium text-right">Gross / Allowance</th>
              <th className="px-3 py-2 font-medium text-right">Take-Home</th>
              <th className="px-3 py-2 font-medium">Emailed</th>
              <th className="px-3 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {payslips.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-400">No payslips for {label} yet.</td></tr>
            )}
            {payslips.map((p) => {
              const intern = isInternEmployee({ employmentType: p.employee.employmentType, roles: p.employee.user?.roles });
              return (
                <tr key={p.id} className="border-b border-gray-900 last:border-0">
                  <td className="px-3 py-2 font-medium text-white">
                    <Link href={`/employees/${p.employee.id}`} className="hover:text-primary">{p.employee.name}</Link>
                  </td>
                  <td className="px-3 py-2 text-gray-300">{intern ? "Intern" : "Staff"}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatCurrency(Number(p.grossSalary))}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{formatCurrency(Number(p.netSalary))}</td>
                  <td className="px-3 py-2">
                    {p.emailedAt ? (
                      <Badge className="bg-green-900 text-green-200 border-green-800">Sent {sgDay(p.emailedAt)}</Badge>
                    ) : active(p.employee.status) ? (
                      <Badge className="bg-amber-900 text-amber-200 border-amber-800">Not sent</Badge>
                    ) : (
                      <span className="text-xs text-gray-500">Left: not emailed</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {p.emailedAt && active(p.employee.status) && (
                      <SendPayslipsButton month={month} employeeId={p.employee.id} resend label="Resend" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
