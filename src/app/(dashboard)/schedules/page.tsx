import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { getScheduleConfig } from "@/lib/woods-square-schedule";
import { formatWhen, type FlowStatus } from "@/lib/workflow-execution-rule";
import { loadScheduleStatus } from "@/lib/workflow-executions";
import { nextDue, scheduleCategory, scheduleWords, WORKFLOW_SCHEDULES, type WorkflowSchedule } from "@/lib/workflow-schedules";

export const dynamic = "force-dynamic";

// Schedules (Alfred, 25 Dec 2026): every task the HRMS does by itself at a set time. Each row is an Agentic
// Workflow and shows the same time and status as its page; the one list is src/lib/workflow-schedules.ts.

/** Woods Square has a timer of its own inside the HRMS, so it does not depend on the outside schedule. */
async function woodsSquareStatus(): Promise<FlowStatus> {
  const c = await getScheduleConfig();
  if (!c.enabled) return { state: "stopped", detail: "Turned off in Woods Square → Manage.", lastRunAt: c.lastProdFiredAt };
  if (c.testMode) return { state: "stopped", detail: "In test mode in Woods Square → Manage: it goes to the test people only.", lastRunAt: c.lastProdFiredAt };
  return { state: "active", detail: "Running.", lastRunAt: c.lastProdFiredAt };
}

/** Without the seconds. */
const minutes = (iso: string) => formatWhen(iso).replace(/:\d\d$/, "");
const hrefOf = (s: WorkflowSchedule) => s.href ?? `/workflows/${s.workflow}?tab=execution`;

export default async function SchedulesPage() {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const now = new Date();
  const [statuses, holidays] = await Promise.all([
    Promise.all(WORKFLOW_SCHEDULES.map((s) => (s.workflow ? loadScheduleStatus(s, now) : woodsSquareStatus()))),
    prisma.publicHoliday.findMany({ where: { countryCode: "SG", date: { gte: new Date(now.getTime() - 86_400_000) } }, select: { date: true } }),
  ]);
  const holidayKeys = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const rows = WORKFLOW_SCHEDULES.map((s, i) => ({ s, status: statuses[i], next: nextDue(s, now, holidayKeys) }));
  const stopped = rows.filter((r) => r.status.state === "stopped").length;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Agentic Workflows</p>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Schedules</h1>
        <p className="mt-1 text-sm text-gray-400 sm:text-base">Tasks the HRMS does by itself at a set time. Times are in Singapore time.</p>
      </div>
      {stopped > 0 && (
        <p className="rounded-lg bg-red-900 px-3 py-2 text-sm text-red-200">
          {stopped} of {rows.length} tasks are stopped: they missed their last run or it failed. Each turns Active again after its next good run.
        </p>
      )}
      <Card className="overflow-x-auto border-gray-800 bg-gray-950">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-wide text-gray-400">
              {["Workflow", "Status", "Task", "When", "Next due", "Last run"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, status, next }, i) => (
              <Fragment key={s.id}>
                {scheduleCategory(s) !== (rows[i - 1] && scheduleCategory(rows[i - 1].s)) && (
                  <tr className="border-b border-gray-900 bg-gray-900"><td colSpan={6} className="px-3 py-1.5 text-xs font-semibold text-gray-300">{scheduleCategory(s)}</td></tr>
                )}
                <tr className="border-b border-gray-900 last:border-0">
                  <td className="px-3 py-2 font-medium text-white"><Link href={hrefOf(s)} className="hover:text-primary hover:underline">{s.title}</Link></td>
                  <td className="px-3 py-2" title={status.detail}>
                    {status.state === "active"
                      ? <Badge className="border-green-800 bg-green-900 text-green-200">Active</Badge>
                      : <Badge className="border-red-800 bg-red-900 text-red-200">Stopped</Badge>}
                  </td>
                  <td className="allow-wrap min-w-[15rem] px-3 py-2 text-gray-300">{s.task}</td>
                  <td className="allow-wrap min-w-[10rem] px-3 py-2 text-gray-300">{scheduleWords(s)}</td>
                  <td className="px-3 py-2 text-gray-300">{next ? minutes(next) : "–"}</td>
                  <td className="px-3 py-2 text-gray-300">{status.lastRunAt ? minutes(status.lastRunAt) : <span className="text-gray-400">Not recorded</span>}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-gray-400">Click a workflow to see its history. Several 08:30 tasks run together, so they share the same last run.</p>
    </div>
  );
}
