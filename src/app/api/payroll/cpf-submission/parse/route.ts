import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { callerName, requirePayEditor } from "@/lib/pay-edit-gate";
import { CPF_UPLOAD_JOB } from "@/lib/job-workflow-rule";
import { startUploadRun, updateUploadRun } from "@/lib/upload-run-log";
import { cpfFileProblem } from "@/lib/cpf-statement-text";
import { uploadPdfToFolder } from "@/lib/drive";
import { CPF_FILE_TAG, cpfFileName } from "@/lib/cpf-submission-files";
import {
  CPF_SUBMISSION_FOLDER_ID,
  getClaudeAuthToken,
  matchEmployee,
  parseCpfSubmissionPdf,
} from "@/lib/cpf-submission";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Pay-edit guardrail: only the admins may create or change payslips (src/lib/pay-edit-policy.ts).
async function isAuthorized(): Promise<boolean> {
  return (await requirePayEditor()) === null;
}

export async function POST(req: NextRequest) {
  // The upload is one run on the Execution tab of the CPF Submission workflow; the apply route finishes it.
  let runId: string | null = null;
  try {
    if (!(await isAuthorized())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    // A wrong file is refused here and never becomes a run; a CPF statement that fails later does.
    const problem = await cpfFileProblem(buffer);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    runId = await startUploadRun(CPF_UPLOAD_JOB, { stage: "read", file: file.name, by: await callerName() });

    const submission = await parseCpfSubmissionPdf({
      pdfBuffer: buffer,
      filename: file.name,
      // Only used when the statement cannot be read by rule.
      getAuthToken: getClaudeAuthToken,
    });

    await updateUploadRun(CPF_UPLOAD_JOB, runId, { details: { stage: "file", month: submission.month, year: submission.year, total: submission.employees.length } });

    // Archive the statement to the shared CPF Drive folder BEFORE any payroll
    // is written — the filed statement must be on record, so a failed archive
    // stops the run.
    let driveWebViewLink: string | null = null;
    let driveFileId: string | null = null;
    try {
      const uploaded = await uploadPdfToFolder(
        CPF_SUBMISSION_FOLDER_ID,
        cpfFileName(submission.month, submission.year),
        buffer,
        { replaceByName: true, appProperties: CPF_FILE_TAG },
      );
      driveWebViewLink = uploaded.webViewLink;
      driveFileId = uploaded.id;
    } catch (err) {
      console.error("CPF statement Drive upload failed:", err);
      await updateUploadRun(CPF_UPLOAD_JOB, runId, { status: "FAILED", error: err instanceof Error ? err.message : "Drive upload failed" });
      return NextResponse.json(
        {
          error:
            "Could not archive the PDF to the CPF Drive folder — payroll was not processed. " +
            (err instanceof Error ? err.message : "Drive upload failed"),
        },
        { status: 502 },
      );
    }

    const payPeriodStart = new Date(submission.year, submission.month - 1, 1);
    const payPeriodEnd = new Date(submission.year, submission.month, 0);

    // Also whoever has left since: a past month's statement still pays them for that month.
    const candidates = await prisma.employee.findMany({
      where: { OR: [{ status: "ACTIVE" }, { endDate: { gte: payPeriodStart } }] },
      select: { id: true, name: true, nric: true },
    });

    const existing = await prisma.payslip.findMany({
      where: { payPeriodStart, payPeriodEnd },
      select: { employeeId: true },
    });
    const existingIds = new Set(existing.map((p) => p.employeeId));

    const rows = submission.employees.map((row) => {
      const match = matchEmployee(row, candidates);
      const grossSalary = row.ordinaryWages + row.additionalWages;
      return {
        ...row,
        grossSalary,
        netSalary: grossSalary - row.employeeCpf,
        employeeId: match.employeeId,
        matchedName: match.employeeName,
        matchMethod: match.method,
        ambiguous: match.ambiguous,
        alreadyHasPayslip: match.employeeId ? existingIds.has(match.employeeId) : false,
      };
    });

    const matched = rows.filter((r) => r.employeeId).length;
    await updateUploadRun(CPF_UPLOAD_JOB, runId, {
      details: { stage: matched ? "write" : "match", matched, unmatched: rows.filter((r) => !r.employeeId).map((r) => r.name) },
      // With nobody matched the screen stops here, so nothing else would close the run.
      ...(matched ? {} : { status: "FAILED" as const, error: "Nobody on the statement was matched to the HRMS." }),
    });

    return NextResponse.json({
      runId,
      cpfSubmissionNo: submission.cpfSubmissionNo,
      companyName: submission.companyName,
      month: submission.month,
      year: submission.year,
      totals: {
        totalCpfContributions: submission.totalCpfContributions,
        totalSdl: submission.totalSdl,
        grandTotal: submission.grandTotal,
        ordinaryWages: rows.reduce((s, r) => s + r.ordinaryWages, 0),
        employeeCpf: rows.reduce((s, r) => s + r.employeeCpf, 0),
        employerCpf: rows.reduce((s, r) => s + r.employerCpf, 0),
      },
      counts: {
        total: rows.length,
        matched: rows.filter((r) => r.employeeId).length,
        unmatched: rows.filter((r) => !r.employeeId).length,
        existing: rows.filter((r) => r.alreadyHasPayslip).length,
      },
      rows,
      driveWebViewLink,
      // Recorded on every payslip written from this statement (apply route).
      driveFileId,
    });
  } catch (error) {
    console.error("Error parsing CPF submission:", error);
    await updateUploadRun(CPF_UPLOAD_JOB, runId, { status: "FAILED", error: error instanceof Error ? error.message : "The statement could not be read." });
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to parse the CPF statement",
      },
      { status: 500 },
    );
  }
}
