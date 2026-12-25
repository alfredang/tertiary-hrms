import { Fragment } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { AgentProfile } from "@/lib/agent-profiles";

/** "2026-12-26" → "26 Dec 2026". */
export const readDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The AI agents' own scheduled jobs, on Schedules (all agents) and on a profile (one agent, no heading rows). */
export function AgentJobsTable({ agents, single = false }: { agents: AgentProfile[]; single?: boolean }) {
  return (
    <section id="schedules" className="space-y-2">
      <h2 className="text-lg font-semibold text-white">{single ? "Scheduled jobs" : "AI Agents"}</h2>
      <p className="text-sm text-gray-400">
        {single ? "These jobs run" : "Jobs that run"} on the {single ? "agent's own server" : "agents' own servers"}, not in the HRMS, so their last run is not shown here. Times are in Singapore time.
      </p>
      <Card className="overflow-x-auto border-gray-800 bg-gray-950">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-wide text-gray-400">
              {["Job", "Task", "When"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {agents.map((a) => (
              <Fragment key={a.employeeId}>
                {!single && (
                  <tr className="border-b border-gray-900 bg-gray-900">
                    <td colSpan={3} className="px-3 py-1.5 text-xs font-semibold text-gray-300">
                      <Link href={a.href} className="hover:text-primary hover:underline">{a.name}</Link>
                      <span className="ml-2 font-normal text-gray-400">{a.employeeId}{a.jobsReadOn && ` · as set on ${readDay(a.jobsReadOn)}`}</span>
                    </td>
                  </tr>
                )}
                {a.jobs.map((j) => (
                  <tr key={j.title} className="border-b border-gray-900 last:border-0">
                    <td className="px-3 py-2 font-medium text-white">{j.title}</td>
                    <td className="allow-wrap min-w-[15rem] px-3 py-2 text-gray-300">{j.task}</td>
                    <td className="px-3 py-2 text-gray-300">{j.when}</td>
                  </tr>
                ))}
                {a.jobs.length === 0 && (
                  <tr className="border-b border-gray-900 last:border-0">
                    <td colSpan={3} className="px-3 py-2 text-gray-400">{a.jobsReadOn ? "No scheduled jobs" : "Not listed yet: the agent's server has not been read"}</td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
      {single && agents[0]?.jobsReadOn && <p className="text-xs text-gray-400">As set on {readDay(agents[0].jobsReadOn)}.</p>}
    </section>
  );
}
