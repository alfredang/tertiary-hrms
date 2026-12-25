// Detail lines for a calendar event (Alfred, 20 Nov 2026): what the hover card and the day agenda
// show under the title, e.g. the reason given for an MC. Built on the server from the leave or
// time-off request, so the client only renders label / value pairs.

import { INTERN_MC_REASON_PREFIX } from "@/lib/leave-month-figures";

export type CalendarDetail = { label: string; value: string };

const sgDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });

/** A @db.Date (UTC midnight) as "2 Nov 2026", or "Sat, 7 Nov 2026" with the weekday. */
const utcDay = (d: Date, weekday = false) =>
  d.toLocaleDateString("en-GB", { ...(weekday ? { weekday: "short" as const } : {}), day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim();

/** "1 day", "0.5 day", "3 days". */
export function dayCount(days: number): string {
  return `${days} ${days <= 1 ? "day" : "days"}`;
}

/** What the calendar calls a sick leave with no pay (Alfred, 25 Dec 2026). */
export const NO_PAY_MC_LABEL = "No Pay MC";

/**
 * The leave's name on the calendar. An MC of an intern, or of staff on probation, is filed as No Pay
 * Leave with a reason starting "Sick leave (MC)": it reads "No Pay MC", so it is not taken for
 * ordinary No Pay Leave. Wording only: type, colour, balance and pay stay No Pay Leave.
 */
export function leaveDisplayName(leaveType: { code: string; name: string }, reason?: string | null): string {
  const noPayMc = leaveType.code.toUpperCase() === "NPL" && (reason ?? "").trim().startsWith(INTERN_MC_REASON_PREFIX);
  return noPayMc ? NO_PAY_MC_LABEL : leaveType.name;
}

/** A stored leave title ("NAME - No Pay Leave") with the leave's name as the calendar shows it. */
export function leaveEventTitle(title: string, typeName: string, displayName: string): string {
  return typeName !== displayName && title.endsWith(typeName) ? title.slice(0, -typeName.length) + displayName : title;
}

export function leaveDetails(r: {
  leaveTypeName: string;
  startDate: Date;
  endDate: Date;
  days: number;
  dayType?: string | null;
  halfDayPosition?: string | null;
  reason?: string | null;
  hasDocument?: boolean;
  /** Medical leave: say whether an MC was uploaded. */
  medical?: boolean;
  /** No Pay Leave: approved paybacks (an off day worked instead), one line each. */
  paybacks?: { nplDate: Date; workDate: Date; days: number }[];
}): CalendarDetail[] {
  const from = sgDate(r.startDate);
  const to = sgDate(r.endDate);
  const half =
    r.dayType === "AM_HALF" ? " (AM half)"
    : r.dayType === "PM_HALF" ? " (PM half)"
    : r.halfDayPosition ? ` (half on ${r.halfDayPosition} day)`
    : "";
  return [
    { label: "Type", value: r.leaveTypeName },
    { label: "Dates", value: from === to ? from : `${from} – ${to}` },
    { label: "Days", value: `${dayCount(r.days)}${half}` },
    { label: "Reason", value: clean(r.reason) || "No reason given" },
    ...(r.medical ? [{ label: "MC", value: r.hasDocument ? "Uploaded" : "Not uploaded" }] : []),
    ...(r.paybacks ?? []).map((p) => ({
      label: "Paid back",
      value: `${utcDay(p.nplDate)}${p.days < 1 ? " (half day)" : ""}: worked ${utcDay(p.workDate, true)}`,
    })),
  ];
}

export function timeOffDetails(t: {
  offDay: boolean;
  startTime: string;
  endTime: string;
  hours: number;
  reasonLabel: string;
  reasonDetail?: string | null;
}): CalendarDetail[] {
  if (t.offDay) {
    const note = clean(t.reasonDetail);
    return [{ label: "Type", value: "Off Day (full day)" }, ...(note ? [{ label: "Reason", value: note }] : [])];
  }
  const detail = clean(t.reasonDetail);
  return [
    { label: "Time", value: `${t.startTime} – ${t.endTime}` },
    { label: "Hours", value: `${t.hours} h` },
    { label: "Reason", value: detail ? `${t.reasonLabel}: ${detail}` : t.reasonLabel },
  ];
}
