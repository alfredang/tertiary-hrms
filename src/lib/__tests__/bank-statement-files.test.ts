import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/drive", () => ({ getDriveClient: vi.fn(), isDriveAuthRevoked: () => false, DRIVE_REAUTH_HINT: "" }));

import { BANK_STATEMENTS_PER_PAGE, dayParam, inDateRange, pageOf, sortStatementFiles, statementPeriod } from "@/lib/bank-statement-files";

// Bank Statements page (Alfred, 17 Dec 2026): start and end date of each file, 30 a page.
describe("bank statement files", () => {
  it("takes the first and last transaction date as the period", () => {
    expect(statementPeriod([{ paymentDate: "2026-05-18" }, { paymentDate: "2026-05-02" }, { paymentDate: "2026-05-11T00:00:00.000Z" }]))
      .toEqual({ start: "2026-05-02", end: "2026-05-18" });
    expect(statementPeriod([{ paymentDate: "2026-05-18" }])).toEqual({ start: "2026-05-18", end: "2026-05-18" });
  });

  it("has no period for a file with no dated rows", () => {
    expect(statementPeriod([])).toBeNull();
    expect(statementPeriod([{ paymentDate: "not a date" }])).toBeNull();
  });

  it("lists the latest upload first, then by name", () => {
    const sorted = sortStatementFiles([
      { name: "b.xls", uploadedAt: "2026-05-18T01:00:00Z" },
      { name: "c.xls", uploadedAt: "2026-06-01T01:00:00Z" },
      { name: "a.xls", uploadedAt: "2026-05-18T01:00:00Z" },
      { name: "z.xls", uploadedAt: null },
    ]);
    expect(sorted.map((f) => f.name)).toEqual(["c.xls", "a.xls", "b.xls", "z.xls"]);
  });

  it("shows 30 statements a page", () => {
    expect(BANK_STATEMENTS_PER_PAGE).toBe(30);
    const files = Array.from({ length: 49 }, (_, i) => i);
    expect(pageOf(files, 1)).toMatchObject({ page: 1, totalPages: 2, total: 49 });
    expect(pageOf(files, 1).items).toHaveLength(30);
    expect(pageOf(files, 2).items).toHaveLength(19);
    expect(pageOf(files, 2).items[0]).toBe(30);
  });

  it("keeps the page inside what exists", () => {
    const files = Array.from({ length: 49 }, (_, i) => i);
    expect(pageOf(files, 9).page).toBe(2);
    expect(pageOf(files, 0).page).toBe(1);
    expect(pageOf(files, Number.NaN).page).toBe(1);
    expect(pageOf([], 3)).toMatchObject({ page: 1, totalPages: 1, total: 0, items: [] });
  });

  // Date range filter (Alfred, 17 Dec 2026): statements whose dates overlap the range.
  const files = [
    { name: "dec", periodStart: "2026-12-05", periodEnd: "2026-12-13" },
    { name: "nov-dec", periodStart: "2026-11-28", periodEnd: "2026-12-06" },
    { name: "nov", periodStart: "2026-11-14", periodEnd: "2026-11-21" },
    { name: "unread", periodStart: null, periodEnd: null },
  ];
  const names = (from: string | null, to: string | null) => inDateRange(files, from, to).map((f) => f.name);

  it("keeps the statements whose dates overlap the range", () => {
    expect(names("2026-12-01", "2026-12-31")).toEqual(["dec", "nov-dec"]);
    expect(names("2026-11-21", "2026-11-21")).toEqual(["nov"]);
    expect(names("2026-11-22", "2026-11-27")).toEqual([]);
  });

  it("takes an open end, a swapped range and no range", () => {
    expect(names("2026-12-07", null)).toEqual(["dec"]);
    expect(names(null, "2026-11-27")).toEqual(["nov"]);
    expect(names("2026-12-31", "2026-12-01")).toEqual(["dec", "nov-dec"]);
    expect(names(null, null)).toEqual(["dec", "nov-dec", "nov", "unread"]);
  });

  it("reads only a real day from the address", () => {
    expect(dayParam("2026-12-05")).toBe("2026-12-05");
    expect(dayParam("2026-02-30")).toBeNull();
    expect(dayParam("5 Dec 2026")).toBeNull();
    expect(dayParam(undefined)).toBeNull();
  });
});
