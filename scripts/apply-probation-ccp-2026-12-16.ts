/**
 * Alfred, 16 Dec 2026: probation and the Career Conversion Programme.
 *
 * Probation: every staff member (not interns, not the directors Alfred Ang and Tan Soik Ching) gets
 * a probation of the default length (CompanySettings.probationMonths, 3) from their start date. "Set
 * all staff to pass except those still under probation": a period already over is PASSED, one still
 * running is ON_PROBATION. Rows that already have a probation status are left alone.
 *
 * CCP: ticked for Choy Woon Chao (Danny), Deepa Arumugam, Ang See Siang and Tan Woei Ming. The period
 * is one year from the start date, so Tan Woei Ming's (start 1 Jan 2024) shows as over.
 *
 * The database is reached through the SSH tunnel: set DATABASE_URL to the tunnel URL.
 *   TZ=UTC npx tsx scripts/apply-probation-ccp-2026-12-16.ts           # dry run
 *   TZ=UTC npx tsx scripts/apply-probation-ccp-2026-12-16.ts --apply
 */
import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { ccpView, initialProbation, probationView } from "../src/lib/probation";
import { isInternEmployee } from "../src/lib/leave-policy";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });
const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const CCP_EMPLOYEE_IDS = ["E10000", "E10001", "E0014", "E0010"]; // Danny, Deepa, Ang See Siang, Tan Woei Ming
const REASON = "Alfred 16 Dec 2026: probation 3 months from start date (passed unless still running); CCP ticked for Danny, Deepa, Ang See Siang, Tan Woei Ming";
const at = (key: string | null) => (key ? new Date(`${key}T00:00:00.000Z`) : null);

async function main() {
  const settings = await prisma.companySettings.findUnique({ where: { id: "company_settings" }, select: { probationMonths: true } });
  const months = settings?.probationMonths ?? 3;
  const people = await prisma.employee.findMany({
    select: {
      id: true, employeeId: true, name: true, email: true, employmentType: true, status: true, startDate: true,
      probationStatus: true, probationStart: true, probationEnd: true, ccp: true, ccpStart: true, ccpEnd: true,
      user: { select: { roles: true } },
    },
  });
  people.sort((a, b) => a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }));

  const lines: string[] = [];
  let changed = 0;
  for (const e of people) {
    const isIntern = isInternEmployee({ employmentType: e.employmentType, roles: e.user?.roles });
    const data: Record<string, unknown> = {};
    if (e.probationStatus == null) {
      const init = initialProbation({ email: e.email, isIntern, startDate: e.startDate }, months);
      if (init.status) Object.assign(data, { probationStart: at(init.start), probationEnd: at(init.end), probationStatus: init.status });
    }
    if (CCP_EMPLOYEE_IDS.includes(e.employeeId) && !e.ccp) data.ccp = true;

    const after = { ...e, ...data } as typeof e;
    const p = probationView({ email: e.email, isIntern, probationStart: after.probationStart, probationEnd: after.probationEnd, probationStatus: after.probationStatus });
    const c = ccpView(after);
    lines.push(
      [e.employeeId.padEnd(7), e.name.padEnd(26), e.status.padEnd(10), (e.startDate?.toISOString().slice(0, 10) ?? "-").padEnd(10),
        `${p.label}${p.start ? ` (${p.start} to ${p.end})` : ""}`.padEnd(48), c.ccp ? `${c.label} ${c.start} to ${c.end}` : "",
        Object.keys(data).length ? "  <- change" : ""].join(" | "),
    );
    if (Object.keys(data).length === 0) continue;
    changed++;
    if (apply) {
      await prisma.$transaction([
        prisma.employee.update({ where: { id: e.id }, data }),
        prisma.auditLog.create({
          data: {
            action: "PROBATION_CCP_BACKFILL", entity: "Employee", entityId: e.id,
            oldValue: { probationStatus: e.probationStatus, ccp: e.ccp },
            newValue: { ...JSON.parse(JSON.stringify(data)), reason: REASON },
          },
        }),
      ]);
    }
  }
  console.log(lines.join("\n"));
  console.log(`\n${apply ? "Applied" : "Dry run"}: ${changed} of ${people.length} rows ${apply ? "changed" : "would change"} (default probation ${months} months).`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
