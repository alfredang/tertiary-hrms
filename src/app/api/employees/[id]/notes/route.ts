import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";

export const dynamic = "force-dynamic";

// Admin notes on a person (Alfred, 16 Dec 2026): things the admins must remember for that person,
// such as a pay deduction to make at month end. Role ADMIN only, for reading as well as writing:
// the person, HR and managers never see them, and no app endpoint returns them.
//   GET    the notes, newest first
//   POST   { text } adds one
//   PATCH  { id, done } marks one done / not done
//   DELETE ?noteId= removes one

async function admin(): Promise<{ name: string } | null> {
  if (isDevAuthSkipped()) return { name: "Admin" };
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return null;
  return { name: session.user.name || session.user.email || "Admin" };
}

const refuse = () => NextResponse.json({ error: "Only an admin can see or change these notes." }, { status: 403 });

async function list(employeeId: string) {
  const notes = await prisma.employeeNote.findMany({ where: { employeeId }, orderBy: { createdAt: "desc" } });
  return notes.map((n) => ({
    id: n.id, text: n.text, createdBy: n.createdBy, createdAt: n.createdAt.toISOString(),
    doneAt: n.doneAt ? n.doneAt.toISOString() : null, doneBy: n.doneBy,
  }));
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await admin())) return refuse();
  return NextResponse.json({ notes: await list(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await admin();
  if (!who) return refuse();
  const parsed = z.object({ text: z.string().trim().min(1).max(2000) }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Write the note first (up to 2,000 characters)." }, { status: 400 });
  const person = await prisma.employee.findUnique({ where: { id }, select: { id: true } });
  if (!person) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  await prisma.employeeNote.create({ data: { employeeId: id, text: parsed.data.text, createdBy: who.name } });
  return NextResponse.json({ notes: await list(id) });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await admin();
  if (!who) return refuse();
  const parsed = z.object({ id: z.string().min(1), done: z.boolean() }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const r = await prisma.employeeNote.updateMany({
    where: { id: parsed.data.id, employeeId: id },
    data: parsed.data.done ? { doneAt: new Date(), doneBy: who.name } : { doneAt: null, doneBy: null },
  });
  if (r.count === 0) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ notes: await list(id) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await admin())) return refuse();
  const noteId = req.nextUrl.searchParams.get("noteId") || "";
  const r = await prisma.employeeNote.deleteMany({ where: { id: noteId, employeeId: id } });
  if (r.count === 0) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ notes: await list(id) });
}
