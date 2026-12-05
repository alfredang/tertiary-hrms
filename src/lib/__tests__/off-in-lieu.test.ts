import { describe, it, expect } from "vitest";
import { earnsOffInLieu, offDayType, offInLieuProblem } from "@/lib/off-in-lieu";

// 5 Dec 2026: Off In Lieu = any off day worked (weekend, weekly off day or public holiday).
// A normal working day never earns it.
const holidays = new Set(["2026-12-25", "2026-11-08"]); // Fri 25 Dec; Sun 8 Nov (Deepavali)
const monFri = [1, 2, 3, 4, 5];

describe("Off In Lieu", () => {
  it("a public holiday on a working day earns it", () => {
    expect(earnsOffInLieu(monFri, "2026-12-25", holidays)).toBe(true);
  });
  it("a weekend earns it", () => {
    expect(earnsOffInLieu(monFri, "2026-10-24", holidays)).toBe(true); // Sat
    expect(earnsOffInLieu(monFri, "2026-12-05", holidays)).toBe(true); // Sat
  });
  it("a public holiday on an off day earns it", () => {
    expect(earnsOffInLieu(monFri, "2026-11-08", holidays)).toBe(true);
  });
  it("a weekly off day on a weekday earns it", () => {
    expect(earnsOffInLieu([1, 2, 3, 4], "2026-12-04", holidays)).toBe(true); // Fri off
  });
  it("a normal working day does not", () => {
    expect(offInLieuProblem(monFri, "2026-12-03", holidays)).toMatch(/normal working days/);
  });
  it("labels the day type", () => {
    expect(offDayType("2026-12-25", holidays)).toBe("PUBLIC_HOLIDAY");
    expect(offDayType("2026-12-05", holidays)).toBe("WEEKEND");
    expect(offDayType("2026-12-04", holidays)).toBe("OTHER");
  });
});
