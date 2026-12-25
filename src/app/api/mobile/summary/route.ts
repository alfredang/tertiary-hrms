import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMobileContext, unauthorized, num } from "@/lib/mobile-api";
import { annualLeaveAmounts, leaveBalancePeriodWhere } from "@/lib/annual-leave-policy";
import { loadLeaveSummary } from "@/lib/approval-summaries";
import { getFinanceKpis, getTrainerKpis } from "@/lib/dashboard-kpis";
import { loadMyEmployment } from "@/lib/my-employment";

export const dynamic = "force-dynamic";

// GET /api/mobile/summary — the home dashboard snapshot.
// Optional ?view=accountant: an admin previewing the accountant Home (app View As, 22 Nov 2026)
// also gets the finance tiles, as the web dashboard does in the accountant view.
export async function GET(req: Request) {
  const ctx = await getMobileContext();
  if (!ctx) return unauthorized();

  const year = new Date().getFullYear();
  const yearStart = new Date(`${year}-01-01`);

  // Admin queue counts.
  let pendingLeaves = 0;
  let pendingClaims = 0;
  if (ctx.isAdmin) {
    [pendingLeaves, pendingClaims] = await Promise.all([
      prisma.leaveRequest.count({ where: { status: "PENDING" } }),
      prisma.expenseClaim.count({ where: { status: "PENDING" } }),
    ]);
  }

  // Personal balances.
  let alAvailable: number | null = null;
  let mcAvailable: number | null = null;
  let otRemaining: number | null = null;
  let expenseYtd = 0;
  let name: string | null = null;

  if (ctx.employeeId) {
    const employeeId = ctx.employeeId;
    const [employee, balances, approvedExpenses] = await Promise.all([
      prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true, startDate: true, monthlyLeaveRate: true } }),
      prisma.leaveBalance.findMany({ where: { employeeId, ...leaveBalancePeriodWhere() }, include: { leaveType: true } }),
      prisma.expenseClaim.aggregate({ where: { employeeId, status: "APPROVED", createdAt: { gte: yearStart } }, _sum: { amount: true } }),
    ]);
    name = employee?.name ?? null;
    expenseYtd = num(approvedExpenses._sum.amount);

    for (const b of balances) {
      const entitlement = num(b.entitlement);
      const carriedOver = num(b.carriedOver);
      const used = num(b.used);
      const pending = num(b.pending);
      if (b.leaveType.code === "AL") {
        alAvailable = Math.round(annualLeaveAmounts({ entitlement, carriedOver, used, pending,
          recordedEarned: num(b.earned), periodStart: b.periodStart, periodEnd: b.periodEnd }, employee && { ...employee, monthlyLeaveRate: employee.monthlyLeaveRate != null ? num(employee.monthlyLeaveRate) : null }).remaining * 100) / 100;
      } else if (b.leaveType.code === "MC") {
        mcAvailable = Math.round((entitlement + carriedOver - used - pending) * 100) / 100;
      } else if (b.leaveType.code === "AL_OT") {
        otRemaining = Math.round((num(b.earned) - used - num(b.autoDeducted) - pending) * 100) / 100;
      }
    }
  }

  // Role tiles, as on the web dashboard (20 Nov 2026). All additive; older app builds ignore them.
  // - leaveSummary: the signed-in person's own leave tiles, the same summary as the decision email.
  // - financeKpis: accountants (not admins), pending claims and this month's bank income / expenses.
  // - trainerKpis: Trainer Admins, trainer counts (all / ACLP / non-ACLP).
  const view = new URL(req.url).searchParams.get("view");
  const isAccountant = ctx.isAdmin ? view === "accountant" : ctx.roles.includes("ACCOUNTANT");
  // - employment: the person's own employment details and job responsibilities (26 Dec 2026), in the staff,
  //   intern and accountant views, as on the web dashboard.
  const ownView = !ctx.isAdmin || view === "staff" || view === "intern" || view === "accountant";
  const [leaveSummary, financeKpis, trainerKpis, employment] = await Promise.all([
    // Admins apply no leave or MC for themselves (Alfred, 22 Nov 2026): no balance tiles in the admin
    // view, only when an admin previews the staff or intern Home with ?view=staff|intern.
    ctx.employeeId && !isAccountant && (!ctx.isAdmin || view === "staff" || view === "intern") ? loadLeaveSummary(ctx.employeeId, year).then((s) => s?.stats ?? null) : Promise.resolve(null),
    isAccountant ? getFinanceKpis().catch(() => null) : Promise.resolve(null),
    ctx.canManageTrainers ? getTrainerKpis().catch(() => null) : Promise.resolve(null),
    ctx.employeeId && ownView ? loadMyEmployment(ctx.employeeId).catch(() => null) : Promise.resolve(null),
  ]);

  return NextResponse.json({
    name,
    leaveSummary,
    financeKpis,
    trainerKpis,
    employment,
    role: ctx.role,
    isAdmin: ctx.isAdmin,
    canManageTrainers: ctx.canManageTrainers,
    alAvailable,
    mcAvailable,
    otRemaining,
    expenseYtd,
    pendingLeaves,
    pendingClaims,
  });
}
