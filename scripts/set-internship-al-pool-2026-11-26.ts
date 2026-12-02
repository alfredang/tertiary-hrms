/**
 * Alfred, 26 Nov 2026: Femina Jasmin and Amanda Halim are interns from 1 Apr 2026 to 31 Mar 2027 and
 * have 7 days of paid annual leave for the WHOLE internship (no reset on 1 January); earned so far =
 * completed months served × 7 / 12, rounded down.
 *
 * For each: the 2026 AL row becomes a 7-day internship pool (periodStart/periodEnd), its stored
 * "earned" minimum is cleared (it would override the months × 7 / 12 rule), the employee's start/end
 * dates become 1 Apr 2026 / 31 Mar 2027, and the leftover per-person leave-days cap (monthlyLeaveRate,
 * Femina: 11) is cleared. Used/pending days and request history are untouched. Audit-logged with the
 * old values.
 *
 *   TZ=UTC npx tsx scripts/set-internship-al-pool-2026-11-26.ts           # dry run
 *   TZ=UTC npx tsx scripts/set-internship-al-pool-2026-11-26.ts --apply
 */
import { config } from "dotenv";
import { PrismaClient, Prisma } from "@prisma/client";
import { annualLeaveAmounts } from "../src/lib/annual-leave-policy";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });
const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const EMPLOYEE_IDS = ["I0004", "I0002"]; // Femina Jasmin, Amanda Halim
const START = new Date("2026-04-01T00:00:00.000Z");
const END = new Date("2027-03-31T00:00:00.000Z");
const DAYS = 7;
const REASON = "Alfred 26 Nov 2026: internship 1 Apr 2026 – 31 Mar 2027, 7 days paid AL for the whole internship, earned = months served × 7 / 12";

async function main() {
  const out = await prisma.$transaction(async (tx) => {
    const results = [];
    for (const employeeId of EMPLOYEE_IDS) {
      const e = await tx.employee.findFirst({
        where: { employeeId },
        select: { id: true, name: true, employmentType: true, startDate: true, endDate: true, monthlyLeaveRate: true },
      });
      if (!e || e.employmentType !== "INTERN") throw new Error(`Intern ${employeeId} not found`);
      const rows = await tx.leaveBalance.findMany({ where: { employeeId: e.id, leaveType: { code: "AL" } } });
      const row = rows.find((r) => r.year === 2026);
      if (!row || rows.length !== 1) throw new Error(`${e.name}: expected exactly one AL row (2026), found ${rows.length}`);

      const after = annualLeaveAmounts({
        entitlement: DAYS, used: Number(row.used), pending: Number(row.pending), carriedOver: Number(row.carriedOver),
        recordedEarned: 0, periodStart: START, periodEnd: END,
      }, null);

      if (apply) {
        await tx.leaveBalance.update({
          where: { id: row.id },
          data: { entitlement: new Prisma.Decimal(DAYS), periodStart: START, periodEnd: END, earned: new Prisma.Decimal(0) },
        });
        await tx.leaveRequest.updateMany({ where: { employeeId: e.id, leaveTypeId: row.leaveTypeId }, data: { balanceYear: 2026 } });
        await tx.employee.update({ where: { id: e.id }, data: { startDate: START, endDate: END, monthlyLeaveRate: null } });
        await tx.auditLog.create({ data: {
          action: "INTERNSHIP_AL_CONFIGURED", entity: "LeaveBalance", entityId: row.id,
          oldValue: {
            entitlement: Number(row.entitlement), earned: Number(row.earned), periodStart: row.periodStart, periodEnd: row.periodEnd,
            employeeStartDate: e.startDate, employeeEndDate: e.endDate, monthlyLeaveRate: e.monthlyLeaveRate == null ? null : Number(e.monthlyLeaveRate),
          },
          newValue: { entitlement: DAYS, earned: 0, periodStart: START.toISOString(), periodEnd: END.toISOString(),
            employeeStartDate: START.toISOString(), employeeEndDate: END.toISOString(), monthlyLeaveRate: null, reason: REASON },
        } });
      }
      results.push({
        name: e.name, apply,
        before: { entitlement: Number(row.entitlement), earnedMin: Number(row.earned), start: e.startDate?.toISOString().slice(0, 10),
          end: e.endDate?.toISOString().slice(0, 10), monthlyLeaveRate: e.monthlyLeaveRate == null ? null : Number(e.monthlyLeaveRate) },
        after: { pool: `${DAYS} days, 2026-04-01 – 2027-03-31`, earnedToDate: after.earned, used: Number(row.used),
          pending: Number(row.pending), balance: after.remaining },
      });
    }
    return results;
  }, { isolationLevel: "Serializable", timeout: 15000 });
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
