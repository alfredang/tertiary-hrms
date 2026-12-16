/**
 * Alfred, 16 Dec 2026: "add a note in Deepa account to deduct the wrong two days paid MC in Dec".
 * Her MC of 21–22 Oct 2026 was paid in the October payslip although she was on probation (it is No
 * Pay Leave since 16 Dec, `convert-deepa-probation-leave-2026-12-16.ts`). The two days come off her
 * December pay; this puts the reminder on her page (Admin Notes, admins only). Runs once.
 *
 *   DATABASE_URL=<tunnel> TZ=UTC npx tsx scripts/add-deepa-december-deduction-note-2026-12-16.ts [--apply]
 */
import { prisma } from "@/lib/prisma";

const TEXT =
  "Deduct 2 days from the December 2026 pay. The MC on 21–22 Oct 2026 (2 days) was paid in the October payslip by mistake: " +
  "she was on probation, so it is No Pay Leave (changed on 16 Dec 2026). This is on top of December's own No Pay Leave days. " +
  "Mark this note done once the December payslip carries the deduction.";

async function main() {
  const e = await prisma.employee.findFirst({ where: { employeeId: "E10001" }, select: { id: true, name: true } });
  if (!e) throw new Error("E10001 not found");
  const have = await prisma.employeeNote.findFirst({ where: { employeeId: e.id, text: TEXT } });
  console.log(`${e.name}: ${have ? "note already there" : "note to add"}\n  ${TEXT}`);
  if (!have && process.argv.includes("--apply")) {
    await prisma.employeeNote.create({ data: { employeeId: e.id, text: TEXT, createdBy: "Alfred Ang" } });
    console.log("Added.");
  }
  console.log(`Notes on file: ${await prisma.employeeNote.count({ where: { employeeId: e.id } })}`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
