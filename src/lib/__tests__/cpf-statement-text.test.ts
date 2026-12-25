import { describe, expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { cpfFileProblem, parseCpfStatementText, readCpfStatementPdf } from "@/lib/cpf-statement-text";
import { describeClaudeAuthError } from "@/lib/cpf-submission";

// Made-up people, in the layout of a CPF EZPay "Confirm Employee Details" statement.
const ROWS = [
  "1. S0000001A JANE TAN 1,665.00 11.25 765.00 900.00 4,500.00 0.00 - -",
  "2. T0000002B JOHN LIM 510.00 0.00 240.00 270.00 1,200.00 300.00 - -",
];
const TOTAL = "Total Amount 2,175.00 11.25 1,005.00 1,170.00 5,700.00 300.00 - -";
const HEAD = [
  "CPF EZPay",
  "CPF Submission No. : 000000000X-PTE-01",
  "Company Name : EXAMPLE PTE. LTD.",
  "Contribution Details For : DEC 2026",
  "1. Total CPF Contributions 2,175.00",
  "3. Skills Development Levy (SDL) 11.00",
  "4. Donation to Community Chest 0.00 Donor Count: 0",
  "Grand Total 2,186.00",
];
const statement = (rows = ROWS, total = TOTAL) => [...HEAD, rows[0], "-- 1 of 2 --", ...rows.slice(1), total, ""].join("\n");

describe("parseCpfStatementText", () => {
  it("reads the period, the totals and every row across pages", () => {
    const s = parseCpfStatementText(statement())!;
    expect(s).toMatchObject({ month: 12, year: 2026, totalCpfContributions: 2175, totalSdl: 11, grandTotal: 2186, cpfSubmissionNo: "000000000X-PTE-01", companyName: "EXAMPLE PTE. LTD." });
    expect(s.employees).toHaveLength(2);
    expect(s.employees[1]).toEqual({ cpfAccountNo: "T0000002B", name: "JOHN LIM", cpfToBePaid: 510, sdlToBePaid: 0, employerCpf: 240, employeeCpf: 270, ordinaryWages: 1200, additionalWages: 300 });
  });
  it("joins a name wrapped onto a second line", () => {
    const s = parseCpfStatementText(statement([ROWS[0].replace("JANE TAN", "JANE TAN\nMEI LING"), ROWS[1]]));
    expect(s?.employees[0].name).toBe("JANE TAN MEI LING");
  });
  it("reads the other CPF printout, View Employer Submission (25 Dec 2026)", () => {
    const text = statement([ROWS[0].replace("JANE TAN", "JANE\nTAN\n"), ROWS[1]])
      .replace("CPF EZPay", "View Employer Submission")
      .replace("Contribution Details For : DEC 2026", "Month Paid For : SEP 2026 Submission Mode : CPF EZPay\nSubmission Date : Sep 26, 2026, 8:03:57 AM Submission Status : Processed\nDeduction Date : 01/10/2026");
    const s = parseCpfStatementText(text)!;
    expect(s).toMatchObject({ month: 9, year: 2026, companyName: "EXAMPLE PTE. LTD.", grandTotal: 2186 });
    expect(s.employees.map((e) => e.name)).toEqual(["JANE TAN", "JOHN LIM"]);
  });
  it("refuses a statement that does not add up, never guesses", () => {
    expect(parseCpfStatementText(statement([ROWS[0]]))).toBeNull(); // a row is missing
    expect(parseCpfStatementText(statement([ROWS[0].replace("4,500.00", "4,600.00"), ROWS[1]]))).toBeNull(); // wage misread
    expect(parseCpfStatementText(statement([ROWS[0].replace("900.00", "901.00"), ROWS[1]]))).toBeNull(); // CPF misread
    expect(parseCpfStatementText(statement([ROWS[0], ROWS[1].replace("2.", "3.")]))).toBeNull(); // S/N skips
    expect(parseCpfStatementText("some other document")).toBeNull();
  });
});

describe("readCpfStatementPdf", () => {
  it("reads a real PDF file", async () => {
    const doc = new jsPDF({ orientation: "landscape" });
    [...HEAD, ...ROWS, TOTAL].forEach((l, i) => doc.text(l, 10, 10 + i * 8));
    const s = await readCpfStatementPdf(Buffer.from(doc.output("arraybuffer")));
    expect(s?.employees.map((e) => e.name)).toEqual(["JANE TAN", "JOHN LIM"]);
  });
  it("returns null for a file that is not a readable PDF", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readCpfStatementPdf(Buffer.from("%PDF-broken"))).toBeNull();
    log.mockRestore();
  });
});

describe("describeClaudeAuthError", () => {
  it("explains a revoked access token (25 Dec 2026)", () => {
    expect(describeClaudeAuthError("Failed to authenticate. API Error: 401 OAuth access token has been revoked.")).toContain("Settings → Credentials");
  });
});

describe("cpfFileProblem (26 Dec 2026)", () => {
  const pdf = (lines: string[]) => {
    const doc = new jsPDF({ orientation: "landscape" });
    lines.forEach((l, i) => doc.text(l, 10, 10 + i * 8));
    return Buffer.from(doc.output("arraybuffer"));
  };
  it("refuses a file that is not a PDF, or a PDF of something else", async () => {
    expect(await cpfFileProblem(Buffer.from("junk"))).toContain("not a PDF");
    expect(await cpfFileProblem(pdf(["Invoice 123", "Total 50.00"]))).toContain("not a CPF statement");
  });
  it("lets through a statement, also one whose figures do not add up, and a scan without text", async () => {
    expect(await cpfFileProblem(pdf([...HEAD, ...ROWS, TOTAL]))).toBeNull();
    expect(await cpfFileProblem(pdf([...HEAD, ROWS[0], TOTAL]))).toBeNull();
    expect(await cpfFileProblem(pdf([]))).toBeNull();
  });
});
