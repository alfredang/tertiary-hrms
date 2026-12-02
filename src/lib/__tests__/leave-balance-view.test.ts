import { describe, it, expect } from "vitest";
import { buildLeaveBalanceView, alWorking, dayCount, type LeaveViewRow } from "@/lib/leave-balance-view";
import { nplStatus } from "@/lib/leave-policy";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const row = (code: string, f: Partial<LeaveViewRow> = {}): LeaveViewRow => ({
  entitlement: 0, carriedOver: 0, used: 0, pending: 0, earned: 0, autoDeducted: 0,
  leaveType: { code, name: code, defaultDays: 0 }, ...f,
});
const intern = { startDate: d("2026-04-01"), endDate: d("2027-03-31"), monthlyLeaveRate: null, isIntern: true };

// Alfred, 26 Nov 2026: Femina and Amanda, internship 1 Apr 2026 – 31 Mar 2027, 7 days of paid annual
// leave for the whole internship; earned so far = months served × 7 / 12, rounded down.
describe("internship AL pool", () => {
  const pool = { entitlement: 7, periodStart: d("2026-04-01"), periodEnd: d("2027-03-31") };

  it("26 Nov 2026: 7 months served → 4 earned; Femina used 2 → 2 left", () => {
    const v = buildLeaveBalanceView([row("AL", { ...pool, used: 2 })], intern, nplStatus(14, 13, 0), d("2026-11-26"));
    expect(v.al).toMatchObject({ yearly: 7, months: 7, earned: 4, used: 2, balance: 2 });
    expect(v.al?.period).toEqual({ start: "2026-04-01", end: "2027-03-31" });
    expect(alWorking(v.al!)).toBe("7 × 7 months ÷ 12 = 4 days earned − 2 days used");
  });

  it("does not reset on 1 January: 10 months by 1 Feb 2027 → 5 earned", () => {
    const v = buildLeaveBalanceView([row("AL", { ...pool, used: 2 })], intern, null, d("2027-02-01"));
    expect(v.al).toMatchObject({ months: 10, earned: 5, balance: 3 });
  });

  it("the whole internship earns exactly 7", () => {
    const v = buildLeaveBalanceView([row("AL", pool)], intern, null, d("2027-04-01"));
    expect(v.al).toMatchObject({ months: 12, earned: 7 });
  });

  it("an internship pool wins over a calendar-year AL row", () => {
    const v = buildLeaveBalanceView([row("AL", { ...pool, used: 2 }), row("AL", { entitlement: 5 })], intern, null, d("2027-01-05"));
    expect(v.al?.yearly).toBe(7);
  });

  it("interns have no MC; No Pay Leave comes from the 14-day cap", () => {
    const v = buildLeaveBalanceView([row("MC", { entitlement: 14 }), row("NPL", { entitlement: 14, used: 99 })], intern, nplStatus(14, 13, 0));
    expect(v.mc).toBeNull();
    expect(v.mcNone).toBe(true);
    expect(v.npl).toMatchObject({ cap: 14, used: 13, balance: 1 });
  });
});

describe("dayCount", () => {
  it("never says 1 days", () => {
    expect(dayCount(1)).toBe("1 day");
    expect(dayCount(0)).toBe("0 days");
    expect(dayCount(2.5)).toBe("2.5 days");
  });
});
