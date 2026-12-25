import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Bot } from "lucide-react";
import { AgentJobsTable } from "@/components/ai-agents/agent-jobs-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { agentProfile } from "@/lib/agent-profiles";
import { getWorkflowAdmin } from "@/lib/workflow-access";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Profile of one AI agent (Alfred, 26 Dec 2026). Admin only, like Schedules; the facts are in src/lib/agent-profiles.ts. */
export default async function AgentProfilePage({ params }: { params: Promise<{ agent: string }> }) {
  const who = await getWorkflowAdmin();
  if (!who.allowed) redirect("/dashboard");
  const { agent } = await params;
  const a = agentProfile(agent);
  if (!a) notFound();
  const details: [string, React.ReactNode][] = [
    ["Employee ID", a.employeeId],
    ["Department", <span key="d" className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", a.tone.soft, a.tone.text)}>{a.department}</span>],
    ["Platform", a.platform],
    ["Server", a.host],
    ["Reached on", a.channels.join(", ") || "Not filled in yet"],
  ];
  return (
    <div className="space-y-5">
      <Link href="/ai-agents" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> AI Agents</Link>
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary"><Bot className="h-8 w-8" /></span>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">{a.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-400">
            <span className="rounded-full border border-primary/40 px-2 text-xs font-medium leading-5 text-primary">AI Agent</span>
            {a.employeeId} · {a.department}
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-gray-800 bg-gray-950">
          <CardHeader><CardTitle className="text-base text-white">Details</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-2.5 text-sm">
              {details.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className="text-gray-400">{label}</dt>
                  <dd className="text-right font-medium text-white">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card className="border-gray-800 bg-gray-950">
          <CardHeader><CardTitle className="text-base text-white">Job responsibilities</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm text-gray-300">
            {a.about && <p>{a.about}</p>}
            {a.duties.length > 0
              ? <ul className="list-disc space-y-1.5 pl-5">{a.duties.map((d) => <li key={d}>{d}</li>)}</ul>
              : <p className="text-gray-400">Not filled in yet</p>}
          </CardContent>
        </Card>
      </div>
      <AgentJobsTable agents={[a]} single />
    </div>
  );
}
