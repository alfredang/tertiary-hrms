/**
 * Alfred, 27 Nov 2026: weekend "OT" no longer earns Off In Lieu (only a public holiday on a working day
 * does); a weekend worked by an intern is a Payback. Femina Jasmin's 3 unused Off In Lieu days, all
 * Saturdays, become approved paybacks against her No Pay Leave (Alfred chose this):
 *
 *   Sat 19 Sep 2026 → No Pay Leave Wed 16 Dec 2026
 *   Sat 24 Oct 2026 → No Pay Leave Mon  5 Oct 2026 (MC)
 *   Sat 14 Nov 2026 → No Pay Leave Fri 20 Nov 2026 (MC)
 *
 * Her 4th Saturday (11 Apr) was already taken as Off In Lieu leave and stays. The 3 OT log rows are
 * removed and the Off In Lieu row re-totalled from what is left (earned 1, used 1, balance 0). Then
 * her October payslip (still unpaid, made from base salary) is re-worked so the 24 Oct payback is
 * added back; November's comes from the 1 Dec month-end run. Audit-logged.
 *
 *   TZ=UTC npx tsx scripts/convert-femina-oil-to-payback-2026-11-27.ts           # dry run
 *   TZ=UTC npx tsx scripts/convert-femina-oil-to-payback-2026-11-27.ts --apply
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });
import { prisma } from "../src/lib/prisma";
import { dateOnly, paybackProblem, ymd } from "../src/lib/npl-payback";
import { getNplDays, holidayKeys } from "../src/lib/npl-payback-store";
import { refreshBaseSalaryPayslip } from "../src/lib/payroll-month-end";

const apply = process.argv.includes("--apply");
const PAIRS = [
  { workDate: "2026-09-19", nplDate: "2026-12-16" },
  { workDate: "2026-10-24", nplDate: "2026-10-05" },
  { workDate: "2026-11-14", nplDate: "2026-11-20" },
];
const COMMENT = "Converted from Off In Lieu: a weekend worked is a Payback (Alfred, 27 Nov 2026)";

async function main() {
  const femina = await prisma.employee.findFirst({ where: { employeeId: "I0004" }, select: { id: true, name: true, workdays: true } });
  const alfred = await prisma.employee.findFirst({ where: { employeeId: "E0001" }, select: { id: true, name: true } });
  if (!femina || !alfred) throw new Error("Femina (I0004) or Alfred (E0001) not found");
  if (process.env.TZ !== "UTC") throw new Error("Run with TZ=UTC (pay periods are UTC)");

  const [days, holidays, logs] = await Promise.all([
    getNplDays(femina.id, 2026),
    holidayKeys([2026]),
    prisma.otWorkLog.findMany({ where: { employeeId: femina.id, date: { in: PAIRS.map((p) => dateOnly(p.workDate)) } } }),
  ]);
  if (logs.length !== PAIRS.length) throw new Error(`Expected ${PAIRS.length} OT log rows, found ${logs.length}`);

  const plan = PAIRS.map((p) => {
    const nplDay = days.find((d) => d.date === p.nplDate);
    const problem = paybackProblem({
      days: 1, nplDay, alreadyClaimed: nplDay ? nplDay.paidBack + nplDay.pending : 0,
      workDate: p.workDate, workdays: femina.workdays, holidays,
      workDateClaimed: 0, offInLieuOnWorkDate: false, // the OT log for the day is removed below
    });
    if (problem || !nplDay) throw new Error(`${p.workDate} → ${p.nplDate}: ${problem}`);
    return { ...p, leaveRequestId: nplDay.leaveRequestId, kind: nplDay.kind, reason: nplDay.reason?.slice(0, 40) };
  });
  console.log(JSON.stringify({ employee: femina.name, apply, plan }, null, 2));
  if (!apply) return;

  await prisma.$transaction(async (tx) => {
    for (const p of plan) {
      await tx.nplPayback.create({ data: {
        employeeId: femina.id, leaveRequestId: p.leaveRequestId, nplDate: dateOnly(p.nplDate), workDate: dateOnly(p.workDate),
        days: 1, note: COMMENT, status: "APPROVED", approverId: alfred.id, approvedAt: new Date(), approvalComment: COMMENT,
      } });
    }
    await tx.otWorkLog.deleteMany({ where: { id: { in: logs.map((l) => l.id) } } });
    await tx.timesheetEntry.updateMany({ where: { employeeId: femina.id, date: { in: PAIRS.map((p) => dateOnly(p.workDate)) } }, data: { otCredited: 0 } });
    const left = await tx.otWorkLog.findMany({ where: { employeeId: femina.id, date: { gte: dateOnly("2026-01-01"), lt: dateOnly("2027-01-01") } } });
    const earned = left.reduce((s, l) => s + Number(l.daysEarned), 0);
    const oil = await tx.leaveBalance.findFirst({ where: { employeeId: femina.id, year: 2026, leaveType: { code: "AL_OT" } } });
    if (oil) await tx.leaveBalance.update({ where: { id: oil.id }, data: { earned } });
    await tx.auditLog.create({ data: {
      action: "OIL_CONVERTED_TO_PAYBACK", entity: "Employee", entityId: femina.id,
      oldValue: { otLogs: logs.map((l) => ({ date: ymd(l.date), type: l.type, daysEarned: Number(l.daysEarned), note: l.note })), oilEarned: oil ? Number(oil.earned) : null },
      newValue: { paybacks: PAIRS, oilEarned: earned, reason: COMMENT },
    } });
  });

  const oct = await refreshBaseSalaryPayslip(femina.id, 10, 2026);
  console.log("October payslip:", JSON.stringify(oct));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
