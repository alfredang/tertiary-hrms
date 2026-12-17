import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/prisma";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { WorkflowSteps } from "@/components/workflows/workflow-steps";
import { PROBATION_SELECT, probationPerson } from "@/lib/probation-store";
import { dayKey, prettyDay, probationApplies, probationReviewDate, probationView, sgtDayKey } from "@/lib/probation";

export const dynamic = "force-dynamic";

// Agentic Workflow: Probation Confirmation (Alfred, 17 Dec 2026). The 08:30 SGT run emails the
// directors 7 days before a probation ends (src/lib/probation-store.ts, sendProbationReviews());
// Approve → Confirmed, Reject → Terminated (decideProbation()); the staff member is emailed the outcome.

const STEPS = [
  "7 days before a staff member's probation ends, the directors (To tansc@, Cc angch@) get an email to review their performance, with Approve and Reject buttons.",
  "No decision yet: the email is sent again every 7 days. Until a director decides, leave and MC stay unpaid.",
  "Approve: the staff member's status changes to Confirmed. Paid annual leave and paid MC apply from then on.",
  "Reject (asked to confirm first): the status changes to Terminated and the account can no longer sign in.",
  "Either way the staff member is emailed the outcome, Cc the directors. A decision can also be made on the person's page.",
];

export default async function ProbationConfirmationPage() {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const today = sgtDayKey();

  const rows = await prisma.employee.findMany({
    where: { OR: [{ probationStatus: "ON_PROBATION" }, { probationDecidedAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }] },
    select: PROBATION_SELECT,
    orderBy: { probationEnd: "asc" },
  });
  const people = rows.filter((e) => probationApplies(probationPerson(e)));
  const open = people.filter((e) => e.probationStatus === "ON_PROBATION" && e.status !== "TERMINATED" && e.status !== "RESIGNED");
  const decided = people
    .filter((e) => e.probationStatus === "PASSED" || e.probationStatus === "FAILED")
    .filter((e) => e.probationDecidedAt)
    .sort((a, b) => (b.probationDecidedAt?.getTime() ?? 0) - (a.probationDecidedAt?.getTime() ?? 0));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Agentic Workflows</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">Probation Confirmation</h1>
        <p className="text-sm sm:text-base text-gray-400 mt-1">Ask the directors to confirm or end each probation, and tell the staff member.</p>
      </div>

      <WorkflowSteps steps={STEPS} schedule="Runs every morning at 08:30 (Singapore)" />

      <Card className="bg-gray-950 border-gray-800 overflow-x-auto">
        <div className="px-4 pt-4 pb-2 text-sm font-semibold text-white">On probation ({open.length})</div>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-400 border-b border-gray-800">
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Probation Start</th>
              <th className="px-3 py-2 font-medium">Probation End</th>
              <th className="px-3 py-2 font-medium">Review Email</th>
            </tr>
          </thead>
          <tbody>
            {open.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-400">Nobody is on probation.</td></tr>
            )}
            {open.map((e) => {
              const v = probationView(probationPerson(e), today);
              const reviewOn = probationReviewDate(v.end);
              const sent = e.probationReviewSentAt ? dayKey(new Date(e.probationReviewSentAt.getTime() + 8 * 3600_000)) : null;
              return (
                <tr key={e.id} className="border-b border-gray-900 last:border-0">
                  <td className="px-3 py-2 font-medium text-white">
                    <Link href={`/employees/${e.id}`} className="hover:text-primary">{e.name}</Link>
                  </td>
                  <td className="px-3 py-2">
                    {v.phase === "REVIEW_DUE" ? (
                      <Badge className="bg-red-900 text-red-200 border-red-800">Ended: decision due</Badge>
                    ) : (
                      <Badge className="bg-amber-900 text-amber-200 border-amber-800">Probation{v.daysLeft ? ` · ${v.daysLeft} day${v.daysLeft === 1 ? "" : "s"} left` : ""}</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-gray-300">{prettyDay(v.start)}</td>
                  <td className="px-3 py-2 text-gray-300">{prettyDay(v.end)}</td>
                  <td className="px-3 py-2 text-gray-300">
                    {sent ? `Sent ${prettyDay(sent)}` : reviewOn ? (reviewOn <= today ? "Goes out at the next 08:30 run" : `Goes out ${prettyDay(reviewOn)}`) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card className="bg-gray-950 border-gray-800 overflow-x-auto">
        <div className="px-4 pt-4 pb-2 text-sm font-semibold text-white">Decided in the last 6 months ({decided.length})</div>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-400 border-b border-gray-800">
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Outcome</th>
              <th className="px-3 py-2 font-medium">Probation End</th>
              <th className="px-3 py-2 font-medium">Decided</th>
              <th className="px-3 py-2 font-medium">By</th>
            </tr>
          </thead>
          <tbody>
            {decided.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-400">No decisions yet.</td></tr>
            )}
            {decided.map((e) => (
              <tr key={e.id} className="border-b border-gray-900 last:border-0">
                <td className="px-3 py-2 font-medium text-white">
                  <Link href={`/employees/${e.id}`} className="hover:text-primary">{e.name}</Link>
                </td>
                <td className="px-3 py-2">
                  {e.probationStatus === "PASSED" ? (
                    <Badge className="bg-green-900 text-green-200 border-green-800">Approved: Confirmed</Badge>
                  ) : (
                    <Badge className="bg-red-900 text-red-200 border-red-800">Rejected: Terminated</Badge>
                  )}
                </td>
                <td className="px-3 py-2 text-gray-300">{prettyDay(dayKey(e.probationEnd))}</td>
                <td className="px-3 py-2 text-gray-300">{prettyDay(e.probationDecidedAt ? dayKey(new Date(e.probationDecidedAt.getTime() + 8 * 3600_000)) : null)}</td>
                <td className="px-3 py-2 text-gray-300">{e.probationDecidedBy ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
