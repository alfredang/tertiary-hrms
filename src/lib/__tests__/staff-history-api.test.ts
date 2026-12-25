import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Staff History (Alfred, 25 Dec 2026): role ADMIN only, for reading as well as writing, because it holds pay.
const session = { user: null as { role: string; name: string; id: string } | null };
type Row = { id: string; employeeId: string; date: Date; type: string; title: string; source: string; [k: string]: unknown };
const { rows, audit, salary } = vi.hoisted(() => ({
  rows: [] as Row[],
  audit: [] as { action: string }[],
  salary: { basicSalary: 3500, allowances: 0 },
}));
const hit = (w: { id?: string; employeeId?: string }) => rows.find((r) => r.id === w.id && (!w.employeeId || r.employeeId === w.employeeId));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => (session.user ? { user: session.user } : null)) }));
vi.mock("@/lib/dev-auth", () => ({ isDevAuthSkipped: () => false }));
vi.mock("@/lib/pay-edit-policy", () => ({ canEditPay: (u?: { role: string }) => u?.role === "ADMIN", PAY_EDIT_REFUSAL: "no" }));
vi.mock("@/lib/payroll-month-end", () => ({ refreshBaseSalaryPayslip: vi.fn(async () => ({})) }));
vi.mock("@/lib/prisma", () => {
  const add = (data: Record<string, unknown>) => rows.push({ id: `h${rows.length + 1}`, detail: null, amountFrom: null, amountTo: null, createdAt: new Date(), ...data } as unknown as Row);
  const prisma = {
    employee: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === "e1" ? { id: "e1", status: "ACTIVE", employmentType: "FULL_TIME", startDate: new Date("2026-01-05T00:00:00Z"), endDate: null, probationStatus: null, salaryInfo: { ...salary } } : null),
    },
    salaryInfo: { upsert: vi.fn(async () => ({})) },
    staffHistory: {
      findMany: vi.fn(async ({ where }: { where: { employeeId: string } }) => rows.filter((r) => r.employeeId === where.employeeId)),
      findFirst: vi.fn(async ({ where }: { where: { id: string; employeeId: string } }) => hit(where) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => add(data)),
      createMany: vi.fn(async ({ data }: { data: Record<string, unknown>[] }) => data.forEach(add)),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: object }) => Object.assign(hit(where)!, data)),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => rows.splice(rows.indexOf(hit(where)!), 1)),
    },
    auditLog: { create: vi.fn(async ({ data }: { data: { action: string } }) => audit.push(data)) },
  };
  return { prisma };
});

import { DELETE, GET, PATCH, POST } from "@/app/api/employees/[id]/history/route";
import { PUT as putSalary } from "@/app/api/employees/[id]/salary-info/route";
import { prisma } from "@/lib/prisma";

const ctx = (id = "e1") => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown, query = "") =>
  new NextRequest(`http://localhost/api/employees/e1/history${query}`, { method, body: body ? JSON.stringify(body) : undefined });
const raise = { date: "2026-12-01", type: "PAY", title: "", amountFrom: "3500", amountTo: "3800" };

beforeEach(() => {
  rows.length = 0;
  audit.length = 0;
  session.user = { role: "ADMIN", name: "Alfred Ang", id: "u1" };
});

describe("staff history API", () => {
  it.each(["HR", "MANAGER", "ACCOUNTANT", "STAFF", "INTERN"])("refuses %s on every method", async (role) => {
    session.user = { role, name: "Someone", id: "u2" };
    expect((await GET(req("GET"), ctx())).status).toBe(403);
    expect((await POST(req("POST", raise), ctx())).status).toBe(403);
    expect((await PATCH(req("PATCH", { ...raise, id: "h1" }), ctx())).status).toBe(403);
    expect((await DELETE(req("DELETE", undefined, "?recordId=h1"), ctx())).status).toBe(403);
    expect(rows).toHaveLength(0);
  });

  it("adds a raise and names it from the amounts", async () => {
    const body = await (await POST(req("POST", raise), ctx())).json();
    expect(body.history[0]).toMatchObject({ date: "2026-12-01", title: "Pay raise: +$300 a month", amountFrom: "3500", amountTo: "3800", auto: false, createdBy: "Alfred Ang" });
    expect(body.history[1]).toMatchObject({ id: null, title: "Joined the company" });
  });

  it("corrects and deletes a record, keeping the old one in the audit log", async () => {
    await POST(req("POST", raise), ctx());
    const body = await (await PATCH(req("PATCH", { ...raise, id: "h1", amountTo: "3900" }), ctx())).json();
    expect(body.history[0].title).toBe("Pay raise: +$400 a month");
    expect((await DELETE(req("DELETE", undefined, "?recordId=h1"), ctx("e2"))).status).toBe(404);
    expect((await DELETE(req("DELETE", undefined, "?recordId=h1"), ctx())).status).toBe(200);
    expect(rows).toHaveLength(0);
    expect(audit.map((a) => a.action)).toEqual(["STAFF_HISTORY_EDITED", "STAFF_HISTORY_DELETED"]);
  });

  it("refuses a bad date, a missing title, a bad amount and an unknown person", async () => {
    expect((await POST(req("POST", { ...raise, date: "2026-02-31" }), ctx())).status).toBe(400);
    expect((await POST(req("POST", { date: "2026-12-01", type: "JOB" }), ctx())).status).toBe(400);
    expect((await POST(req("POST", { ...raise, amountTo: "-5" }), ctx())).status).toBe(400);
    expect((await POST(req("POST", raise), ctx("nobody"))).status).toBe(404);
  });
});

describe("a salary change saved in the HRMS", () => {
  const put = (basicSalary: number) => putSalary(req("PUT", { basicSalary }), ctx());

  it("is added to the history by itself", async () => {
    expect((await put(3800)).status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "PAY", title: "Pay raise: +$300 a month", source: "AUTO", createdBy: "Alfred Ang" });
  });

  it("adds nothing when the salary is the same", async () => {
    await put(3500);
    expect(rows).toHaveLength(0);
  });

  it("is still saved when the history cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.staffHistory.createMany).mockRejectedValueOnce(new Error("no table"));
    expect((await put(3800)).status).toBe(200);
  });
});
