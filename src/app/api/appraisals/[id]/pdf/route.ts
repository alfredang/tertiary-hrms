import { NextRequest, NextResponse } from "next/server";
import { appraisalRoute } from "@/lib/appraisal-access";
import { appraisalPdf, viewAppraisal } from "@/lib/appraisal-actions";

export const dynamic = "force-dynamic";

// The signed PDF, for the staff member, their manager and the directors. Built from the record on each download.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return appraisalRoute(async (v) => {
    await viewAppraisal(id, v);
    const { filename, content } = await appraisalPdf(id);
    return new NextResponse(new Uint8Array(content), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, no-store" },
    });
  });
}
