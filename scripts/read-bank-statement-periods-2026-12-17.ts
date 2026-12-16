/**
 * Alfred, 17 Dec 2026: the Bank Statements page shows the dates each file in the Drive folder covers.
 * The page reads a file the first time it is shown; this reads every file once up front so the page
 * opens fast. Safe to run again: files already read are skipped (--all reads them again).
 *
 *   DATABASE_URL=<tunnel> TZ=UTC npx tsx scripts/read-bank-statement-periods-2026-12-17.ts [--all]
 */
import { prisma } from "@/lib/prisma";
import { listBankStatementFiles, readStatementPeriod } from "@/lib/bank-statement-files";

async function main() {
  const files = await listBankStatementFiles();
  const known = new Set((await prisma.bankStatementFile.findMany({ select: { driveFileId: true } })).map((r) => r.driveFileId));
  const todo = process.argv.includes("--all") ? files : files.filter((f) => !known.has(f.id));
  console.log(`${files.length} files in the folder, ${todo.length} to read`);
  for (const f of todo) {
    const r = await readStatementPeriod(f);
    console.log(`  ${f.name}: ${r.parseError ?? `${r.periodStart?.toISOString().slice(0, 10)} to ${r.periodEnd?.toISOString().slice(0, 10)}, ${r.transactions} rows`}`);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
