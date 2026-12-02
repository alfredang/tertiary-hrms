import { describe, it, expect } from "vitest";
import { earnsOffInLieu, offInLieuProblem } from "@/lib/off-in-lieu";

// Alfred, 27 Nov 2026: Off In Lieu = a public holiday on the person's working day, worked.
// Weekends and other off days worked are Paybacks.
const holidays = new Set(["2026-12-25", "2026-11-08"]); // Fri 25 Dec; Sun 8 Nov (Deepavali)
const monFri = [1, 2, 3, 4, 5];

describe("Off In Lieu", () => {
  it("a public holiday on a working day earns it", () => {
    expect(earnsOffInLieu(monFri, "2026-12-25", holidays)).toBe(true);
  });
  it("a weekend is a Payback, not Off In Lieu", () => {
    expect(offInLieuProblem(monFri, "2026-10-24", holidays)).toMatch(/not a public holiday.*Payback/);
  });
  it("a public holiday on an off day is a Payback", () => {
    expect(offInLieuProblem(monFri, "2026-11-08", holidays)).toMatch(/off day.*Payback/);
    // Someone who works Sundays earns it on the same holiday.
    expect(earnsOffInLieu([2, 3, 4, 5, 7], "2026-11-08", holidays)).toBe(true);
  });
  it("a holiday on a weekly off day (Friday off) is a Payback", () => {
    expect(earnsOffInLieu([1, 2, 3, 4], "2026-12-25", holidays)).toBe(false);
  });
});
