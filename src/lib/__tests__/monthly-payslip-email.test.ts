import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/send-email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/payslip-drive", () => ({ buildPayslipPdfBuffer: vi.fn(), payslipFileName: vi.fn() }));
vi.mock("@/lib/pay-month-summary", () => ({ loadPayMonthSummary: vi.fn() }));
vi.mock("@/lib/company-settings", () => ({ getCompanyBranding: vi.fn() }));
vi.mock("@/lib/webhooks", () => ({ getBaseUrl: () => "https://hrms.example" }));

import { monthRange, monthlyPayslipRecipients, monthlyPayslipTarget, monthlySummaryRows } from "@/lib/monthly-payslip-email";
import { ADMIN_EMAIL_CC, ADMIN_EMAIL_TO } from "@/lib/admin-alerts";

// Monthly Payslip workflow (Alfred, 17 Dec 2026).
describe("monthly payslip email", () => {
  it("goes to the person, Cc the directors", () => {
    expect(monthlyPayslipRecipients("deepa@tertiaryinfotech.com")).toEqual({ to: "deepa@tertiaryinfotech.com", cc: [ADMIN_EMAIL_TO, ADMIN_EMAIL_CC] });
    expect(monthlyPayslipRecipients(ADMIN_EMAIL_CC).cc).toEqual([ADMIN_EMAIL_TO]);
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
    expect(rows["Paid Leave"]).toBe("1 day this month · 2 days of 5 days used this year (prorated)");
    expect(rows["Paid Leave balance"]).toBe("3 days");
    expect(rows["No Pay Leave"]).toBe("2 days this month · 4 days of 14 days used this year");
    expect(rows["No Pay Leave balance"]).toBe("10 days");
    expect(rows["Paid MC"]).toBe("1 day this month · balance 8 days");
    expect(rows["Unpaid MC"]).toBe("0 days");
    expect(rows["Time Off"]).toBe("2 hours over 1 day");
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
    expect(rows["CPF (employee)"]).toBeUndefined();
  });
});
