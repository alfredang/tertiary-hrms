/**
 * Probation emails (Alfred, 16 Dec 2026).
 *  - Review: when a probation has ended, To Tan Soik Ching, Cc Alfred Ang (the directors), with
 *    Pass and Fail links (/api/public/probation-approval/respond).
 *  - Outcome: Pass goes to the staff member, Cc both directors. Fail goes to the directors only:
 *    they tell the person themselves, and the account is already terminated.
 */
import { prisma } from "./prisma";
import { sendEmail } from "./send-email";
import { getCompanyBranding } from "./company-settings";
import { generateEndpointToken, getBaseUrl } from "./webhooks";
import { ADMIN_EMAIL_CC, ADMIN_EMAIL_TO, staffAlertCc } from "./admin-alerts";
import { isDemoEmail } from "./demo-guard";
import { prettyDay } from "./probation";

const TOKEN_TTL_DAYS = 14;

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function shell(company: string, title: string, inner: string, siteUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#E8ECF3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
<div style="max-width:600px;margin:0 auto;padding:24px 16px;">
<div style="background:#ffffff;border-radius:6px;overflow:hidden;box-shadow:0 2px 16px rgba(27,58,107,0.10),0 1px 4px rgba(0,0,0,0.06);">
<div style="background:#1B3A6B;padding:22px 32px;">
<div style="font-size:11px;font-weight:600;letter-spacing:0.10em;text-transform:uppercase;color:rgba(255,255,255,0.55);">${esc(company)}</div>
<div style="font-size:16px;font-weight:700;color:#ffffff;margin-top:2px;">${esc(title)}</div>
</div>
<div style="padding:28px 32px 24px;">${inner}</div>
<div style="padding:0 32px 28px;">
<p style="font-size:12.5px;color:#9CA3AF;line-height:1.6;margin:0;">Open <a href="${esc(siteUrl)}" style="color:#2563EB;text-decoration:none;">TIA HRMS &#x2192;</a></p>
<p style="font-size:12.5px;color:#9CA3AF;line-height:1.6;margin:6px 0 0;">This is an automated notification from ${esc(company)} HRMS. Do not reply to this email.</p>
</div></div></div></body></html>`;
}

export function rowsTable(rows: Array<[string, string]>): string {
  const body = rows
    .map(([label, value], i) => {
      const border = i < rows.length - 1 ? "border-bottom:1px solid #E5E9F0;" : "";
      return `<tr><td style="padding:11px 16px;font-size:13.5px;color:#6B7280;width:150px;white-space:nowrap;${border}">${esc(label)}</td><td style="padding:11px 16px;font-size:13.5px;color:#111827;font-weight:600;${border}">${esc(value)}</td></tr>`;
    })
    .join("");
  return `<table style="width:100%;border-collapse:collapse;border:1px solid #E5E9F0;margin:0 0 22px;" cellpadding="0" cellspacing="0"><tbody>${body}</tbody></table>`;
}

export const p = (text: string) => `<p style="font-size:14.5px;color:#1F2937;margin:0 0 14px;line-height:1.6;">${text}</p>`;

export async function sendProbationReviewEmail(e: { id: string; name: string; employeeId: string; start: string | null; end: string | null }): Promise<void> {
  const token = generateEndpointToken();
  await prisma.approvalToken.create({
    data: { token, kind: "PROBATION", targetId: e.id, expiresAt: new Date(Date.now() + TOKEN_TTL_DAYS * 86_400_000) },
  });
  const base = getBaseUrl();
  const link = (action: "pass" | "fail") => `${base}/api/public/probation-approval/respond?token=${token}&action=${action}`;
  const branding = await getCompanyBranding().catch(() => null);
  const company = branding?.name || "TIA HRMS";

  const buttons =
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td style="padding-right:10px;"><a href="${link("pass")}" style="display:inline-block;background:#16A34A;color:#ffffff;padding:11px 28px;border-radius:6px;font-weight:600;text-decoration:none;font-size:14px;">Approve: Confirmed</a></td>` +
    `<td><a href="${link("fail")}" style="display:inline-block;background:#DC2626;color:#ffffff;padding:11px 28px;border-radius:6px;font-weight:600;text-decoration:none;font-size:14px;">Reject: Terminated</a></td>` +
    `</tr></table>`;

  // Probation Confirmation workflow (Alfred, 17 Dec 2026): sent 7 days before the end date.
  const ended = !!e.end && new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10) > e.end;
  const html = shell(
    company,
    ended ? "Probation Ended: Approve or Reject" : "Probation Review: Approve or Reject",
    p(
      ended
        ? `<strong style="color:#1B3A6B;">${esc(e.name)}</strong>'s probation ended on ${esc(prettyDay(e.end))}. Please review their performance and approve or reject the probation.`
        : `<strong style="color:#1B3A6B;">${esc(e.name)}</strong>'s probation ends on ${esc(prettyDay(e.end))}. Please review their performance and approve or reject the probation.`,
    ) +
      rowsTable([
        ["Staff", `${e.name} (${e.employeeId})`],
        ["Probation", `${prettyDay(e.start)} to ${prettyDay(e.end)}`],
      ]) +
      buttons +
      `<p style="font-size:13px;color:#6B7280;margin:18px 0 0;line-height:1.6;"><strong>Approve</strong> confirms the staff member (status Confirmed): paid annual leave and paid MC apply from then on.<br/>` +
      `<strong>Reject</strong> terminates the staff account (status Terminated; you are asked to confirm first). Either way the staff member is told by email. Until a director decides, leave and MC stay unpaid.</p>`,
    `${base}/employees/${e.id}`,
  );

  await sendEmail({
    to: ADMIN_EMAIL_TO,
    cc: [ADMIN_EMAIL_CC],
    subject: `Probation ${ended ? "ended" : "review"}: ${e.name} - approve or reject`,
    html,
  });
}

export async function sendProbationOutcomeEmail(
  e: { name: string; email: string; start: string | null; end: string | null },
  decision: "PASS" | "FAIL",
  decidedBy: string,
): Promise<void> {
  if (isDemoEmail(e.email)) return;
  const base = getBaseUrl();
  const branding = await getCompanyBranding().catch(() => null);
  const company = branding?.name || "TIA HRMS";
  const rows = rowsTable([
    ["Staff", e.name],
    ["Probation", `${prettyDay(e.start)} to ${prettyDay(e.end)}`],
    ["Decision", decision === "PASS" ? "Passed" : "Failed"],
    ["Decided by", decidedBy],
  ]);

  // The staff member is told the outcome either way, Cc the directors (Alfred, 17 Dec 2026).
  if (decision === "PASS") {
    const html = shell(
      company,
      "Probation Passed: Confirmed",
      p(`Hi ${esc(e.name)},`) +
        p("Congratulations, you have passed your probation and are now a confirmed staff member. Paid annual leave and paid MC apply from today.") +
        rows,
      base,
    );
    await sendEmail({ to: e.email, cc: staffAlertCc(e.email), subject: `Probation passed - ${e.name}`, html });
    return;
  }
  const html = shell(
    company,
    "Probation Outcome",
    p(`Hi ${esc(e.name)},`) +
      p("We regret to inform you that you have not passed your probation. Your employment ends and your HRMS account is closed, so you can no longer sign in.") +
      rows +
      p("Please contact the directors if you have any questions."),
    base,
  );
  await sendEmail({ to: e.email, cc: staffAlertCc(e.email), subject: `Probation outcome - ${e.name}`, html });
}
