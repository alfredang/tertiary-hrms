import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ payslip: { findMany: vi.fn(), update: vi.fn() } }));
const loadCpfTally = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/payroll-cpf-tally", () => ({ loadCpfTally }));
vi.mock("@/lib/send-email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/payslip-drive", () => ({ buildPayslipPdfBuffer: vi.fn(), payslipFileName: vi.fn() }));
vi.mock("@/lib/pay-month-summary", () => ({ loadPayMonthSummary: vi.fn() }));
vi.mock("@/lib/company-settings", () => ({ getCompanyBranding: async () => null }));
vi.mock("@/lib/webhooks", () => ({ getBaseUrl: () => "https://hrms.example" }));

import { monthRange, monthlyPayslipRecipients, monthlyPayslipRollup, monthlyPayslipTarget, monthlySummaryRows, sendMonthlyPayslipEmails } from "@/lib/monthly-payslip-email";
import { sendEmail } from "@/lib/send-email";
import { loadPayMonthSummary } from "@/lib/pay-month-summary";
import type { ReconRow } from "@/lib/payroll-cpf-recon";
import { ADMIN_EMAIL_CC, ADMIN_EMAIL_TO } from "@/lib/admin-alerts";

// Monthly Payslip workflow (Alfred, 17 Dec 2026).
describe("monthly payslip email", () => {
  it("goes to the person, Bcc the directors", () => {
    expect(monthlyPayslipRecipients("deepa@tertiaryinfotech.com")).toEqual({ to: "deepa@tertiaryinfotech.com", bcc: [ADMIN_EMAIL_TO, ADMIN_EMAIL_CC] });
    expect(monthlyPayslipRecipients(ADMIN_EMAIL_CC).bcc).toEqual([ADMIN_EMAIL_TO]);
  });

  it("is sent after payroll: the 3rd to the 7th, for the month just ended", () => {
    expect(monthlyPayslipTarget(new Date("2027-01-02T00:30:00Z"))).toBeNull();
    expect(monthlyPayslipTarget(new Date("2027-01-03T00:30:00Z"))).toEqual({ month: 12, year: 2026 });
    expect(monthlyPayslipTarget(new Date("2026-12-07T00:30:00Z"))).toEqual({ month: 11, year: 2026 });
    expect(monthlyPayslipTarget(new Date("2026-12-08T00:30:00Z"))).toBeNull();
  });

  it("finds payslips dated at either UTC or Singapore midnight of the 1st", () => {
    const r = monthRange(11, 2026);
    for (const d of [new Date("2026-11-01T00:00:00Z"), new Date("2026-10-31T16:00:00Z")]) expect(d >= r.gte && d < r.lt).toBe(true);
    for (const d of [new Date("2026-12-01T00:00:00Z"), new Date("2026-11-30T16:00:00Z"), new Date("2026-10-01T00:00:00Z")]) expect(d >= r.gte && d < r.lt).toBe(false);
  });

  const base = {
    month: "2026-11", intern: false, annualLeaveDays: 1, noPayLeaveDays: 2, mcDays: 1, mcPaid: true, mcLabel: "Paid MC",
    paybackDays: 0, timeOffDays: 1, timeOffHours: 2, clockDays: 0, mustClockIn: false,
    balances: { annualLeave: 3, annualLeaveWorking: { yearly: 7, months: 10, internship: false, earned: 5, carriedOver: 0, used: 2 }, noPayLeave: 10, noPayLeaveCap: 14, mc: 8, offInLieu: 0 },
  };
  const pay = { grossSalary: 3000, cpfEmployee: 600, netSalary: 2400 };

  it("summarises the month for staff", () => {
    const rows = Object.fromEntries(monthlySummaryRows(base, pay));
    expect(rows["Annual Leave"]).toBe("1 day this month · 2 days of 5 days used this year (prorated)");
    expect(rows["Annual Leave balance (prorated)"]).toBe("3 days");
    expect(rows["No Pay Leave"]).toBe("2 days this month · 4 days of 14 days used this year");
    expect(rows["No Pay Leave balance"]).toBe("10 days");
    expect(rows["Paid MC"]).toBe("1 day this month");
    expect(rows["MC balance (prorated)"]).toBe("8 days");
    expect(rows["Unpaid MC"]).toBe("0 days");
    expect(rows["Time Off"]).toBe("2 hours over 1 day this month");
    expect(rows["Payback"]).toBe("None");
    expect(rows["Clock In"]).toBe("Not required");
    expect(rows["Gross pay"]).toBe("$3,000.00");
    expect(rows["CPF (employee)"]).toBe("$600.00");
    expect(rows["Take-home pay"]).toBe("$2,400.00");
  });

  it("names the unpaid MC of staff on probation, not No Pay Leave", () => {
    const rows = Object.fromEntries(monthlySummaryRows({ ...base, noPayLeaveDays: 3, noPayMcDays: 2 }, pay));
    expect(rows["No Pay Leave"]).toBe("1 day this month · 4 days of 14 days used this year");
    expect(rows["Unpaid MC"]).toBe("2 days this month (counted in the No Pay Leave used)");
  });

  it("shows an intern's MC as unpaid, their allowance and clock-ins, and no CPF", () => {
    const rows = Object.fromEntries(
      monthlySummaryRows({ ...base, intern: true, mcPaid: false, mcLabel: "No Pay MC", paybackDays: 1, mustClockIn: true, clockDays: 18 }, { grossSalary: 1000, cpfEmployee: 0, netSalary: 900 }),
    );
    expect(rows["Paid MC"]).toBe("None (interns have no paid MC)");
    expect(rows["Unpaid MC"]).toBe("1 day this month");
    expect(rows["Payback"]).toBe("1 day (off days worked, added back to pay)");
    expect(rows["Clock In"]).toBe("18 days clocked in");
    expect(rows["Allowance"]).toBe("$1,000.00");
    expect(rows["MC balance (prorated)"]).toBeUndefined();
    expect(rows["CPF (employee)"]).toBeUndefined();
  });
});

// CPF → Payroll → Payslip (Alfred, 26 Dec 2026): only what payroll has tallied with CPF is emailed.
describe("only payslips that tally with the CPF statement are emailed", () => {
  const person = (id: string, roles: string[]) => ({
    id: `ps-${id}`, emailedAt: null as Date | null, payPeriodStart: new Date("2026-12-01T00:00:00Z"), grossSalary: 2000, cpfEmployee: 400, netSalary: 1600,
    employee: { id, name: id.toUpperCase(), email: `${id}@example.com`, employeeId: id, employmentType: roles[0] === "INTERN" ? "INTERN" : "FULL_TIME", user: { roles } },
  });
  const f = (gross: number) => ({ gross, cpfEmployee: 400, cpfEmployer: 340, net: gross - 400 });
  const row = (id: string, status: ReconRow["status"], payroll = 2000): ReconRow => ({ employeeId: id, name: id, status, payroll: f(payroll), cpf: status === "NOT_ON_CPF" ? null : f(2000) });
  const read = (rows: ReconRow[]) => ({ state: "READ", statement: { name: "12_2026.pdf", webViewLink: null }, recon: { rows, matched: 0, toCheck: 0, internsLeftOut: 0, totals: { payroll: f(0), cpf: f(0) } } });
  const sentTo = () => vi.mocked(sendEmail).mock.calls.map((c) => c[0].to);
  const dec = { month: 12, year: 2026 };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadPayMonthSummary).mockResolvedValue({
      month: "2026-12", intern: false, annualLeaveDays: 0, noPayLeaveDays: 0, mcDays: 0, mcPaid: true, mcLabel: "Paid MC", paybackDays: 0, timeOffDays: 0, timeOffHours: 0, clockDays: 0, mustClockIn: false,
      balances: { annualLeave: null, annualLeaveWorking: null, noPayLeave: null, noPayLeaveCap: null, mc: null, offInLieu: null },
    });
    db.payslip.findMany.mockResolvedValue([person("same", ["STAFF"]), person("diff", ["STAFF"]), person("off", ["STAFF"]), person("intern", ["INTERN"])]);
  });

  it("sends the ones that tally and the interns, and holds the rest with the reason, never an amount", async () => {
    loadCpfTally.mockResolvedValue(read([row("same", "MATCH"), row("diff", "DIFFERENT", 2100), row("off", "NOT_ON_CPF")]));
    const run = await sendMonthlyPayslipEmails(dec);
    expect(loadCpfTally).toHaveBeenCalledWith(12, 2026);
    expect(sentTo()).toEqual(["same@example.com", "intern@example.com"]);
    expect(vi.mocked(sendEmail).mock.calls[0][0]).toMatchObject({ bcc: [ADMIN_EMAIL_TO, ADMIN_EMAIL_CC] });
    expect(vi.mocked(sendEmail).mock.calls[0][0].cc).toBeUndefined();
    expect(run.held).toEqual(["DIFF: gross, take-home not the same as the CPF statement", "OFF: not on the CPF statement"]);
    expect(db.payslip.update).toHaveBeenCalledTimes(2);
  });

  it.each([{ state: "NO_STATEMENT" }, { state: "UNREADABLE", reason: "The CPF statement 12_2026.pdf could not be read" }])("holds all staff when the statement is $state", async (tally) => {
    loadCpfTally.mockResolvedValue(tally);
    const run = await sendMonthlyPayslipEmails(dec);
    expect(sentTo()).toEqual(["intern@example.com"]);
    expect(run.held).toHaveLength(3);
  });

  it("a Resend by hand is checked too", async () => {
    db.payslip.findMany.mockResolvedValue([{ ...person("diff", ["STAFF"]), emailedAt: new Date() }]);
    loadCpfTally.mockResolvedValue(read([row("diff", "DIFFERENT", 2100)]));
    expect(await sendMonthlyPayslipEmails({ ...dec, employeeId: "diff", resend: true })).toMatchObject({ sent: 0, held: [expect.stringContaining("DIFF")] });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("the balances in the email are those of the end of the month", async () => {
    loadCpfTally.mockResolvedValue(read([row("same", "MATCH")]));
    await sendMonthlyPayslipEmails(dec);
    expect(loadPayMonthSummary).toHaveBeenCalledWith("same", 2026, 12, "month-end");
  });

  it("logs the held ones each morning, and tells the directors on the 7th", async () => {
    loadCpfTally.mockResolvedValue(read([row("same", "MATCH"), row("diff", "DIFFERENT", 2100), row("off", "NOT_ON_CPF")]));
    const day3 = await monthlyPayslipRollup(new Date("2027-01-03T00:30:00Z"));
    expect(day3).toMatchObject({ payslipEmails: "December 2026: 2 sent, 0 already sent, 2 held", payslipEmailHeld: [expect.any(String), expect.any(String)] });
    expect(sentTo()).not.toContain(ADMIN_EMAIL_TO);
    await monthlyPayslipRollup(new Date("2027-01-07T00:30:00Z"));
    expect(sentTo()).toContain(ADMIN_EMAIL_TO);
  });
});
