import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { ccpJson, decideProbation, getProbationMonths, PROBATION_SELECT, probationJson, probationPerson } from "@/lib/probation-store";
import { periodEnd, prettyDay, probationApplies } from "@/lib/probation";
import { recordStaffHistory } from "@/lib/staff-history-store";

export const dynamic = "force-dynamic";

// Probation and CCP for one person (Alfred, 16 Dec 2026): the web person page and both apps.
//   GET   the person themselves or an admin
//   PATCH admins only: the probation dates, put someone back on probation, the CCP tick and dates
//   POST  admins only (the directors): { action: "pass" | "fail" }; fail terminates the account

type Caller = { isAdmin: boolean; employeeId?: string; userId?: string; name: string };

async function caller(): Promise<Caller | null> {
  if (isDevAuthSkipped()) return { isAdmin: true, name: "Admin" };
  const session = await auth();
  if (!session?.user) return null;
  return {
    isAdmin: session.user.role === "ADMIN",
    employeeId: session.user.employeeId,
    userId: session.user.id,
    name: session.user.name || session.user.email || "Admin",
  };
}

async function payload(id: string) {
  const e = await prisma.employee.findUnique({ where: { id }, select: PROBATION_SELECT });
  if (!e) return null;
  return { employeeId: e.id, name: e.name, status: e.status, startDate: e.startDate ? e.startDate.toISOString() : null, probation: probationJson(e), ccp: ccpJson(e) };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await caller();
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!who.isAdmin && who.employeeId !== id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await payload(id);
  return body ? NextResponse.json(body) : NextResponse.json({ error: "Employee not found" }, { status: 404 });
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const patchSchema = z.object({
  probationStart: day.optional(),
  probationEnd: day.optional(),
  /** Put a person who passed (or has no probation on file) back on probation with the dates given. */
  reopen: z.boolean().optional(),
  ccp: z.boolean().optional(),
  /** null clears an own date, so the period is one year from the start date again. */
  ccpStart: day.nullable().optional(),
  ccpEnd: day.nullable().optional(),
});

const toDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
const keyOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await caller();
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!who.isAdmin) return NextResponse.json({ error: "Only an admin can change probation or CCP." }, { status: 403 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed", details: parsed.error.format() }, { status: 400 });
  const input = parsed.data;

  const e = await prisma.employee.findUnique({ where: { id }, select: PROBATION_SELECT });
  if (!e) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  const data: Record<string, unknown> = {};
  const touchesProbation = input.probationStart !== undefined || input.probationEnd !== undefined || input.reopen;
  if (touchesProbation) {
    if (!probationApplies(probationPerson(e))) {
      return NextResponse.json({ error: "Probation applies to staff only, not to interns or the directors." }, { status: 400 });
    }
    if (e.probationStatus === "FAILED") {
      return NextResponse.json({ error: "This probation was failed and the account terminated. It cannot be edited." }, { status: 400 });
    }
    const start = input.probationStart ?? keyOf(e.probationStart) ?? keyOf(e.startDate);
    // Put back on probation from the Status field with no dates on file: the default period from the start date.
    const end = input.probationEnd ?? keyOf(e.probationEnd) ?? (input.reopen && start ? periodEnd(start, await getProbationMonths()) : null);
    if (!start || !end) return NextResponse.json({ error: "Give both a probation start date and an end date." }, { status: 400 });
    if (end < start) return NextResponse.json({ error: "The probation end date must be on or after the start date." }, { status: 400 });
    data.probationStart = toDate(start);
    data.probationEnd = toDate(end);
    if (input.reopen && e.probationStatus !== "ON_PROBATION") {
      data.probationStatus = "ON_PROBATION";
      data.probationDecidedAt = null;
      data.probationDecidedBy = null;
    }
    // New dates: the Pass / Fail email goes out again when this period has ended.
    if (end !== keyOf(e.probationEnd) || input.reopen) data.probationReviewSentAt = null;
  }

  if (input.ccp !== undefined || input.ccpStart !== undefined || input.ccpEnd !== undefined) {
    if (input.ccp !== undefined) data.ccp = input.ccp;
    if (input.ccpStart !== undefined) data.ccpStart = input.ccpStart ? toDate(input.ccpStart) : null;
    if (input.ccpEnd !== undefined) data.ccpEnd = input.ccpEnd ? toDate(input.ccpEnd) : null;
    const s = input.ccpStart === undefined ? keyOf(e.ccpStart) : input.ccpStart;
    const en = input.ccpEnd === undefined ? keyOf(e.ccpEnd) : input.ccpEnd;
    if (s && en && en < s) return NextResponse.json({ error: "The CCP end date must be on or after the start date." }, { status: 400 });
  }

  if (Object.keys(data).length === 0) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });

  await prisma.$transaction([
    prisma.employee.update({ where: { id }, data }),
    prisma.auditLog.create({
      data: {
        userId: who.userId ?? null,
        action: "PROBATION_CCP_EDITED",
        entity: "Employee",
        entityId: id,
        oldValue: {
          probationStart: keyOf(e.probationStart), probationEnd: keyOf(e.probationEnd), probationStatus: e.probationStatus,
          ccp: e.ccp, ccpStart: keyOf(e.ccpStart), ccpEnd: keyOf(e.ccpEnd),
        },
        newValue: JSON.parse(JSON.stringify(input)),
      },
    }),
  ]);
  if (data.probationStatus === "ON_PROBATION") {
    const until = prettyDay(keyOf(data.probationEnd as Date));
    await recordStaffHistory(id, [{ type: "PROBATION", title: "Put on probation", detail: `Until ${until}` }], who.name);
  }
  return NextResponse.json(await payload(id));
}

const decideSchema = z.object({ action: z.enum(["pass", "fail"]) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await caller();
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!who.isAdmin) return NextResponse.json({ error: "Only a director can pass or fail a probation." }, { status: 403 });
  if (who.employeeId === id) return NextResponse.json({ error: "You cannot decide your own probation." }, { status: 403 });

  const parsed = decideSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Send action: pass or fail." }, { status: 400 });

  const result = await decideProbation(id, parsed.data.action === "pass" ? "PASS" : "FAIL", { name: who.name, userId: who.userId });
  if (!result.ok) {
    const message =
      result.reason === "NOT_FOUND" ? "Employee not found"
      : result.reason === "EXEMPT" ? "Probation does not apply to this person."
      : "This person is not on probation, so there is nothing to decide.";
    return NextResponse.json({ error: message, code: result.reason }, { status: result.reason === "NOT_FOUND" ? 404 : 400 });
  }
  return NextResponse.json(await payload(id));
}
