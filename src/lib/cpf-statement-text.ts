// Reads a CPF EZPay "Confirm Employee Details" (or "View Employer Submission") PDF without any AI login (Alfred, 25 Dec 2026: the
// upload kept failing because the stored Claude token had been revoked). The statement is a text PDF
// with a fixed layout, so the rows are read by rule and then proved against the statement's own
// figures: running S/N, employer + employee CPF = CPF to be paid on every row, and every column
// adding up to the "Total Amount" line. Anything that does not add up returns null, never a guess,
// and `parseCpfSubmissionPdf` falls back to Claude.

import Decimal from "decimal.js";
import type { CpfSubmission, CpfSubmissionRow } from "@/lib/cpf-submission";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const AMOUNT = "(-?[\\d,]+\\.\\d{2}|-)";
const SIX_AMOUNTS = Array(6).fill(AMOUNT).join("\\s+");

const money = (s: string) => (s === "-" ? 0 : new Decimal(s.replace(/,/g, "")).toNumber());

const COLUMNS = ["cpfToBePaid", "sdlToBePaid", "employerCpf", "employeeCpf", "ordinaryWages", "additionalWages"] as const;

/** Pure: the statement from its extracted text, or null when it is not a statement that adds up. */
export function parseCpfStatementText(text: string): CpfSubmission | null {
  const period = /(?:Contribution Details|Month Paid) For\s*:\s*([A-Z]{3})[A-Z]*\s+(\d{4})/i.exec(text);
  const month = period ? MONTHS.indexOf(period[1].toUpperCase()) + 1 : 0;
  const total = new RegExp(`Total Amount\\s+${SIX_AMOUNTS}`).exec(text);
  if (!period || month === 0 || !total) return null;

  const employees: CpfSubmissionRow[] = [];
  // [^] so a long name wrapped onto a second line still reads as one row.
  const row = new RegExp(`(?:^|\\n)\\s*(\\d+)\\.\\s+([A-Z]\\d{7}[A-Z])\\s+([^]+?)\\s+${SIX_AMOUNTS}(?=\\s)`, "g");
  for (const m of Array.from(text.matchAll(row))) {
    if (Number(m[1]) !== employees.length + 1) return null; // a row was missed
    const name = m[3].replace(/\s+/g, " ").trim();
    if (/\d/.test(name)) return null; // ran into another row
    const [cpfToBePaid, sdlToBePaid, employerCpf, employeeCpf, ordinaryWages, additionalWages] = m.slice(4, 10).map(money);
    if (!new Decimal(employerCpf).plus(employeeCpf).equals(cpfToBePaid)) return null;
    employees.push({ cpfAccountNo: m[2], name, cpfToBePaid, sdlToBePaid, employerCpf, employeeCpf, ordinaryWages, additionalWages });
  }
  if (employees.length === 0) return null;

  const addsUp = COLUMNS.every((c, i) =>
    employees.reduce((s, e) => s.plus(e[c]), new Decimal(0)).equals(money(total[i + 1])),
  );
  if (!addsUp) return null;

  const line = (re: RegExp) => re.exec(text)?.[1]?.trim() || null;
  const amount = (re: RegExp) => {
    const v = line(re);
    return v ? money(v) : null;
  };
  return {
    cpfSubmissionNo: line(/CPF Submission No\.\s*:\s*(\S+)/),
    companyName: line(/Company Name\s*:\s*([^\n]+)/),
    month,
    year: Number(period[2]),
    totalCpfContributions: amount(/Total CPF Contributions\s+([\d,]+\.\d{2})/),
    totalSdl: amount(/Skills Development Levy \(SDL\)\s+([\d,]+\.\d{2})/),
    grandTotal: amount(/Grand Total\s+([\d,]+\.\d{2})/),
    employees,
  };
}

/** The PDF's text. pdf.js expects three browser drawing classes even to read text; the server has none. */
export async function extractPdfText(pdf: Buffer): Promise<string> {
  const g = globalThis as unknown as Record<string, unknown>;
  for (const name of ["DOMMatrix", "ImageData", "Path2D"]) g[name] ??= class {};
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy().catch(() => {});
  }
}

/** Pure: a PDF with readable text that never mentions a CPF contribution or submission. A scan (no text) is not judged. */
export function isOtherDocument(text: string): boolean {
  const words = text.replace(/--\s*\d+ of \d+\s*--/g, "").match(/[A-Za-z]{2,}/g) ?? [];
  return words.length > 0 && !(/\bCPF\b/i.test(text) && /contribution|submission/i.test(text));
}

/**
 * Why this file cannot be a CPF statement, or null when it may be one. Asked before the upload is logged as a
 * run: a wrong file is refused on the screen, it is not a failed CPF submission (Alfred, 26 Dec 2026).
 */
export async function cpfFileProblem(file: Buffer): Promise<string | null> {
  if (file.subarray(0, 4).toString("latin1") !== "%PDF") return "This is not a PDF. Upload the CPF EZPay statement as a PDF.";
  const text = await extractPdfText(file).catch(() => "");
  return isOtherDocument(text) ? "This PDF is not a CPF statement. Upload the CPF EZPay statement for the month." : null;
}

/** Null (never an error) when the PDF cannot be read by rule, so the caller can fall back. */
export async function readCpfStatementPdf(pdf: Buffer): Promise<CpfSubmission | null> {
  try {
    return parseCpfStatementText(await extractPdfText(pdf));
  } catch (err) {
    console.error("CPF statement text reader failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
