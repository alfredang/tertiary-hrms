import { describe, it, expect } from "vitest";
import {
  ccpView,
  defaultProbationPeriod,
  initialProbation,
  isOnProbation,
  isProbationExempt,
  periodEnd,
  probationApplies,
  probationFilesAsNpl,
  probationReviewDate,
  probationReviewDue,
  probationView,
  PROBATION_EXEMPT_EMAILS,
} from "@/lib/probation";
import { ELEVATED_ROLE_HOLDERS } from "@/lib/role-policy";

// Probation and CCP (Alfred, 16 Dec 2026).
describe("probation period", () => {
  it("is 3 months from the start date by default, ending the day before the same date", () => {
    expect(defaultProbationPeriod(new Date("2026-10-07T00:00:00Z"))).toEqual({ start: "2026-10-07", end: "2027-01-06" });
    expect(defaultProbationPeriod("2026-08-28")).toEqual({ start: "2026-08-28", end: "2026-11-27" });
    expect(defaultProbationPeriod("2026-09-01", 6)).toEqual({ start: "2026-09-01", end: "2027-02-28" });
    expect(defaultProbationPeriod(null)).toBeNull();
    expect(defaultProbationPeriod("2026-09-01", 0)).toBeNull();
  });

  it("clamps to the month's last day", () => {
    expect(periodEnd("2026-11-30", 3)).toBe("2027-02-27");
    expect(periodEnd("2026-01-31", 1)).toBe("2026-02-27");
    expect(periodEnd("2026-01-01", 12)).toBe("2026-12-31");
  });

  it("exempts exactly the two directors, who are the two admins", () => {
    const admins = Object.entries(ELEVATED_ROLE_HOLDERS).filter(([, r]) => r.includes("ADMIN")).map(([e]) => e).sort();
    expect([...PROBATION_EXEMPT_EMAILS].sort()).toEqual(admins);
    expect(isProbationExempt("AngCH@tertiaryinfotech.com")).toBe(true);
    expect(isProbationExempt("deepa@tertiaryinfotech.com")).toBe(false);
  });

  it("applies to staff only: not interns, not directors", () => {
    expect(probationApplies({ email: "deepa@tertiaryinfotech.com" })).toBe(true);
    expect(probationApplies({ email: "x@gmail.com", isIntern: true })).toBe(false);
    expect(probationApplies({ email: "tansc@tertiaryinfotech.com" })).toBe(false);
  });

  it("starts staff on probation, and as passed once the default period is already over", () => {
    expect(initialProbation({ email: "deepa@tertiaryinfotech.com", startDate: "2026-10-07" }, 3, "2026-12-16"))
      .toEqual({ start: "2026-10-07", end: "2027-01-06", status: "ON_PROBATION" });
    expect(initialProbation({ email: "danny@tertiaryinfotech.com", startDate: "2026-08-28" }, 3, "2026-12-16"))
      .toEqual({ start: "2026-08-28", end: "2026-11-27", status: "PASSED" });
    expect(initialProbation({ email: "angch@tertiaryinfotech.com", startDate: "2024-01-01" }, 3, "2026-12-16"))
      .toEqual({ start: null, end: null, status: null });
    expect(initialProbation({ email: "i@gmail.com", isIntern: true, startDate: "2026-10-07" }, 3, "2026-12-16").status).toBeNull();
    expect(initialProbation({ email: "s@tertiaryinfotech.com", startDate: null }, 3, "2026-12-16").status).toBe("PASSED");
  });
});

describe("probation status", () => {
  const deepa = { email: "deepa@tertiaryinfotech.com", probationStart: "2026-10-07", probationEnd: "2027-01-06", probationStatus: "ON_PROBATION" };

  it("is on probation, with unpaid leave, through the last day", () => {
    const v = probationView(deepa, "2026-12-16");
    expect(v.phase).toBe("ON_PROBATION");
    expect(v.restricted).toBe(true);
    expect(v.daysLeft).toBe(22);
    expect(probationView(deepa, "2027-01-06")).toMatchObject({ phase: "ON_PROBATION", daysLeft: 1, restricted: true });
  });

  it("stays unpaid after the end date until a director decides", () => {
    const v = probationView(deepa, "2027-01-07");
    expect(v.phase).toBe("REVIEW_DUE");
    expect(v.restricted).toBe(true);
    expect(isOnProbation(deepa, "2027-01-07")).toBe(true);
  });

  it("ends with a pass, and a fail is not a leave restriction (the account is terminated)", () => {
    expect(probationView({ ...deepa, probationStatus: "PASSED" }, "2026-12-16")).toMatchObject({ phase: "PASSED", restricted: false });
    expect(probationView({ ...deepa, probationStatus: "FAILED" }, "2026-12-16")).toMatchObject({ phase: "FAILED", restricted: false });
  });

  it("never restricts directors, interns, or staff with no probation on file", () => {
    expect(isOnProbation({ ...deepa, email: "angch@tertiaryinfotech.com" }, "2026-12-16")).toBe(false);
    expect(isOnProbation({ ...deepa, isIntern: true }, "2026-12-16")).toBe(false);
    expect(isOnProbation({ email: "s@tertiaryinfotech.com" }, "2026-12-16")).toBe(false);
    expect(probationView({ ...deepa, probationStart: "2027-02-01", probationEnd: "2027-04-30" }, "2026-12-16")).toMatchObject({ phase: "NOT_STARTED", restricted: false });
  });

  it("files every leave type as No Pay Leave except No Pay Leave itself and Off In Lieu", () => {
    for (const code of ["AL", "MC", "SL", "CL", "ML", "PL"]) expect(probationFilesAsNpl(code)).toBe(true);
    expect(probationFilesAsNpl("NPL")).toBe(false);
    expect(probationFilesAsNpl("AL_OT")).toBe(false);
    expect(probationFilesAsNpl(undefined)).toBe(false);
  });

  it("asks the directors 7 days before the period ends, then again every 7 days", () => {
    const at = (iso: string) => new Date(iso);
    expect(probationReviewDue(deepa, at("2026-12-29T00:30:00Z"))).toBe(false); // 8 days before the end: not yet
    expect(probationReviewDue(deepa, at("2026-12-30T00:30:00Z"))).toBe(true); // 08:30 SGT, 7 days before 6 Jan
    expect(probationReviewDate("2027-01-06")).toBe("2026-12-30");
    expect(probationReviewDue(deepa, at("2027-01-07T00:30:00Z"))).toBe(true); // ended, never asked
    expect(probationReviewDue({ ...deepa, probationReviewSentAt: at("2027-01-07T00:30:00Z") }, at("2027-01-10T00:30:00Z"))).toBe(false);
    expect(probationReviewDue({ ...deepa, probationReviewSentAt: at("2027-01-07T00:30:00Z") }, at("2027-01-14T00:30:00Z"))).toBe(true);
    expect(probationReviewDue({ ...deepa, probationStatus: "PASSED" }, at("2027-01-07T00:30:00Z"))).toBe(false);
  });
});

describe("Career Conversion Programme", () => {
  it("runs one year from the start date", () => {
    expect(ccpView({ ccp: true, startDate: "2026-10-07" }, "2026-12-16")).toMatchObject({ phase: "ACTIVE", start: "2026-10-07", end: "2027-10-06", label: "CCP" });
    expect(ccpView({ ccp: true, startDate: "2026-06-08" }, "2026-12-16")).toMatchObject({ phase: "ACTIVE", end: "2027-06-07" });
  });

  it("is over once the year has passed", () => {
    expect(ccpView({ ccp: true, startDate: "2024-01-01" }, "2026-12-16")).toMatchObject({ phase: "OVER", end: "2024-12-31", label: "CCP (over)" });
  });

  it("uses own dates when set, and is nothing when not ticked", () => {
    expect(ccpView({ ccp: true, startDate: "2024-01-01", ccpStart: "2026-03-01", ccpEnd: "2027-02-28" }, "2026-12-16")).toMatchObject({ phase: "ACTIVE", start: "2026-03-01", end: "2027-02-28" });
    expect(ccpView({ ccp: false, startDate: "2026-10-07" }, "2026-12-16")).toMatchObject({ ccp: false, phase: "NONE" });
  });
});

// Staff list Status and filter (Alfred, 17 Dec 2026): Confirmed / Probation / Resigned, Terminated, Inactive.
import { probationPeriodLabel, staffStanding } from "@/lib/probation";

describe("staff standing in the Staff list", () => {
  it("is Probation before, during and after the period until a director decides", () => {
    expect(staffStanding("ACTIVE", "NOT_STARTED")).toBe("PROBATION");
    expect(staffStanding("ACTIVE", "ON_PROBATION")).toBe("PROBATION");
    expect(staffStanding("ACTIVE", "REVIEW_DUE")).toBe("PROBATION");
    expect(staffStanding("ON_LEAVE", "ON_PROBATION")).toBe("PROBATION");
  });

  it("is Confirmed once passed, and for people with no probation to serve", () => {
    expect(staffStanding("ACTIVE", "PASSED")).toBe("CONFIRMED");
    expect(staffStanding("ACTIVE", "EXEMPT")).toBe("CONFIRMED");
    expect(staffStanding("ACTIVE", "NONE")).toBe("CONFIRMED");
    expect(staffStanding("ON_LEAVE", "PASSED")).toBe("CONFIRMED");
  });

  it("is Left for anyone resigned, terminated or inactive, whatever the probation says", () => {
    expect(staffStanding("RESIGNED", "PASSED")).toBe("LEFT");
    expect(staffStanding("TERMINATED", "FAILED")).toBe("LEFT");
    expect(staffStanding("INACTIVE", "ON_PROBATION")).toBe("LEFT");
  });

  it("prints the probation start and end dates", () => {
    expect(probationPeriodLabel(new Date("2026-10-07T00:00:00Z"), new Date("2027-01-06T00:00:00Z"))).toBe("7 Oct 2026 – 6 Jan 2027");
    expect(probationPeriodLabel(null, null)).toBe("—");
    expect(probationPeriodLabel(new Date("2026-10-07T00:00:00Z"), null)).toBe("—");
  });
});

// Person page Status (Alfred, 17 Dec 2026): Confirmed / Probation / Terminated / Resigned.
import { statusChoice, statusChoices, statusForChoice } from "@/lib/probation";
describe("person page status", () => {
  const staff = { email: "x@tertiaryinfotech.com", isIntern: false, startDate: "2026-10-07", probationStart: "2026-10-07", probationEnd: "2027-01-06" };
  it("reads Probation while on probation and Confirmed once passed", () => {
    expect(statusChoice("ACTIVE", { ...staff, probationStatus: "ON_PROBATION" }, "2026-12-17")).toBe("PROBATION");
    expect(statusChoice("ACTIVE", { ...staff, probationStatus: "ON_PROBATION" }, "2027-01-20")).toBe("PROBATION");
    expect(statusChoice("ACTIVE", { ...staff, probationStatus: "PASSED" }, "2026-12-17")).toBe("CONFIRMED");
  });
  it("shows Terminated and Resigned as they are, Active for interns, Confirmed for the directors", () => {
    expect(statusChoice("TERMINATED", staff)).toBe("TERMINATED");
    expect(statusChoice("RESIGNED", staff)).toBe("RESIGNED");
    expect(statusChoice("ACTIVE", { ...staff, isIntern: true })).toBe("ACTIVE");
    expect(statusChoice("ACTIVE", { email: "angch@tertiaryinfotech.com" })).toBe("CONFIRMED");
  });
  it("offers Probation only where probation applies", () => {
    expect(statusChoices("CONFIRMED", staff)).toEqual(["CONFIRMED", "PROBATION", "TERMINATED", "RESIGNED"]);
    expect(statusChoices("CONFIRMED", { email: "tansc@tertiaryinfotech.com" })).toEqual(["CONFIRMED", "TERMINATED", "RESIGNED"]);
    expect(statusChoices("ACTIVE", { isIntern: true })).toEqual(["ACTIVE", "TERMINATED", "RESIGNED"]);
    expect(statusChoices("INACTIVE", staff)).toContain("INACTIVE");
  });
  it("saves Confirmed and Probation as an active account", () => {
    expect(statusForChoice("CONFIRMED")).toBe("ACTIVE");
    expect(statusForChoice("PROBATION")).toBe("ACTIVE");
    expect(statusForChoice("TERMINATED")).toBe("TERMINATED");
    expect(statusForChoice("RESIGNED")).toBe("RESIGNED");
  });
});
