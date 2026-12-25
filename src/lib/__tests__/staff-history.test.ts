import { describe, expect, it } from "vitest";
import { buildHistory, jobChanges, money, payChanges, payTitle, type HistoryItem } from "@/lib/staff-history";

const stored = (over: Partial<HistoryItem>): HistoryItem => ({
  id: "h1", date: "2026-12-01", type: "PAY", title: "x", detail: null, amountFrom: null, amountTo: null, createdBy: "Alfred Ang", auto: false, ...over,
});

describe("pay changes", () => {
  it("names a raise, a reduction and a first salary", () => {
    expect(payTitle(3500, 3800)).toBe("Pay raise: +$300 a month");
    expect(payTitle("3800.00", "3500")).toBe("Pay reduced: -$300 a month");
    expect(payTitle(null, 3500)).toBe("Pay set: $3,500 a month");
    expect(money("3500.5")).toBe("$3,500.50");
  });

  it("records only what changed, and leaves out a field that was not sent", () => {
    expect(payChanges({ basicSalary: 3500, allowances: 0 }, { basicSalary: 3800, allowances: 0 }, false)).toEqual([
      { type: "PAY", title: "Pay raise: +$300 a month", detail: "Base salary", amountFrom: "3500.00", amountTo: "3800.00" },
    ]);
    expect(payChanges({ basicSalary: 3500 }, { basicSalary: "3500.00" }, false)).toEqual([]);
    expect(payChanges({ basicSalary: 3500, allowances: 100 }, {}, false)).toEqual([]);
  });

  it("calls an intern's pay an allowance", () => {
    const [c] = payChanges({ basicSalary: 0, allowances: 600 }, { basicSalary: 0, allowances: 1000 }, true);
    expect(c.title).toBe("Allowance raise: +$400 a month");
  });
});

describe("job and status changes", () => {
  it("records each field that changed with its old value", () => {
    const before = { status: "ACTIVE", position: "Executive", employmentType: "PART_TIME", department: "Admin" };
    expect(jobChanges(before, { ...before })).toEqual([]);
    expect(jobChanges(before, { status: "RESIGNED", position: "Manager", employmentType: "FULL_TIME", department: "Admin" })).toEqual([
      { type: "STATUS", title: "Status: Resigned", detail: "Before: Active" },
      { type: "JOB", title: "Job function: Manager", detail: "Before: Executive" },
      { type: "JOB", title: "Employment type: Full Time", detail: "Before: Part Time" },
    ]);
  });
});

describe("the history of a person", () => {
  const person = { status: "ACTIVE", employmentType: "FULL_TIME", startDate: new Date("2026-01-05T00:00:00Z"), endDate: null, probationStatus: "PASSED", probationEnd: new Date("2026-04-04T00:00:00Z"), probationDecidedAt: null };

  it("puts joining and an earlier probation from the record under the stored changes, newest first", () => {
    const h = buildHistory(person, [stored({ title: "Pay raise: +$300 a month" })]);
    expect(h.map((i) => [i.date, i.title])).toEqual([
      ["2026-12-01", "Pay raise: +$300 a month"],
      ["2026-04-04", "Passed probation"],
      ["2026-01-05", "Joined the company"],
    ]);
    expect(h[1].id).toBeNull();
  });

  it("does not show a stored probation or departure twice", () => {
    const left = { ...person, status: "RESIGNED", endDate: new Date("2026-11-30T00:00:00Z") };
    expect(buildHistory(left, []).map((i) => i.title)[0]).toBe("Left the company: Resigned");
    const h = buildHistory(left, [stored({ type: "STATUS", title: "Status: Resigned" }), stored({ id: "h2", type: "PROBATION", title: "Passed probation" })]);
    expect(h).toHaveLength(3);
  });

  it("does not say someone passed a probation they left before the end of", () => {
    const h = buildHistory({ ...person, status: "RESIGNED", endDate: new Date("2026-02-28T00:00:00Z") }, []);
    expect(h.map((i) => i.title)).toEqual(["Left the company: Resigned", "Joined the company"]);
  });

  it("shows an intern's start and end, and no probation", () => {
    const h = buildHistory({ ...person, employmentType: "INTERN", status: "INACTIVE", endDate: new Date("2026-06-30T00:00:00Z") }, []);
    expect(h.map((i) => i.title)).toEqual(["Internship ended", "Started internship"]);
  });
});
