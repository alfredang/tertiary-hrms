/**
 * Alfred, 16 Dec 2026: "change Deepa paid leave to unpaid MC during probation".
 *
 * Deepa Arumugam (E10001) is on probation 7 Oct 2026 – 6 Jan 2027. Two requests approved before the
 * probation rule existed were paid: MC 21–22 Oct (2 days) and Annual Leave 14–15 Dec (2 days). On
 * probation there is no paid leave and no paid MC, so both become No Pay Leave, worded as
 * `POST /api/leave` words them today ("Sick leave (MC) — …", "Annual Leave (on probation)"). The MC
 * and AL balances get their days back; the No Pay Leave balance takes them (5 → 9 of 14).
 *
 * Payslips are not touched (only the admins change pay; a CPF payslip is never changed).
 *
 *   DATABASE_URL=<tunnel> TZ=UTC npx tsx scripts/convert-deepa-probation-leave-2026-12-16.ts [--apply]
 */
import { prisma } from "@/lib/prisma";

const APPLY = process.argv.includes("--apply");
const EMPLOYEE_ID = "E10001";
const YEAR = 2026;
const REQUESTS: { id: string; from: "MC" | "AL" }[] = [
  { id: "lr_1792550102375_pae5a0", from: "MC" },
  { id: "lr_1796810049312_a337qn", from: "AL" },
];

async function main() {
  const employee = await prisma.employee.findFirst({
    where: { employeeId: EMPLOYEE_ID },
    select: { id: true, name: true, probationStart: true, probationEnd: true, probationStatus: true },
  });
  if (!employee?.probationStart || !employee.probationEnd) throw new Error("No probation period on E10001");
  const types = await prisma.leaveType.findMany({ where: { code: { in: ["MC", "AL", "NPL"] } } });
  const byCode = Object.fromEntries(types.map((t) => [t.code, t]));
  const npl = byCode.NPL;
  if (!npl) throw new Error("No NPL leave type");

  console.log(`${employee.name}: probation ${employee.probationStart.toISOString().slice(0, 10)} to ${employee.probationEnd.toISOString().slice(0, 10)} (${employee.probationStatus})`);

  await prisma.$transaction(async (tx) => {
    for (const item of REQUESTS) {
      const from = byCode[item.from];
      const r = await tx.leaveRequest.findUnique({ where: { id: item.id } });
      if (!r || r.employeeId !== employee.id) throw new Error(`Request ${item.id} not found for E10001`);
      if (r.leaveTypeId === npl.id) {
        console.log(`  ${item.id}: already No Pay Leave, skipped`);
        continue;
      }
      if (r.leaveTypeId !== from.id || r.status !== "APPROVED") throw new Error(`Request ${item.id} is not an approved ${item.from}`);
      if (r.startDate < employee.probationStart! || r.endDate > employee.probationEnd!) throw new Error(`Request ${item.id} is outside the probation`);
      if (Number(r.otDaysUsed) !== 0) throw new Error(`Request ${item.id} used Off In Lieu: work it out by hand`);

      const days = Number(r.days);
      const debited = Number(r.balanceDays ?? r.days);
      const reason = item.from === "MC"
        ? `Sick leave (MC)${r.reason ? ` — ${r.reason}` : ""}`
        : `${from.name} (on probation)${r.reason ? ` — ${r.reason}` : ""}`;
      console.log(`  ${item.id}: ${item.from} ${r.startDate.toISOString().slice(0, 10)} to ${r.endDate.toISOString().slice(0, 10)}, ${days} days → No Pay Leave, reason "${reason}"`);

      const fromBal = await tx.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: { employeeId: employee.id, leaveTypeId: from.id, year: r.balanceYear ?? YEAR } } });
      const nplBal = await tx.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: { employeeId: employee.id, leaveTypeId: npl.id, year: YEAR } } });
      if (!fromBal || !nplBal) throw new Error("Missing balance row");
      if (Number(fromBal.used) < debited) throw new Error(`${item.from} used ${fromBal.used} is less than ${debited}`);
      console.log(`    ${item.from} used ${fromBal.used} → ${Number(fromBal.used) - debited}; No Pay Leave used ${nplBal.used} → ${Number(nplBal.used) + days} of ${nplBal.entitlement}`);
      if (!APPLY) continue;

      await tx.leaveRequest.update({ where: { id: r.id }, data: { leaveTypeId: npl.id, reason, balanceYear: null, balanceDays: null } });
      await tx.leaveBalance.update({ where: { id: fromBal.id }, data: { used: { decrement: debited } } });
      await tx.leaveBalance.update({ where: { id: nplBal.id }, data: { used: { increment: days } } });
      await tx.auditLog.create({
        data: {
          userId: null,
          action: "LEAVE_CONVERTED_TO_NPL",
          entity: "LeaveRequest",
          entityId: r.id,
          oldValue: { leaveType: item.from, reason: r.reason, balanceDays: r.balanceDays === null ? null : Number(r.balanceDays) },
          newValue: { leaveType: "NPL", reason, why: "On probation: no paid leave or paid MC (Alfred, 16 Dec 2026)" },
        },
      });
    }
  }, { timeout: 60_000, maxWait: 20_000 }); // the tunnel is slow: the 5 s default rolls back
  console.log(APPLY ? "Applied." : "Dry run: nothing changed. Add --apply to write.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
