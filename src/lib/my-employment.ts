import { prisma } from "@/lib/prisma";
import { EMPLOYMENT_LABEL } from "@/lib/staff-history";
import { formatDate } from "@/lib/utils";

/** A person's own employment details on their dashboard (Alfred, 26 Dec 2026). */
export type MyEmployment = {
  id: string;
  employeeId: string;
  startDate: string | null;
  employmentType: string;
  department: string | null;
  managers: string[];
  position: string | null;
  responsibilities: string[];
};

/**
 * Who a person reports to. The Manager(s) card writes `managerIds`; a new employee is created with
 * only `managerId`, so that one counts when the list is empty.
 */
export function managerIdsOf(e: { managerIds: string[]; managerId: string | null }): string[] {
  if (e.managerIds.length > 0) return e.managerIds;
  return e.managerId ? [e.managerId] : [];
}

export async function loadMyEmployment(id: string): Promise<MyEmployment | null> {
  const e = await prisma.employee.findUnique({
    where: { id },
    select: {
      id: true, employeeId: true, startDate: true, employmentType: true, position: true,
      managerId: true, managerIds: true, jobResponsibilities: true,
      department: { select: { name: true } },
    },
  });
  if (!e) return null;
  const ids = managerIdsOf(e);
  const managers = ids.length
    ? await prisma.employee.findMany({ where: { id: { in: ids } }, select: { name: true }, orderBy: { name: "asc" } })
    : [];
  return {
    id: e.id,
    employeeId: e.employeeId,
    startDate: e.startDate ? formatDate(e.startDate) : null,
    employmentType: EMPLOYMENT_LABEL[e.employmentType] ?? e.employmentType,
    department: e.department?.name ?? null,
    managers: managers.map((m) => m.name.trim()),
    position: e.position,
    responsibilities: e.jobResponsibilities,
  };
}
