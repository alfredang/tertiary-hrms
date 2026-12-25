// Payroll vs CPF reconciliation for one month (Alfred, 25 Dec 2026): every payslip against the CPF
// statement filed for that month. Read-only: it reports a difference, it never changes a payslip.

import Decimal from "decimal.js";
import { matchEmployee, type CpfSubmissionRow, type MatchCandidate } from "@/lib/cpf-submission";

export type ReconStatus = "MATCH" | "DIFFERENT" | "NO_PAYSLIP" | "NOT_IN_HRMS" | "NOT_ON_CPF";

export interface ReconFigures {
  gross: number;
  cpfEmployee: number;
  cpfEmployer: number;
  /** Take-home. On the CPF side: wages less the employee's CPF. */
  net: number;
}

export interface ReconRow {
  /** Null for a line of the statement that matches nobody in the HRMS. */
  employeeId: string | null;
  name: string;
  status: ReconStatus;
  payroll: ReconFigures | null;
  cpf: ReconFigures | null;
}

export interface ReconPayslip extends ReconFigures {
  employeeId: string;
  name: string;
  intern: boolean;
}

export interface PayrollCpfRecon {
  rows: ReconRow[];
  matched: number;
  /** Rows that need a look: everything that is not a match. */
  toCheck: number;
  /** Intern payslips left out: interns have no CPF, so they are never on the statement. */
  internsLeftOut: number;
  totals: { payroll: ReconFigures; cpf: ReconFigures };
}

const FIELDS = ["gross", "cpfEmployee", "cpfEmployer", "net"] as const;
const ZERO: ReconFigures = { gross: 0, cpfEmployee: 0, cpfEmployer: 0, net: 0 };

function add(a: ReconFigures, b: ReconFigures | null): ReconFigures {
  if (!b) return a;
  const out = { ...ZERO };
  for (const f of FIELDS) out[f] = new Decimal(a[f]).plus(b[f]).toDecimalPlaces(2).toNumber();
  return out;
}

export function sameMoney(a: number, b: number): boolean {
  return new Decimal(a).toDecimalPlaces(2).equals(new Decimal(b).toDecimalPlaces(2));
}

function cpfFigures(row: CpfSubmissionRow): ReconFigures {
  const gross = new Decimal(row.ordinaryWages).plus(row.additionalWages);
  return {
    gross: gross.toNumber(),
    cpfEmployee: row.employeeCpf,
    cpfEmployer: row.employerCpf,
    net: gross.minus(row.employeeCpf).toNumber(),
  };
}

/** Pure: one row per person on the statement or with a staff payslip; the ones to check come first. */
export function reconcilePayrollWithCpf(
  statement: CpfSubmissionRow[],
  payslips: ReconPayslip[],
  candidates: MatchCandidate[],
): PayrollCpfRecon {
  const byEmployee = new Map(payslips.map((p) => [p.employeeId, p]));
  const onStatement = new Map<string, { name: string; cpf: ReconFigures }>();
  const rows: ReconRow[] = [];

  for (const line of statement) {
    const match = matchEmployee(line, candidates);
    if (!match.employeeId) {
      rows.push({ employeeId: null, name: line.name, status: "NOT_IN_HRMS", payroll: null, cpf: cpfFigures(line) });
      continue;
    }
    const seen = onStatement.get(match.employeeId);
    onStatement.set(match.employeeId, {
      name: match.employeeName ?? line.name,
      cpf: add(seen?.cpf ?? ZERO, cpfFigures(line)),
    });
  }

  onStatement.forEach(({ name, cpf }, employeeId) => {
    const slip = byEmployee.get(employeeId);
    if (!slip) {
      rows.push({ employeeId, name, status: "NO_PAYSLIP", payroll: null, cpf });
      return;
    }
    const payroll = { gross: slip.gross, cpfEmployee: slip.cpfEmployee, cpfEmployer: slip.cpfEmployer, net: slip.net };
    const same = FIELDS.every((f) => sameMoney(payroll[f], cpf[f]));
    rows.push({ employeeId, name: slip.name, status: same ? "MATCH" : "DIFFERENT", payroll, cpf });
  });

  let internsLeftOut = 0;
  for (const slip of payslips) {
    if (onStatement.has(slip.employeeId)) continue;
    if (slip.intern) {
      internsLeftOut++;
      continue;
    }
    const { gross, cpfEmployee, cpfEmployer, net } = slip;
    rows.push({ employeeId: slip.employeeId, name: slip.name, status: "NOT_ON_CPF", payroll: { gross, cpfEmployee, cpfEmployer, net }, cpf: null });
  }

  rows.sort((a, b) => Number(a.status === "MATCH") - Number(b.status === "MATCH") || a.name.localeCompare(b.name));
  const matched = rows.filter((r) => r.status === "MATCH").length;
  return {
    rows,
    matched,
    toCheck: rows.length - matched,
    internsLeftOut,
    totals: {
      payroll: rows.reduce((t, r) => add(t, r.payroll), ZERO),
      cpf: rows.reduce((t, r) => add(t, r.cpf), ZERO),
    },
  };
}

/** The month's payslips against its CPF statement (loader: payroll-cpf-tally.ts). */
export type CpfTally =
  | { state: "NO_STATEMENT" }
  | { state: "UNREADABLE"; reason: string }
  | { state: "READ"; statement: { name: string; webViewLink: string | null }; recon: PayrollCpfRecon };

const FIELD_NAMES: Record<(typeof FIELDS)[number], string> = {
  gross: "gross", cpfEmployee: "employee CPF", cpfEmployer: "employer CPF", net: "take-home",
};

/** Why a row does not tally, or null when it does. Names the figures, never the amounts: this text is logged. */
function rowProblem(r: ReconRow): string | null {
  switch (r.status) {
    case "MATCH": return null;
    case "NOT_ON_CPF": return "not on the CPF statement";
    case "NO_PAYSLIP": return "on the CPF statement, but has no payslip";
    case "NOT_IN_HRMS": return "on the CPF statement, but not found in the HRMS";
    case "DIFFERENT": {
      const differ = FIELDS.filter((f) => r.payroll && r.cpf && !sameMoney(r.payroll[f], r.cpf[f])).map((f) => FIELD_NAMES[f]);
      return `${differ.join(", ")} not the same as the CPF statement`;
    }
  }
}

/**
 * HARD RULE (Alfred, 26 Dec 2026): a month's staff payslip must tally with that month's CPF statement before
 * it is emailed. Returns why this one may not go, or null when it may. Interns have no CPF, so they are not
 * held, unless the statement does name them.
 */
export function payslipHeldReason(p: { employeeId: string; intern: boolean }, tally: CpfTally): string | null {
  const row = tally.state === "READ" ? tally.recon.rows.find((r) => r.employeeId === p.employeeId) : undefined;
  if (row) return rowProblem(row);
  if (p.intern) return null;
  if (tally.state === "NO_STATEMENT") return "no CPF statement uploaded for the month";
  return tally.state === "UNREADABLE" ? tally.reason : "not checked against the CPF statement";
}

/** The month as one line, with everything that needs a look. */
export function tallyResult(tally: CpfTally): { state: "TALLIED" | "NOT_TALLIED" | "NO_STATEMENT"; line: string; issues: string[] } {
  if (tally.state === "NO_STATEMENT") {
    return { state: "NO_STATEMENT", line: "No CPF statement uploaded yet: staff payslips are not emailed until it is", issues: [] };
  }
  if (tally.state === "UNREADABLE") return { state: "NOT_TALLIED", line: tally.reason, issues: [tally.reason] };
  const { rows, matched, toCheck } = tally.recon;
  if (toCheck === 0) return { state: "TALLIED", line: `All ${matched} staff payslips tally with the CPF statement`, issues: [] };
  return {
    state: "NOT_TALLIED",
    line: `${toCheck} to check, ${matched} tally with the CPF statement`,
    issues: rows.flatMap((r) => { const why = rowProblem(r); return why ? [`${r.name}: ${why}`] : []; }),
  };
}
