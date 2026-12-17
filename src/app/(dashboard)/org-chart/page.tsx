import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot, Building2, Server, Users } from "lucide-react";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { prisma } from "@/lib/prisma";
import { cn, hasAdminAccess } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  buildOrgChart,
  initials,
  orgEmployeeIds,
  type OrgAgentCard,
  type OrgDepartmentView,
  type OrgPersonCard,
} from "@/lib/org-chart";

export const dynamic = "force-dynamic";

/**
 * Organisation chart (Alfred, 17 Dec 2026): CEO → Director → departments, people and AI agents
 * together. Everyone signed in can see it; admins can open a person's page from it.
 * The structure lives in src/lib/org-chart.ts.
 */
export default async function OrgChartPage() {
  let canOpen = true;
  if (!isDevAuthSkipped()) {
    const session = await auth();
    if (!session?.user) redirect("/login");
    canOpen = hasAdminAccess((session.user as { role?: string }).role ?? "STAFF");
  }

  const rows = await prisma.employee.findMany({
    where: { employeeId: { in: orgEmployeeIds() } },
    select: {
      id: true,
      employeeId: true,
      position: true,
      avatarUrl: true,
      status: true,
      employmentType: true,
      user: { select: { roles: true } },
    },
  });
  const { leaders, departments, totals } = buildOrgChart(
    rows.map((r) => ({ ...r, roles: r.user?.roles ?? [] })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">People</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Organisation Chart</h1>
          <p className="text-sm sm:text-base text-gray-400 mt-1">Who leads, each department, and the AI agents working alongside the team.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Stat icon={Users} label="People" value={totals.people} />
          <Stat icon={Bot} label="AI agents" value={totals.agents} />
          <Stat icon={Building2} label="Departments" value={totals.departments} />
        </div>
      </div>

      <div className="rounded-2xl border border-gray-800 bg-gray-950 p-4 sm:p-6 overflow-x-auto">
        <div className="mx-auto flex min-w-max flex-col items-center">
          {/* CEO, then Director, one above the other */}
          {leaders.map((l, i) => (
            <div key={l.key} className="flex flex-col items-center">
              {i > 0 && <span aria-hidden className="h-8 w-px bg-gray-700" />}
              <LeaderCard card={l} canOpen={canOpen} top={i === 0} />
            </div>
          ))}
          <span aria-hidden className="h-8 w-px bg-gray-700" />

          {/* Departments: one branch each */}
          <div className="flex items-start">
            {departments.map((d, i) => (
              <div key={d.id} className="relative flex w-56 flex-col items-center px-2 pt-8">
                <span aria-hidden className="absolute left-1/2 top-0 h-8 w-px bg-gray-700" />
                {i > 0 && <span aria-hidden className="absolute left-0 top-0 h-px w-1/2 bg-gray-700" />}
                {i < departments.length - 1 && <span aria-hidden className="absolute right-0 top-0 h-px w-1/2 bg-gray-700" />}
                <Department dept={d} canOpen={canOpen} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-gray-600 bg-gray-800" /> Person</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-dashed border-primary bg-primary/15" /> AI agent (platform and server)</span>
        <span className="inline-flex items-center gap-1.5"><Tag>Intern</Tag> <Tag>Part Time</Tag></span>
        <span>Someone in two departments is shown in both.</span>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-gray-800 bg-gray-950 px-3 py-1.5 text-gray-300">
      <Icon className="h-3.5 w-3.5 text-gray-500" />
      <span className="font-semibold text-white">{value}</span> {label}
    </span>
  );
}

function Tag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("shrink-0 whitespace-nowrap rounded-full border border-gray-700 px-1.5 py-px text-[10px] font-medium leading-4 text-gray-300", className)}>
      {children}
    </span>
  );
}

function PersonAvatar({ card, size }: { card: OrgPersonCard; size: string }) {
  return (
    <Avatar className={cn(size, "shrink-0")}>
      {card.avatarUrl ? <AvatarImage src={card.avatarUrl} alt={card.name} className="object-cover" /> : null}
      <AvatarFallback className="bg-gray-800 text-xs font-semibold text-gray-200">{initials(card.name)}</AvatarFallback>
    </Avatar>
  );
}

/** Wraps a card in a link to the person page for admins. */
function MaybeLink({ href, canOpen, className, children }: { href: string; canOpen: boolean; className: string; children: React.ReactNode }) {
  return canOpen ? (
    <Link href={href} className={cn(className, "transition-colors hover:border-primary/60")}>{children}</Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

function LeaderCard({ card, canOpen, top }: { card: OrgPersonCard; canOpen: boolean; top: boolean }) {
  return (
    <MaybeLink
      href={`/employees/${card.id}`}
      canOpen={canOpen}
      className={cn(
        "flex w-72 items-center gap-3 rounded-2xl border bg-gray-900 px-4 py-3 shadow-sm",
        top ? "border-primary/60 ring-2 ring-primary/20" : "border-gray-700",
      )}
    >
      <PersonAvatar card={card} size={top ? "h-14 w-14" : "h-12 w-12"} />
      <div className="min-w-0">
        <p className={cn("truncate font-semibold text-white", top ? "text-lg" : "text-base")}>{card.name}</p>
        <p className="text-sm font-medium text-primary">{card.role}</p>
      </div>
    </MaybeLink>
  );
}

function Department({ dept, canOpen }: { dept: OrgDepartmentView; canOpen: boolean }) {
  const count = [
    dept.people ? `${dept.people} ${dept.people === 1 ? "person" : "people"}` : "",
    dept.agents ? `${dept.agents} AI ${dept.agents === 1 ? "agent" : "agents"}` : "",
  ].filter(Boolean).join(" · ");
  return (
    <div className="flex w-full flex-col">
      <div className={cn("overflow-hidden rounded-xl border bg-gray-900", dept.tone.border)}>
        <div className={cn("h-1", dept.tone.bar)} />
        <div className={cn("px-3 py-2 text-center", dept.tone.soft)}>
          <p className={cn("text-sm font-bold uppercase tracking-wide", dept.tone.text)}>{dept.name}</p>
          <p className="text-[11px] text-gray-400">{count}</p>
        </div>
      </div>
      {/* Members hang off one line down the left */}
      <ul className="relative ml-4 mt-0 space-y-2 border-l border-gray-700 pb-1 pl-4 pt-3">
        {dept.members.map((m) => (
          <li key={m.key} className="relative">
            <span aria-hidden className="absolute -left-4 top-1/2 h-px w-4 bg-gray-700" />
            {m.kind === "agent" ? <AgentCard card={m} /> : <MemberCard card={m} canOpen={canOpen} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberCard({ card, canOpen }: { card: OrgPersonCard; canOpen: boolean }) {
  return (
    <MaybeLink
      href={`/employees/${card.id}`}
      canOpen={canOpen}
      className="flex items-center gap-2.5 rounded-xl border border-gray-800 bg-gray-900 px-2.5 py-2"
    >
      <PersonAvatar card={card} size="h-9 w-9" />
      <div className="min-w-0">
        <p className="text-sm font-medium leading-snug text-white">{card.name}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {card.role && <p className="text-xs leading-snug text-gray-400">{card.role}</p>}
          {card.intern && !/intern/i.test(card.role) && <Tag>Intern</Tag>}
          {card.partTime && <Tag>Part Time</Tag>}
        </div>
      </div>
    </MaybeLink>
  );
}

function AgentCard({ card }: { card: OrgAgentCard }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-primary/50 bg-primary/5 px-2.5 py-2">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Bot className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-white">
          {card.name} <Tag className="border-primary/40 text-primary">AI Agent</Tag>
        </p>
        <p className="truncate text-xs text-gray-400" title={`${card.role} · ${card.platform}`}>{card.platform}</p>
        <p className="flex items-center gap-1 truncate text-[11px] text-gray-500"><Server className="h-3 w-3" /> {card.host}</p>
      </div>
    </div>
  );
}
