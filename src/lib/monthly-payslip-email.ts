/**
 * Agentic Workflow: Monthly Payslip (Alfred, 17 Dec 2026).
 *
 * After the month's payroll (the 08:30 SGT roll-up on the 1st–3rd makes the payslips), each staff
 * member and intern is emailed their payslip PDF with a summary of the month: annual leave, No Pay
 * Leave, paid and unpaid MC, time off, paybacks and clock-ins, and the leave and MC balances (prorated)
 * as at the end of that month (never the day of sending: December goes out after the 1 January reset). To the person, Bcc the directors
 * (tansc@, angch@; Alfred, 26 Dec 2026, Cc before). Each payslip is emailed once (`Payslip.emailedAt`); the roll-up sends from the
 * 3rd to the 7th of the month, so a payslip made late in that window still goes; an admin can send
 * the rest from Agentic Workflows → Monthly Payslip.
 *
 * CPF → Payroll → Payslip (Alfred, 26 Dec 2026): a staff payslip goes only when payroll's tally with the
 * month's CPF statement passes (payslipHeldReason()), on every path: the roll-up, Send and Resend. A held one
 * is tried again each morning up to the 7th, when the directors are told what is still held.
 *
 * This is the ONE path allowed to send a payslip out (Alfred, 17 Dec 2026, lifting the 26 Nov rule for
 * this email only). The NRIC on the attached PDF is masked. `payslip-no-send.test.ts` allows this file
 * and no other.
 */
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/send-email";
import { ADMIN_EMAIL_CC, ADMIN_EMAIL_TO, notifyAdmins } from "@/lib/admin-alerts";
import { buildPayslipPdfBuffer, payslipFileName } from "@/lib/payslip-drive";
import { loadPayMonthSummary, type PayMonthSummary } from "@/lib/pay-month-summary";
import { getCompanyBranding } from "@/lib/company-settings";
import { getBaseUrl } from "@/lib/webhooks";
import { isDemoEmail } from "@/lib/demo-guard";
import { MONTH_NAMES, monthRange } from "@/lib/month-names";
import { isInternEmployee } from "@/lib/leave-policy";
import { loadCpfTally } from "@/lib/payroll-cpf-tally";
import { payslipHeldReason } from "@/lib/payroll-cpf-recon";

export { MONTH_NAMES, monthRange };

const days = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} day${n === 1 ? "" : "s"}`;
const money = (n: number) => `$${n.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface PayslipFigures {
  grossSalary: number;
  cpfEmployee: number;
  netSalary: number;
}

/** The month summary, as label/value rows for the email. Pure. */
export function monthlySummaryRows(s: PayMonthSummary, pay: PayslipFigures): [string, string][] {
  const b = s.balances;
  const al = b.annualLeaveWorking;
  const alTotal = al ? al.earned + al.carriedOver : null;
  const nplUsed = b.noPayLeaveCap != null && b.noPayLeave != null ? b.noPayLeaveCap - b.noPayLeave : null;
  // Staff on probation: their unpaid MC is filed as No Pay Leave; the summary names it as MC (25 Dec 2026).
  const staffUnpaidMc = s.noPayMcDays ?? 0;
  const rows: [string, string][] = [
    [
      "Annual Leave",
      `${days(s.annualLeaveDays)} this month` +
        (al && alTotal != null ? ` · ${days(al.used)} of ${days(alTotal)} used this year (prorated)` : ""),
    ],
    ["Annual Leave balance (prorated)", b.annualLeave != null ? days(b.annualLeave) : "—"],
    [
      "No Pay Leave",
      `${days(s.noPayLeaveDays - staffUnpaidMc)} this month` +
        (nplUsed != null && b.noPayLeaveCap != null ? ` · ${days(nplUsed)} of ${days(b.noPayLeaveCap)} used this year` : ""),
    ],
    ["No Pay Leave balance", b.noPayLeave != null ? days(b.noPayLeave) : "—"],
    ["Paid MC", s.mcPaid ? `${days(s.mcDays)} this month` : "None (interns have no paid MC)"],
    ...(s.mcPaid ? ([["MC balance (prorated)", b.mc != null ? days(b.mc) : "—"]] as [string, string][]) : []),
    ["Unpaid MC", s.mcPaid ? (staffUnpaidMc ? `${days(staffUnpaidMc)} this month (counted in the No Pay Leave used)` : "0 days") : `${days(s.mcDays)} this month`],
    ["Time Off", s.timeOffDays ? `${s.timeOffHours} hour${s.timeOffHours === 1 ? "" : "s"} over ${days(s.timeOffDays)} this month` : "None this month"],
    ["Payback", s.paybackDays ? `${days(s.paybackDays)} (off days worked, added back to pay)` : "None"],
    ["Clock In", s.mustClockIn ? `${days(s.clockDays)} clocked in` : "Not required"],
  ];
  if (b.offInLieu) rows.push(["Off In Lieu balance", days(b.offInLieu)]);
  rows.push(
    [s.intern ? "Allowance" : "Gross pay", money(pay.grossSalary)],
    ...(s.intern ? [] : ([["CPF (employee)", money(pay.cpfEmployee)]] as [string, string][])),
    ["Take-home pay", money(pay.netSalary)],
  );
  return rows;
}

/** To the person, Bcc the directors (never the person twice). Pure. */
export function monthlyPayslipRecipients(email: string): { to: string; bcc: string[] } {
  const me = email.trim().toLowerCase();
  return { to: email, bcc: [ADMIN_EMAIL_TO, ADMIN_EMAIL_CC].filter((e) => e.toLowerCase() !== me) };
}

/** The month the roll-up sends for: the month just ended, from the 3rd to the 7th (SGT). Pure. */
export function monthlyPayslipTarget(now: Date = new Date()): { month: number; year: number } | null {
  const sg = new Date(now.getTime() + 8 * 3600_000);
  const day = sg.getUTCDate();
  if (day < 3 || day > 7) return null;
  const m = sg.getUTCMonth();
  return m === 0 ? { month: 12, year: sg.getUTCFullYear() - 1 } : { month: m, year: sg.getUTCFullYear() };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function emailHtml(company: string, name: string, monthLabel: string, rows: [string, string][], base: string) {
  const body = rows
    .map(([label, value], i) => {
      const border = i < rows.length - 1 ? "border-bottom:1px solid #E5E9F0;" : "";
      return `<tr><td style="padding:10px 16px;font-size:13.5px;color:#6B7280;width:190px;white-space:nowrap;${border}">${esc(label)}</td><td style="padding:10px 16px;font-size:13.5px;color:#111827;font-weight:600;${border}">${esc(value)}</td></tr>`;
    })
    .join("");
  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;">` +
    `<div style="background:#1B3A6B;color:#ffffff;padding:18px 24px;font-size:18px;font-weight:700;">${esc(company)}</div>` +
    `<div style="padding:24px;">` +
    `<h2 style="margin:0 0 14px;color:#1B3A6B;font-size:20px;">Your ${esc(monthLabel)} payslip and month summary</h2>` +
    `<p style="font-size:14.5px;color:#1F2937;margin:0 0 14px;line-height:1.6;">Hi ${esc(name)},</p>` +
    `<p style="font-size:14.5px;color:#1F2937;margin:0 0 18px;line-height:1.6;">Your payslip for ${esc(monthLabel)} is attached. Here is a summary of your month.</p>` +
    `<table style="width:100%;border-collapse:collapse;border:1px solid #E5E9F0;margin:0 0 20px;" cellpadding="0" cellspacing="0"><tbody>${body}</tbody></table>` +
    `<p style="font-size:13px;color:#6B7280;margin:0;line-height:1.6;">Balances are as at the end of ${esc(monthLabel)}, less any leave already approved or waiting for approval. Your payslips are also in the HRMS (<a href="${base}/payroll" style="color:#1B3A6B;">Payroll</a>) and the app. Please keep this email private: it contains your pay.</p>` +
    `</div></div>`
  );
}

export interface MonthlyPayslipRun {
  month: string;
  sent: number;
  alreadySent: number;
  failed: string[];
  /** Not sent because it does not tally with the CPF statement: "Name: why". Absent when nothing was due. */
  held?: string[];
}

/**
 * Email each payslip of the month that has not been emailed yet (or only `employeeId`'s). Active people
 * only; demo accounts and people with no real email are skipped. Never throws for one person.
 */
export async function sendMonthlyPayslipEmails(opts: { month: number; year: number; employeeId?: string; resend?: boolean }): Promise<MonthlyPayslipRun> {
  const monthLabel = `${MONTH_NAMES[opts.month - 1]} ${opts.year}`;
  const payslips = await prisma.payslip.findMany({
    where: {
      payPeriodStart: monthRange(opts.month, opts.year),
      ...(opts.employeeId ? { employeeId: opts.employeeId } : {}),
      employee: { status: { in: ["ACTIVE", "ON_LEAVE"] } },
    },
    select: {
      id: true, emailedAt: true, payPeriodStart: true, grossSalary: true, cpfEmployee: true, netSalary: true,
      employee: { select: { id: true, name: true, email: true, employeeId: true, employmentType: true, user: { select: { roles: true } } } },
    },
    orderBy: { employee: { name: "asc" } },
  });
  const branding = await getCompanyBranding().catch(() => null);
  const company = branding?.name || "TIA HRMS";
  const base = getBaseUrl();
  const run: MonthlyPayslipRun = { month: monthLabel, sent: 0, alreadySent: 0, failed: [] };

  const due = payslips.filter((p) => {
    if (p.emailedAt && !opts.resend) { run.alreadySent++; return false; }
    return !isDemoEmail(p.employee.email) && !!p.employee.email && !p.employee.email.includes(".noemail@");
  });
  if (!due.length) return run;
  const tally = await loadCpfTally(opts.month, opts.year);
  run.held = [];

  for (const p of due) {
    const e = p.employee;
    const why = payslipHeldReason({ employeeId: e.id, intern: isInternEmployee({ employmentType: e.employmentType, roles: e.user?.roles }) }, tally);
    if (why) { run.held.push(`${e.name}: ${why}`); continue; }
    try {
      const summary = await loadPayMonthSummary(e.id, opts.year, opts.month, "month-end");
      if (!summary) throw new Error("no month summary");
      const rows = monthlySummaryRows(summary, {
        grossSalary: Number(p.grossSalary), cpfEmployee: Number(p.cpfEmployee), netSalary: Number(p.netSalary),
      });
      const pdf = await buildPayslipPdfBuffer(p.id);
      const { to, bcc } = monthlyPayslipRecipients(e.email);
      await sendEmail({
        to,
        bcc,
        subject: `Payslip for ${monthLabel} - ${e.name}`,
        html: emailHtml(company, e.name, monthLabel, rows, base),
        attachments: [{ filename: payslipFileName(e.employeeId, p.payPeriodStart, e.name), content: pdf, contentType: "application/pdf" }],
      });
      await prisma.payslip.update({ where: { id: p.id }, data: { emailedAt: new Date() } });
      run.sent++;
    } catch (err) {
      console.error(`[monthly-payslip] ${e.employeeId} failed:`, err instanceof Error ? err.message : err);
      run.failed.push(e.name);
    }
  }
  return run;
}

/** The 7th (SGT). Pure. */
export const isLastSendingDay = (now: Date): boolean => new Date(now.getTime() + 8 * 3600_000).getUTCDate() === 7;

/** Roll-up hook: from the 3rd to the 7th (SGT), email last month's payslips not sent yet. */
export async function monthlyPayslipRollup(now: Date = new Date()): Promise<Record<string, unknown>> {
  const target = monthlyPayslipTarget(now);
  if (!target) return { payslipEmails: "skipped (only the 3rd to the 7th)" };
  const run = await sendMonthlyPayslipEmails(target);
  // The last morning: nothing tries again after this, so the directors are told who is still held.
  if (run.held?.length && isLastSendingDay(now)) {
    await notifyAdmins({
      title: `Payslips not emailed: ${run.month}`,
      message: `${run.held.length} payslip${run.held.length === 1 ? " does" : "s do"} not tally with the CPF statement`,
      type: "PAYROLL_MONTH_END",
      link: "/workflows/monthly-payslip?tab=execution",
      subject: `Payslips for ${run.month} not emailed: they do not tally with the CPF statement`,
      html:
        `<p>These payslips for ${esc(run.month)} were not emailed because they do not tally with the CPF statement:</p>` +
        `<ul>${run.held.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` +
        `<p>Upload the month's statement on Payroll → CPF Submission, then send them from Agentic Workflows → Monthly Payslip → Execution.</p>`,
    }).catch((err) => console.error("[monthly-payslip] held notice failed:", err));
  }
  return {
    // The Execution tab reads this line (payslipRun() in src/lib/workflow-execution-rule.ts).
    payslipEmails: `${run.month}: ${run.sent} sent, ${run.alreadySent} already sent${run.held?.length ? `, ${run.held.length} held` : ""}${run.failed.length ? `, ${run.failed.length} failed` : ""}`,
    ...(run.failed.length ? { payslipEmailFailed: run.failed } : {}),
    ...(run.held ? { payslipEmailHeld: run.held } : {}),
  };
}
