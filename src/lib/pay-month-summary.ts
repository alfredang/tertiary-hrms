// One person's month at a glance, for working out their pay (Alfred, 26 Nov 2026): the four figures
// that move a payout, for the month picked on the person page (web `/employees/[id]`, the apps' Team →
// person page), plus Time Off and Clock In/Out days (Alfred, 2 Dec 2026), which do not move pay.
//
//   Annual Leave  — approved AL days in the month (paid; shown so the month is complete).
//   No Pay Leave  — approved No Pay Leave days in the month, except intern sick leave.
//   MC            — interns: "No Pay MC" (an MC request, or the No Pay Leave the API files for an intern's
//                   MC, "Sick leave (MC) — …"); staff: "Paid MC" (their MC requests). `mcPaid` says which.
//   Payback       — approved paybacks: off days worked in the month (added back on the payslip).
//   Time Off      — dates with an approved time-off request in the month (`timeOffHours` = their hours).
//   Clock In/Out  — dates with a clock-in in the month. `mustClockIn` says whether the person must clock in.
//
// Interns: No Pay Leave + No Pay MC = the payslip's unpaid days; staff: No Pay Leave = the payslip's
// unpaid days (`loadUnpaidDays`). Payback = its
// `paybackDays`: days are split across months the same way (`nplDaysOfRequest`: Mon–Fri, public
// holidays excluded) and paybacks count on the day worked.

import { prisma } from "@/lib/prisma";
import { isInternEmployee } from "@/lib/leave-policy";
import { holidayKeys } from "@/lib/npl-payback-store";
import { loadPaybackDays } from "@/lib/payroll-month-end";
import { mustClockIn } from "@/lib/attendance-policy";
import { getLeaveProfile, getNplStatus } from "@/lib/leave-allowance";
import { leaveBalancePeriodWhere } from "@/lib/annual-leave-policy";
import { buildLeaveBalanceView, buildMonthEndBalanceView } from "@/lib/leave-balance-view";

export { AL_CODE, INTERN_MC_REASON_PREFIX, monthKey, payMonthDayCounts, payMonthLeaveFigures } from "@/lib/leave-month-figures";
export type { PayMonthRequest } from "@/lib/leave-month-figures";
import { monthKey, payMonthDayCounts, payMonthLeaveFigures, staffNoPayMcDays } from "@/lib/leave-month-figures";

export interface PayMonthSummary {
  /** "YYYY-MM" */
  month: string;
  intern: boolean;
  annualLeaveDays: number;
  noPayLeaveDays: number;
  /** Staff on probation: the part of `noPayLeaveDays` that is unpaid MC. Interns: 0 (theirs is `mcDays`). */
  noPayMcDays?: number;
  /** MC days in the month: unpaid for interns ("No Pay MC"), paid for staff ("Paid MC"). */
  mcDays: number;
  /** False for interns (their MC is No Pay MC), true for staff (Paid MC). */
  mcPaid: boolean;
  /** Card label for `mcDays`: "No Pay MC" or "Paid MC". */
  mcLabel: string;
  paybackDays: number;
  /** Dates with an approved time-off request in the month, and their hours. */
  timeOffDays: number;
  timeOffHours: number;
  /** Dates with a clock-in in the month. */
  clockDays: number;
  /** Interns and accountants without an approver role (`attendance-policy.ts`). */
  mustClockIn: boolean;
  /**
   * Balance left today, under each card (Alfred, 26 Nov 2026), from the shared calculator:
   * annual leave (prorated, without Off In Lieu), No Pay Leave (14 a year), MC (staff: paid MC;
   * interns: null, their MC comes out of No Pay Leave), Off In Lieu.
   */
  balances: {
    annualLeave: number | null;
    annualLeaveWorking: { yearly: number; months: number; internship: boolean; earned: number; carriedOver: number; used: number } | null;
    noPayLeave: number | null;
    noPayLeaveCap: number | null;
    mc: number | null;
    offInLieu: number | null;
  };
}

/** "2026-09" → { year: 2026, month: 9 }; null when not a valid month. */
export function parseMonth(value: string | null | undefined): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/**
 * The four figures for one person and month, from the database. Null when the person does not exist.
 * `balancesAt`: "today" on the screens; "month-end" in the payslip email, which is about that month.
 */
export async function loadPayMonthSummary(employeeId: string, year: number, month: number, balancesAt: "today" | "month-end" = "today"): Promise<PayMonthSummary | null> {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { employmentType: true, user: { select: { roles: true } } },
  });
  if (!employee) return null;
  const intern = isInternEmployee({ employmentType: employee.employmentType, roles: employee.user?.roles });
  // Leave dates are stored as UTC calendar dates.
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 0, 23, 59, 59));
  const day = { gte: from, lte: new Date(Date.UTC(year, month, 0)) };
  const [requests, holidays, paybackDays, timeOff, punches, balances] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { employeeId, status: "APPROVED", startDate: { lte: to }, endDate: { gte: from } },
      select: { startDate: true, endDate: true, days: true, reason: true, leaveType: { select: { code: true } } },
    }),
    holidayKeys([year - 1, year, year + 1]),
    loadPaybackDays(employeeId, month, year),
    prisma.timeOffRequest.findMany({ where: { employeeId, status: "APPROVED", date: day }, select: { date: true, hours: true } }),
    prisma.attendancePunch.findMany({ where: { employeeId, date: day }, select: { date: true, clockIn: true } }),
    loadBalances(employeeId, balancesAt === "month-end" ? { year, month } : null),
  ]);
  const leave = requests.map((r) => ({ code: r.leaveType.code, reason: r.reason, startDate: r.startDate, endDate: r.endDate, days: Number(r.days) }));
  const figures = payMonthLeaveFigures(leave, intern, month, year, holidays);
  return {
    month: monthKey(year, month), intern, ...figures,
    noPayMcDays: staffNoPayMcDays(leave, intern, month, year, holidays),
    mcPaid: !intern, mcLabel: intern ? "No Pay MC" : "Paid MC",
    paybackDays,
    ...payMonthDayCounts(timeOff.map((t) => ({ date: t.date, hours: Number(t.hours) })), punches, month, year),
    mustClockIn: mustClockIn(employee.user?.roles),
    balances,
  };
}

/** Balances today, or at the end of a month (never throws: the month's figures still show if this fails). */
async function loadBalances(employeeId: string, monthEnd: { year: number; month: number } | null): Promise<PayMonthSummary["balances"]> {
  const empty = { annualLeave: null, annualLeaveWorking: null, noPayLeave: null, noPayLeaveCap: null, mc: null, offInLieu: null };
  try {
    const profile = await getLeaveProfile(employeeId);
    // The last day of the month picks that year's rows; the 1st after it would pick the new year's.
    const asOf = monthEnd ? new Date(monthEnd.year, monthEnd.month, 0) : new Date();
    const [rows, npl] = await Promise.all([
      prisma.leaveBalance.findMany({ where: { employeeId, ...leaveBalancePeriodWhere(asOf) }, include: { leaveType: true } }),
      getNplStatus(employeeId, profile, asOf).catch(() => null),
    ]);
    const v = monthEnd ? buildMonthEndBalanceView(rows, profile, npl, monthEnd.year, monthEnd.month) : buildLeaveBalanceView(rows, profile, npl);
    return {
      annualLeave: v.al?.balance ?? null,
      annualLeaveWorking: v.al
        ? { yearly: v.al.yearly, months: v.al.months, internship: !!v.al.period, earned: v.al.earned, carriedOver: v.al.carriedOver, used: v.al.used }
        : null,
      noPayLeave: v.npl?.balance ?? null,
      noPayLeaveCap: v.npl?.cap ?? null,
      mc: v.mc?.balance ?? null,
      offInLieu: v.offInLieu && v.offInLieu.balance > 0 ? v.offInLieu.balance : null,
    };
  } catch (err) {
    console.error(`pay-month balances failed for ${employeeId}:`, err);
    return empty;
  }
}
