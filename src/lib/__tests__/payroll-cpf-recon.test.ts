import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { payslipHeldReason, reconcilePayrollWithCpf, tallyResult, type ReconPayslip } from "@/lib/payroll-cpf-recon";

const line = (cpfAccountNo: string, name: string, wages: number, employeeCpf: number, employerCpf: number) => ({
  cpfAccountNo, name, cpfToBePaid: employeeCpf + employerCpf, sdlToBePaid: 0,
  employerCpf, employeeCpf, ordinaryWages: wages, additionalWages: 0,
});
const slip = (employeeId: string, name: string, gross: number, ee: number, er: number, extra: Partial<ReconPayslip> = {}): ReconPayslip => ({
  employeeId, name, intern: false, gross, cpfEmployee: ee, cpfEmployer: er, net: gross - ee, ...extra,
});
const people = [
  { id: "a", name: "Alpha One", nric: "S0000001A" },
  { id: "b", name: "Bravo Two", nric: "S0000002B" },
  { id: "c", name: "Charlie Three", nric: "S0000003C" },
  { id: "d", name: "Delta Four", nric: null },
];

describe("reconcilePayrollWithCpf", () => {
  it("matches a payslip that agrees on every figure", () => {
    const r = reconcilePayrollWithCpf([line("S0000001A", "ONE ALPHA", 2200, 440, 374)], [slip("a", "Alpha One", 2200, 440, 374)], people);
    expect(r).toMatchObject({ matched: 1, toCheck: 0 });
    expect(r.totals.payroll).toEqual(r.totals.cpf);
  });

  it("flags a difference in any one figure, take-home included", () => {
    const cpf = [line("S0000001A", "ALPHA ONE", 2200, 440, 374)];
    for (const bad of [
      slip("a", "Alpha One", 2100, 440, 374, { net: 1760 }),
      slip("a", "Alpha One", 2200, 439, 374, { net: 1760 }),
      slip("a", "Alpha One", 2200, 440, 373),
      slip("a", "Alpha One", 2200, 440, 374, { net: 1700 }),
    ]) {
      expect(reconcilePayrollWithCpf(cpf, [bad], people).rows[0].status).toBe("DIFFERENT");
    }
  });

  it("reports people on one side only, and lists them before the matches", () => {
    const r = reconcilePayrollWithCpf(
      [
        line("S0000001A", "ALPHA ONE", 2200, 440, 374),
        line("S0000002B", "BRAVO TWO", 1000, 200, 170),
        line("S0000009Z", "ZULU UNKNOWN", 900, 180, 153),
      ],
      [slip("a", "Alpha One", 2200, 440, 374), slip("c", "Charlie Three", 1500, 300, 255)],
      people,
    );
    expect(r.rows.map((x) => [x.name, x.status])).toEqual([
      ["Bravo Two", "NO_PAYSLIP"],
      ["Charlie Three", "NOT_ON_CPF"],
      ["ZULU UNKNOWN", "NOT_IN_HRMS"],
      ["Alpha One", "MATCH"],
    ]);
    expect(r).toMatchObject({ matched: 1, toCheck: 3 });
  });

  it("leaves out interns, who have no CPF", () => {
    const r = reconcilePayrollWithCpf([], [slip("d", "Delta Four", 600, 0, 0, { intern: true })], people);
    expect(r).toMatchObject({ rows: [], toCheck: 0, internsLeftOut: 1 });
  });

  it("is for the admins only", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/payroll/cpf-submission/reconcile/route.ts"), "utf8");
    expect(route).toContain("await requirePayEditor()");
  });

  it("gives payroll one line for the month, and names what does not tally", () => {
    const read = (recon: ReturnType<typeof reconcilePayrollWithCpf>) => ({ state: "READ" as const, statement: { name: "12_2026.pdf", webViewLink: null }, recon });
    const good = read(reconcilePayrollWithCpf([line("S0000001A", "ALPHA ONE", 2200, 440, 374)], [slip("a", "Alpha One", 2200, 440, 374)], people));
    expect(tallyResult(good)).toEqual({ state: "TALLIED", line: "All 1 staff payslips tally with the CPF statement", issues: [] });
    expect(payslipHeldReason({ employeeId: "a", intern: false }, good)).toBeNull();
    const bad = read(reconcilePayrollWithCpf([line("S0000001A", "ALPHA ONE", 2200, 440, 374), line("S0000002B", "BRAVO TWO", 1000, 200, 170)], [slip("a", "Alpha One", 2200, 440, 375)], people));
    expect(tallyResult(bad)).toMatchObject({ state: "NOT_TALLIED", issues: ["Alpha One: employer CPF not the same as the CPF statement", "Bravo Two: on the CPF statement, but has no payslip"] });
    expect(payslipHeldReason({ employeeId: "a", intern: false }, bad)).toContain("employer CPF");
    expect(tallyResult({ state: "NO_STATEMENT" }).state).toBe("NO_STATEMENT");
  });
});
