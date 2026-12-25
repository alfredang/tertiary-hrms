import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { HISTORY_TYPES, payTitle } from "@/lib/staff-history";
import { loadStaffHistory } from "@/lib/staff-history-store";

export const dynamic = "force-dynamic";

// Staff History of one person (Alfred, 25 Dec 2026). Role ADMIN only, for reading as well as writing:
// it holds pay. This is a record only: it never changes the salary or a payslip.
//   GET    the history, newest first
//   POST   { date, type, title?, detail?, amountFrom?, amountTo? } adds a record
//   PATCH  the same with { id } corrects one
//   DELETE ?recordId= removes one

type Admin = { name: string; userId: string | null };

async function admin(): Promise<Admin | null> {
  if (isDevAuthSkipped()) return { name: "Admin", userId: null };
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return null;
  return { name: session.user.name || session.user.email || "Admin", userId: session.user.id ?? null };
}

const refuse = () => NextResponse.json({ error: "Only an admin can see or change the staff history." }, { status: 403 });
const isRealDay = (s: string) => {
  const d = new Date(`${s}T00:00:00.000Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const amount = z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter the amount as a number, e.g. 3800").nullable().optional();
const fields = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date").refine(isRealDay, "Choose the date"),
    type: z.enum(HISTORY_TYPES),
    title: z.string().trim().max(200).optional(),
    detail: z.string().trim().max(2000).nullable().optional(),
    amountFrom: amount,
    amountTo: amount,
  })
  .refine((v) => v.type !== "PAY" || !v.amountFrom || !!v.amountTo, "Enter the new amount as well.")
  .refine((v) => !!v.title || (v.type === "PAY" && !!v.amountTo), "Write what happened.");

/** The columns to save; a pay record with amounts and no title gets "Pay raise: +$300 a month". */
function toRow(v: z.infer<typeof fields>, intern: boolean) {
  const pay = v.type === "PAY";
  return {
    date: new Date(`${v.date}T00:00:00.000Z`),
    type: v.type,
    title: v.title || payTitle(v.amountFrom, v.amountTo, intern ? "Allowance" : "Pay"),
    detail: v.detail || null,
    amountFrom: pay ? v.amountFrom || null : null,
    amountTo: pay ? v.amountTo || null : null,
  };
}

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Validation failed";
const reply = async (id: string) => NextResponse.json({ history: (await loadStaffHistory(id)) ?? [] });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await admin())) return refuse();
  const history = await loadStaffHistory(id);
  return history ? NextResponse.json({ history }) : NextResponse.json({ error: "Employee not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await admin();
  if (!who) return refuse();
  const parsed = fields.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
  const person = await prisma.employee.findUnique({ where: { id }, select: { employmentType: true } });
  if (!person) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  await prisma.staffHistory.create({
    data: { employeeId: id, ...toRow(parsed.data, person.employmentType === "INTERN"), source: "MANUAL", createdBy: who.name },
  });
  return reply(id);
}

/** What a correction or a deletion replaced, for the audit log. */
async function audit(who: Admin, action: string, id: string, old: object) {
  await prisma.auditLog.create({
    data: { userId: who.userId, action, entity: "Employee", entityId: id, oldValue: JSON.parse(JSON.stringify(old)) },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await admin();
  if (!who) return refuse();
  const body = await req.json().catch(() => ({}));
  const parsed = fields.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
  const old = await prisma.staffHistory.findFirst({ where: { id: String(body.id ?? ""), employeeId: id } });
  if (!old) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  const person = await prisma.employee.findUnique({ where: { id }, select: { employmentType: true } });
  await prisma.staffHistory.update({ where: { id: old.id }, data: toRow(parsed.data, person?.employmentType === "INTERN") });
  await audit(who, "STAFF_HISTORY_EDITED", id, old);
  return reply(id);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await admin();
  if (!who) return refuse();
  const old = await prisma.staffHistory.findFirst({ where: { id: req.nextUrl.searchParams.get("recordId") || "", employeeId: id } });
  if (!old) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  await prisma.staffHistory.delete({ where: { id: old.id } });
  await audit(who, "STAFF_HISTORY_DELETED", id, old);
  return reply(id);
}
