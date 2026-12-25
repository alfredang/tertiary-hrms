import { redirect } from "next/navigation";
import { CpfSubmissionPanel } from "@/components/payroll/cpf-submission-panel";
import { sessionCanViewCpfSubmissions } from "@/lib/cpf-submission-access";
import { callerCanEditPay } from "@/lib/pay-edit-gate";
import { getViewMode } from "@/lib/view-mode";

export const dynamic = "force-dynamic";

// CPF Submission (Alfred, 25 Dec 2026): upload a statement, and every past one, latest first.
// Admins and accountants see the list; only an admin, in the admin view, gets the upload.
// The payslips are checked against the statement on Process Payroll (/payroll/generate).
export default async function CpfSubmissionsPage() {
  if (!(await sessionCanViewCpfSubmissions())) redirect("/payroll");
  const canUpload = (await callerCanEditPay()) && (await getViewMode()) === "admin";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">CPF Submission</h1>
        <p className="text-sm sm:text-base text-gray-400 mt-1">
          {canUpload
            ? "Upload the month's CPF EZPay statement to create its payslips. Past statements are listed below."
            : "Every CPF EZPay statement uploaded for payroll, latest first. Payslips are generated from these."}
        </p>
      </div>
      <CpfSubmissionPanel canUpload={canUpload} />
    </div>
  );
}
