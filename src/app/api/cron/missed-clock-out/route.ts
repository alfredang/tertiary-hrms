import { sendAwayTodayAlert, sendBirthdayAlerts } from "@/lib/birthday-alerts";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/send-email";
import { cronAuthError, escapeHtml, notifyAdmins, sgtToday, staffAlertCc } from "@/lib/admin-alerts";
import { withCronRun } from "@/lib/cron-runs";
import { januaryAlRollover } from "@/lib/al-rollover";
import { monthEndPayroll } from "@/lib/payroll-month-end";
import { monthlyPayslipRollup } from "@/lib/monthly-payslip-email";
import { sendProbationReviews } from "@/lib/probation-store";
import { appraisalRollup } from "@/lib/appraisal-store";
import { getActiveClockInRequired, getMissedPunches } from "@/lib/hr-insights";
import { addDays } from "@/lib/attendance-policy";

export const dynamic = "force-dynamic";

// Interns and accountants must clock in and out every workday (AttendancePunch;
// `mustClockIn()`, accountants added by Alfred, 20 Nov 2026).
//
// mode=reminder (default) — 21:00 SGT daily (Coolify "0 13 * * *"): every intern or accountant who
//   clocked in today but not out, or did not clock in on a scheduled workday (not on
//   leave, not a public holiday), gets an in-app notification + email asking them to
//   clock out now or submit a missing-punch correction on /attendance.
// mode=rollup — 08:30 SGT daily (Coolify "30 0 * * *"): admins (Alfred Ang, Tan Soik
//   Ching) get one summary of every uncorrected missed punch in the last 7 days.
//
// Header: Authorization: Bearer <CRON_SECRET>
export async function GET(req: NextRequest) {
  const authErr = cronAuthError(req);
  if (authErr) return NextResponse.json({ error: authErr.error }, { status: authErr.status });

  const mode = new URL(req.url).searchParams.get("mode") === "rollup" ? "rollup" : "reminder";
  try {
    const result = await withCronRun<Record<string, unknown>>(
      mode === "rollup" ? "missed-clock-out-rollup" : "missed-clock-out-reminder",
      // The morning run also tells the admins whose birthday it is and who is on MC / leave / No Pay Leave today,
      // every day in January resets AL for the new year with a one-year carry forward (src/lib/al-rollover.ts),
      // and on the 1st–3rd pays the month just ended from base salary where no CPF statement
      // was uploaded (interns always; src/lib/payroll-month-end.ts).
      async () => (mode === "rollup"
        ? {
            ...(await runRollup()),
            ...(await sendBirthdayAlerts()),
            ...(await sendAwayTodayAlert()),
            ...(await januaryAlRollover()),
            // Probation Confirmation workflow: the review email from 7 days before the end date (src/lib/probation-store.ts).
            ...(await sendProbationReviews()),
            ...(await monthEndPayroll().catch((err) => ({ payroll: `failed: ${err instanceof Error ? err.message : String(err)}` }))),
            // Annual Appraisal workflow: the forms in the first week of January, then reminders and unsent PDFs (src/lib/appraisal-store.ts).
            ...(await appraisalRollup()),
            // Monthly Payslip workflow: after payroll, the 3rd to the 7th (monthlyPayslipRollup).
            ...(await monthlyPayslipRollup().catch((err) => ({ payslipEmails: `failed: ${err instanceof Error ? err.message : String(err)}` }))),
          }
        : runReminder()),
    );
    return NextResponse.json(result);
  } catch (err) {
    console.error(`[missed-clock-out] ${mode} failed:`, err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

const siteUrl = () => process.env.NEXT_PUBLIC_APP_URL || "";

async function runReminder() {
  const today = sgtToday();
  const date = today.toISOString().slice(0, 10);
  const interns = await getActiveClockInRequired();
  const missed = await getMissedPunches(interns, today, addDays(today, 1));
  const byId = new Map(interns.map((i) => [i.id, i]));
  const settings = await prisma.companySettings.findUnique({ where: { id: "company_settings" }, select: { name: true } });
  const company = settings?.name || "TIA HRMS";

  let notified = 0;
  let emailed = 0;
  const errors: string[] = [];
  // Names for the Execution tab of the Missed Clock In/Out workflow.
  const people: string[] = [];
  const emailFailed: string[] = [];

  for (const m of missed) {
    const intern = byId.get(m.employeeId);
    if (!intern) continue;
    const noOut = m.kind === "NO_CLOCK_OUT";
    people.push(`${intern.name} (no clock-${noOut ? "out" : "in"})`);
    const title = noOut ? "You forgot to clock out" : "You haven't clocked in today";
    const message = noOut
      ? `You clocked in on ${date} but haven't clocked out. Clock out now, or submit a missing clock-out on the Clock In/Out page.`
      : `There is no clock-in for ${date}. If you worked today, submit a missing clock-in on the Clock In/Out page.`;
    try {
      await prisma.notification.create({
        data: { userId: intern.userId, title, message, type: "ATTENDANCE_MISSED", link: "/attendance" },
      });
      notified++;
    } catch (err) {
      errors.push(`notify ${intern.employeeCode}: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      await sendEmail({
        to: intern.email,
        cc: staffAlertCc(intern.email),
        subject: `${title} (${date}) - ${company}`,
        html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;max-width:600px;">
<p>Hi ${escapeHtml(intern.name)},</p>
<p>${escapeHtml(message)}</p>
<p style="margin:20px 0;"><a href="${siteUrl()}/attendance" style="display:inline-block;background:#2563eb;color:#ffffff;padding:11px 22px;border-radius:8px;text-decoration:none;font-weight:600;">Open Clock In/Out</a></p>
<p style="color:#6b7280;font-size:12px;">Interns and accountants must clock in and clock out every workday. Add a missing punch on the Clock In/Out page; it updates your attendance straight away.</p>
<p>- ${escapeHtml(company)}</p>
</div>`,
      });
      emailed++;
    } catch (err) {
      emailFailed.push(intern.name);
      errors.push(`email ${intern.employeeCode}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`[missed-clock-out] reminder ${date}: missed=${missed.length} notified=${notified} emailed=${emailed} errors=${errors.length}`);
  return {
    ok: true,
    mode: "reminder",
    date,
    interns: interns.length,
    missedClockOut: missed.filter((m) => m.kind === "NO_CLOCK_OUT").length,
    missedClockIn: missed.filter((m) => m.kind === "NO_CLOCK_IN").length,
    notified,
    emailed,
    people,
    emailFailed,
    ...(errors.length ? { errors } : {}),
  };
}

async function runRollup() {
  const today = sgtToday();
  const interns = await getActiveClockInRequired();
  const missed = await getMissedPunches(interns, addDays(today, -7), today);
  const byId = new Map(interns.map((i) => [i.id, i]));

  if (missed.length === 0) {
    return { ok: true, mode: "rollup", date: today.toISOString().slice(0, 10), missed: 0, notified: 0, emailed: 0 };
  }

  const lines = missed
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((m) => {
      const i = byId.get(m.employeeId);
      return { who: `${i?.name ?? m.employeeId} (${i?.employeeCode ?? "?"})`, date: m.date, what: m.kind === "NO_CLOCK_OUT" ? "No clock-out" : "No clock-in" };
    });
  const noOut = missed.filter((m) => m.kind === "NO_CLOCK_OUT").length;
  const noIn = missed.length - noOut;
  const message = `${noOut} missing clock-out(s) and ${noIn} missing clock-in(s) by interns and accountants in the last 7 days, with no correction filed.`;

  const sent = await notifyAdmins({
    title: "Missed punches",
    message,
    type: "ATTENDANCE_ROLLUP",
    link: "/timesheet/overview",
    subject: `Missed punches (interns and accountants): ${noOut} clock-out, ${noIn} clock-in (last 7 days)`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;max-width:640px;">
<p>${escapeHtml(message)}</p>
<table style="border-collapse:collapse;font-size:13px">${lines
      .map((l) => `<tr><td style="padding:3px 8px">${escapeHtml(l.date)}</td><td style="padding:3px 8px">${escapeHtml(l.who)}</td><td style="padding:3px 8px;color:#b45309">${l.what}</td></tr>`)
      .join("")}</table>
<p style="margin-top:16px"><a href="${siteUrl()}/timesheet/overview" style="color:#2563eb">Review attendance and corrections</a></p>
</div>`,
  });

  return { ok: true, mode: "rollup", date: today.toISOString().slice(0, 10), missed: missed.length, noClockOut: noOut, noClockIn: noIn, ...sent };
}
