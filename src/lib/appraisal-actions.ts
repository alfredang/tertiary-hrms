/**
 * One appraisal, step by step (rules: src/lib/appraisal.ts). A signature is what moves it on, by one function on
 * every path, the page and the phone: signAppraisal(). Every write names the status it expects, so two people, or
 * two clicks, never both win.
 */
import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  actionProblem, appraisalScores, appraisalView, canonical, emptyFeedback, emptyReview, feedbackProblems, isSignatureImage, NO_SCORES, ratingFrom, reviewProblems, SIGN_LINK_MINUTES, viewerRoles,
  type AppraisalContent, type Goal, type ReviewForm, type Scores, type SignRole, type StaffFeedback, type Viewer, type ViewerRole,
} from "./appraisal";
import type { RecommendForm } from "./appraisal-schema";
import { rubricProblems, type Criterion } from "./appraisal-rubric";
import { sendPdfEmail, sendSignOffEmail, sendStaffReviewEmail, sendTakenBackEmail } from "./appraisal-email";
import { buildAppraisalPdf } from "./appraisal-pdf";
import { AppraisalError, audit, datesOf, notify, parties, reason, sendForms, templateOf, type By } from "./appraisal-store";
import { getCompanyBranding } from "./company-settings";
import { prettyDay } from "./probation";
import { recordStaffHistory } from "./staff-history-store";
import { notifyApprovers } from "./admin-alerts";
import { generateEndpointToken, getBaseUrl } from "./webhooks";

const SELECT = { cycle: true } satisfies Prisma.AppraisalInclude;
type Row = Prisma.AppraisalGetPayload<{ include: typeof SELECT }>;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const log = (by: By, action: string, id: string, value?: unknown) => prisma.auditLog.create({ data: audit(by, action, "Appraisal", id, value) as Prisma.AuditLogUncheckedCreateInput });

export interface AppraisalDetail extends AppraisalContent {
  id: string;
  cycleId: string;
  year: number;
  title: string;
  cycleStatus: string;
  dates: ReturnType<typeof datesOf>;
  weights: ReturnType<typeof templateOf>["weights"];
  questions: ReturnType<typeof templateOf>["questions"];
  name: string;
  staffCode: string;
  managerName: string;
  jobTitle: string | null;
  department: string | null;
  rubric: Criterion[];
  goals: Goal[];
  managerSignature: string | null;
  managerSignedAt: string | null;
  managerSignedVia: string | null;
  staffSignature: string | null;
  staffSignedAt: string | null;
  staffSignedVia: string | null;
  contentHash: string | null;
  completedAt: string | null;
  pdfEmailedAt: string | null;
  updatedAt: string;
}

const text = (d: Prisma.Decimal | null) => (d === null ? null : d.toFixed(2));
const iso = (d: Date | null) => d?.toISOString() ?? null;

function toDetail(a: Row, people: Awaited<ReturnType<typeof parties>>): AppraisalDetail {
  const t = templateOf(a.cycle);
  return {
    id: a.id, cycleId: a.cycleId, year: a.cycle.year, title: a.cycle.title, cycleStatus: a.cycle.status, dates: datesOf(a.cycle), weights: t.weights, questions: t.questions,
    employeeId: a.employeeId, reviewerId: a.reviewerId, status: a.status,
    name: people.get(a.employeeId)?.name ?? "Unknown", staffCode: people.get(a.employeeId)?.employeeId ?? "", managerName: people.get(a.reviewerId)?.name ?? "Unknown",
    jobTitle: a.jobTitle, department: a.department,
    rubric: a.rubric as unknown as Criterion[], goals: a.goals as unknown as Goal[],
    review: a.review ? { ...emptyReview(), ...(a.review as unknown as ReviewForm) } : null,
    feedback: a.feedback ? { ...emptyFeedback(), ...(a.feedback as unknown as StaffFeedback) } : null,
    scores: a.overallScore ? { job: text(a.jobScore), attitude: text(a.attitudeScore), initiative: text(a.initiativeScore), goals: text(a.goalScore), overall: text(a.overallScore) } : NO_SCORES,
    rating: a.rating,
    managerSignature: a.managerSignature, managerSignedAt: iso(a.managerSignedAt), managerSignedVia: a.managerSignedVia,
    staffSignature: a.staffSignature, staffSignedAt: iso(a.staffSignedAt), staffSignedVia: a.staffSignedVia,
    contentHash: a.contentHash, closingNote: a.closingNote, completedAt: iso(a.completedAt), pdfEmailedAt: iso(a.pdfEmailedAt),
    recommendations: a.recommendations, recommendationNote: a.recommendationNote, proposedIncrement: text(a.proposedIncrement), proposedBonus: text(a.proposedBonus),
    updatedAt: a.updatedAt.toISOString(),
  };
}

async function load(id: string) {
  const row = await prisma.appraisal.findUnique({ where: { id }, include: SELECT });
  if (!row) throw new AppraisalError("This appraisal was not found.", 404);
  const people = await parties([row.employeeId, row.reviewerId]);
  return { row, people, detail: toDetail(row, people) };
}

/** What this viewer may see, or a refusal. A year still being prepared is for the directors only. */
export async function viewAppraisal(id: string, v: Viewer): Promise<{ appraisal: AppraisalDetail; roles: ViewerRole[] }> {
  const { detail } = await load(id);
  const roles = viewerRoles(detail, v);
  if (!roles.length || (detail.cycleStatus === "DRAFT" && !roles.includes("DIRECTOR"))) throw new AppraisalError("This appraisal was not found.", 404);
  return { appraisal: appraisalView(detail, roles), roles };
}

/** The row, once this viewer may do this now. */
async function allowed(id: string, v: Viewer, action: string) {
  const a = await load(id);
  const roles = viewerRoles(a.detail, v);
  if (!roles.length) throw new AppraisalError("This appraisal was not found.", 404);
  const problem = actionProblem(action, a.detail.status, a.detail.cycleStatus, roles);
  if (problem) throw new AppraisalError(problem, 403);
  return a;
}
const CHANGED = "This appraisal has just changed. Refresh the page and try again.";
/** Write only while the row is still as it was read. */
async function write(row: Row, data: Prisma.AppraisalUpdateManyMutationInput & { reviewerId?: string }): Promise<void> {
  const r = await prisma.appraisal.updateMany({ where: { id: row.id, status: row.status, updatedAt: row.updatedAt }, data });
  if (!r.count) throw new AppraisalError(CHANGED, 409);
}

/** Only the lines of this rubric and these goals are kept. */
const only = <T,>(marks: Record<string, T>, keys: string[]) => Object.fromEntries(keys.filter((k) => marks[k]).map((k) => [k, marks[k]]));

export async function saveReview(id: string, v: Viewer, form: ReviewForm): Promise<void> {
  const { row, detail } = await allowed(id, v, "SAVE_REVIEW");
  await write(row, { review: json({ ...form, marks: only(form.marks, detail.rubric.map((c) => c.key)), goalMarks: only(form.goalMarks, detail.goals.map((g) => g.id)) }) });
}

export async function saveFeedback(id: string, v: Viewer, form: StaffFeedback): Promise<void> {
  const { row, detail } = await allowed(id, v, "SAVE_FEEDBACK");
  await write(row, { feedback: json({ ...form, answers: only(form.answers, detail.questions.map((q) => q.key)) }) });
}

// ── Signing ─────────────────────────────────────────────────────────────────

/** The fingerprint of what the manager signed and the staff member reads (the private note is not part of it). */
export function contentHash(a: Pick<AppraisalDetail, "id" | "employeeId" | "reviewerId" | "rubric" | "goals" | "review" | "weights">, scores: Scores): string {
  const review = a.review ? { ...a.review, privateNote: undefined } : null;
  return createHash("sha256").update(canonical({ id: a.id, employeeId: a.employeeId, reviewerId: a.reviewerId, weights: a.weights, rubric: a.rubric, goals: a.goals, review, scores })).digest("hex");
}

/** What still has to be filled in before this person can sign. */
export function signProblems(a: AppraisalDetail, role: SignRole): string[] {
  return role === "MANAGER" ? reviewProblems(a.rubric, a.goals, a.review ?? emptyReview()) : feedbackProblems(a.feedback ?? emptyFeedback());
}

const inform = async (id: string, by: By, what: string, sendIt: () => Promise<void>): Promise<boolean> => {
  let ok = true;
  try {
    await sendIt();
  } catch (err) {
    ok = false;
    console.error(`[appraisal] ${what} email failed:`, reason(err));
  }
  await log(by, `APPRAISAL_${what}_EMAIL_${ok ? "SENT" : "FAILED"}`, id).catch(() => undefined);
  return ok;
};

/**
 * Sign, and so hand over. The manager's signature fixes the scores and sends it to the staff member; the staff
 * member's sends it back to be signed off. `token` = signed on a phone from the QR code, used up in the same step.
 */
async function sign(a: Awaited<ReturnType<typeof load>>, role: SignRole, signature: unknown, by: By, token?: string): Promise<{ emailed: boolean }> {
  const { row, detail, people } = a;
  if (!isSignatureImage(signature)) throw new AppraisalError("Please sign in the box first.");
  const problems = signProblems(detail, role);
  if (problems.length) throw new AppraisalError(problems.join(" "));
  const now = new Date();
  const via = token ? "QR" : "SCREEN";
  let data: Prisma.AppraisalUpdateManyMutationInput;
  if (role === "MANAGER") {
    const scores = appraisalScores(detail.rubric, detail.goals, detail.review!, detail.weights);
    data = {
      status: "STAFF_REVIEW", managerSignature: signature, managerSignedAt: now, managerSignedVia: via,
      jobScore: scores.job, attitudeScore: scores.attitude, initiativeScore: scores.initiative, goalScore: scores.goals, overallScore: scores.overall, rating: ratingFrom(scores.overall),
      contentHash: contentHash(detail, scores), staffSignature: null, staffSignedAt: null, staffSignedVia: null,
    };
  } else {
    if (contentHash(detail, detail.scores) !== detail.contentHash) throw new AppraisalError("This appraisal no longer matches what the manager signed. Ask them to take it back and sign it again.", 409);
    data = { status: "SIGN_OFF", staffSignature: signature, staffSignedAt: now, staffSignedVia: via };
  }
  await prisma.$transaction(async (tx) => {
    if (token) {
      const t = await tx.approvalToken.updateMany({ where: { token, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
      if (!t.count) throw new AppraisalError("This code has been used or has expired. Make a new one on the appraisal page.", 410);
    }
    const r = await tx.appraisal.updateMany({ where: { id: row.id, status: row.status, updatedAt: row.updatedAt }, data: { ...data, stageSince: now, remindedAt: null } });
    if (!r.count) throw new AppraisalError(CHANGED, 409);
    await tx.approvalToken.updateMany({ where: { kind: SIGN_TOKEN, targetId: row.id, consumedAt: null }, data: { consumedAt: now } });
    await tx.auditLog.create({ data: audit(by, role === "MANAGER" ? "APPRAISAL_MANAGER_SIGNED" : "APPRAISAL_STAFF_SIGNED", "Appraisal", row.id, { via }) as Prisma.AuditLogUncheckedCreateInput });
  });

  const staff = people.get(detail.employeeId)!;
  const manager = people.get(detail.reviewerId)!;
  const link = `/appraisals/${row.id}`;
  if (role === "MANAGER") {
    await notify(staff, { title: "Your appraisal is ready", message: `${detail.title}: please review it, add your feedback and sign.`, type: "APPRAISAL_REVIEW", link });
    return { emailed: await inform(row.id, by, "REVIEW", () => sendStaffReviewEmail(staff, { id: row.id, title: detail.title, due: detail.dates.staffDue, manager: manager.name })) };
  }
  await notify(manager, { title: "Appraisal ready to sign off", message: `${staff.name} has reviewed and signed their appraisal.`, type: "APPRAISAL_SIGN_OFF", link });
  return { emailed: await inform(row.id, by, "SIGN_OFF", () => sendSignOffEmail(manager, { id: row.id, title: detail.title, due: detail.dates.closeDue, staff: staff.name, disagreed: detail.feedback?.agreement === "DISAGREED" })) };
}

export async function signAppraisal(id: string, v: Viewer, role: SignRole, signature: unknown, by: By) {
  return sign(await allowed(id, v, role === "MANAGER" ? "SIGN_MANAGER" : "SIGN_STAFF"), role, signature, by);
}

export const SIGN_TOKEN = "APPRAISAL_SIGN";

/** The phone link behind the QR code: for the signed-in person's own signature, once, for 15 minutes, for the form as it is now. */
export async function createSignLink(id: string, v: Viewer, role: SignRole): Promise<{ url: string; expiresAt: string }> {
  const { row, detail } = await allowed(id, v, role === "MANAGER" ? "SIGN_MANAGER" : "SIGN_STAFF");
  const problems = signProblems(detail, role);
  if (problems.length) throw new AppraisalError(problems.join(" "));
  const token = generateEndpointToken();
  const expiresAt = new Date(Date.now() + SIGN_LINK_MINUTES * 60_000);
  await prisma.$transaction([
    prisma.approvalToken.updateMany({ where: { kind: SIGN_TOKEN, targetId: id, consumedAt: null }, data: { consumedAt: new Date() } }),
    prisma.approvalToken.create({ data: { token, kind: SIGN_TOKEN, targetId: id, action: `${role}:${row.updatedAt.getTime()}`, expiresAt } }),
  ]);
  return { url: `${getBaseUrl()}/sign/appraisal/${token}`, expiresAt: expiresAt.toISOString() };
}

async function fromToken(token: string) {
  const gone = () => new AppraisalError("This code has been used or has expired. Make a new one on the appraisal page.", 410);
  const t = /^[0-9a-f]{48}$/.test(token) ? await prisma.approvalToken.findUnique({ where: { token } }) : null;
  if (!t || t.kind !== SIGN_TOKEN || t.consumedAt || t.expiresAt <= new Date()) throw gone();
  const [role, at] = (t.action ?? "").split(":") as [SignRole, string];
  const a = await load(t.targetId);
  const signer = a.people.get(role === "MANAGER" ? a.detail.reviewerId : a.detail.employeeId);
  if (!signer?.active) throw gone();
  const problem = actionProblem(role === "MANAGER" ? "SIGN_MANAGER" : "SIGN_STAFF", a.detail.status, a.detail.cycleStatus, [role]);
  if (problem || String(a.row.updatedAt.getTime()) !== at) throw new AppraisalError("The form was changed after this code was made. Make a new code on the appraisal page.", 409);
  return { a, role, signer };
}

/** What the phone page shows: who signs what. No scores: the link needs no sign-in. */
export async function signLinkInfo(token: string) {
  const { a, role, signer } = await fromToken(token);
  return { role, signer: signer.name, staff: a.detail.name, title: a.detail.title };
}
export async function signByLink(token: string, signature: unknown): Promise<void> {
  const { a, role, signer } = await fromToken(token);
  await sign(a, role, signature, { name: signer.name, userId: signer.userId }, token);
}

// ── Sign off and the PDF ────────────────────────────────────────────────────

/** Back to the scoring: the signatures and scores go, what was written stays. */
export async function takeBack(id: string, v: Viewer, by: By): Promise<void> {
  const { row, detail, people } = await allowed(id, v, "TAKE_BACK");
  await write(row, {
    status: "MANAGER_REVIEW", stageSince: new Date(), remindedAt: null, contentHash: null, rating: null,
    jobScore: null, attitudeScore: null, initiativeScore: null, goalScore: null, overallScore: null,
    managerSignature: null, managerSignedAt: null, managerSignedVia: null, staffSignature: null, staffSignedAt: null, staffSignedVia: null,
  });
  await prisma.approvalToken.updateMany({ where: { kind: SIGN_TOKEN, targetId: id, consumedAt: null }, data: { consumedAt: new Date() } });
  await log(by, "APPRAISAL_TAKEN_BACK", id);
  const [staff, manager] = [people.get(detail.employeeId)!, people.get(detail.reviewerId)!];
  await notify(staff, { title: "Your appraisal is being scored again", message: "You will be told when it is ready to review again.", type: "APPRAISAL_TAKEN_BACK", link: `/appraisals/${id}` });
  if (!v.employeeId || v.employeeId !== manager.id) await notify(manager, { title: "Appraisal sent back to score", message: `${staff.name}'s appraisal is open to score again.`, type: "APPRAISAL_FORM", link: `/appraisals/${id}` });
  await inform(id, by, "TAKEN_BACK", () => sendTakenBackEmail(staff, { title: detail.title, manager: by.name }));
}

/** The manager's sign off: complete, then the PDF goes to the staff member, Cc the manager. */
export async function signOff(id: string, v: Viewer, closingNote: string, by: By): Promise<{ emailed: boolean }> {
  const { row, detail, people } = await allowed(id, v, "SIGN_OFF");
  const now = new Date();
  await write(row, { status: "COMPLETED", stageSince: now, remindedAt: null, completedAt: now, closingNote: closingNote.trim() || null });
  await log(by, "APPRAISAL_SIGNED_OFF", id);
  await recordStaffHistory(detail.employeeId, [{ type: "OTHER", title: `${detail.title} completed`, detail: `Overall score ${detail.scores.overall} out of 10. Appraised by ${detail.managerName}.` }], by.name);
  await notify(people.get(detail.employeeId), { title: "Appraisal completed", message: `${detail.title} is signed off. Open it under My Appraisal.`, type: "APPRAISAL_COMPLETED", link: `/appraisals/${id}` });
  await notifyApprovers({ title: "Appraisal completed", message: `${detail.name}: ${detail.title}`, type: "APPRAISAL_COMPLETED", link: `/appraisals/${id}` });
  return { emailed: (await emailPdf(id)).ok };
}

/** The PDF of a completed appraisal: exactly what the staff member may see, whoever downloads it. */
export async function appraisalPdf(id: string): Promise<{ filename: string; content: Buffer; detail: AppraisalDetail }> {
  const { detail } = await load(id);
  if (detail.status !== "COMPLETED") throw new AppraisalError("The PDF is made when the manager signs off.");
  const safe = appraisalView(detail, ["STAFF"]);
  const company = await getCompanyBranding().catch(() => null);
  return {
    filename: `Appraisal ${detail.year} - ${detail.name.replace(/[^\w ()-]+/g, "").trim()}.pdf`,
    content: buildAppraisalPdf(safe, { company: company?.name || "TIA HRMS" }),
    detail: safe,
  };
}

/** Never throws; `pdfEmailedAt` empty = the next 08:30 run tries again. */
export async function emailPdf(id: string, by: By = { name: "HRMS" }): Promise<{ ok: boolean; name: string }> {
  let name = id;
  const ok = await inform(id, by, "PDF", async () => {
    const { filename, content, detail } = await appraisalPdf(id);
    name = detail.name;
    const people = await parties([detail.employeeId, detail.reviewerId]);
    await sendPdfEmail(people.get(detail.employeeId)!, people.get(detail.reviewerId)!, {
      title: detail.title, period: `${prettyDay(detail.dates.periodStart)} to ${prettyDay(detail.dates.periodEnd)}`, file: { filename, content },
    });
    await prisma.appraisal.update({ where: { id }, data: { pdfEmailedAt: new Date() } });
  });
  return { ok, name };
}

export async function resendPdf(id: string, v: Viewer, by: By): Promise<{ emailed: boolean }> {
  await allowed(id, v, "SEND_PDF");
  return { emailed: (await emailPdf(id, by)).ok };
}

// ── The directors ───────────────────────────────────────────────────────────

/** A record for the directors: it changes no salary (that is the Compensation card). */
export async function recommend(id: string, v: Viewer, f: RecommendForm, by: By): Promise<void> {
  const { row } = await allowed(id, v, "RECOMMEND");
  await write(row, {
    recommendations: f.recommendations, recommendationNote: f.recommendationNote.trim() || null,
    proposedIncrement: f.recommendations.includes("INCREMENT") ? f.proposedIncrement : null, proposedBonus: f.recommendations.includes("BONUS") ? f.proposedBonus : null,
  });
  await log(by, "APPRAISAL_RECOMMENDATION", id);
}

/** Someone else appraises this person. Their form is emailed to the new appraiser. */
export async function setManager(id: string, v: Viewer, managerId: string, by: By): Promise<void> {
  const { row, detail } = await allowed(id, v, "SET_MANAGER");
  if (managerId === detail.employeeId) throw new AppraisalError("Nobody appraises themselves.");
  if (managerId === detail.reviewerId) return;
  const manager = (await parties([managerId])).get(managerId);
  if (!manager?.active) throw new AppraisalError("Choose someone who still works here.");
  // The last appraiser's draft is theirs, not the new one's.
  await write(row, { reviewerId: managerId, review: json(emptyReview()), formSentAt: null, remindedAt: null, stageSince: new Date() });
  await log(by, "APPRAISAL_MANAGER_CHANGED", id, { from: detail.managerName, to: manager.name });
  if (detail.cycleStatus === "OPEN") await sendForms();
}

/** This person's own rubric, before the manager has signed. Scores already given to lines that stay are kept. */
export async function setRubric(id: string, v: Viewer, rubric: Criterion[], by: By): Promise<void> {
  const { row } = await allowed(id, v, "SET_RUBRIC");
  const problems = rubricProblems(rubric);
  if (problems.length) throw new AppraisalError(problems[0]);
  await write(row, { rubric: json(rubric) });
  await log(by, "APPRAISAL_RUBRIC_EDITED", id);
}

export async function rubricFor(id: string, v: Viewer): Promise<{ jobTitle: string | null; rubric: Criterion[]; shared: Criterion[]; employeeId: string }> {
  const { detail, row } = await allowed(id, v, "SET_RUBRIC");
  return { jobTitle: detail.jobTitle, rubric: detail.rubric, shared: templateOf(row.cycle).shared, employeeId: detail.employeeId };
}

export async function removeAppraisal(id: string, v: Viewer, by: By): Promise<void> {
  const { row, detail } = await allowed(id, v, "REMOVE");
  const r = await prisma.appraisal.deleteMany({ where: { id, status: row.status } });
  if (!r.count) throw new AppraisalError(CHANGED, 409);
  await log(by, "APPRAISAL_REMOVED", id, { name: detail.name, year: detail.year });
}
