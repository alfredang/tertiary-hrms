/**
 * Annual appraisal, the yearly cycle in the database (rules: src/lib/appraisal.ts). One appraisal's own steps:
 * src/lib/appraisal-actions.ts. Nothing here or there writes SalaryInfo or Payslip.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { addDays, formsDay, formsWindow } from "./appraisal-forms-day";
import {
  ALFRED_ID, appraiserIdFor, dateProblems, defaultDates, DEFAULT_TEMPLATE, eligibility, reminderDue, SOIK_CHING_ID, stepDue, templateProblems,
  type AppraisalTemplate, type CycleDates, type Goal, type ReviewForm,
} from "./appraisal";
import { buildRubric, rubricProblems, type Criterion } from "./appraisal-rubric";
import { sendFormsEmail, sendReminderEmail } from "./appraisal-email";
import { dayKey, sgtDayKey } from "./probation";
import { PROBATION_SELECT, probationPerson } from "./probation-store";

/** A refusal the person reads; the routes send its message. */
export class AppraisalError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
export interface By { name: string; userId?: string | null }

const toDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const templateOf = (c: { template: Prisma.JsonValue }): AppraisalTemplate => ({ ...DEFAULT_TEMPLATE, ...(c.template as unknown as Partial<AppraisalTemplate>) });
export const datesOf = (c: { periodStart: Date; periodEnd: Date; scoreDue: Date; staffDue: Date; closeDue: Date }): CycleDates => ({
  periodStart: dayKey(c.periodStart)!, periodEnd: dayKey(c.periodEnd)!, scoreDue: dayKey(c.scoreDue)!, staffDue: dayKey(c.staffDue)!, closeDue: dayKey(c.closeDue)!,
});
const dateColumns = (d: CycleDates) => ({ periodStart: toDate(d.periodStart), periodEnd: toDate(d.periodEnd), scoreDue: toDate(d.scoreDue), staffDue: toDate(d.staffDue), closeDue: toDate(d.closeDue) });

export const audit = (by: By, action: string, entity: "Appraisal" | "AppraisalCycle", entityId: string, newValue?: unknown): Prisma.AuditLogCreateInput | Prisma.AuditLogUncheckedCreateInput => ({
  userId: by.userId ?? null, action, entity, entityId, ...(newValue === undefined ? {} : { newValue: json(newValue) }),
});

const PEOPLE_SELECT = { ...PROBATION_SELECT, position: true, jobResponsibilities: true, department: { select: { name: true } } } satisfies Prisma.EmployeeSelect;
const CURRENT = { status: { in: ["ACTIVE", "ON_LEAVE"] } } satisfies Prisma.EmployeeWhereInput;

/** Current staff who can be appraised for this period, with the note for the directors. */
export async function loadCandidates(periodEnd: string) {
  const rows = await prisma.employee.findMany({ where: CURRENT, select: PEOPLE_SELECT, orderBy: { name: "asc" } });
  return rows.map((e) => ({ e, ...eligibility({ ...probationPerson(e), partTime: e.employmentType === "PART_TIME" }, periodEnd) })).filter((c) => c.can);
}

/** Employee.id of the appraiser each person has by rule (appraiserIdFor), when that director is on file. */
async function appraiserFor(): Promise<(staffCode: string) => string> {
  const directors = await prisma.employee.findMany({ where: { ...CURRENT, employeeId: { in: [ALFRED_ID, SOIK_CHING_ID] } }, select: { id: true, employeeId: true } });
  const byCode = new Map(directors.map((d) => [d.employeeId, d.id]));
  return (staffCode) => {
    const id = byCode.get(appraiserIdFor(staffCode)) ?? directors[0]?.id;
    if (!id) throw new AppraisalError("No appraiser was found: neither director has an active staff record.");
    return id;
  };
}

/** The goals agreed in each person's last completed appraisal. */
async function carriedGoals(employeeIds: string[], year: number): Promise<Map<string, Goal[]>> {
  const past = await prisma.appraisal.findMany({
    where: { employeeId: { in: employeeIds }, status: "COMPLETED", cycle: { year: { lt: year } } },
    select: { employeeId: true, review: true }, orderBy: { cycle: { year: "asc" } },
  });
  return new Map(past.map((a) => [a.employeeId, ((a.review as unknown as ReviewForm | null)?.nextGoals ?? []).map((g) => ({ ...g, carried: true }))]));
}

/** Everyone who can be appraised and is not in the cycle yet; `only` limits it to those people. */
export async function addPeople(cycleId: string, by: By, only?: string[]): Promise<number> {
  const cycle = await prisma.appraisalCycle.findUnique({ where: { id: cycleId }, include: { appraisals: { select: { employeeId: true } } } });
  if (!cycle) throw new AppraisalError("This appraisal year was not found.", 404);
  if (cycle.status === "CLOSED") throw new AppraisalError("This year's appraisal is closed.");
  const inCycle = new Set(cycle.appraisals.map((a) => a.employeeId));
  const people = (await loadCandidates(datesOf(cycle).periodEnd)).map((c) => c.e).filter((e) => !inCycle.has(e.id) && (!only || only.includes(e.id)));
  if (!people.length) return 0;
  const [reviewer, goals] = await Promise.all([appraiserFor(), carriedGoals(people.map((e) => e.id), cycle.year)]);
  const shared = templateOf(cycle).shared;
  const r = await prisma.appraisal.createMany({
    data: people.map((e) => ({
      cycleId, employeeId: e.id, reviewerId: reviewer(e.employeeId), jobTitle: e.position, department: e.department?.name ?? null,
      rubric: json(buildRubric(e.jobResponsibilities, shared)), goals: json(goals.get(e.id) ?? []),
    })),
    skipDuplicates: true,
  });
  await prisma.auditLog.create({ data: audit(by, "APPRAISAL_PEOPLE_ADDED", "AppraisalCycle", cycleId, { people: people.map((e) => e.employeeId) }) as Prisma.AuditLogUncheckedCreateInput });
  return r.count;
}

/** A new year, prepared but not sent: weights and shared criteria as last year, everyone in it. */
export async function createCycle(year: number, by: By, today = sgtDayKey()): Promise<string> {
  if (await prisma.appraisalCycle.findUnique({ where: { year }, select: { id: true } })) throw new AppraisalError(`The ${year} appraisal already exists.`);
  const last = await prisma.appraisalCycle.findFirst({ where: { year: { lt: year } }, orderBy: { year: "desc" }, select: { template: true } });
  const cycle = await prisma.appraisalCycle.create({
    data: { year, title: `Annual Appraisal ${year}`, ...dateColumns(defaultDates(year, today)), template: json(last ? templateOf(last) : DEFAULT_TEMPLATE), createdBy: by.name },
  });
  await addPeople(cycle.id, by);
  return cycle.id;
}

/** Dates until it closes; weights, shared criteria and questions only before the forms are sent. */
export async function updateCycle(cycleId: string, input: { dates: CycleDates; template?: AppraisalTemplate }, by: By): Promise<void> {
  const cycle = await prisma.appraisalCycle.findUnique({ where: { id: cycleId }, include: { appraisals: { select: { id: true, rubric: true } } } });
  if (!cycle) throw new AppraisalError("This appraisal year was not found.", 404);
  if (cycle.status === "CLOSED") throw new AppraisalError("This year's appraisal is closed.");
  if (input.template && cycle.status !== "DRAFT") throw new AppraisalError("The weights and criteria cannot change after the forms are sent.");
  const problems = [
    ...dateProblems(input.dates),
    ...(input.template ? [...templateProblems(input.template), ...rubricProblems(buildRubric([], input.template.shared))] : []),
  ];
  if (problems.length) throw new AppraisalError(problems[0]);
  await prisma.$transaction([
    prisma.appraisalCycle.update({ where: { id: cycleId }, data: { ...dateColumns(input.dates), ...(input.template ? { template: json(input.template) } : {}) } }),
    // Everyone's own job criteria stay as edited; the shared ones follow.
    ...(input.template
      ? cycle.appraisals.map((a) => prisma.appraisal.update({
          where: { id: a.id },
          data: { rubric: json([...(a.rubric as unknown as Criterion[]).filter((c) => c.section === "JOB"), ...input.template!.shared]) },
        }))
      : []),
    prisma.auditLog.create({ data: audit(by, "APPRAISAL_CYCLE_EDITED", "AppraisalCycle", cycleId, input) as Prisma.AuditLogUncheckedCreateInput }),
  ]);
}

export interface FormsResult { sent: string[]; failed: string[] }

/**
 * Start the year and send every appraiser their forms. `only` (Appraisal.id) sends just those now: the rest are
 * held (`stageSince` = forms day) and go out with the 08:30 run that day.
 */
export async function launchCycle(cycleId: string, by: By, only?: string[]): Promise<FormsResult> {
  const cycle = await prisma.appraisalCycle.findUnique({ where: { id: cycleId }, include: { _count: { select: { appraisals: true } } } });
  if (!cycle) throw new AppraisalError("This appraisal year was not found.", 404);
  if (!cycle._count.appraisals) throw new AppraisalError("Add at least one person first.");
  const now = new Date();
  const claimed = await prisma.appraisalCycle.updateMany({ where: { id: cycleId, status: "DRAFT" }, data: { status: "OPEN", launchedAt: now } });
  if (!claimed.count) throw new AppraisalError("The forms have already been sent.");
  await prisma.appraisal.updateMany({ where: { cycleId }, data: { stageSince: now } });
  if (only) {
    const held = toDate(formsDay(cycle.year + 1));
    if (held > now) await prisma.appraisal.updateMany({ where: { cycleId, id: { notIn: only } }, data: { stageSince: held } });
  }
  await prisma.auditLog.create({ data: audit(by, "APPRAISAL_LAUNCHED", "AppraisalCycle", cycleId, only ? { only } : undefined) as Prisma.AuditLogUncheckedCreateInput });
  return sendForms();
}

export async function setCycleStatus(cycleId: string, action: "CLOSE" | "REOPEN" | "DELETE", by: By): Promise<void> {
  if (action === "DELETE") {
    const r = await prisma.appraisalCycle.deleteMany({ where: { id: cycleId, status: "DRAFT" } });
    if (!r.count) throw new AppraisalError("Only a year whose forms have not been sent can be deleted.");
  } else {
    const [from, to] = action === "CLOSE" ? ["OPEN", "CLOSED"] : ["CLOSED", "OPEN"];
    const r = await prisma.appraisalCycle.updateMany({ where: { id: cycleId, status: from }, data: { status: to, closedAt: action === "CLOSE" ? new Date() : null } });
    if (!r.count) throw new AppraisalError("This year's appraisal has changed. Refresh the page.");
  }
  await prisma.auditLog.create({ data: audit(by, `APPRAISAL_CYCLE_${action}`, "AppraisalCycle", cycleId) as Prisma.AuditLogUncheckedCreateInput });
}

// ── Emails to do with the whole year ────────────────────────────────────────

export interface Party { id: string; name: string; email: string; userId: string | null; active: boolean; employeeId: string }

/** The people behind a list of Employee.id. */
export async function parties(ids: string[]): Promise<Map<string, Party>> {
  const rows = await prisma.employee.findMany({ where: { id: { in: Array.from(new Set(ids)) } }, select: { id: true, name: true, email: true, userId: true, status: true, employeeId: true } });
  return new Map(rows.map((e) => [e.id, { ...e, active: e.status === "ACTIVE" || e.status === "ON_LEAVE" }]));
}

/** In-app notice, and so a phone push. Never throws. */
export async function notify(p: Party | undefined, n: { title: string; message: string; type: string; link: string }): Promise<void> {
  if (!p?.userId || !p.active) return;
  try {
    await prisma.notification.create({ data: { userId: p.userId, ...n } });
  } catch (err) {
    console.error("[appraisal] notice failed:", err instanceof Error ? err.message : err);
  }
}

export const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** One email per appraiser with every form not sent yet; what fails is tried again by the next 08:30 run. */
export async function sendForms(now: Date = new Date()): Promise<FormsResult> {
  const rows = await prisma.appraisal.findMany({
    where: { formSentAt: null, status: "MANAGER_REVIEW", stageSince: { lte: now }, cycle: { status: "OPEN" } },
    select: { id: true, employeeId: true, reviewerId: true, cycle: { select: { id: true, title: true, scoreDue: true } } },
  });
  const people = await parties(rows.flatMap((r) => [r.employeeId, r.reviewerId]));
  const out: FormsResult = { sent: [], failed: [] };
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!people.get(r.employeeId)?.active) continue;
    const key = `${r.cycle.id}:${r.reviewerId}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const group of Array.from(groups.values())) {
    const appraiser = people.get(group[0].reviewerId);
    const names = group.map((r) => people.get(r.employeeId)!.name);
    const label = `${appraiser?.name ?? "Unknown appraiser"} (${group.length})`;
    try {
      if (!appraiser?.active) throw new Error("the appraiser has no active account");
      await sendFormsEmail(appraiser, { title: group[0].cycle.title, due: dayKey(group[0].cycle.scoreDue)!, forms: group.map((r, i) => ({ id: r.id, name: names[i] })) });
      await prisma.appraisal.updateMany({ where: { id: { in: group.map((r) => r.id) } }, data: { formSentAt: now } });
      await notify(appraiser, { title: "Appraisal forms to score", message: `${group[0].cycle.title}: ${names.join(", ")}`, type: "APPRAISAL_FORM", link: "/appraisals" });
      out.sent.push(label);
    } catch (err) {
      console.error("[appraisal] forms not sent:", reason(err));
      out.failed.push(label);
    }
  }
  return out;
}

/** One reminder per person with everything waiting for them. `force` = "Send reminders" on the page. */
export async function sendReminders(now: Date = new Date(), force?: { cycleId: string }): Promise<FormsResult> {
  const today = sgtDayKey(now);
  const rows = await prisma.appraisal.findMany({
    where: { status: { not: "COMPLETED" }, cycle: { status: "OPEN" }, ...(force ? { cycleId: force.cycleId } : {}) },
    select: { id: true, employeeId: true, reviewerId: true, status: true, stageSince: true, remindedAt: true, formSentAt: true, cycle: { select: { title: true, scoreDue: true, staffDue: true, closeDue: true } } },
  });
  const people = await parties(rows.flatMap((r) => [r.employeeId, r.reviewerId]));
  const out: FormsResult = { sent: [], failed: [] };
  const waiting = new Map<string, { id: string; name: string; status: string; due: string; title: string }[]>();
  for (const r of rows) {
    const person = people.get(r.employeeId);
    if (!person?.active || (r.status === "MANAGER_REVIEW" && !r.formSentAt)) continue;
    const due = stepDue(r.status, { scoreDue: dayKey(r.cycle.scoreDue)!, staffDue: dayKey(r.cycle.staffDue)!, closeDue: dayKey(r.cycle.closeDue)! })!;
    if (!force && !reminderDue({ due, since: sgtDayKey(r.stageSince), remindedOn: r.remindedAt ? sgtDayKey(r.remindedAt) : null }, today)) continue;
    // Their own appraisal apart from the ones they score: the two emails read differently.
    const to = r.status === "STAFF_REVIEW" ? `${r.employeeId}:own` : r.reviewerId;
    waiting.set(to, [...(waiting.get(to) ?? []), { id: r.id, name: person.name, status: r.status, due, title: r.cycle.title }]);
  }
  for (const [key, items] of Array.from(waiting.entries())) {
    const to = people.get(key.split(":")[0]);
    const label = `${to?.name ?? "Unknown"} (${items.length})`;
    try {
      if (!to?.active) throw new Error("no active account");
      await sendReminderEmail(to, items, today);
      await prisma.appraisal.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { remindedAt: now } });
      await notify(to, { title: "Appraisal reminder", message: items.length === 1 ? `${items[0].title}: still waiting for you.` : `${items.length} appraisals are still waiting for you.`, type: "APPRAISAL_REMINDER", link: items.length === 1 ? `/appraisals/${items[0].id}` : "/appraisals" });
      out.sent.push(label);
    } catch (err) {
      console.error("[appraisal] reminder not sent:", reason(err));
      out.failed.push(label);
    }
  }
  return out;
}

/** PDFs that did not go out are tried again for this many days. */
export const PDF_RETRY_DAYS = 14;

/**
 * The 08:30 SGT roll-up (Alfred, 26 Dec 2026: "send the appraisal forms on the 1st week of Jan"). In the first
 * week of January last year's appraisal starts by itself, or the one a director prepared does; then, on any
 * morning of the year, whatever is still owed goes out. Never throws.
 */
export async function appraisalRollup(now: Date = new Date()): Promise<Record<string, unknown>> {
  try {
    const today = sgtDayKey(now);
    const by: By = { name: "HRMS" };
    const out: Record<string, unknown> = {};
    if (formsWindow(today)) {
      const year = Number(today.slice(0, 4)) - 1;
      const cycle = await prisma.appraisalCycle.findUnique({ where: { year }, select: { id: true, status: true } });
      if (!cycle || cycle.status === "DRAFT") {
        const id = cycle?.id ?? (await createCycle(year, by, today));
        out.appraisalStarted = year;
        const forms = await launchCycle(id, by);
        out.appraisalFormsSent = forms.sent;
        out.appraisalFailed = forms.failed;
      }
    }
    if (!out.appraisalStarted) {
      const forms = await sendForms(now);
      if (forms.sent.length) out.appraisalFormsSent = forms.sent;
      if (forms.failed.length) out.appraisalFailed = forms.failed;
    }
    const { emailPdf } = await import("./appraisal-actions");
    const unsent = await prisma.appraisal.findMany({ where: { status: "COMPLETED", pdfEmailedAt: null, completedAt: { gte: toDate(addDays(today, -PDF_RETRY_DAYS)) } }, select: { id: true } });
    const pdfs = await Promise.all(unsent.map((a) => emailPdf(a.id)));
    if (pdfs.length) {
      out.appraisalPdfs = pdfs.filter((p) => p.ok).map((p) => p.name);
      out.appraisalFailed = [...((out.appraisalFailed as string[]) ?? []), ...pdfs.filter((p) => !p.ok).map((p) => `${p.name} (PDF)`)];
    }
    const reminders = await sendReminders(now);
    if (reminders.sent.length) out.appraisalReminded = reminders.sent;
    if (reminders.failed.length) out.appraisalFailed = [...((out.appraisalFailed as string[]) ?? []), ...reminders.failed];
    return out;
  } catch (err) {
    console.error("[appraisal] morning run failed:", reason(err));
    return { appraisalError: `The appraisal run could not finish: ${err instanceof AppraisalError ? err.message : "see the server log"}` };
  }
}
