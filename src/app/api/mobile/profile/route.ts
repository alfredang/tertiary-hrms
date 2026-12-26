import { signUploadUrl } from "@/lib/upload-files";
import { nricFor } from "@/lib/nric";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMobileContext, unauthorized, iso, num } from "@/lib/mobile-api";
import { OFFICE_HOURS_LABEL, splitWorkWeek } from "@/lib/attendance-policy";
import { ccpJson, probationJson } from "@/lib/probation-store";
import { loadMyEmployment } from "@/lib/my-employment";

export const dynamic = "force-dynamic";

// GET /api/mobile/profile — the signed-in employee's own profile.
export async function GET() {
  const ctx = await getMobileContext();
  if (!ctx) return unauthorized();
  if (!ctx.employeeId) return NextResponse.json({ employee: null });

  const employee = await prisma.employee.findUnique({
    where: { id: ctx.employeeId },
    include: { department: { select: { name: true } }, user: { select: { email: true, roles: true } } },
  });
  if (!employee) return NextResponse.json({ employee: null });
  const employment = await loadMyEmployment(employee.id).catch(() => null);

  return NextResponse.json({
    employee: {
      id: employee.id,
      employeeId: employee.employeeId,
      name: employee.name,
      email: employee.email,
      phone: employee.phone,
      position: employee.position,
      department: employee.department?.name ?? null,
      employmentType: employee.employmentType,
      nationality: employee.nationality,
      // Only an admin sees a full NRIC, their own included (Alfred, 17 Dec 2026).
      nric: nricFor(ctx.role, employee.nric),
      gender: employee.gender,
      educationLevel: employee.educationLevel,
      dateOfBirth: iso(employee.dateOfBirth),
      address: employee.address,
      startDate: iso(employee.startDate),
      endDate: iso(employee.endDate),
      status: employee.status,
      avatarUrl: signUploadUrl(employee.avatarUrl),
      monthlyLeaveRate: employee.monthlyLeaveRate != null ? num(employee.monthlyLeaveRate) : null,
      roles: employee.user?.roles ?? [],
      role: ctx.role,
      // Work Schedule card (same as web My Profile, 20 Nov 2026): ISO weekdays 1=Mon..7=Sun.
      workdays: employee.workdays?.length ? employee.workdays : [1, 2, 3, 4, 5],
      workingDays: splitWorkWeek(employee.workdays).working,
      offDays: splitWorkWeek(employee.workdays).off,
      officeHours: OFFICE_HOURS_LABEL,
      // Probation and CCP (16 Dec 2026): same objects as GET /api/employees/{id}/probation.
      probation: probationJson(employee),
      ccp: ccpJson(employee),
      // Manager(s) and job responsibilities (26 Dec 2026), as on the web dashboard.
      managers: employment?.managers ?? [],
      jobResponsibilities: employee.jobResponsibilities,
    },
  });
}
