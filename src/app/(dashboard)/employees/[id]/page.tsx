import { hasAdminAccess } from "@/lib/utils";
import { SESSION_ENDED_URL } from "@/lib/session-ended";
import { leaveDisplayName } from "@/lib/calendar-details";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLeaveProfile, getNplStatus } from "@/lib/leave-allowance";
import { leaveBalancePeriodWhere } from "@/lib/annual-leave-policy";
import { buildLeaveBalanceView } from "@/lib/leave-balance-view";
import { LeaveBalanceCard } from "@/components/employees/leave-balance-card";
import { format } from "date-fns";
import { Calendar, DollarSign, FileText, Briefcase, Users } from "lucide-react";
import { EmployeeDetailEditable } from "@/components/employees/employee-detail-editable";
import { InternCompensationCard } from "@/components/employees/intern-compensation-card";
import { StaffCompensationCard } from "@/components/employees/staff-compensation-card";
import { ManagersCard } from "@/components/employees/managers-card";
import { AdminOtLogPanel } from "@/components/employees/admin-ot-log-panel";
import { LoginDetailsCard } from "@/components/employees/login-details-card";
import { loginMethods } from "@/lib/login-policy";
import { isSignInBlocked } from "@/lib/account-status";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { LatestPayslipCard } from "@/components/employees/latest-payslip-card";
import { PayMonthCard } from "@/components/employees/pay-month-card";
import { latestPaySummaries } from "@/lib/pay-summary";
import { ProbationCcpCard } from "@/components/employees/probation-ccp-card";
import { AdminNotesCard } from "@/components/employees/admin-notes-card";
import { StaffHistoryCard } from "@/components/employees/staff-history-card";
import { AppraisalsCard } from "@/components/employees/appraisals-card";
import { appraisalsOf } from "@/lib/appraisal-overview";
import { loadStaffHistory } from "@/lib/staff-history-store";
import { JobResponsibilitiesCard } from "@/components/employees/job-responsibilities-card";
import { ccpJson, getProbationMonths, probationJson, probationPerson } from "@/lib/probation-store";
import { statusChoice, statusChoices } from "@/lib/probation";
import { nricFor } from "@/lib/nric";

export const dynamic = 'force-dynamic';

async function getEmployee(id: string) {
  const currentYear = new Date().getFullYear();
  const lastYear = currentYear - 1;

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      user: { select: { roles: true, email: true } },
      department: true,
      salaryInfo: true,
      leaveBalances: {
        where: {
          OR: [
            { year: currentYear },
            { year: lastYear },
          ],
        },
        include: { leaveType: true },
        orderBy: { year: "desc" },
      },
      leaveRequests: {
        include: {
          leaveType: true,
          approver: {
            select: {
              name: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  return employee;
}

async function getDepartments() {
  const departments = await prisma.department.findMany({
    orderBy: { name: "asc" },
  });
  return departments;
}

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();

  // Development mode: Skip authentication if SKIP_AUTH is enabled
  if (!isDevAuthSkipped()) {
    if (!session?.user) {
      redirect(SESSION_ENDED_URL);
    }

    // Everyone sees their own profile; only ADMIN / HR / MANAGER open someone else's.
    if (!hasAdminAccess(session.user.role) && session.user.employeeId !== id) {
      redirect("/employees");
    }
  }

  const [employee, departments] = await Promise.all([
    getEmployee(id),
    getDepartments(),
  ]);

  if (!employee) {
    notFound();
  }

  // Manager candidates: all active non-intern employees except this one
  const candidateManagers = await prisma.employee.findMany({
    where: {
      id: { not: id },
      status: "ACTIVE",
      employmentType: { not: "INTERN" },
    },
    select: { id: true, name: true, email: true, position: true },
    orderBy: { name: "asc" },
  });

  const currentManagers = employee.managerIds?.length
    ? await prisma.employee.findMany({
        where: { id: { in: employee.managerIds } },
        select: { id: true, name: true, email: true, position: true },
        orderBy: { name: "asc" },
      })
    : [];

  // Determine role
  const role = isDevAuthSkipped() ? "ADMIN" : (session?.user?.role || "STAFF");
  const isAdmin = role === "ADMIN";
  // Status: Confirmed / Probation / Terminated / Resigned (Interns: Active), from the probation record.
  const statusPerson = probationPerson(employee);
  const currentStatus = statusChoice(employee.status, statusPerson);
  const personStatus = { current: currentStatus, choices: statusChoices(currentStatus, statusPerson) };

  // Admins can edit any record regardless of which view they're in
  const canEdit = isAdmin;
  const latestPay = isAdmin ? (await latestPaySummaries([employee.id]))[employee.id] : undefined;
  // Admin notes (a deduction to make at month end, ...): admins only, never sent to anyone else.
  const adminNotes = isAdmin
    ? (await prisma.employeeNote.findMany({ where: { employeeId: employee.id }, orderBy: { createdAt: "desc" } })).map((n) => ({
        id: n.id, text: n.text, createdBy: n.createdBy, createdAt: n.createdAt.toISOString(),
        doneAt: n.doneAt ? n.doneAt.toISOString() : null, doneBy: n.doneBy,
      }))
    : [];

  // Staff History (Alfred, 25 Dec 2026): admins only, it holds pay.
  const staffHistory = isAdmin ? ((await loadStaffHistory(employee.id)) ?? []) : [];

  // Annual appraisals (Alfred, 26 Dec 2026): staff only, admins only.
  const appraisals = isAdmin && employee.employmentType !== "INTERN" ? await appraisalsOf(employee.id) : null;

  // This year's leave: calendar-year rows plus an internship pool covering today.
  const leaveProfile = await getLeaveProfile(employee.id);
  const [currentLeaveRows, nplNow] = await Promise.all([
    prisma.leaveBalance.findMany({ where: { employeeId: employee.id, ...leaveBalancePeriodWhere() }, include: { leaveType: true } }),
    getNplStatus(employee.id, leaveProfile).catch(() => null),
  ]);
  const leaveView = buildLeaveBalanceView(currentLeaveRows, leaveProfile, nplNow);
  // Probation and CCP: staff only (interns have neither).
  const isStaffRecord = employee.employmentType !== "INTERN";
  const probationMonths = isStaffRecord ? await getProbationMonths() : 0;
  const leaveEditRows = currentLeaveRows.map((b) => ({
    id: b.id, name: b.leaveType.name, code: b.leaveType.code,
    entitlement: Number(b.entitlement), carriedOver: Number(b.carriedOver), used: Number(b.used),
  }));

  return (
    <div className="space-y-6">
      <EmployeeDetailEditable
        employee={{ ...employee, nric: nricFor(role, employee.nric) }}
        departments={departments}
        canEdit={canEdit}
        status={personStatus}
      />

      {/* Login Details (Alfred, 17 Dec 2026): how this person signs in, and Reset Password. Admin only. */}
      {isAdmin && (
        <LoginDetailsCard
          employeeId={employee.id}
          employeeName={employee.name}
          email={employee.user?.email ?? employee.email}
          methods={loginMethods(employee.user?.email ?? employee.email, employee.employmentType)}
          signInBlocked={isSignInBlocked(employee.status)}
        />
      )}

      {/* What the admins must remember for this person (Alfred, 16 Dec 2026). Admin only. */}
      {isAdmin && <AdminNotesCard employeeId={employee.id} initial={adminNotes} />}

      {/* Pay raises, job, status and probation changes over time (Alfred, 25 Dec 2026). Admin only. */}
      {isAdmin && <StaffHistoryCard employeeId={employee.id} intern={employee.employmentType === "INTERN"} initial={staffHistory} />}

      {/* The person's job functions as bullet points; an admin edits them (Alfred, 17 Dec 2026). */}
      <JobResponsibilitiesCard
        employeeId={employee.id}
        title={employee.position}
        initial={employee.jobResponsibilities ?? []}
        canEdit={isAdmin}
      />

      {appraisals && <AppraisalsCard rows={appraisals} />}

      {/* Probation period and status, Pass / Fail for the directors, and the CCP tick (Alfred, 16 Dec 2026). */}
      {isStaffRecord && (
        <ProbationCcpCard
          employeeId={employee.id}
          employeeName={employee.name}
          probation={probationJson(employee)}
          ccp={ccpJson(employee)}
          defaultMonths={probationMonths}
          canEdit={isAdmin}
        />
      )}

      {/* The month's Annual Leave, No Pay Leave, MC (No Pay MC for interns, Paid MC for staff) and Payback,
          with a month filter, for working out the pay (Alfred, 26 Nov 2026). Admin only. */}
      {isAdmin && <PayMonthCard employeeId={employee.id} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* Compensation — Intern variant: allowance-only, no CPF */}
        {employee.employmentType === "INTERN" && (
          <InternCompensationCard
            employeeId={employee.id}
            initialAllowance={Number(employee.salaryInfo?.allowances ?? 0)}
            canEdit={canEdit}
          />
        )}

        {/* Compensation — staff (always rendered; editable basic salary; auto-regenerates current-month payslip) */}
        {employee.employmentType !== "INTERN" && (
          <StaffCompensationCard
            employeeId={employee.id}
            initial={{
              basicSalary: Number(employee.salaryInfo?.basicSalary ?? 0),
              allowances: Number(employee.salaryInfo?.allowances ?? 0),
              cpfApplicable: employee.salaryInfo?.cpfApplicable ?? true,
              cpfEmployeeRate: Number(employee.salaryInfo?.cpfEmployeeRate ?? 20),
              cpfEmployerRate: Number(employee.salaryInfo?.cpfEmployerRate ?? 17),
              payNow: employee.salaryInfo?.payNow ?? null,
            }}
            canEdit={canEdit}
            hasSalaryInfo={!!employee.salaryInfo}
          />
        )}

        {/* Latest payslip: gross, CPF breakdown (interns: none), unpaid leave, take-home. Admin only. */}
        {isAdmin && <LatestPayslipCard summary={latestPay} intern={employee.employmentType === "INTERN"} />}

        {/* Managers — admin can add / remove via the card */}
        <ManagersCard
          employeeId={employee.id}
          initialManagers={currentManagers}
          candidates={candidateManagers}
          canEdit={canEdit}
        />
      </div>

      {/* Leave Information */}
      {employee.leaveBalances && employee.leaveBalances.length > 0 && (
        <div className="space-y-6">
          {/* This year's balances, from the shared calculator, each saying how it is worked out
              (Alfred, 26 Nov 2026: the old card was confusing). */}
          <LeaveBalanceCard
            employeeId={employee.id}
            year={new Date().getFullYear()}
            view={leaveView}
            editRows={leaveEditRows}
          />

          {/* Last Year Leave Balance */}
          {employee.leaveBalances.some((b) => b.year === new Date().getFullYear() - 1) && (
            <Card className="bg-gray-950 border-gray-800">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Calendar className="h-5 w-5" />
                  Leave Balance - {new Date().getFullYear() - 1} (Last Year)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {employee.leaveBalances
                    .filter((balance) => balance.year === new Date().getFullYear() - 1)
                    .map((balance) => {
                      const totalBalance = Number(balance.entitlement) + Number(balance.carriedOver) - Number(balance.used) - Number(balance.pending);
                      return (
                        <div key={balance.id} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="font-medium text-white">{balance.leaveType.name}</p>
                            <Badge variant="outline" className="text-gray-400 border-gray-700">
                              {balance.leaveType.code}
                            </Badge>
                          </div>
                          <div className="space-y-1 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-400">Entitlement:</span>
                              <span className="text-white font-medium">{Number(balance.entitlement)} days</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Used:</span>
                              <span className="text-orange-400 font-medium">{Number(balance.used)} days</span>
                            </div>
                            <div className="pt-2 border-t border-gray-800">
                              <div className="flex justify-between">
                                <span className="text-gray-300 font-medium">Final Balance:</span>
                                <span className={`font-bold ${totalBalance > 0 ? 'text-green-400' : 'text-gray-400'}`}>
                                  {totalBalance} days
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Leave History */}
          {employee.leaveRequests && employee.leaveRequests.length > 0 && (
            <Card className="bg-gray-950 border-gray-800">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <FileText className="h-5 w-5" />
                  Leave History
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-800">
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Leave Type</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Start Date</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">End Date</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Days</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Status</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Approver</th>
                        <th className="text-left py-3 px-2 sm:px-4 text-sm font-medium text-gray-400">Applied On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employee.leaveRequests.map((request) => (
                        <tr key={request.id} className="border-b border-gray-800">
                          <td className="py-3 px-2 sm:px-4 text-sm text-white">{leaveDisplayName(request.leaveType, request.reason)}</td>
                          <td className="py-3 px-2 sm:px-4 text-sm text-gray-400">
                            {format(new Date(request.startDate), "dd MMM yyyy")}
                          </td>
                          <td className="py-3 px-2 sm:px-4 text-sm text-gray-400">
                            {format(new Date(request.endDate), "dd MMM yyyy")}
                          </td>
                          <td className="py-3 px-2 sm:px-4 text-sm text-white font-medium">
                            {Number(request.days)}
                          </td>
                          <td className="py-3 px-2 sm:px-4">
                            <Badge
                              className={
                                request.status === "APPROVED"
                                  ? "bg-green-900 text-green-200 border-green-800"
                                  : request.status === "REJECTED"
                                  ? "bg-red-900 text-red-200 border-red-800"
                                  : request.status === "CANCELLED"
                                  ? "bg-gray-900 text-gray-300 border-gray-800"
                                  : "bg-amber-900 text-amber-200 border-amber-800"
                              }
                            >
                              {request.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-2 sm:px-4 text-sm text-gray-400">
                            {request.approver
                              ? request.approver.name
                              : "-"}
                          </td>
                          <td className="py-3 px-2 sm:px-4 text-sm text-gray-400">
                            {format(new Date(request.createdAt), "dd MMM yyyy")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Off In Lieu: public holidays worked on a working day (staff and interns). Weekend / off-day work is a
              Payback (interns), not recorded here (Alfred, 27 Nov 2026). */}
          <Card className="bg-gray-950 border-gray-800">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-white">
                <Briefcase className="h-5 w-5" />
                Off In Lieu (Public Holidays Worked)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <AdminOtLogPanel employeeId={employee.id} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

