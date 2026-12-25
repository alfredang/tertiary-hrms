"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  EXECUTION_STATUS_LABELS, formatDuration, formatWhen,
  type ExecutionStatus, type ExecutionStep, type StepStatus, type WorkflowExecution,
} from "@/lib/workflow-execution-rule";

const STATUS_STYLE: Record<ExecutionStatus, { chip: string; dot: string }> = {
  completed: { chip: "bg-green-900 text-green-200", dot: "bg-green-500" },
  processing: { chip: "bg-blue-900 text-blue-200", dot: "bg-blue-500 animate-pulse motion-reduce:animate-none" },
  failed: { chip: "bg-red-900 text-red-200", dot: "bg-red-500" },
};
const STEP_STYLE: Record<StepStatus, { icon: string; label: string; box: string; mark: string }> = {
  completed: { icon: "✓", label: "Completed", box: "border-green-500 bg-gray-950", mark: "bg-green-700 text-on-color" },
  failed: { icon: "✕", label: "Failed", box: "border-red-500 bg-red-900", mark: "bg-red-600 text-on-color" },
  processing: { icon: "…", label: "Processing", box: "border-blue-500 bg-gray-950", mark: "bg-blue-600 text-on-color" },
  waiting: { icon: "", label: "Not reached", box: "border-dashed border-gray-700 bg-gray-950", mark: "border border-gray-600" },
  skipped: { icon: "–", label: "Not needed", box: "border-gray-800 bg-gray-900", mark: "bg-gray-800 text-gray-300" },
};
const FILTERS = ["all", "completed", "processing", "failed"] as const;
const PAGE = 30;

function StepBox({ step, no, last }: { step: ExecutionStep; no: number; last: boolean }) {
  const style = STEP_STYLE[step.status];
  return (
    <li className="flex items-center gap-2">
      <div className={cn("w-56 self-stretch rounded-xl border-2 px-3 py-2", style.box)}>
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className={cn("mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold", style.mark)}>{style.icon}</span>
          <span className="min-w-0 text-sm font-semibold text-white">{no}. {step.name}</span>
        </div>
        <p className={cn("mt-1 text-[11px] font-semibold", step.status === "failed" ? "text-red-200" : "text-gray-400")}>
          {style.label}{step.at ? ` · ${formatWhen(step.at)}` : ""}
        </p>
        {step.detail && <p className={cn("mt-0.5 break-words text-xs", step.status === "failed" ? "text-red-200" : "text-gray-300")}>{step.detail}</p>}
      </div>
      {!last && <span aria-hidden="true" className="text-gray-500">→</span>}
    </li>
  );
}

function StepSummary({ e }: { e: WorkflowExecution }) {
  const bad = e.steps.filter((s) => s.status === "failed");
  const current = e.steps.find((s) => s.status === "processing");
  if (bad.length) return <span className="mt-1 block text-xs font-semibold text-red-400">Issue at: {bad.map((s) => s.name).join(", ")}</span>;
  if (current) return <span className="mt-1 block text-xs text-blue-400">Now at: {current.name}</span>;
  // Ended without its last step (e.g. no email address): say why, not "All steps done".
  const last = e.steps[e.steps.length - 1];
  if (last?.status === "skipped") return <span className="mt-1 block text-xs text-gray-400">{last.detail ?? "Not needed"}</span>;
  return <span className="mt-1 block text-xs text-green-400">All steps done</span>;
}

/** Execution tab: every run and every person's record, newest first; a row opens to its steps. */
export function WorkflowExecutions({ list, problem, loading, onRefresh }: {
  list: WorkflowExecution[]; problem: string | null; loading: boolean; onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  const counts = useMemo(() => {
    const c = { all: list.length, completed: 0, processing: 0, failed: 0 };
    for (const e of list) c[e.status] += 1;
    return c;
  }, [list]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((e) => (filter === "all" || e.status === filter) && (!q || `${e.title} ${e.subtitle ?? ""} ${e.trigger}`.toLowerCase().includes(q)));
  }, [list, filter, search]);

  return (
    <div className="space-y-3">
      {problem && <p role="alert" className="rounded-lg bg-red-900 px-3 py-2 text-sm text-red-200">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f} type="button" aria-pressed={filter === f}
            onClick={() => { setFilter(f); setShown(PAGE); }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold",
              filter === f ? "border-primary bg-primary text-on-color" : "border-gray-800 bg-gray-950 text-gray-300 hover:bg-gray-900",
            )}
          >
            {f === "all" ? "All" : EXECUTION_STATUS_LABELS[f]} ({counts[f]})
          </button>
        ))}
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <Input
            type="search" value={search} placeholder="Search name or month" aria-label="Search the executions"
            onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }}
            className="h-9 border-gray-800 bg-gray-950 text-white sm:w-60"
          />
          <Button size="sm" variant="outline" onClick={onRefresh} disabled={loading}>
            {loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}
            Refresh
          </Button>
        </div>
      </div>

      <Card className="overflow-x-auto border-gray-800 bg-gray-950">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-wide text-gray-400">
              {["Status", "Execution", "Start Time", "End Time", "Duration", "Steps"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-gray-400">{list.length ? "No execution matches." : "No executions yet. Each one is listed here from the moment it starts."}</td></tr>
            )}
            {rows.slice(0, shown).map((e) => {
              const isOpen = open === e.id;
              const toggle = () => setOpen(isOpen ? null : e.id);
              return (
                <Fragment key={e.id}>
                  <tr onClick={toggle} className="cursor-pointer border-b border-gray-900 align-top hover:bg-gray-900">
                    <td className="px-3 py-2">
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold", STATUS_STYLE[e.status].chip)}>
                        <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", STATUS_STYLE[e.status].dot)} />
                        {EXECUTION_STATUS_LABELS[e.status]}
                      </span>
                    </td>
                    <td className="allow-wrap min-w-[14rem] px-3 py-2">
                      <button type="button" aria-expanded={isOpen} onClick={(ev) => { ev.stopPropagation(); toggle(); }} className="font-semibold text-white hover:underline">
                        <span aria-hidden="true" className="text-gray-400">{isOpen ? "▾ " : "▸ "}</span>{e.title}
                      </button>
                      {e.subtitle && <span className="block text-xs text-gray-300">{e.subtitle}</span>}
                      <span className="block text-xs text-gray-400">Started by: {e.trigger}</span>
                    </td>
                    <td className="px-3 py-2 text-gray-300">{formatWhen(e.startedAt) || "Not recorded"}</td>
                    <td className="px-3 py-2 text-gray-300">{formatWhen(e.finishedAt) || <span className="text-gray-400">{e.status === "processing" ? "In progress" : "Not recorded"}</span>}</td>
                    <td className="px-3 py-2 text-gray-300">
                      {formatDuration(e.durationMs) || "–"}{e.status === "processing" && e.durationMs !== null && <span className="text-gray-400"> so far</span>}
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex gap-1">
                        {e.steps.map((s, i) => (
                          <span key={i} title={`${s.name}: ${STEP_STYLE[s.status].label}`} className={cn("inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold", STEP_STYLE[s.status].mark)}>
                            {STEP_STYLE[s.status].icon}
                          </span>
                        ))}
                      </span>
                      <StepSummary e={e} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-gray-900">
                      <td colSpan={6} className="allow-wrap bg-gray-900 px-3 py-3">
                        <ol className="flex flex-wrap gap-x-2 gap-y-3">
                          {e.steps.map((s, i) => <StepBox key={i} step={s} no={i + 1} last={i === e.steps.length - 1} />)}
                        </ol>
                        {e.href && <Link href={e.href} className="mt-3 inline-block text-xs font-semibold text-blue-400 hover:underline">{e.hrefLabel ?? "Open the person's page"}</Link>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400">
        <span>Showing {Math.min(shown, rows.length)} of {rows.length}, newest first. Singapore time.</span>
        {rows.length > shown && <Button size="sm" variant="outline" onClick={() => setShown((n) => n + PAGE)}>Show more</Button>}
      </div>
    </div>
  );
}
