import { NextRequest, NextResponse } from "next/server";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { isWorkflowId } from "@/lib/workflow-execution-rule";
import { loadFlowStatus, loadWorkflowExecutions } from "@/lib/workflow-executions";

export const dynamic = "force-dynamic";

// GET /api/workflows/executions?workflow=<id> — the Execution tab's list and the status chip. Role ADMIN only.
export async function GET(req: NextRequest) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) return NextResponse.json({ error: "Only an admin can see the workflow executions." }, { status: 403 });
  const workflow = req.nextUrl.searchParams.get("workflow");
  if (!isWorkflowId(workflow)) return NextResponse.json({ error: "Unknown workflow." }, { status: 400 });
  try {
    const [executions, status] = await Promise.all([loadWorkflowExecutions(workflow), loadFlowStatus(workflow)]);
    return NextResponse.json({ executions, status });
  } catch (err) {
    console.error("[workflow-executions] load failed:", err);
    return NextResponse.json({ error: "Unable to read the executions." }, { status: 500 });
  }
}
