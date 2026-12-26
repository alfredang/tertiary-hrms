import { nricFor, isMaskedNric } from "@/lib/nric";
import { disallowedRoles, roleRefusalMessage } from "@/lib/role-policy";
import { callerCanEditPay, callerName } from "@/lib/pay-edit-gate";
import { jobChanges, payChanges } from "@/lib/staff-history";
import { recordStaffHistory } from "@/lib/staff-history-store";
import { PAY_EDIT_REFUSAL } from "@/lib/pay-edit-policy";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { updateEmployeeSchema } from "@/lib/validations/employee";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { getProbationMonths } from "@/lib/probation-store";
import { dayKey, periodEnd } from "@/lib/probation";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // 1. Authentication + authorization
    // Development mode: Skip authentication if SKIP_AUTH is enabled
    // A non-privileged user editing their own record may change personal details only —
    // never their roles, salary or employment terms (privilege escalation otherwise).
    let selfEditOnly = false;
    let callerRole: string | undefined = "ADMIN"; // SKIP_AUTH dev only
    if (!isDevAuthSkipped()) {
      const session = await auth();
      if (!session?.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const isPrivileged = ["ADMIN", "HR", "MANAGER"].includes(session.user.role);
      const isSelf = session.user.employeeId === id;
      if (!isPrivileged && !isSelf) {
        return NextResponse.json(
          { error: "Forbidden - insufficient permissions" },
          { status: 403 }
        );
      }
      selfEditOnly = !isPrivileged;
      callerRole = session.user.role;
    }
    const body = await req.json();

    // 3. Validate request body
    const validation = updateEmployeeSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validation.error.format(),
        },
        { status: 400 }
      );
    }

    const { personalInfo, employmentInfo, salaryInfo, roles } = validation.data;
    // Only an admin sees, and so changes, a full NRIC (Alfred, 17 Dec 2026). A masked value is never saved.
    if (personalInfo && personalInfo.nric !== undefined) {
      if (isMaskedNric(personalInfo.nric)) delete personalInfo.nric;
      else if (callerRole !== "ADMIN") {
        return NextResponse.json({ error: "Only an admin can change the NRIC." }, { status: 403 });
      }
    }
    // Pay-edit guardrail: only the admins change salary (src/lib/pay-edit-policy.ts).
    if (salaryInfo && !(await callerCanEditPay())) {
      return NextResponse.json({ error: PAY_EDIT_REFUSAL }, { status: 403 });
    }
    if (selfEditOnly && (employmentInfo || salaryInfo || roles)) {
      return NextResponse.json(
        { error: "You can only edit your personal details" },
        { status: 403 }
      );
    }

    // 4. Check employee exists
    const employee = await prisma.employee.findUnique({
      where: { id },
      include: { salaryInfo: true, user: true, department: true },
    });

    if (!employee) {
      return NextResponse.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    // The email is how someone signs in, and which roles they may hold: an admin changes it.
    if (selfEditOnly && personalInfo?.email && personalInfo.email.trim().toLowerCase() !== employee.email.trim().toLowerCase()) {
      return NextResponse.json({ error: "Please ask an admin to change your email address." }, { status: 403 });
    }
    if (selfEditOnly && personalInfo) delete personalInfo.email;

    // Elevated roles only for the people named in src/lib/role-policy.ts (Alfred, 22 Nov 2026).
    if (roles) {
      const bad = disallowedRoles(personalInfo?.email ?? employee.user?.email ?? employee.email, roles);
      if (bad.length) return NextResponse.json({ error: roleRefusalMessage(bad) }, { status: 400 });
    }

    // 5. Prevent self-deactivation (locking yourself out)
    if (employmentInfo?.status && employmentInfo.status !== "ACTIVE") {
      let currentUserId: string | undefined;
      if (!isDevAuthSkipped()) {
        const session = await auth();
        currentUserId = session?.user?.id;
      }
      if (currentUserId && employee.userId === currentUserId) {
        return NextResponse.json(
          { error: "You cannot change your own status — ask another admin" },
          { status: 403 }
        );
      }
    }

    // A corrected start date moves a probation still on its default dates with it; own dates stay.
    let probationShift: { probationStart: Date; probationEnd: Date; probationReviewSentAt: null } | null = null;
    const newStart = employmentInfo?.startDate ? String(employmentInfo.startDate).slice(0, 10) : null;
    const oldStart = dayKey(employee.startDate);
    if (newStart && /^\d{4}-\d{2}-\d{2}$/.test(newStart) && newStart !== oldStart && employee.probationStatus === "ON_PROBATION") {
      const months = await getProbationMonths();
      const onDefault = !!oldStart && months > 0 && dayKey(employee.probationStart) === oldStart && dayKey(employee.probationEnd) === periodEnd(oldStart, months);
      if (onDefault) {
        probationShift = {
          probationStart: new Date(`${newStart}T00:00:00.000Z`),
          probationEnd: new Date(`${periodEnd(newStart, months)}T00:00:00.000Z`),
          probationReviewSentAt: null,
        };
      }
    }

    // 5. Update in transaction for data consistency
    const updated = await prisma.$transaction(async (tx) => {
      // Helper: convert empty strings to undefined so Prisma skips them
      const emptyToUndefined = (val: string | undefined | null) =>
        val === "" ? undefined : val;

      // Prepare employee update data
      const employeeData: Prisma.EmployeeUpdateInput = {};
      if (personalInfo) {
        const { fullName, ...restPersonal } = personalInfo;
        Object.assign(employeeData, {
          ...restPersonal,
          // Nullable fields: convert "" to null to avoid unique constraint issues
          phone: emptyToUndefined(restPersonal.phone),
          nric: restPersonal.nric === undefined ? undefined : restPersonal.nric === "" ? null : restPersonal.nric,
          address: emptyToUndefined(restPersonal.address),
          ...(fullName && { name: fullName.toUpperCase() }),
          dateOfBirth: restPersonal.dateOfBirth
            ? new Date(restPersonal.dateOfBirth)
            : undefined,
        });
      }
      if (employmentInfo) {
        Object.assign(employeeData, {
          ...employmentInfo,
          // Don't set departmentId to empty string (FK violation)
          departmentId: emptyToUndefined(employmentInfo.departmentId),
          position: emptyToUndefined(employmentInfo.position),
          startDate: employmentInfo.startDate
            ? new Date(employmentInfo.startDate)
            : undefined,
          endDate: employmentInfo.endDate
            ? new Date(employmentInfo.endDate)
            : null,
        });
      }

      // Update employee table
      const updatedEmployee = await tx.employee.update({
        where: { id },
        data: {
          ...employeeData,
          ...(probationShift ?? {}),
          updatedAt: new Date(),
        },
        include: {
          department: true,
          salaryInfo: true,
          leaveBalances: {
            where: { year: new Date().getFullYear() },
            include: { leaveType: true },
          },
        },
      });

      // Sync User.email and/or User.role if changed
      const userUpdates: Record<string, unknown> = {};
      if (personalInfo?.email && personalInfo.email !== employee.email) {
        userUpdates.email = personalInfo.email;
      }
      if (roles && JSON.stringify(roles.sort()) !== JSON.stringify([...((employee.user?.roles) ?? [])].sort())) {
        userUpdates.roles = roles;
      }
      if (Object.keys(userUpdates).length > 0 && employee.userId) {
        await tx.user.update({
          where: { id: employee.userId },
          data: userUpdates,
        });
      }

      // Update salary info if provided
      if (salaryInfo && employee.salaryInfo) {
        await tx.salaryInfo.update({
          where: { employeeId: id },
          data: {
            ...salaryInfo,
            updatedAt: new Date(),
          },
        });
      } else if (salaryInfo && !employee.salaryInfo) {
        // Create salary info if it doesn't exist
        // Filter out undefined values so Prisma Decimal fields get proper defaults
        const definedSalaryInfo = Object.fromEntries(
          Object.entries(salaryInfo).filter(([, v]) => v !== undefined)
        );
        await tx.salaryInfo.create({
          data: {
            id: `sal_${Date.now()}`,
            employeeId: id,
            basicSalary: 0,
            allowances: 0,
            effectiveDate: new Date(),
            ...definedSalaryInfo,
          },
        });
      }

      return updatedEmployee;
    });

    // Staff History (Alfred, 25 Dec 2026): pay, status and job changes are kept with today's date.
    const history = [
      ...(employmentInfo
        ? jobChanges(
            { status: employee.status, position: employee.position, employmentType: employee.employmentType, department: employee.department?.name },
            { status: updated.status, position: updated.position, employmentType: updated.employmentType, department: updated.department?.name },
          )
        : []),
      ...(salaryInfo ? payChanges(employee.salaryInfo, salaryInfo, updated.employmentType === "INTERN") : []),
    ];
    if (history.length > 0) await recordStaffHistory(id, history, await callerName());

    // 6. Return updated employee
    return NextResponse.json({ ...updated, nric: nricFor(callerRole, updated.nric) });
  } catch (error) {
    console.error("Error updating employee:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    let currentUserId: string | undefined;

    if (!isDevAuthSkipped()) {
      const session = await auth();
      if (!session?.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (!["ADMIN", "HR"].includes(session.user.role)) {
        return NextResponse.json(
          { error: "Forbidden - only ADMIN and HR can delete employees" },
          { status: 403 }
        );
      }
      currentUserId = session.user.id;
    }

    const { id } = await params;

    const employee = await prisma.employee.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!employee) {
      return NextResponse.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    if (currentUserId && employee.userId === currentUserId) {
      return NextResponse.json(
        { error: "You cannot delete your own account" },
        { status: 403 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Remove rows that reference this employee but don't cascade
      await tx.leaveRequest.deleteMany({
        where: { OR: [{ employeeId: id }, { approverId: id }] },
      });
      await tx.expenseClaim.deleteMany({
        where: { OR: [{ employeeId: id }, { approverId: id }] },
      });
      await tx.payslip.deleteMany({ where: { employeeId: id } });
      await tx.staffHistory.deleteMany({ where: { employeeId: id } });
      await tx.employee.updateMany({
        where: { managerId: id },
        data: { managerId: null },
      });

      await tx.user.delete({ where: { id: employee.userId } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting employee:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
