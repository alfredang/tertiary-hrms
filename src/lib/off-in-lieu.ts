// Off In Lieu vs Payback. Pure rules, shared by the admin log, timesheet approval and the tests.
//
//   Off In Lieu  ANY off day worked (a weekend, the person's weekly off day, or a public holiday),
//                approved by an admin → 8h = 1 day, 4h = half a day off later
//                (Femina, 5 Dec 2026; replaces the 27 Nov rule "public holiday on a working day only").
//   Payback      optional (interns): the person may instead pick an off day worked to pay back a No
//                Pay Leave or MC day (src/lib/npl-payback.ts, /leave/payback). When that payback is
//                approved, the day's Off In Lieu credit is released (releaseOffInLieu) so one day never
//                counts twice.
import { isOffDayFor, prettyDay } from "@/lib/npl-payback";

/** Why working `date` (YYYY-MM-DD) does not earn Off In Lieu for this person, or null when it does. */
export function offInLieuProblem(
  workdays: number[] | null | undefined,
  date: string,
  holidays: ReadonlySet<string>,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose the date worked.";
  if (!isOffDayFor(workdays, date, holidays)) {
    return `${prettyDay(date)} is one of the person's normal working days. Off In Lieu is for working an off day ` +
      "(a weekend, a weekly off day or a public holiday).";
  }
  return null;
}

/** True when working `date` earns Off In Lieu for this person. */
export function earnsOffInLieu(workdays: number[] | null | undefined, date: string, holidays: ReadonlySet<string>): boolean {
  return offInLieuProblem(workdays, date, holidays) === null;
}

/** OtWorkLog.type for an off day worked (OTHER = a weekly off day on a weekday). */
export function offDayType(date: string, holidays: ReadonlySet<string>): "PUBLIC_HOLIDAY" | "WEEKEND" | "OTHER" {
  if (holidays.has(date)) return "PUBLIC_HOLIDAY";
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6 ? "WEEKEND" : "OTHER";
}
