import { prisma } from "@/lib/prisma";

/**
 * The four pay figures shown for a staff member or intern (Alfred, 26 Nov 2026): gross pay,
 * CPF employee, CPF employer and take-home pay, from their latest payslip (staff: as filed
 * with CPF; interns: flat pay, no CPF). Admin-facing: never send it to a staff view of
 * someone else.
 */
export interface PaySummary {
  payslipId: string;
  /** "Oct 2026" */
  month: string;
  /** "2026-10": the pay month as a sortable key (month filter on the Staff / Interns lists). */
  monthKey: string;
  gross: number;
  cpfEmployee: number;
  cpfEmployer: number;
  takeHome: number;
  /** Unpaid days (No Pay Leave; MC too for interns) and paybacks on that payslip. */
  unpaidLeaveDays: number;
  /** The unpaid days split: No Pay Leave and MC (interns). Both 0 on older payslips. */
  nplDays: number;
  mcDays: number;
  paybackDays: number;
}

export function monthLabel(d: Date): string {
  return d.toLocaleDateString("en-SG", { month: "short", year: "numeric", timeZone: "UTC" });
}

const PAY_SELECT = {
  id: true,
  employeeId: true,
  payPeriodStart: true,
  grossSalary: true,
  cpfEmployee: true,
  cpfEmployer: true,
  netSalary: true,
  unpaidLeaveDays: true,
  nplDays: true,
  mcDays: true,
  paybackDays: true,
} as const;

type PayRow = {
  id: string;
  payPeriodStart: Date;
  grossSalary: unknown;
  cpfEmployee: unknown;
  cpfEmployer: unknown;
  netSalary: unknown;
  unpaidLeaveDays: unknown;
  nplDays: unknown;
  mcDays: unknown;
  paybackDays: unknown;
};

function toSummary(r: PayRow): PaySummary {
  // Pay periods are stored at server-local midnight; read the month from the mid-month point.
  const mid = new Date(r.payPeriodStart.getTime() + 15 * 86400000);
  return {
    payslipId: r.id,
    month: monthLabel(mid),
    monthKey: `${mid.getUTCFullYear()}-${String(mid.getUTCMonth() + 1).padStart(2, "0")}`,
    gross: Number(r.grossSalary),
    cpfEmployee: Number(r.cpfEmployee),
    cpfEmployer: Number(r.cpfEmployer),
    takeHome: Number(r.netSalary),
    unpaidLeaveDays: Number(r.unpaidLeaveDays),
    nplDays: Number(r.nplDays),
    mcDays: Number(r.mcDays),
    paybackDays: Number(r.paybackDays),
  };
}

/** Latest payslip figures per employee id. */
export async function latestPaySummaries(employeeIds: string[]): Promise<Record<string, PaySummary>> {
  if (employeeIds.length === 0) return {};
  const rows = await prisma.payslip.findMany({
    where: { employeeId: { in: employeeIds } },
    orderBy: [{ employeeId: "asc" }, { payPeriodStart: "desc" }],
    distinct: ["employeeId"],
    select: PAY_SELECT,
  });
  const out: Record<string, PaySummary> = {};
  for (const r of rows) out[r.employeeId] = toSummary(r);
  return out;
}

/**
 * Every payslip's figures per employee id, newest first (Staff / Interns lists: the first entry
 * is the latest payslip, the month filter picks another).
 */
export async function paySummaryHistory(employeeIds: string[]): Promise<Record<string, PaySummary[]>> {
  if (employeeIds.length === 0) return {};
  const rows = await prisma.payslip.findMany({
    where: { employeeId: { in: employeeIds } },
    orderBy: [{ employeeId: "asc" }, { payPeriodStart: "desc" }],
    select: PAY_SELECT,
  });
  const out: Record<string, PaySummary[]> = {};
  for (const r of rows) (out[r.employeeId] ??= []).push(toSummary(r));
  return out;
}
