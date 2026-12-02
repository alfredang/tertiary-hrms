// Off In Lieu vs Payback (Alfred, 27 Nov 2026). Pure rules, shared by the admin log, timesheet
// approval and the tests.
//
//   Off In Lieu  a PUBLIC HOLIDAY that falls on one of the person's own working days
//                (Employee.workdays, default Mon–Fri), and they worked it → a day off later.
//   Payback      any other off day worked (a weekend, a weekly off day, or a public holiday on an
//                off day) → pays back a No Pay Leave day (src/lib/npl-payback.ts, /leave/payback).
//
// The weekend "OT" log is no longer used: weekend work is a Payback.
import { isScheduledWorkday } from "@/lib/attendance-policy";
import { dateOnly, prettyDay } from "@/lib/npl-payback";

/** Why working `date` (YYYY-MM-DD) does not earn Off In Lieu for this person, or null when it does. */
export function offInLieuProblem(
  workdays: number[] | null | undefined,
  date: string,
  holidays: ReadonlySet<string>,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose the date worked.";
  if (!holidays.has(date)) {
    return `${prettyDay(date)} is not a public holiday. Off In Lieu is only for working a public holiday; ` +
      "a weekend or off day worked is a Payback (it pays back No Pay Leave).";
  }
  if (!isScheduledWorkday(workdays, dateOnly(date))) {
    return `${prettyDay(date)} is a public holiday on an off day. Off In Lieu is only for a public holiday ` +
      "that falls on a working day; working an off day is a Payback (it pays back No Pay Leave).";
  }
  return null;
}

/** True when working `date` earns Off In Lieu for this person. */
export function earnsOffInLieu(workdays: number[] | null | undefined, date: string, holidays: ReadonlySet<string>): boolean {
  return offInLieuProblem(workdays, date, holidays) === null;
}
