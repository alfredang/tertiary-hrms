import { describe, expect, it } from "vitest";
import {
  flowStatus, formatDuration, formatWhen, payslipItem, payslipRun, probationItem, probationRun, settleSteps, sortExecutions,
  type PayslipItem, type ProbationItem, type RunRow,
} from "@/lib/workflow-execution-rule";
import { payrollRun } from "@/lib/job-workflow-rule";
import { WORKFLOWS } from "@/lib/workflow-flows";

const at = (s: string) => new Date(s);
const run = (over: Partial<RunRow> = {}): RunRow => ({
  id: "r1", jobId: "missed-clock-out-rollup", status: "SUCCESS", trigger: "SCHEDULED",
  startedAt: at("2026-12-30T00:30:00Z"), finishedAt: at("2026-12-30T00:30:05Z"), details: {}, error: null, ...over,
});
const person = (over: Partial<ProbationItem> = {}): ProbationItem => ({
  id: "e1", name: "NEW STAFF", start: "2026-10-07", end: "2027-01-06", probationStatus: "ON_PROBATION",
  reviewSentAt: null, decidedAt: null, decidedBy: null, outcome: null, ...over,
});
const slip = (over: Partial<PayslipItem> = {}): PayslipItem => ({
  id: "p1", employeeDbId: "e1", name: "NEW STAFF", intern: false, month: "2026-12", source: "CPF",
  createdAt: at("2026-12-25T09:00:00Z"), emailedAt: null, active: true, hasEmail: true, ...over,
});
const states = (e: { steps: { status: string }[] } | null) => e?.steps.map((s) => s.status);

describe("steps", () => {
  it("only the first open step is in progress, and none after a failure", () => {
    expect(settleSteps([{ name: "a", done: true }, { name: "b" }, { name: "c" }]).map((s) => s.status)).toEqual(["completed", "processing", "waiting"]);
    expect(settleSteps([{ name: "a", failed: "x" }, { name: "b" }]).map((s) => s.status)).toEqual(["failed", "waiting"]);
  });
  it("formats durations and day-only times", () => {
    expect([formatDuration(4769), formatDuration(187_000), formatDuration(79 * 86_400_000 + 3 * 3600_000), formatDuration(null)]).toEqual(["4 s", "3 min 7 s", "79 days 3 h", ""]);
    expect(formatWhen("2026-10-07")).toBe("7 Oct 2026");
    expect(formatWhen("2026-12-30T00:30:00.000Z")).toContain("08:30:00");
  });
});

describe("probation item", () => {
  it("waits for the review date, then for the director", () => {
    const early = probationItem(person(), at("2026-12-25T09:30:00Z"));
    expect(early.status).toBe("processing");
    expect(states(early)).toEqual(["completed", "processing", "waiting", "waiting", "waiting", "waiting"]);
    const asked = probationItem(person({ reviewSentAt: at("2026-12-30T00:30:02Z") }), at("2026-12-31T00:00:00Z"));
    expect(states(asked)).toEqual(["completed", "completed", "completed", "processing", "waiting", "waiting"]);
  });
  it("is Processing on the review day and Failed once the email is a day late", () => {
    expect(probationItem(person(), at("2026-12-30T00:10:00Z")).status).toBe("processing");
    const late = probationItem(person(), at("2026-12-31T01:00:00Z"));
    expect(late.status).toBe("failed");
    expect(late.steps[2].detail).toMatch(/Due 30 Dec 2026/);
  });
  it("a rejection is a completed execution; an unsent outcome email is not", () => {
    const base = { probationStatus: "FAILED", reviewSentAt: at("2026-12-30T00:30:00Z"), decidedAt: at("2027-01-02T02:00:00Z"), decidedBy: "Tan Soik Ching" };
    const ok = probationItem(person({ ...base, outcome: { sent: true, at: at("2027-01-02T02:00:03Z") } }), at("2027-01-03T00:00:00Z"));
    expect(ok.status).toBe("completed");
    expect(ok.subtitle).toContain("Rejected: Terminated");
    expect(probationItem(person({ ...base, outcome: { sent: false, at: at("2027-01-02T02:00:03Z") } })).status).toBe("failed");
  });
});

describe("runs", () => {
  it("leaves out runs from before the workflow existed", () => {
    expect(probationRun(run({ details: { payroll: "skipped (not the 1st–3rd)" } }))).toBeNull();
    expect(payslipRun(run({ details: { payroll: "skipped (not the 1st–3rd)" } }))).toBeNull();
  });
  it("a probation run is listed only when a review email was not sent, with the name", () => {
    expect(probationRun(run({ details: { probationDue: 0, probationEmailed: 0 } }))).toBeNull();
    expect(probationRun(run({ details: { probationDue: 1, probationEmailed: 1 } }))).toBeNull();
    const bad = probationRun(run({ details: { probationDue: 1, probationEmailed: 0, probationFailed: ["NEW STAFF"] } }));
    expect(bad?.status).toBe("failed");
    expect(bad?.steps[2].detail).toContain("NEW STAFF");
    expect(probationRun(run({ details: { probationDue: 0, probationEmailed: 0, probationError: "x" } }))?.status).toBe("failed");
  });
  it("a run that failed or hung is Failed, one under way is not listed", () => {
    expect(probationRun(run({ status: "FAILED", details: null, error: "db down" }))?.steps[0]).toMatchObject({ status: "failed", detail: "db down" });
    const going = run({ status: "RUNNING", details: null, finishedAt: null });
    expect(probationRun(going, at("2026-12-30T00:31:00Z"))).toBeNull();
    expect(probationRun(going, at("2026-12-30T03:00:00Z"))?.status).toBe("failed");
  });
  it("reads the payroll and payslip-email lines of the roll-up", () => {
    const payroll = run({ details: { payroll: "November 2026: 5 base-salary payslips created" } });
    expect(payslipRun(payroll)).toBeNull(); // Month-End Payroll is a workflow of its own.
    const pay = payrollRun(payroll);
    expect(pay).toMatchObject({ title: "Payroll: November 2026", status: "completed" });
    expect(pay?.steps[2].detail).toBe("November 2026: 5 base-salary payslips created");
    const mail = payslipRun(run({ details: { payroll: "skipped (not the 1st–3rd)", payslipEmails: "December 2026: 12 sent, 0 already sent, 1 failed", payslipEmailFailed: ["A"] } }));
    expect(mail).toMatchObject({ title: "Payslip emails", status: "failed" });
    const held = payslipRun(run({ details: { payslipEmails: "December 2026: 12 sent, 0 already sent, 1 held", payslipEmailHeld: ["A: not on the CPF statement"] } }));
    expect(held?.steps.map((s) => s.status)).toEqual(["completed", "failed", "completed"]);
    expect(held?.steps[1].detail).toContain("A: not on the CPF statement");
  });
  it("logs a send by hand", () => {
    const sent = payslipRun(run({ jobId: "monthly-payslip-send", trigger: "MANUAL", details: { month: "December 2026", sent: 2, failed: [], by: "Alfred Ang" } }));
    expect(sent).toMatchObject({ title: "Send by hand: December 2026", trigger: "Alfred Ang", status: "completed" });
  });
});

describe("payslip item", () => {
  it("is Processing until sent, Failed after the 7th, Completed once emailed", () => {
    expect(payslipItem(slip(), at("2026-12-25T10:00:00Z"))?.status).toBe("processing");
    expect(payslipItem(slip(), at("2027-01-05T10:00:00Z"))?.status).toBe("processing");
    expect(payslipItem(slip(), at("2027-01-08T10:00:00Z"))?.status).toBe("failed");
    expect(payslipItem(slip({ emailedAt: at("2027-01-03T00:30:09Z") }), at("2027-01-08T10:00:00Z"))?.status).toBe("completed");
  });
  it("says why when there is no address to send to", () => {
    expect(payslipItem(slip({ hasEmail: false }), at("2027-01-08T10:00:00Z"))?.steps[2]).toMatchObject({ status: "skipped", detail: "No email address on file" });
  });
  it("needs nothing for someone who left, and leaves out older months never emailed", () => {
    expect(payslipItem(slip({ active: false }), at("2027-01-08T10:00:00Z"))?.status).toBe("completed");
    expect(payslipItem(slip({ month: "2026-11" }))).toBeNull();
    expect(payslipItem(slip({ month: "2026-11", emailedAt: at("2026-12-20T00:00:00Z") }))?.status).toBe("completed");
  });
});

describe("status chip", () => {
  it("is Stopped when the daily run is late or failed", () => {
    const now = at("2026-12-25T09:30:00Z");
    expect(flowStatus({ status: "SUCCESS", startedAt: at("2026-12-25T00:30:00Z"), error: null }, now).state).toBe("active");
    expect(flowStatus({ status: "SUCCESS", startedAt: at("2026-12-13T00:30:00Z"), error: null }, now)).toMatchObject({ state: "stopped", detail: expect.stringContaining("13 Dec 2026") });
    expect(flowStatus({ status: "FAILED", startedAt: at("2026-12-25T00:30:00Z"), error: "x" }, now).state).toBe("stopped");
    expect(flowStatus(null, now).state).toBe("stopped");
  });
});

it("newest first, and every decision in the charts has its other answer", () => {
  const a = probationItem(person({ id: "a", start: "2026-10-07" }));
  const b = probationItem(person({ id: "b", start: "2026-11-01" }));
  expect(sortExecutions([a, b]).map((e) => e.id)).toEqual(["probation:b", "probation:a"]);
  for (const w of Object.values(WORKFLOWS)) for (const n of w.flow) expect(n.kind === "decision").toBe(!!n.side);
});
