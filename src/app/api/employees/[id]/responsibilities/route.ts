import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";

export const dynamic = "force-dynamic";

// Job responsibilities on a person (Alfred, 17 Dec 2026): the bullet points under
// "Job Responsibilities" on the person page. Only an admin changes them.
//   PUT { items: string[] } replaces the list (blank lines dropped).

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isDevAuthSkipped()) {
    const session = await auth();
    if (session?.user?.role !== "ADMIN") {
      return NextResponse.json({ error: "Only an admin can change job responsibilities." }, { status: 403 });
    }
  }
  const parsed = z
    .object({ items: z.array(z.string().max(300)).max(40) })
    .safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Up to 40 lines of 300 characters each." }, { status: 400 });
  }
  const items = parsed.data.items.map((t) => t.trim()).filter(Boolean);
  const person = await prisma.employee.findUnique({ where: { id }, select: { id: true } });
  if (!person) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  await prisma.employee.update({ where: { id }, data: { jobResponsibilities: items } });
  return NextResponse.json({ items });
}
