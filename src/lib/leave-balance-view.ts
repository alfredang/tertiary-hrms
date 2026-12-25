// One person's leave balances, laid out to be read at a glance (Alfred, 26 Nov 2026: "your balance is
// very confusing"). Pure: the person page's Leave Balance card and the Month for Pay cards both take
// their figures from here, and every figure comes from the shared calculator (`leaveBalanceAvailable`),
// the same one behind the dashboard tiles and the decision email. Never work a balance out a second way.
//
//   Annual leave   yearly days × completed months served this year ÷ 12, rounded down = earned so far;
//                  balance = earned + carried over − used − pending. Off In Lieu is its own line.
//   MC             staff: prorated the same way. Interns: none (their sick leave is No Pay Leave).
//   No Pay Leave   flat 14 a year, not prorated; days paid back by working an off day are not "used".

import { leaveBalanceAvailable, type BalanceRowInput } from "@/lib/leave-balance";
import type { LeaveProfile } from "@/lib/leave-allowance";
import { isMedicalLeaveCode, mcAnnualEntitlement, monthsEmployedInYear, monthsServedThisYear, NPL_CODE, prorateByMonths, type NplStatus } from "@/lib/leave-policy";
import { computeAlFullEntitlement } from "@/lib/utils";
import { contractMonthsServed } from "@/lib/annual-leave-policy";

export type LeaveViewRow = BalanceRowInput & {
  id?: string;
  leaveType: { code: string; name: string; defaultDays: number };
};

export interface AnnualLeaveView {
  /** Yearly days (the person's own figure, e.g. 7). */
  yearly: number;
  /** Completed months served: this year, or of the internship for a contract-period pool. */
  months: number;
  /** Set for an internship pool (one total for the whole internship, no reset on 1 January). */
  period: { start: string; end: string } | null;
  /** Earned so far: yearly × months ÷ 12, rounded down. */
  earned: number;
  carriedOver: number;
  used: number;
  pending: number;
  balance: number;
}

export interface SimpleLeaveView {
  id?: string;
  code: string;
  name: string;
  /** Days available this year before use (MC: earned so far; others: entitlement). */
  allowance: number;
  used: number;
  pending: number;
  balance: number;
}

export interface LeaveBalanceView {
  al: AnnualLeaveView | null;
  /** Off In Lieu (AL_OT): days earned by working off days, used like annual leave. */
  offInLieu: { earned: number; used: number; pending: number; balance: number } | null;
  /** Interns have no MC: `mc` is null and `mcNone` is true. */
  mc: SimpleLeaveView | null;
  mcNone: boolean;
  npl: { cap: number; used: number; pending: number; paidBack: number; balance: number } | null;
  others: SimpleLeaveView[];
}

const num = (v: { toString(): string } | number | null | undefined) => (v == null ? 0 : Number(v));

export function buildLeaveBalanceView(
  rows: LeaveViewRow[],
  profile: LeaveProfile | null,
  npl: NplStatus | null,
  asOf: Date = new Date(),
): LeaveBalanceView {
  const view: LeaveBalanceView = { al: null, offInLieu: null, mc: null, mcNone: !!profile?.isIntern, npl: null, others: [] };

  for (const b of rows) {
    const code = b.leaveType.code;
    const used = num(b.used);
    const pending = num(b.pending);
    const { available, proRated } = leaveBalanceAvailable(b, profile, npl, asOf);

    if (code === "AL") {
      const contract = !!b.periodStart && !!b.periodEnd;
      // An internship pool covering today wins over a calendar-year row.
      if (!contract && view.al?.period) continue;
      view.al = {
        yearly: num(b.entitlement),
        months: contract
          ? contractMonthsServed(b.periodStart!, b.periodEnd!, asOf)
          : monthsServedThisYear(profile?.startDate, asOf, profile?.endDate),
        period: contract
          ? { start: b.periodStart!.toISOString().slice(0, 10), end: b.periodEnd!.toISOString().slice(0, 10) }
          : null,
        earned: proRated ?? 0,
        carriedOver: num(b.carriedOver),
        used,
        pending,
        balance: available,
      };
    } else if (code === "AL_OT") {
      view.offInLieu = { earned: num(b.earned), used: used + num(b.autoDeducted), pending, balance: available };
    } else if (isMedicalLeaveCode(code)) {
      if (profile?.isIntern) continue;
      const prev = view.mc;
      view.mc = {
        id: b.id, code, name: "Medical Leave (MC)",
        allowance: (prev?.allowance ?? 0) + (proRated ?? 0) + num(b.carriedOver),
        used: (prev?.used ?? 0) + used,
        pending: (prev?.pending ?? 0) + pending,
        balance: (prev?.balance ?? 0) + available,
      };
    } else if (code === NPL_CODE) {
      continue; // from `npl` below: the cap and paybacks, not the row
    } else {
      view.others.push({
        id: b.id, code, name: b.leaveType.name,
        allowance: num(b.entitlement) + num(b.carriedOver), used, pending, balance: available,
      });
    }
  }

  if (npl) {
    view.npl = { cap: npl.cap, used: npl.used, pending: npl.pending, paidBack: npl.paidBack ?? 0, balance: npl.remaining };
  }
  view.others.sort((a, b) => a.name.localeCompare(b.name));
  return view;
}

/**
 * The balances as at the END of a month, that month counted as served (the Monthly Payslip email, Alfred,
 * 26 Dec 2026). December's payslip goes out in January, after the reset: by then "today" is the new year's
 * balance. The shared calculator counts months inside one calendar year and so never reaches 12, so for
 * December the calendar-year rows take the whole-year figure, the one the January rollover carries from.
 * `rows` and `npl` must be those of the month's own year.
 */
export function buildMonthEndBalanceView(
  rows: LeaveViewRow[],
  profile: LeaveProfile | null,
  npl: NplStatus | null,
  year: number,
  month: number,
): LeaveBalanceView {
  const view = buildLeaveBalanceView(rows, profile, npl, new Date(year, month, 1));
  if (month !== 12) return view;
  const months = monthsEmployedInYear(profile?.startDate, year, profile?.endDate);
  if (view.al && !view.al.period) {
    const { yearly, carriedOver, used, pending } = view.al;
    const earned = computeAlFullEntitlement(profile?.startDate, profile?.monthlyLeaveRate, yearly, profile?.endDate, year);
    view.al = { ...view.al, months, earned, balance: earned + carriedOver - used - pending };
  }
  if (view.mc) {
    const allowance = rows
      .filter((r) => isMedicalLeaveCode(r.leaveType.code))
      .reduce((t, r) => t + prorateByMonths(mcAnnualEntitlement(num(r.entitlement), !!profile?.isIntern), months) + num(r.carriedOver), 0);
    view.mc = { ...view.mc, allowance, balance: allowance - view.mc.used - view.mc.pending };
  }
  return view;
}

/** "1 day", "2 days", "0.5 day" — never "1 days". */
export function dayCount(n: number): string {
  const r = Math.round(n * 100) / 100;
  return `${r} ${r === 1 || r === 0.5 ? "day" : "days"}`;
}

/** The one line that says how the annual leave balance is worked out, e.g. "7 days/yr × 7 months ÷ 12 = 4 earned". */
export function alWorking(al: AnnualLeaveView): string {
  const earned = `${al.yearly} × ${al.months} month${al.months === 1 ? "" : "s"} ÷ 12 = ${dayCount(al.earned)} earned`;
  const parts = [earned];
  if (al.carriedOver) parts.push(`+ ${dayCount(al.carriedOver)} carried over`);
  parts.push(`− ${dayCount(al.used)} used`);
  if (al.pending) parts.push(`− ${dayCount(al.pending)} pending`);
  return parts.join(" ");
}
