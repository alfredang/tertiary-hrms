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
      rows.push({ name: line.name, status: "NOT_IN_HRMS", payroll: null, cpf: cpfFigures(line) });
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
      rows.push({ name, status: "NO_PAYSLIP", payroll: null, cpf });
      return;
    }
    const payroll = { gross: slip.gross, cpfEmployee: slip.cpfEmployee, cpfEmployer: slip.cpfEmployer, net: slip.net };
    const same = FIELDS.every((f) => sameMoney(payroll[f], cpf[f]));
    rows.push({ name: slip.name, status: same ? "MATCH" : "DIFFERENT", payroll, cpf });
  });

  let internsLeftOut = 0;
  for (const slip of payslips) {
    if (onStatement.has(slip.employeeId)) continue;
    if (slip.intern) {
      internsLeftOut++;
      continue;
    }
    const { gross, cpfEmployee, cpfEmployer, net } = slip;
    rows.push({ name: slip.name, status: "NOT_ON_CPF", payroll: { gross, cpfEmployee, cpfEmployer, net }, cpf: null });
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
