import { notFound, redirect } from "next/navigation";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { isWorkflowId } from "@/lib/workflow-list";
import { loadFlowStatus, loadWorkflowExecutions } from "@/lib/workflow-executions";
import { WorkflowView } from "@/components/workflows/workflow-view";

export const dynamic = "force-dynamic";

// Every Agentic Workflow without extras of its own (Alfred, 25 Dec 2026); the list is src/lib/workflow-list.ts.
// Charts: src/lib/workflow-flows.ts. What an execution shows: request-workflow-rule.ts, job-workflow-rule.ts.

export default async function WorkflowPage({ params, searchParams }: { params: Promise<{ workflow: string }>; searchParams: Promise<{ tab?: string }> }) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const { workflow } = await params;
  if (!isWorkflowId(workflow)) notFound();
  const { tab } = await searchParams;
  const [executions, status] = await Promise.all([loadWorkflowExecutions(workflow), loadFlowStatus(workflow)]);
  return <WorkflowView id={workflow} initialTab={tab === "execution" ? "execution" : "workflow"} executions={executions} status={status} />;
}
