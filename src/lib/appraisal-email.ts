/**
 * Annual appraisal emails (Alfred, 26 Dec 2026). They say what to do and link to the form; the scores are only in
 * the PDF, which goes to the staff member, Cc the manager, once the manager has signed off.
 */
import { escapeHtml as esc, staffAlertCc } from "./admin-alerts";
import { statusLabel, type AppraisalStatus } from "./appraisal";
import { getCompanyBranding } from "./company-settings";
import { isDemoEmail } from "./demo-guard";
import { p, rowsTable, shell } from "./probation-email";
import { prettyDay } from "./probation";
import { sendEmail } from "./send-email";
import { getBaseUrl } from "./webhooks";
import { canBeEmailed } from "./workflow-execution-rule";

export interface To { name: string; email: string }

const button = (href: string, label: string) =>
  `<p style="margin:4px 0 0;"><a href="${esc(href)}" style="display:inline-block;background:#2563EB;color:#ffffff;padding:11px 28px;border-radius:6px;font-weight:600;text-decoration:none;font-size:14px;">${esc(label)}</a></p>`;
const page = (id: string) => `${getBaseUrl()}/appraisals/${id}`;
const people = (rows: { id: string; name: string; note?: string }[]) =>
  `<ul style="margin:0 0 18px;padding-left:20px;font-size:14.5px;line-height:1.9;color:#1F2937;">${rows
    .map((r) => `<li><a href="${esc(page(r.id))}" style="color:#2563EB;">${esc(r.name)}</a>${r.note ? `, ${esc(r.note)}` : ""}</li>`)
    .join("")}</ul>`;

async function send(to: To, m: { subject: string; heading: string; inner: string; cc?: string[]; attachments?: Parameters<typeof sendEmail>[0]["attachments"] }) {
  if (isDemoEmail(to.email)) return;
  if (!canBeEmailed(to.email)) throw new Error("no email address on file");
  const company = (await getCompanyBranding().catch(() => null))?.name || "TIA HRMS";
  await sendEmail({ to: to.email, ...(m.cc?.length ? { cc: m.cc } : {}), subject: m.subject, html: shell(company, m.heading, p(`Hi ${esc(to.name)},`) + m.inner, getBaseUrl()), ...(m.attachments ? { attachments: m.attachments } : {}) });
}

/** The forms, to the appraiser. */
export const sendFormsEmail = (to: To, f: { title: string; due: string; forms: { id: string; name: string }[] }) =>
  send(to, {
    subject: `${f.title}: ${f.forms.length} form${f.forms.length === 1 ? "" : "s"} to score by ${prettyDay(f.due)}`,
    heading: `${f.title}: forms to score`,
    inner:
      p(`Please score these staff members by <strong>${esc(prettyDay(f.due))}</strong>. Score each item from 1 to 10, write your feedback, then sign. Each person then reviews it, adds their own feedback and signs.`) +
      people(f.forms) + button(`${getBaseUrl()}/appraisals`, "Open the appraisals"),
  });

/** Scored and signed by the manager: the staff member's turn. Cc the directors, as every staff alert. */
export const sendStaffReviewEmail = (to: To, a: { id: string; title: string; due: string; manager: string }) =>
  send(to, {
    subject: `${a.title}: please review and sign by ${prettyDay(a.due)}`,
    heading: "Your appraisal is ready to review",
    cc: staffAlertCc(to.email),
    inner:
      p(`${esc(a.manager)} has completed your appraisal. Please read it, add your own feedback and sign it by <strong>${esc(prettyDay(a.due))}</strong>. You can sign on the page, or scan its QR code and sign on your phone.`) +
      button(page(a.id), "Review my appraisal"),
  });

/** Signed by the staff member: back to the manager. */
export const sendSignOffEmail = (to: To, a: { id: string; title: string; due: string; staff: string; disagreed: boolean }) =>
  send(to, {
    subject: `${a.title}: ${a.staff} has signed, please sign off`,
    heading: "Ready to sign off",
    inner:
      p(`<strong>${esc(a.staff)}</strong> has reviewed and signed the appraisal${a.disagreed ? ", and <strong>does not agree</strong> with it. Please read the comments and speak with them first" : ""}. Please read their feedback and sign it off by <strong>${esc(prettyDay(a.due))}</strong>. The PDF is then emailed to them, Cc you.`) +
      button(page(a.id), "Read and sign off"),
  });

/** Sent back to be scored again. */
export const sendTakenBackEmail = (to: To, a: { title: string; manager: string }) =>
  send(to, {
    subject: `${a.title}: being scored again`,
    heading: "Your appraisal is being scored again",
    cc: staffAlertCc(to.email),
    inner: p(`${esc(a.manager)} has taken your appraisal back to change it. You do not need to do anything now: you will get an email when it is ready to review and sign again.`),
  });

/** The signed PDF: to the staff member, Cc the manager and nobody else (Alfred, 26 Dec 2026). */
export const sendPdfEmail = (to: To, manager: To, a: { title: string; period: string; file: { filename: string; content: Buffer } }) =>
  send(to, {
    subject: `${a.title}: ${to.name}`,
    heading: "Your signed appraisal",
    cc: canBeEmailed(manager.email) ? [manager.email] : [],
    attachments: [{ ...a.file, contentType: "application/pdf" }],
    inner:
      p("Your appraisal is complete. The PDF, signed by you and your manager, is attached. Please keep it private.") +
      rowsTable([["Staff", to.name], ["Manager", manager.name], ["Period", a.period]]) +
      p("You can also open it at any time in the HRMS under My Appraisal."),
  });

/** What is still waiting for this person. */
export function sendReminderEmail(to: To, items: { id: string; name: string; status: string; due: string; title: string }[], today: string) {
  const own = items[0].status === "STAFF_REVIEW";
  const note = (i: (typeof items)[number]) => `${statusLabel(i.status as AppraisalStatus).toLowerCase()}, ${i.due < today ? "was due" : "due"} ${prettyDay(i.due)}`;
  return send(to, {
    subject: `Reminder: ${items[0].title}, ${items.length === 1 ? "1 appraisal is" : `${items.length} appraisals are`} waiting for you`,
    heading: "Appraisal reminder",
    ...(own ? { cc: staffAlertCc(to.email) } : {}),
    inner:
      p(own ? "Your appraisal is waiting for you to review and sign." : "These appraisals are waiting for you:") +
      (own ? p(esc(note(items[0])[0].toUpperCase() + note(items[0]).slice(1)) + ".") : people(items.map((i) => ({ id: i.id, name: i.name, note: note(i) })))) +
      button(items.length === 1 ? page(items[0].id) : `${getBaseUrl()}/appraisals`, own ? "Review my appraisal" : "Open the appraisals"),
  });
}
