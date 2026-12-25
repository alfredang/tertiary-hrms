import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { parseMonth, payMonthDayCounts, payMonthLeaveFigures } from "../pay-month-summary";
import { staffNoPayMcDays } from "../leave-month-figures";

const u = (s: string) => new Date(`${s}T00:00:00Z`);
const req = (code: string, start: string, end: string, days: number, reason: string | null = null) => ({
  code, reason, startDate: u(start), endDate: u(end), days,
});

describe("payMonthLeaveFigures (Alfred, 26 Nov 2026)", () => {
  const rows = [
    req("AL", "2026-09-30", "2026-10-02", 3), // Wed–Fri: 1 day in Sep, 2 in Oct
    req("NPL", "2026-10-05", "2026-10-05", 1),
    req("NPL", "2026-10-06", "2026-10-07", 2, "Sick leave (MC) — fever"),
    req("MC", "2026-10-08", "2026-10-08", 0.5),
  ];
  it("interns: converted MC and MC requests are No Pay MC", () => {
    expect(payMonthLeaveFigures(rows, true, 10, 2026)).toEqual({ annualLeaveDays: 2, noPayLeaveDays: 1, mcDays: 2.5 });
  });
  it("staff: every No Pay Leave counts as such; MC is paid MC", () => {
    expect(payMonthLeaveFigures(rows, false, 10, 2026)).toEqual({ annualLeaveDays: 2, noPayLeaveDays: 3, mcDays: 0.5 });
  });
  it("staff on probation: the unpaid MC is shown on its own, and payroll still deducts it (25 Dec 2026)", () => {
    expect(staffNoPayMcDays(rows, false, 10, 2026)).toBe(2);
    expect(payMonthLeaveFigures(rows, false, 10, 2026).noPayLeaveDays).toBe(3);
    expect(staffNoPayMcDays(rows, true, 10, 2026)).toBe(0);
  });
  it("splits a leave across months by working days", () => {
    expect(payMonthLeaveFigures(rows, false, 9, 2026).annualLeaveDays).toBe(1);
  });
  it("skips public holidays", () => {
    expect(payMonthLeaveFigures([req("NPL", "2026-10-05", "2026-10-06", 1)], false, 10, 2026, new Set(["2026-10-05"])).noPayLeaveDays).toBe(1);
  });
  it("parses months", () => {
    expect(parseMonth("2026-09")).toEqual({ year: 2026, month: 9 });
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth(null)).toBeNull();
  });
});

describe("payMonthDayCounts (Alfred, 2 Dec 2026)", () => {
  it("counts time-off dates once, sums hours, and counts clocked-in dates in the month only", () => {
    const timeOff = [
      { date: u("2026-10-05"), hours: 2 },
      { date: u("2026-10-05"), hours: 1.5 },
      { date: u("2026-10-20"), hours: 3 },
      { date: u("2026-11-02"), hours: 4 },
    ];
    const punches = [
      { date: u("2026-10-01"), clockIn: u("2026-10-01") },
      { date: u("2026-10-02"), clockIn: null },
      { date: u("2026-10-31"), clockIn: u("2026-10-31") },
      { date: u("2026-09-30"), clockIn: u("2026-09-30") },
    ];
    expect(payMonthDayCounts(timeOff, punches, 10, 2026)).toEqual({ timeOffDays: 2, timeOffHours: 6.5, clockDays: 2 });
    expect(payMonthDayCounts([], [], 10, 2026)).toEqual({ timeOffDays: 0, timeOffHours: 0, clockDays: 0 });
  });
});
