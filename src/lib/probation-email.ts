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

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function shell(company: string, title: string, inner: string, siteUrl: string): string {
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

function rowsTable(rows: Array<[string, string]>): string {
  const body = rows
    .map(([label, value], i) => {
      const border = i < rows.length - 1 ? "border-bottom:1px solid #E5E9F0;" : "";
      return `<tr><td style="padding:11px 16px;font-size:13.5px;color:#6B7280;width:150px;white-space:nowrap;${border}">${esc(label)}</td><td style="padding:11px 16px;font-size:13.5px;color:#111827;font-weight:600;${border}">${esc(value)}</td></tr>`;
    })
    .join("");
  return `<table style="width:100%;border-collapse:collapse;border:1px solid #E5E9F0;margin:0 0 22px;" cellpadding="0" cellspacing="0"><tbody>${body}</tbody></table>`;
}

const p = (text: string) => `<p style="font-size:14.5px;color:#1F2937;margin:0 0 14px;line-height:1.6;">${text}</p>`;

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
    `<td style="padding-right:10px;"><a href="${link("pass")}" style="display:inline-block;background:#16A34A;color:#ffffff;padding:11px 28px;border-radius:6px;font-weight:600;text-decoration:none;font-size:14px;">Pass probation</a></td>` +
    `<td><a href="${link("fail")}" style="display:inline-block;background:#DC2626;color:#ffffff;padding:11px 28px;border-radius:6px;font-weight:600;text-decoration:none;font-size:14px;">Fail probation</a></td>` +
    `</tr></table>`;

  const html = shell(
    company,
    "Probation Ended: Pass or Fail",
    p(`<strong style="color:#1B3A6B;">${esc(e.name)}</strong>'s probation period has ended. Please pass or fail it.`) +
      rowsTable([
        ["Staff", `${e.name} (${e.employeeId})`],
        ["Probation", `${prettyDay(e.start)} to ${prettyDay(e.end)}`],
      ]) +
      buttons +
      `<p style="font-size:13px;color:#6B7280;margin:18px 0 0;line-height:1.6;"><strong>Pass</strong> ends the probation: paid annual leave and paid MC apply from then on.<br/>` +
      `<strong>Fail</strong> terminates the staff account (you are asked to confirm first). Until a director decides, leave and MC stay unpaid.</p>`,
    `${base}/employees/${e.id}`,
  );

  await sendEmail({ to: ADMIN_EMAIL_TO, cc: [ADMIN_EMAIL_CC], subject: `Probation ended: ${e.name} - pass or fail`, html });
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

  if (decision === "PASS") {
    const html = shell(
      company,
      "Probation Passed",
      p(`Hi ${esc(e.name)},`) + p("You have passed your probation. Paid annual leave and paid MC apply from today.") + rows,
      base,
    );
    await sendEmail({ to: e.email, cc: staffAlertCc(e.email), subject: `Probation passed - ${e.name}`, html });
    return;
  }
  const html = shell(
    company,
    "Probation Failed: Account Terminated",
    p(`<strong style="color:#1B3A6B;">${esc(e.name)}</strong> has failed probation. The staff account is terminated and can no longer sign in.`) +
      rows +
      p("This email went to the directors only. Please inform the staff member yourself."),
    base,
  );
  await sendEmail({ to: ADMIN_EMAIL_TO, cc: [ADMIN_EMAIL_CC], subject: `Probation failed: ${e.name} - account terminated`, html });
}
