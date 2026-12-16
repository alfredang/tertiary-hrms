import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Admin notes on a person (Alfred, 16 Dec 2026): role ADMIN only, for reading as well as writing.
const session = { user: { role: "ADMIN", name: "Alfred Ang", email: "a@x" } as { role: string; name: string; email: string } | null };
const notes: { id: string; employeeId: string; text: string; createdBy: string; createdAt: Date; doneAt: Date | null; doneBy: string | null }[] = [];

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => (session.user ? { user: session.user } : null)) }));
vi.mock("@/lib/dev-auth", () => ({ isDevAuthSkipped: () => false }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    employee: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (where.id === "e1" ? { id: "e1" } : null)) },
    employeeNote: {
      findMany: vi.fn(async ({ where }: { where: { employeeId: string } }) => notes.filter((n) => n.employeeId === where.employeeId)),
      create: vi.fn(async ({ data }: { data: { employeeId: string; text: string; createdBy: string } }) => {
        notes.push({ id: `n${notes.length + 1}`, createdAt: new Date(), doneAt: null, doneBy: null, ...data });
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; employeeId: string }; data: { doneAt: Date | null; doneBy: string | null } }) => {
        const hit = notes.filter((n) => n.id === where.id && n.employeeId === where.employeeId);
        hit.forEach((n) => Object.assign(n, data));
        return { count: hit.length };
      }),
      deleteMany: vi.fn(async ({ where }: { where: { id: string; employeeId: string } }) => {
        const before = notes.length;
        for (let i = notes.length - 1; i >= 0; i--) if (notes[i].id === where.id && notes[i].employeeId === where.employeeId) notes.splice(i, 1);
        return { count: before - notes.length };
      }),
    },
  },
}));

import { DELETE, GET, PATCH, POST } from "@/app/api/employees/[id]/notes/route";

const ctx = (id = "e1") => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown, query = "") =>
  new NextRequest(`http://localhost/api/employees/e1/notes${query}`, { method, body: body ? JSON.stringify(body) : undefined });

beforeEach(() => {
  notes.length = 0;
  session.user = { role: "ADMIN", name: "Alfred Ang", email: "a@x" };
});

describe("admin notes on a person", () => {
  it.each(["HR", "MANAGER", "ACCOUNTANT", "STAFF", "INTERN"])("refuses %s on every method", async (role) => {
    session.user = { role, name: "Someone", email: "s@x" };
    expect((await GET(req("GET"), ctx())).status).toBe(403);
    expect((await POST(req("POST", { text: "x" }), ctx())).status).toBe(403);
    expect((await PATCH(req("PATCH", { id: "n1", done: true }), ctx())).status).toBe(403);
    expect((await DELETE(req("DELETE", undefined, "?noteId=n1"), ctx())).status).toBe(403);
    expect(notes).toHaveLength(0);
  });

  it("refuses a signed-out caller", async () => {
    session.user = null;
    expect((await GET(req("GET"), ctx())).status).toBe(403);
  });

  it("lets an admin add, mark done and delete a note", async () => {
    const added = await (await POST(req("POST", { text: "  Deduct 2 days in December  " }), ctx())).json();
    expect(added.notes).toHaveLength(1);
    expect(added.notes[0]).toMatchObject({ text: "Deduct 2 days in December", createdBy: "Alfred Ang", doneAt: null });

    const done = await (await PATCH(req("PATCH", { id: "n1", done: true }), ctx())).json();
    expect(done.notes[0].doneBy).toBe("Alfred Ang");
    expect(done.notes[0].doneAt).not.toBeNull();

    expect((await DELETE(req("DELETE", undefined, "?noteId=n1"), ctx())).status).toBe(200);
    expect(notes).toHaveLength(0);
  });

  it("refuses an empty note, an unknown person and a note of another person", async () => {
    expect((await POST(req("POST", { text: "   " }), ctx())).status).toBe(400);
    expect((await POST(req("POST", { text: "x" }), ctx("nobody"))).status).toBe(404);
    await POST(req("POST", { text: "x" }), ctx());
    expect((await PATCH(req("PATCH", { id: "n1", done: true }), ctx("e2"))).status).toBe(404);
    expect((await DELETE(req("DELETE", undefined, "?noteId=n1"), ctx("e2"))).status).toBe(404);
  });
});
