import Link from "next/link";
import { Bot, Server } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { agentPath, initials, type OrgAgentCard, type OrgDepartmentView, type OrgPersonCard } from "@/lib/org-chart";
import type { OrgChart } from "@/lib/org-chart-store";

/**
 * The organisation chart tree (Alfred, 17 Dec 2026): compact cards that never wrap, so a wide chart
 * scrolls to the right. Used by /org-chart and the view-only shared link.
 * canOpen: cards link to the person page (admins). shared: no photos, no server names.
 */
export function OrgChartView({ chart, canOpen = false, shared = false }: { chart: OrgChart; canOpen?: boolean; shared?: boolean }) {
  const { leaders, departments } = chart;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-gray-800 bg-gray-950 p-3 sm:p-4 overflow-x-auto">
        <div className="mx-auto flex w-max min-w-full flex-col items-center">
          {leaders.map((l, i) => (
            <div key={l.key} className="flex flex-col items-center">
              {i > 0 && <span aria-hidden className="h-5 w-px bg-gray-700" />}
              <LeaderCard card={l} canOpen={canOpen} top={i === 0} shared={shared} />
            </div>
          ))}
          <span aria-hidden className="h-5 w-px bg-gray-700" />
          <div className="flex items-start">
            {departments.map((d, i) => (
              <div key={d.id} className="relative flex flex-col items-center px-1.5 pt-5">
                <span aria-hidden className="absolute left-1/2 top-0 h-5 w-px bg-gray-700" />
                {i > 0 && <span aria-hidden className="absolute left-0 top-0 h-px w-1/2 bg-gray-700" />}
                {i < departments.length - 1 && <span aria-hidden className="absolute right-0 top-0 h-px w-1/2 bg-gray-700" />}
                <Department dept={d} canOpen={canOpen} shared={shared} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-gray-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-gray-600 bg-gray-800" /> Person</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-primary bg-primary/15" /> AI agent{shared ? "" : " (platform and server)"}</span>
        <span className="inline-flex items-center gap-1"><Tag>Intern</Tag> <Tag>Part Time</Tag></span>
        <span>Someone in two departments is shown in both. Scroll sideways to see every department.</span>
      </div>
    </div>
  );
}

function Tag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("shrink-0 whitespace-nowrap rounded-full border border-gray-700 px-1.5 text-[9px] font-medium leading-4 text-gray-300", className)}>
      {children}
    </span>
  );
}

function PersonAvatar({ card, size, shared }: { card: OrgPersonCard; size: string; shared: boolean }) {
  return (
    <Avatar className={cn(size, "shrink-0")}>
      {!shared && card.avatarUrl ? <AvatarImage src={card.avatarUrl} alt={card.name} className="object-cover" /> : null}
      <AvatarFallback className="bg-gray-800 text-[10px] font-semibold text-gray-200">{initials(card.name)}</AvatarFallback>
    </Avatar>
  );
}

function MaybeLink({ href, canOpen, className, children }: { href: string; canOpen: boolean; className: string; children: React.ReactNode }) {
  return canOpen ? (
    <Link href={href} className={cn(className, "transition-colors hover:border-primary/60")}>{children}</Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

function LeaderCard({ card, canOpen, top, shared }: { card: OrgPersonCard; canOpen: boolean; top: boolean; shared: boolean }) {
  return (
    <MaybeLink
      href={`/employees/${card.id}`}
      canOpen={canOpen}
      className={cn(
        "flex min-w-52 items-center gap-2.5 rounded-xl border bg-gray-900 px-3 py-2 shadow-sm",
        top ? "border-primary/60 ring-2 ring-primary/20" : "border-gray-700",
      )}
    >
      <PersonAvatar card={card} size={top ? "h-10 w-10" : "h-9 w-9"} shared={shared} />
      <div className="whitespace-nowrap">
        <p className={cn("font-semibold leading-tight text-white", top ? "text-base" : "text-sm")}>{card.name}</p>
        <p className="text-xs font-medium text-primary">{card.role}</p>
      </div>
    </MaybeLink>
  );
}

function Department({ dept, canOpen, shared }: { dept: OrgDepartmentView; canOpen: boolean; shared: boolean }) {
  const count = [
    dept.people ? `${dept.people} ${dept.people === 1 ? "person" : "people"}` : "",
    dept.agents ? `${dept.agents} AI ${dept.agents === 1 ? "agent" : "agents"}` : "",
  ].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-44 flex-col">
      <div className={cn("overflow-hidden rounded-lg border bg-gray-900", dept.tone.border)}>
        <div className={cn("h-0.5", dept.tone.bar)} />
        <div className={cn("px-2.5 py-1.5 text-center whitespace-nowrap", dept.tone.soft)}>
          <p className={cn("text-xs font-bold uppercase tracking-wide", dept.tone.text)}>{dept.name}</p>
          <p className="text-[10px] text-gray-400">{count}</p>
        </div>
      </div>
      <ul className="relative ml-2.5 space-y-1.5 border-l border-gray-700 pl-2.5 pt-2">
        {dept.members.map((m) => (
          <li key={m.key} className="relative">
            <span aria-hidden className="absolute -left-2.5 top-1/2 h-px w-2.5 bg-gray-700" />
            {m.kind === "agent" ? <AgentCard card={m} canOpen={canOpen} shared={shared} /> : <MemberCard card={m} canOpen={canOpen} shared={shared} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberCard({ card, canOpen, shared }: { card: OrgPersonCard; canOpen: boolean; shared: boolean }) {
  return (
    <MaybeLink href={`/employees/${card.id}`} canOpen={canOpen} className="flex items-center gap-2 rounded-lg border border-gray-800 bg-gray-900 px-2 py-1.5">
      <PersonAvatar card={card} size="h-7 w-7" shared={shared} />
      <div className="whitespace-nowrap pr-1">
        <p className="text-[13px] font-medium leading-tight text-white">{card.name}</p>
        <div className="flex items-center gap-1">
          {card.role && <span className="text-[11px] leading-tight text-gray-400">{card.role}</span>}
          {card.intern && !/intern/i.test(card.role) && <Tag>Intern</Tag>}
          {card.partTime && <Tag>Part Time</Tag>}
        </div>
      </div>
    </MaybeLink>
  );
}

function AgentCard({ card, canOpen, shared }: { card: OrgAgentCard; canOpen: boolean; shared: boolean }) {
  return (
    <MaybeLink href={agentPath(card.name)} canOpen={canOpen} className="flex items-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-2 py-1.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Bot className="h-4 w-4" />
      </span>
      <div className="whitespace-nowrap pr-1">
        <p className="flex items-center gap-1 text-[13px] font-medium leading-tight text-white">
          {card.name} <Tag className="border-primary/40 text-primary">AI Agent</Tag>
        </p>
        <p className="text-[11px] leading-tight text-gray-400">
          {card.platform}
          {!shared && (
            <span className="ml-1.5 inline-flex items-center gap-0.5 text-gray-500"><Server className="h-2.5 w-2.5" />{card.host}</span>
          )}
        </p>
      </div>
    </MaybeLink>
  );
}
