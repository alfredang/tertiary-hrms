import { describe, expect, it } from "vitest";
import {
  BANK_IMPORT_JOB, bankImportRun, CLOCK_REMINDER_JOB, clockRun, complianceRun, CPF_UPLOAD_JOB, cpfMonthItem, cpfUploadRun, internEndRun, leaveResetRun,
  morningNoticesRun, PAYROLL_GENERATE_JOB, payrollRun, quickbooksRun, reconciliationFailedRun, reconciliationItem, type ReconciliationRow,
} from "@/lib/job-workflow-rule";
import { ROLLUP_JOB, type RunRow } from "@/lib/workflow-execution-rule";

const at = (s: string) => new Date(s);
const now = at("2027-01-01T01:00:00Z");
const run = (jobId: string, details: unknown, over: Partial<RunRow> = {}): RunRow => ({
  id: "r1", jobId, status: "SUCCESS", trigger: "SCHEDULED", startedAt: at("2027-01-01T00:30:00Z"), finishedAt: at("2027-01-01T00:30:09Z"), details, error: null, ...over,
});
const upload = (jobId: string, details: unknown, over: Partial<RunRow> = {}) => run(jobId, details, { trigger: "MANUAL", ...over });
const states = (e: { steps: { status: string }[] } | null) => e?.steps.map((s) => s.status);

describe("payroll", () => {
  it("names who was not paid, and whether the directors were told", () => {
    const e = payrollRun(run(ROLLUP_JOB, { payroll: "December 2026: 5 created", payrollCpfUploaded: true, payrollErrors: 0, payrollAttention: ["A: no base salary"], payrollDirectorsTold: "sent" }), now);
    expect(e).toMatchObject({ title: "Payroll: December 2026", status: "completed" });
    expect(e?.steps[2].detail).toContain("A: no base salary");
    expect(payrollRun(run(ROLLUP_JOB, { payroll: "December 2026: 5 created", payrollErrors: 1, payrollDirectorsTold: "sent" }), now)?.status).toBe("failed");
    expect(payrollRun(run(ROLLUP_JOB, { payroll: "December 2026: 5 created", payrollDirectorsTold: "failed" }), now)?.status).toBe("failed");
  });
  it("a payroll that broke inside a good roll-up is Failed; other days are not listed", () => {
    expect(payrollRun(run(ROLLUP_JOB, { payroll: "failed: db down" }), now)?.status).toBe("failed");
    expect(payrollRun(run(ROLLUP_JOB, { payroll: "skipped (not the 1st–3rd)" }), now)).toBeNull();
    expect(payrollRun(run(ROLLUP_JOB, null, { status: "FAILED", error: "x" }), now)?.status).toBe("failed");
  });
  it("the tally with CPF is a step: Failed with the names when it does not tally", () => {
    const base = { payroll: "December 2026: 5 created", payrollCpfUploaded: true, payrollDirectorsTold: "sent" };
    const step = (d: object) => payrollRun(run(ROLLUP_JOB, { ...base, ...d }), now)?.steps[3];
    expect(step({ payrollTallyState: "TALLIED", payrollTally: "All 14 staff payslips tally with the CPF statement", payrollTallyIssues: [] })).toMatchObject({ status: "completed", detail: "All 14 staff payslips tally with the CPF statement" });
    expect(step({ payrollTallyState: "NOT_TALLIED", payrollTally: "1 to check, 13 tally", payrollTallyIssues: ["A: not on the CPF statement"] })).toMatchObject({ status: "failed", detail: expect.stringContaining("A: not on the CPF statement") });
    expect(step({ payrollTallyState: "NO_STATEMENT", payrollTally: "No CPF statement uploaded yet", payrollTallyIssues: [] })).toMatchObject({ status: "skipped" });
    expect(step({})).toMatchObject({ status: "skipped", detail: "Not checked in this run" });
  });
  it("Auto-Generate shows who clicked", () => {
    const e = payrollRun(upload(PAYROLL_GENERATE_JOB, { summary: "December 2026: 5 created", cpfUploaded: false, errors: 0, by: "Alfred Ang" }), now);
    expect(e).toMatchObject({ trigger: "Alfred Ang", status: "completed" });
  });
  it("CPF upload: the failure sits on the stage it reached", () => {
    const failed = cpfUploadRun(upload(CPF_UPLOAD_JOB, { stage: "file", file: "a.pdf", month: 12, year: 2026, total: 9 }, { status: "FAILED", error: "Drive said no" }), now);
    expect(states(failed)).toEqual(["completed", "completed", "failed", "waiting", "waiting"]);
    expect(failed.steps[2].detail).toBe("Drive said no");
    const ok = { stage: "write", month: 12, year: 2026, total: 9, matched: 9, unmatched: [], created: 9, updated: 0, errors: 0, problems: [] };
    expect(cpfUploadRun(upload(CPF_UPLOAD_JOB, ok), now)).toMatchObject({ title: "December 2026", status: "completed" });
    const part = cpfUploadRun(upload(CPF_UPLOAD_JOB, { ...ok, matched: 8, unmatched: ["B"] }), now);
    expect(part.status).toBe("failed");
    expect(part.steps[3].detail).toContain("B");
  });
  it("an earlier CPF month is read back from its payslips", () => {
    expect(cpfMonthItem({ month: "2026-11", payslips: 8, filed: true, madeAt: at("2026-11-26T00:00:00Z") })).toMatchObject({ title: "November 2026", status: "completed" });
  });
});

describe("finance", () => {
  it("statement import: saved, nothing new, not on Drive, unreadable", () => {
    const base = { stage: "save", file: "dbs.xlsx", count: 20, drive: true, saved: 12, skipped: 8, verified: true, batchId: "b" };
    expect(bankImportRun(upload(BANK_IMPORT_JOB, base), now)).toMatchObject({ title: "dbs.xlsx", status: "completed" });
    expect(bankImportRun(upload(BANK_IMPORT_JOB, { ...base, saved: 0, skipped: 20 }), now).status).toBe("completed");
    expect(bankImportRun(upload(BANK_IMPORT_JOB, { ...base, drive: false, driveError: "no access" }), now).steps[2]).toMatchObject({ status: "failed", detail: expect.stringContaining("no access") });
    expect(states(bankImportRun(upload(BANK_IMPORT_JOB, { stage: "read", file: "x.xlsx" }, { status: "FAILED", error: "bad" }), now))?.[1]).toBe("failed");
  });
  it("reconciliation: lines left to review do not make it Failed; an unsent email does", () => {
    const row = (over: Partial<ReconciliationRow> = {}): ReconciliationRow => ({
      id: "c1", from: "2026-11-01", to: "2026-11-21", status: "COMPLETED", trigger: "SCHEDULED", createdAt: at("2026-11-23T00:00:00Z"), updatedAt: at("2026-11-24T00:00:00Z"),
      bankCount: 417, qbCount: 300, matched: 276, toReview: 754, error: null, by: null, run: run("weekly-bank-reconciliation", { runId: "c1", emailed: true }), ...over,
    });
    expect(reconciliationItem(row(), now).status).toBe("completed");
    expect(reconciliationItem(row({ run: run("weekly-bank-reconciliation", { runId: "c1", emailed: false }) }), now).status).toBe("failed");
    expect(reconciliationItem(row({ run: null, trigger: "MANUAL", by: "Alfred Ang" }), now)).toMatchObject({ status: "completed", trigger: "Alfred Ang" });
    expect(reconciliationItem(row({ run: null, status: "FAILED", error: "no token" }), now).steps[1]).toMatchObject({ status: "failed", detail: "no token" });
    expect(reconciliationFailedRun(run("weekly-bank-reconciliation", null, { status: "FAILED", error: "no token" }), now).status).toBe("failed");
  });
  it("QuickBooks being down is a Failed check, even though the job itself ran", () => {
    expect(quickbooksRun(run("quickbooks-health", { health: { status: "OK" }, toClear: {} }), now).status).toBe("completed");
    expect(quickbooksRun(run("quickbooks-health", { health: { status: "FAIL", message: "token expired", alerted: true } }), now).status).toBe("failed");
  });
});

describe("alerts", () => {
  it("names who forgot and whose email failed", () => {
    const e = clockRun(run(CLOCK_REMINDER_JOB, { missedClockIn: 1, missedClockOut: 1, emailed: 1, people: ["A (no clock-in)", "B (no clock-out)"], emailFailed: ["B"] }), now);
    expect(e?.status).toBe("failed");
    expect(e?.steps[1].detail).toContain("A (no clock-in)");
    expect(e?.steps[2].detail).toContain("Not sent to: B");
    expect(clockRun(run(CLOCK_REMINDER_JOB, { missedClockIn: 0, missedClockOut: 0, emailed: 0 }), now)?.status).toBe("completed");
  });
  it("the morning summary, and a roll-up without one", () => {
    expect(clockRun(run(ROLLUP_JOB, { missed: 2, noClockIn: 1, noClockOut: 1, emailed: 1 }), now)?.status).toBe("completed");
    expect(clockRun(run(ROLLUP_JOB, { missed: 2, noClockIn: 1, noClockOut: 1, emailed: 0 }), now)?.status).toBe("failed");
  });
  it("compliance, morning notices", () => {
    expect(complianceRun(run("hr-compliance", { counts: { high: 1, medium: 0, low: 2 }, checked: { staff: 9, interns: 5 }, emailed: 1 }), now)).toMatchObject({ status: "completed", subtitle: "3 findings" });
    expect(morningNoticesRun(run(ROLLUP_JOB, { birthdays: 0, away: 0 }), now)).toBeNull();
    expect(morningNoticesRun(run(ROLLUP_JOB, { birthdays: 1, birthdayNotified: 2, away: 0 }), now)?.status).toBe("completed");
  });
});

describe("internships and the January reset", () => {
  it("names the accounts it closed, and says when it is turned off", () => {
    expect(internEndRun(run("deactivate-expired-interns", { ok: true, deactivated: 1, interns: [{ name: "D" }] }), now)).toMatchObject({ status: "completed", subtitle: "1 account closed" });
    expect(internEndRun(run("deactivate-expired-interns", { ok: true, skipped: "feature disabled", deactivated: 0 }), now).steps[1].status).toBe("skipped");
  });
  it("the reset shows in January only", () => {
    expect(leaveResetRun(run(ROLLUP_JOB, { alRollover: "2026 → 2027", alRolledEmployees: 12, alCarriedDays: 9 }), now)?.status).toBe("completed");
    expect(leaveResetRun(run(ROLLUP_JOB, {}, { startedAt: at("2026-12-13T00:30:00Z") }), now)).toBeNull();
  });
});
