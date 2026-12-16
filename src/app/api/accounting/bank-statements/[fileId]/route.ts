import { NextRequest, NextResponse } from "next/server";
import { attachmentHeader } from "@/lib/cpf-submission-files";
import { downloadBankStatementFile } from "@/lib/bank-statement-files";
import { getFinanceActor } from "@/lib/finance-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/accounting/bank-statements/[fileId] — download one bank statement from the Drive folder.
// Admins and accountants only; serves nothing outside that folder.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const actor = await getFinanceActor();
  if (!actor.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { fileId } = await params;
  try {
    const file = await downloadBankStatementFile(fileId);
    if (!file) return NextResponse.json({ error: "Bank statement not found" }, { status: 404 });
    return new NextResponse(new Uint8Array(file.buffer), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": attachmentHeader(file.name),
        "Content-Length": String(file.buffer.length),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Bank statement download failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Download failed" }, { status: 502 });
  }
}
