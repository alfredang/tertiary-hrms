import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvalResultPage, escapeHtml } from "@/lib/approval-result";
import { decideProbation } from "@/lib/probation-store";
import { ADMIN_EMAIL_TO } from "@/lib/admin-alerts";

// The Pass / Fail links in the "probation ended" email to the directors (Alfred, 16 Dec 2026).
// Pass acts on the click, like the leave, expense and time-off links. Fail terminates the staff
// account, so its link opens a page with one confirm button (POST): a mail scanner or a link
// preview that fetches the URL can never terminate anyone.
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const action = url.searchParams.get("action");
  if (action === "fail") return confirmFailPage(token);
  return decide(token, action);
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  return decide(form ? String(form.get("token") ?? "") : null, "fail");
}

// HEAD — link checkers probe with HEAD; never let that make a decision.
export async function HEAD() {
  return new Response(null, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

type Checked = { error: Response } | { employeeId: string; name: string };

async function check(token: string | null): Promise<Checked> {
  if (!token) return { error: approvalResultPage({ tone: "error", title: "Invalid request", message: "The link is missing required parameters." }) };
  const row = await prisma.approvalToken.findUnique({ where: { token } });
  if (!row || row.kind !== "PROBATION") {
    return { error: approvalResultPage({ tone: "error", title: "Invalid token", message: "This link is not recognised." }) };
  }
  const employee = await prisma.employee.findUnique({ where: { id: row.targetId }, select: { id: true, name: true, probationStatus: true } });
  if (!employee) return { error: approvalResultPage({ tone: "error", title: "Not found", message: "This staff record no longer exists." }) };
  if (employee.probationStatus !== "ON_PROBATION" || row.consumedAt) {
    const done = employee.probationStatus === "PASSED" ? "passed" : employee.probationStatus === "FAILED" ? "failed" : "handled";
    return { error: approvalResultPage({ tone: "info", title: "Already handled", message: `${employee.name}'s probation was already ${done}. No further action is required.` }) };
  }
  if (row.expiresAt < new Date()) {
    return { error: approvalResultPage({ tone: "error", title: "Link expired", message: `This link has expired. Open ${employee.name}'s staff page in the HRMS to pass or fail the probation.` }) };
  }
  return { employeeId: employee.id, name: employee.name };
}

async function confirmFailPage(token: string | null): Promise<Response> {
  const c = await check(token);
  if ("error" in c) return c.error;
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Reject probation</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
</head><body style="margin:0;background:#EEF2F7;font-family:-apple-system,'Segoe UI',Arial,sans-serif;">
<div style="max-width:560px;margin:6vh auto;padding:0 12px;">
<div style="background:#FFFFFF;border:1px solid #E4E9F0;border-radius:16px;padding:28px 24px;box-shadow:0 20px 50px -20px rgba(15,23,42,.35);">
<h1 style="margin:0 0 8px;font-size:22px;color:#DC2626;">Reject ${escapeHtml(c.name)}'s probation?</h1>
<p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.55;">This terminates ${escapeHtml(c.name)}'s staff account. They will no longer be able to sign in to the HRMS or the apps.</p>
<form method="post" action="/api/public/probation-approval/respond" style="margin:0;">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<button type="submit" style="background:#DC2626;color:#ffffff;border:0;padding:12px 24px;border-radius:8px;font-weight:600;font-size:15px;cursor:pointer;">Reject: terminate account</button>
</form>
<p style="margin:16px 0 0;color:#64748B;font-size:13px;">To keep the account, close this page. Nothing has changed.</p>
</div></div></body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function decide(token: string | null, action: string | null): Promise<Response> {
  if (action !== "pass" && action !== "fail") {
    return approvalResultPage({ tone: "error", title: "Invalid request", message: "The link is missing required parameters." });
  }
  const c = await check(token);
  if ("error" in c) return c.error;

  // The link went to the directors' mailboxes only; the token is the authorisation.
  const director = await prisma.employee.findFirst({ where: { email: ADMIN_EMAIL_TO }, select: { userId: true } }).catch(() => null);
  const result = await decideProbation(c.employeeId, action === "pass" ? "PASS" : "FAIL", { name: "Director (email link)", userId: director?.userId });
  if (!result.ok) {
    return approvalResultPage({ tone: "info", title: "Already handled", message: `${c.name}'s probation has just been handled. No further action is required.` });
  }
  return action === "pass"
    ? approvalResultPage({ tone: "approved", title: "Probation approved: Confirmed", message: `${c.name} is now a confirmed staff member. Paid annual leave and paid MC apply from today. They have been emailed.` })
    : approvalResultPage({ tone: "declined", title: "Probation rejected: Terminated", message: `${c.name}'s probation was rejected. The staff account is terminated and can no longer sign in. They have been emailed.` });
}
