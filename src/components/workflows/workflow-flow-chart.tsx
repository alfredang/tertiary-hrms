"use client";

import { Fragment } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { FlowNode, FlowSystem } from "@/lib/workflow-flows";
import css from "./workflow-flow.module.css";

const SYSTEM_CHIP: Record<FlowSystem, string> = {
  HRMS: "bg-blue-900 text-blue-200",
  Schedule: "bg-gray-900 text-gray-300",
  Email: "bg-green-900 text-green-200",
  Director: "bg-amber-900 text-amber-200",
  Appraiser: "bg-amber-900 text-amber-200",
  Staff: "bg-blue-900 text-blue-200",
  Drive: "bg-gray-900 text-gray-300",
  QuickBooks: "bg-green-900 text-green-200",
  "Woods Square": "bg-teal-900 text-teal-200",
};
const ROW = "grid gap-3 md:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)]";

/** The flow down the middle, the other answer of each decision on the right. `active` is the step the animation is on. */
export function WorkflowFlowChart({ flow, active, onPick }: { flow: FlowNode[]; active: number; onPick: (i: number) => void }) {
  return (
    <Card className="overflow-x-auto border-gray-800 bg-gray-950 p-4 md:p-6">
      <div className={cn(ROW, "mb-4")}>
        <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Automatic flow</p>
        <span className="hidden md:block" />
        <p className="hidden text-xs font-bold uppercase tracking-wider text-gray-400 md:block">Otherwise</p>
      </div>
      {flow.map((node, i) => {
        const done = i < active;
        const isActive = i === active;
        const lit = done || isActive;
        const line = lit ? "bg-primary" : "bg-gray-700";
        const before = flow[i - 1];
        return (
          <Fragment key={`${i}-${node.title}`}>
            {i > 0 && (
              <div className={ROW} aria-hidden="true">
                <div className={cn("relative mx-auto h-9 w-0.5", line)}>
                  {before?.kind === "decision" && (
                    <span className="absolute left-2 top-2 text-[10px] font-bold uppercase text-green-400">{before.side?.label === "Yes" ? "No" : "Yes"}</span>
                  )}
                  {lit && <span className={cn(css.packet, "bg-primary")} />}
                </div>
              </div>
            )}
            <div className={cn(ROW, "items-center")}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-current={isActive ? "step" : undefined}
                className="group relative flex items-center justify-center self-stretch rounded-xl focus-visible:outline-none"
              >
                {node.kind === "decision" ? (
                  <>
                    {i > 0 && <span aria-hidden="true" className={cn(css.spine, line)} />}
                    {node.side && (
                      <>
                        <span aria-hidden="true" className={cn(css.stem, "hidden md:block", node.side.issue ? "bg-red-400" : "bg-gray-600")} />
                        <span aria-hidden="true" className={cn(css.stemLabel, "hidden text-[10px] font-bold uppercase md:block", node.side.issue ? "text-red-400" : "text-gray-400")}>
                          {node.side.label}
                        </span>
                      </>
                    )}
                    <span className={cn(css.diamond, "relative", isActive ? cn(css.diamondActive, "bg-primary") : "bg-amber-500 group-hover:bg-primary group-focus-visible:bg-primary")}>
                      <span className={cn(css.diamondInner, "bg-amber-900")}>
                        <span className="max-w-[9rem] text-center text-sm font-bold leading-tight text-amber-200">
                          {done && <span className="mr-1 text-green-400">✓</span>}
                          {node.title}
                        </span>
                      </span>
                    </span>
                  </>
                ) : (
                  <span
                    className={cn(
                      "block w-full max-w-md border-2 px-4 py-3 text-left transition-colors duration-500 group-hover:border-primary group-focus-visible:border-primary",
                      node.kind === "timer" ? "rounded-2xl border-dashed" : "rounded-xl",
                      node.kind === "end" ? "bg-green-900" : "bg-gray-950",
                      isActive ? cn(css.pulse, "border-primary") : done ? "border-green-500" : "border-gray-800",
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 text-sm font-bold text-white">
                        {done && <span className="mr-1 text-green-400">✓</span>}
                        {node.title}
                      </span>
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", SYSTEM_CHIP[node.system])}>{node.system}</span>
                    </span>
                    {node.lines && (
                      <span className="mt-1 block space-y-0.5 text-xs leading-snug text-gray-300">
                        {node.lines.map((l) => <span key={l} className="block">• {l}</span>)}
                      </span>
                    )}
                  </span>
                )}
              </button>

              {node.side ? (
                <span aria-hidden="true" className="hidden items-center md:flex">
                  <span className={cn("h-0.5 flex-1", node.side.issue ? "bg-red-400" : "bg-gray-600")} />
                  <span className={cn("-ml-1 text-xs", node.side.issue ? "text-red-400" : "text-gray-600")}>▶</span>
                </span>
              ) : (
                <span className="hidden md:block" />
              )}

              {node.side ? (
                <div
                  className={cn(
                    "rounded-xl px-3 py-2 ring-primary transition-shadow duration-500",
                    node.side.issue ? "bg-red-900" : "bg-gray-900",
                    isActive && "ring-2",
                  )}
                >
                  <p className={cn("text-xs font-bold", node.side.issue ? "text-red-200" : "text-white")}>{node.side.label} → {node.side.title}</p>
                  <ul className="mt-0.5 space-y-0.5 text-xs text-gray-300">
                    {node.side.lines.map((l) => <li key={l}>• {l}</li>)}
                  </ul>
                </div>
              ) : (
                <span className="hidden md:block" />
              )}
            </div>
          </Fragment>
        );
      })}
    </Card>
  );
}
