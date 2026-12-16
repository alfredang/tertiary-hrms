// Fills Employee.jobResponsibilities (Alfred, 17 Dec 2026) from a JSON file { "FULL NAME": ["bullet", …] }.
// Only fills people whose list is still empty, so edits made on the person page are kept.
//   DATABASE_URL=… npx tsx scripts/set-job-responsibilities-2026-12-17.ts <file.json> [--apply]
import { readFileSync } from "fs";
import { prisma } from "../src/lib/prisma";

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) throw new Error("Give the JSON file.");
  const data: Record<string, string[]> = JSON.parse(readFileSync(file, "utf8"));
  const people = await prisma.employee.findMany({ select: { id: true, name: true, jobResponsibilities: true } });
  for (const [name, items] of Object.entries(data)) {
    const person = people.find((p) => p.name.trim().toUpperCase() === name.trim().toUpperCase());
    if (!person) { console.log(`no match: ${name}`); continue; }
    if (person.jobResponsibilities.length > 0) { console.log(`kept (already set): ${name}`); continue; }
    console.log(`${apply ? "set" : "would set"}: ${name} (${items.length})`);
    if (apply) await prisma.employee.update({ where: { id: person.id }, data: { jobResponsibilities: items } });
  }
}
main().finally(() => prisma.$disconnect());
