"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WORKFLOWS } from "@/lib/workflow-flows";
import { workflowCategory } from "@/lib/workflow-list";
import { formatWhen, type FlowStatus, type WorkflowExecution, type WorkflowId } from "@/lib/workflow-execution-rule";
import { scheduleWords, schedulesOf } from "@/lib/workflow-schedules";
import { WorkflowFlowChart } from "./workflow-flow-chart";
import { WorkflowExecutions } from "./workflow-executions";

export type WorkflowTab = "workflow" | "execution";
const STEP_MS = 1700;
const REFRESH_MS = 60_000;

/**
 * An Agentic Workflow page (Alfred, 25 Dec 2026, as in ai-lms-tms): title, then two tabs. Workflow = the
 * animated flow chart; Execution = the history. `children` go under the history (e.g. the send table).
 */
export function WorkflowView({ id, initialTab, executions, status: initialStatus, children }: {
  id: WorkflowId; initialTab: WorkflowTab; executions: WorkflowExecution[]; status: FlowStatus; children?: ReactNode;
}) {
  const info = WORKFLOWS[id];
  const schedules = schedulesOf(id);
  const [tab, setTab] = useState<WorkflowTab>(initialTab);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [list, setList] = useState(executions);
  const [status, setStatus] = useState(initialStatus);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // A server refresh (after "Send") brings new props.
  useEffect(() => { setList(executions); setStatus(initialStatus); }, [executions, initialStatus]);

  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
  }, []);
  useEffect(() => {
    if (!playing || tab !== "workflow") return;
    const timer = setInterval(() => setActive((i) => (i + 1) % (info.flow.length + 2)), STEP_MS);
    return () => clearInterval(timer);
  }, [playing, tab, info.flow.length]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/workflows/executions?workflow=${id}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || "Unable to read the executions.");
      setList(data.executions);
      setStatus(data.status);
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Unable to read the executions.");
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    if (tab !== "execution") return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [tab, load]);

  function show(next: WorkflowTab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "execution") url.searchParams.set("tab", "execution");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }

  const stopped = status.state === "stopped";
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Agentic Workflows · {workflowCategory(id)}</p>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{info.title}</h1>
        <p className="mt-1 text-sm text-gray-400 sm:text-base">{info.summary}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-900 px-2.5 py-0.5 text-xs font-semibold text-blue-200">Workflow updated: {info.updated}</span>
          {schedules.length > 0 && (
            <Link href="/schedules" title="Open Schedules" className="rounded-full bg-gray-900 px-2.5 py-0.5 text-xs font-semibold text-gray-300 hover:text-primary">
              Runs: {schedules.map(scheduleWords).join("; ")}
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={`${info.title} views`} className="inline-flex rounded-lg border border-gray-800 bg-gray-950 p-1">
          {(["workflow", "execution"] as const).map((t) => (
            <button
              key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`} onClick={() => show(t)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-semibold", tab === t ? "bg-primary text-on-color" : "text-gray-300 hover:bg-gray-900")}
            >
              {t === "workflow" ? "Workflow" : "Execution"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {tab === "workflow" && (
            <>
              <Button size="sm" variant="outline" onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</Button>
              <Button size="sm" variant="outline" onClick={() => { setActive(0); setPlaying(true); }}>Restart</Button>
            </>
          )}
          <span role="status" className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", stopped ? "bg-red-900 text-red-200" : "bg-green-900 text-green-200")}>
            <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-full", stopped ? "bg-red-500" : "animate-pulse bg-green-500 motion-reduce:animate-none")} />
            {stopped ? "Stopped" : "Active"}
          </span>
          {status.lastRunAt && <span className="text-xs text-gray-400">Last run {formatWhen(status.lastRunAt)}</span>}
        </div>
      </div>
      {stopped && <p className="rounded-lg bg-red-900 px-3 py-2 text-sm text-red-200">{status.detail}</p>}

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-4">
        {tab === "workflow" ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
              <span>Click any box to stop the animation there.</span>
              <span className="flex gap-2 sm:ml-auto">
                <span className="rounded-full bg-gray-900 px-2 py-0.5 text-gray-300">▭ Step</span>
                <span className="rounded-full bg-amber-900 px-2 py-0.5 text-amber-200">◆ Decision</span>
                <span className="rounded-full bg-red-900 px-2 py-0.5 text-red-200">Issue or rejection</span>
              </span>
            </div>
            <WorkflowFlowChart flow={info.flow} active={active} onPick={(i) => { setActive(i); setPlaying(false); }} />
          </>
        ) : (
          <>
            <WorkflowExecutions list={list} problem={problem} loading={loading} onRefresh={load} />
            {children}
          </>
        )}
      </div>
    </div>
  );
}
