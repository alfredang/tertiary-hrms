import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ctx: null as unknown, load: vi.fn() }));
vi.mock("@/lib/mobile-api", () => ({
  getMobileContext: async () => h.ctx,
  unauthorized: () => new Response(null, { status: 401 }),
  num: (v: unknown) => Number(v ?? 0),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    employee: { findUnique: async () => ({ name: "A", startDate: null, monthlyLeaveRate: null }) },
    leaveBalance: { findMany: async () => [] },
    leaveRequest: { count: async () => 0 },
    expenseClaim: { count: async () => 0, aggregate: async () => ({ _sum: { amount: null } }) },
  },
}));
vi.mock("@/lib/approval-summaries", () => ({ loadLeaveSummary: async () => null }));
vi.mock("@/lib/dashboard-kpis", () => ({ getFinanceKpis: async () => null, getTrainerKpis: async () => null }));
vi.mock("@/lib/my-employment", () => ({ loadMyEmployment: h.load }));

import { GET } from "@/app/api/mobile/summary/route";

const details = { id: "e1", employeeId: "E0014", managers: ["TAN SOIK CHING"], responsibilities: ["Deliver classes"] };
const call = async (q = "") => (await GET(new Request(`http://x/api/mobile/summary${q}`))).json();
const as = (role: string) => ({ role, roles: [role], employeeId: "e1", isAdmin: role === "ADMIN", canManageTrainers: false });

beforeEach(() => { h.load.mockReset(); h.load.mockResolvedValue(details); });

describe("employment on /api/mobile/summary", () => {
  it.each(["STAFF", "INTERN", "ACCOUNTANT"])("sends a %s only their own details", async (role) => {
    h.ctx = as(role);
    expect((await call()).employment).toEqual(details);
    expect(h.load).toHaveBeenCalledWith("e1");
  });

  it("leaves it out of the admin view and shows it in an admin's preview", async () => {
    h.ctx = as("ADMIN");
    expect((await call()).employment).toBeNull();
    expect((await call("?view=staff")).employment).toEqual(details);
  });

  it("still answers when the details cannot be read", async () => {
    h.ctx = as("STAFF");
    h.load.mockRejectedValue(new Error("db"));
    expect((await call()).employment).toBeNull();
  });
});
