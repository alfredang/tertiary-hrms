import { SESSION_ENDED_URL } from "@/lib/session-ended";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot, Building2, IdCard, Cpu, Network, Server } from "lucide-react";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { cn, hasAdminAccess } from "@/lib/utils";
import { agentProfiles, type AgentProfile } from "@/lib/agent-profiles";

export const dynamic = "force-dynamic";

/**
 * People → AI Agents (Alfred, 17 Dec 2026): one card per AI agent in the workforce, with its
 * ID, department, platform and server; a click opens its profile (26 Dec 2026). Admin only. The list is the org chart's (src/lib/org-chart.ts).
 */
export default async function AiAgentsPage() {
  if (!isDevAuthSkipped()) {
    const session = await auth();
    if (!session?.user) redirect(SESSION_ENDED_URL);
    if (!hasAdminAccess((session.user as { role?: string }).role ?? "STAFF")) redirect("/dashboard");
  }
  const agents = agentProfiles();
  const platforms = new Set(agents.map((a) => a.platform)).size;
  const servers = new Set(agents.map((a) => a.host)).size;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">People</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">AI Agents</h1>
          <p className="mt-1 text-sm text-gray-400">The AI agents working alongside the team, by department.</p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <Stat icon={Bot} label="AI agents" value={agents.length} />
            <Stat icon={Cpu} label="Platforms" value={platforms} />
            <Stat icon={Server} label="Servers" value={servers} />
          </div>
        </div>
        <Link
          href="/org-chart"
          className="inline-flex h-9 items-center rounded-md border border-gray-700 px-3 text-sm text-gray-200 hover:border-primary/60"
        >
          <Network className="mr-1.5 h-4 w-4" /> See them on the Org Chart
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {agents.map((a) => (
          <AgentCard key={a.name} agent={a} />
        ))}
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-800 bg-gray-950 px-2.5 py-1 text-gray-300">
      <Icon className="h-3.5 w-3.5 text-gray-500" />
      <span className="font-semibold text-white">{value}</span> {label}
    </span>
  );
}

function AgentCard({ agent }: { agent: AgentProfile }) {
  return (
    <Link href={agent.href} className={cn("block overflow-hidden rounded-2xl border bg-gray-950 shadow-sm transition-colors hover:border-primary/60", agent.tone.border)}>
      <div className={cn("h-1", agent.tone.bar)} />
      <div className="p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Bot className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight text-white">{agent.name}</p>
            <span className="mt-1 inline-block rounded-full border border-primary/40 px-2 text-[10px] font-medium leading-5 text-primary">
              AI Agent
            </span>
          </div>
        </div>
        <dl className="mt-4 space-y-2.5 text-sm">
          <Row icon={IdCard} label="Employee ID">{agent.employeeId}</Row>
          <Row icon={Building2} label="Department">
            <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", agent.tone.soft, agent.tone.text)}>{agent.department}</span>
          </Row>
          <Row icon={Cpu} label="Platform">{agent.platform}</Row>
          <Row icon={Server} label="Server">{agent.host}</Row>
        </dl>
      </div>
    </Link>
  );
}

function Row({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="inline-flex items-center gap-1.5 text-gray-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </dt>
      <dd className="text-right font-medium text-white">{children}</dd>
    </div>
  );
}
