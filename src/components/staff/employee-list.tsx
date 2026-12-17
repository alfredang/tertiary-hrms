"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, Plus, Pencil } from "lucide-react";
import type { Employee, Department, EmployeeStatus, Role } from "@prisma/client";
import type { PaySummary } from "@/lib/pay-summary";
import { formatCurrency } from "@/lib/utils";
import { ccpView, probationView, staffStanding } from "@/lib/probation";

interface EmployeeListProps {
  employees: (Employee & { department: Department | null; user: { roles: Role[] } })[];
  departments: Department[];
  isAdmin?: boolean;
  /** Which page this is: Staff Management or Intern Management. Sets the labels and the Create button. */
  kind?: "staff" | "intern";
  /**
   * Every payslip's figures per employee id, newest first (admin view only). The pay columns show
   * the latest one, or the month picked in the Pay Month filter. Interns show "No CPF".
   */
  pay?: Record<string, PaySummary[]>;
}

const statusColors: Record<EmployeeStatus, string> = {
  ACTIVE: "bg-green-900 text-green-200 border-green-800",
  ON_LEAVE: "bg-amber-900 text-amber-200 border-amber-800",
  TERMINATED: "bg-red-900 text-red-200 border-red-800",
  RESIGNED: "bg-gray-900 text-gray-300 border-gray-800",
  INACTIVE: "bg-slate-900 text-slate-200 border-slate-800",
};

const statusLabels: Record<EmployeeStatus, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  TERMINATED: "Terminated",
  RESIGNED: "Resigned",
  INACTIVE: "Inactive",
};

const roleColors: Record<Role, string> = {
  ADMIN:      "bg-purple-900 text-purple-200 border-purple-800",
  HR:         "bg-blue-900 text-blue-200 border-blue-800",
  MANAGER:    "bg-blue-900 text-blue-200 border-blue-800",
  ACCOUNTANT: "bg-sky-900 text-sky-200 border-sky-800",
  STAFF:      "bg-gray-900 text-gray-300 border-gray-800",
  INTERN:     "bg-amber-900 text-amber-200 border-amber-800",
  TRAINER_ADMIN: "bg-teal-900 text-teal-200 border-teal-800",
};

const rolePriority: Record<Role, number> = {
  ADMIN: 0,
  STAFF: 1,
  ACCOUNTANT: 2,
  INTERN: 3,
  HR: 4,
  MANAGER: 5,
  TRAINER_ADMIN: 6,
};

const roleLabels: Record<Role, string> = {
  ADMIN:      "Admin",
  HR:         "HR",
  MANAGER:    "Manager",
  ACCOUNTANT: "Accountant",
  STAFF:      "Staff",
  INTERN:     "Intern",
  TRAINER_ADMIN: "Trainer Admin",
};

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

type ListEmployee = EmployeeListProps["employees"][number];

const probationOf = (employee: ListEmployee) =>
  probationView({
    email: employee.email,
    isIntern: employee.employmentType === "INTERN",
    probationStart: employee.probationStart,
    probationEnd: employee.probationEnd,
    probationStatus: employee.probationStatus,
  });

/**
 * A staff member's Status (Alfred, 17 Dec 2026): "Confirmed" or "Probation" while they work here
 * ("Probation ended" in red once a decision is due), else Resigned / Terminated / Inactive. "On Leave"
 * and the CCP tag sit next to it.
 */
function StaffStatus({ employee }: { employee: ListEmployee }) {
  const p = probationOf(employee);
  const standing = staffStanding(employee.status, p.phase);
  const c = ccpView(employee);
  return (
    <>
      {standing === "LEFT" ? (
        <Badge className={statusColors[employee.status]}>{statusLabels[employee.status]}</Badge>
      ) : standing === "PROBATION" ? (
        p.phase === "REVIEW_DUE" ? (
          <Badge className="bg-red-900 text-red-200 border-red-800" title={p.detail}>Probation ended</Badge>
        ) : (
          <Badge className="bg-amber-900 text-amber-200 border-amber-800" title={p.detail}>Probation</Badge>
        )
      ) : (
        <Badge className={statusColors.ACTIVE} title={p.phase === "PASSED" ? p.detail : undefined}>Confirmed</Badge>
      )}
      {employee.status === "ON_LEAVE" && <Badge className={statusColors.ON_LEAVE}>{statusLabels.ON_LEAVE}</Badge>}
      {c.phase === "ACTIVE" || c.phase === "NOT_STARTED" ? (
        <Badge className="bg-indigo-900 text-indigo-200 border-indigo-800" title={c.detail}>CCP</Badge>
      ) : c.phase === "OVER" ? (
        <Badge className="bg-gray-900 text-gray-300 border-gray-800" title={c.detail}>CCP (over)</Badge>
      ) : null}
    </>
  );
}

const PAGE_SIZE = 20;

const employmentTypeLabels: Record<string, string> = {
  FULL_TIME: "Full Time", PART_TIME: "Part Time", CONTRACT: "Contract", INTERN: "Intern",
};

export function EmployeeList({ employees, departments, isAdmin = true, kind = "staff", pay }: EmployeeListProps) {
  const noun = kind === "intern" ? "interns" : "staff";
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<string>("ACTIVE");
  /** "latest" = each person's latest payslip; else a "YYYY-MM" pay month (only those paid that month). */
  const [monthFilter, setMonthFilter] = useState<string>("latest");
  const [page, setPage] = useState(1);

  // Reset to first page whenever filters/search change
  useEffect(() => {
    setPage(1);
  }, [search, departmentFilter, statusFilter, monthFilter]);

  // Pay months on file across this list, newest first.
  const payMonths = useMemo(() => {
    const seen = new Map<string, string>();
    for (const list of Object.values(pay ?? {})) for (const p of list) seen.set(p.monthKey, p.month);
    return Array.from(seen.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([key, label]) => ({ key, label }));
  }, [pay]);

  // A past month's pay often includes people who have left since: picking a month shows present
  // and past people (the Status filter can narrow it again); back on "Latest payslip", Active.
  const pickMonth = (value: string) => {
    setMonthFilter(value);
    setStatusFilter(value === "latest" ? "ACTIVE" : "all");
  };

  const summaryFor = (employeeId: string): PaySummary | undefined => {
    const list = pay?.[employeeId];
    if (!list) return undefined;
    return monthFilter === "latest" ? list[0] : list.find((p) => p.monthKey === monthFilter);
  };

  const filteredEmployees = employees.filter((employee) => {
    const matchesSearch =
      employee.name
        .toLowerCase()
        .includes(search.toLowerCase()) ||
      employee.email.toLowerCase().includes(search.toLowerCase()) ||
      (employee.position ?? "").toLowerCase().includes(search.toLowerCase());

    const matchesDepartment =
      departmentFilter === "all" || employee.departmentId === departmentFilter;

    // "Active" includes people currently on leave; "Past" is everyone who has left.
    const isCurrent = employee.status === "ACTIVE" || employee.status === "ON_LEAVE";
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "ACTIVE" ? isCurrent
        : statusFilter === "PAST" ? !isCurrent
        : statusFilter === "CONFIRMED" || statusFilter === "PROBATION"
          ? staffStanding(employee.status, probationOf(employee).phase) === statusFilter
          : employee.status === statusFilter);

    // A picked pay month lists the people with a payslip for that month.
    const matchesMonth = !pay || monthFilter === "latest" || summaryFor(employee.id) !== undefined;

    return matchesSearch && matchesDepartment && matchesStatus && matchesMonth;
  }).sort((a, b) => a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }));

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const paginatedEmployees = filteredEmployees.slice(pageStart, pageStart + PAGE_SIZE);

  return (
    <div className="space-y-4">
      {/* Filters - only show for admin view */}
      {isAdmin && (
        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-center justify-between">
          <div className="flex flex-col sm:flex-row flex-1 gap-3 sm:gap-4 w-full sm:w-auto">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder={`Search ${noun}...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex gap-3">
              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="w-full sm:w-[180px]">
                  <SelectValue placeholder="All job functions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All job functions</SelectItem>
                  {departments.map((dept) => (
                    <SelectItem key={dept.id} value={dept.id}>
                      {dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[250px]" aria-label="Status">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  {kind === "staff" ? (
                    <>
                      <SelectItem value="ACTIVE">Active (all current)</SelectItem>
                      <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                      <SelectItem value="PROBATION">Probation</SelectItem>
                      <SelectItem value="TERMINATED">Terminated</SelectItem>
                      <SelectItem value="RESIGNED">Resigned</SelectItem>
                      <SelectItem value="all">Present and past</SelectItem>
                    </>
                  ) : (
                    <>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="PAST">Past (all who left)</SelectItem>
                      <SelectItem value="all">Present and past</SelectItem>
                      <SelectItem value="ON_LEAVE">On Leave</SelectItem>
                      <SelectItem value="RESIGNED">Resigned</SelectItem>
                      <SelectItem value="TERMINATED">Terminated</SelectItem>
                      <SelectItem value="INACTIVE">Inactive</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
              {pay && payMonths.length > 0 && (
                <Select value={monthFilter} onValueChange={pickMonth}>
                  <SelectTrigger className="w-full sm:w-[170px]" aria-label="Pay month">
                    <SelectValue placeholder="Latest payslip" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="latest">Latest payslip</SelectItem>
                    {payMonths.map((m) => (
                      <SelectItem key={m.key} value={m.key}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 justify-between sm:justify-end">
            <Link href={kind === "intern" ? "/employees/new-intern" : "/employees/new"} className="flex-1 sm:flex-none">
              <Button className="w-full sm:w-auto">
                <Plus className="h-4 w-4 mr-2" />
                {kind === "intern" ? "Create Intern" : "Create Staff"}
              </Button>
            </Link>
          </div>
        </div>
      )}

      <Card className="bg-gray-950 border-gray-800 overflow-x-auto">
          <table className="text-sm border-collapse">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-400 border-b border-gray-800">
                <th className="px-3 py-2 font-medium whitespace-nowrap">Employee ID</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Name</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Status</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Role</th>
                {kind === "staff" && <th className="px-3 py-2 font-medium whitespace-nowrap" title="Full Time, Part Time or Contract">Type</th>}
                <th className="px-3 py-2 font-medium whitespace-nowrap">Email</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Tel</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Job Function</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Start Date</th>
                {kind !== "staff" && <th className="px-3 py-2 font-medium whitespace-nowrap">End Date</th>}
                {pay && (
                  <>
                    <th className="px-3 py-2 font-medium whitespace-nowrap" title={monthFilter === "latest" ? "Month of the latest payslip" : "Pay month picked in the filter"}>Pay Month</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-right">{kind === "intern" ? "Allowance" : "Gross Pay"}</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-right">CPF (Employee)</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-right">CPF (Employer)</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Take-Home Pay</th>
                  </>
                )}
                <th className="px-3 py-2 font-medium w-6"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {paginatedEmployees.map((employee) => (
                <tr
                  key={employee.id}
                  className="group hover:bg-gray-900 transition-colors cursor-pointer"
                  onClick={() => { window.location.href = `/employees/${employee.id}`; }}
                >
                  <td className="px-3 py-2 font-semibold text-gray-300 tracking-wide whitespace-nowrap">
                    {employee.employeeId}
                  </td>
                  <td className="px-3 py-2 font-medium text-white whitespace-nowrap">
                    {employee.name}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="flex gap-1">
                      {kind === "staff" ? (
                        <StaffStatus employee={employee} />
                      ) : (
                        <Badge className={statusColors[employee.status]}>{statusLabels[employee.status]}</Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {/* Compact (Alfred, 17 Dec 2026): the main role and "+N"; hover shows every role. */}
                    {(() => {
                      const roles = [...(employee.user.roles ?? [])].sort((a, b) => rolePriority[a] - rolePriority[b]);
                      if (roles.length === 0) return <span className="text-gray-500">—</span>;
                      return (
                        <div className="flex items-center gap-1 cursor-default" title={roles.map((r) => roleLabels[r]).join(", ")}>
                          <Badge className={roleColors[roles[0]]}>{roleLabels[roles[0]]}</Badge>
                          {roles.length > 1 && (
                            <Badge className="bg-gray-900 text-gray-300 border-gray-800">+{roles.length - 1}</Badge>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  {kind === "staff" && (
                    <td className="px-3 py-2 text-gray-300 whitespace-nowrap">
                      {employmentTypeLabels[employee.employmentType] ?? "—"}
                    </td>
                  )}
                  <td className="px-3 py-2 text-gray-400 whitespace-nowrap">
                    {employee.email.includes(".noemail@") ? "—" : employee.email}
                  </td>
                  <td className="px-3 py-2 text-gray-400 whitespace-nowrap">
                    {employee.phone ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-gray-400 whitespace-nowrap">
                    {employee.department?.name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-gray-400 whitespace-nowrap">
                    {formatDate(employee.startDate)}
                  </td>
                  {kind !== "staff" && (
                    <td className="px-3 py-2 text-gray-400 whitespace-nowrap">
                      {formatDate(employee.endDate)}
                    </td>
                  )}
                  {pay && <PayCells summary={summaryFor(employee.id)} intern={kind === "intern"} />}
                  <td className="px-3 py-2">
                    <Link
                      href={`/employees/${employee.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

      {filteredEmployees.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-400">No {noun} found</p>
        </div>
      )}

      {filteredEmployees.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <p className="text-xs text-gray-400">
            Showing <span className="text-white">{pageStart + 1}</span>–
            <span className="text-white">{pageStart + paginatedEmployees.length}</span> of{" "}
            <span className="text-white">{filteredEmployees.length}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
            >
              Previous
            </Button>
            <span className="text-xs text-gray-400 px-2">
              Page <span className="text-white">{currentPage}</span> of{" "}
              <span className="text-white">{totalPages}</span>
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Gross (interns: Allowance), CPF (employee / employer) and take-home from the payslip shown. Interns have no CPF. */
function PayCells({ summary, intern }: { summary?: PaySummary; intern: boolean }) {
  if (!summary) {
    return (
      <>
        <td className="px-3 py-2 text-gray-500 whitespace-nowrap">No payslip</td>
        <td /><td /><td /><td />
      </>
    );
  }
  const cpf = (n: number) => (intern ? <span className="text-gray-500">No CPF</span> : formatCurrency(n));
  return (
    <>
      <td className="px-3 py-2 text-gray-400 whitespace-nowrap">{summary.month}</td>
      <td className="px-3 py-2 text-gray-300 whitespace-nowrap text-right">{formatCurrency(summary.gross)}</td>
      <td className="px-3 py-2 text-gray-300 whitespace-nowrap text-right">{cpf(summary.cpfEmployee)}</td>
      <td className="px-3 py-2 text-gray-300 whitespace-nowrap text-right">{cpf(summary.cpfEmployer)}</td>
      <td className="px-3 py-2 font-medium text-white whitespace-nowrap text-right">{formatCurrency(summary.takeHome)}</td>
    </>
  );
}
