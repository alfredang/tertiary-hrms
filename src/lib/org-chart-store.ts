import { prisma } from "@/lib/prisma";
import { buildOrgChart, orgEmployeeIds } from "@/lib/org-chart";

/** The organisation chart with each person read from the Employee table (see src/lib/org-chart.ts). */
export async function loadOrgChart() {
  const rows = await prisma.employee.findMany({
    where: { employeeId: { in: orgEmployeeIds() } },
    select: {
      id: true,
      employeeId: true,
      position: true,
      avatarUrl: true,
      status: true,
      employmentType: true,
      user: { select: { roles: true } },
    },
  });
  return buildOrgChart(rows.map((r) => ({ ...r, roles: r.user?.roles ?? [] })));
}

export type OrgChart = Awaited<ReturnType<typeof loadOrgChart>>;
