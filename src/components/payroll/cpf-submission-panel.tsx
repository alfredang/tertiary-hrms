"use client";

import { useState } from "react";
import { CpfSubmissionHistory } from "@/components/payroll/cpf-submission-history";
import { CpfSubmissionUpload } from "@/components/payroll/cpf-submission-upload";

/** Upload (admins only) with the past statements under it; the list reloads after an upload. */
export function CpfSubmissionPanel({ canUpload }: { canUpload: boolean }) {
  const [listKey, setListKey] = useState(0);
  return (
    <>
      {canUpload && <CpfSubmissionUpload onProcessed={() => setListKey((k) => k + 1)} />}
      <CpfSubmissionHistory refreshKey={listKey} />
    </>
  );
}
