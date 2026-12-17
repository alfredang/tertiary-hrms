import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { PasswordChangeCard } from "@/components/profile/password-change-card";
import { WorkScheduleCard } from "@/components/profile/work-schedule-card";
import { ThemeCard } from "@/components/profile/theme-card";
import { EmployeeDetailEditable } from "@/components/employees/employee-detail-editable";
import { ProbationCcpCard } from "@/components/employees/probation-ccp-card";
import { ccpJson, getProbationMonths, probationJson, probationPerson } from "@/lib/probation-store";
import { statusChoice, statusChoices } from "@/lib/probation";
import { nricFor } from "@/lib/nric";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await auth();

  const email = isDevAuthSkipped()
    ? "admin@tertiaryinfotech.com"
    : session?.user?.email;
  if (!email) return null;

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      employee: {
        include: { department: true, salaryInfo: true },
      },
    },
  });

  if (!user || !user.employee) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">My Profile</h1>
        <p className="text-sm sm:text-base text-gray-400">
          Your employee profile has not been set up yet. Please contact HR.
        </p>
      </div>
    );
  }

  const departments = await prisma.department.findMany({ orderBy: { name: "asc" } });
  const employeeWithUser = { ...user.employee, user: { roles: user.roles } };
  // Staff see their own probation period and CCP (read only; the admins edit it on the staff page).
  const probation = probationJson(employeeWithUser);
  const statusPerson = probationPerson(employeeWithUser);
  const currentStatus = statusChoice(user.employee.status, statusPerson);
  // Only an admin sees a full NRIC, their own included (Alfred, 17 Dec 2026).
  const viewerRole = isDevAuthSkipped() ? "ADMIN" : session?.user?.role;
  const ccp = ccpJson(user.employee);
  const showProbation = (probation.applies && probation.phase !== "NONE") || ccp.ccp;
  const probationMonths = showProbation ? await getProbationMonths() : 0;

  return (
    <div className="space-y-6">
      <EmployeeDetailEditable
        employee={{ ...employeeWithUser, nric: nricFor(viewerRole, employeeWithUser.nric) }}
        departments={departments}
        canEdit={true}
        status={{ current: currentStatus, choices: statusChoices(currentStatus, statusPerson) }}
        afterHeader={
          <WorkScheduleCard
            position={user.employee.position}
            department={user.employee.department?.name ?? null}
            workdays={user.employee.workdays}
          />
        }
      />

      {showProbation && (
        <ProbationCcpCard
          employeeId={user.employee.id}
          employeeName={user.employee.name}
          probation={probation}
          ccp={ccp}
          defaultMonths={probationMonths}
          canEdit={false}
        />
      )}

      <ThemeCard />
      <PasswordChangeCard />
    </div>
  );
}
