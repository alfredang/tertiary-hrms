import { redirect } from "next/navigation";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { loadFlowStatus, loadWorkflowExecutions } from "@/lib/workflow-executions";
import { WorkflowView } from "@/components/workflows/workflow-view";

export const dynamic = "force-dynamic";

// Agentic Workflow: Probation Confirmation (Alfred, 17 Dec 2026). The 08:30 SGT run emails the
// directors 7 days before a probation ends (src/lib/probation-store.ts, sendProbationReviews());
// Approve → Confirmed, Reject → Terminated (decideProbation()); the staff member is emailed the outcome.
// Workflow and Execution tabs as in ai-lms-tms (Alfred, 25 Dec 2026): the chart is src/lib/workflow-flows.ts.

export default async function ProbationConfirmationPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const { tab } = await searchParams;
  const [executions, status] = await Promise.all([loadWorkflowExecutions("probation-confirmation"), loadFlowStatus("probation-confirmation")]);
  return <WorkflowView id="probation-confirmation" initialTab={tab === "execution" ? "execution" : "workflow"} executions={executions} status={status} />;
}
