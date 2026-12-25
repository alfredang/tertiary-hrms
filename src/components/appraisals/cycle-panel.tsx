"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Loader2, Plus, Send, Settings2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { templateProblems, type AppraisalTemplate, type CycleDates } from "@/lib/appraisal";
import { formsDay } from "@/lib/appraisal-forms-day";
import type { CycleOverview } from "@/lib/appraisal-overview";
import { prettyDay } from "@/lib/probation";
import { AppraisalTable } from "./appraisal-table";
import { RubricEditor } from "./rubric-editor";

function useCall() {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  async function call(name: string, url: string, body: unknown, ok: string): Promise<any | null> {
    setBusy(name);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "Please try again.");
      const sent = (out.forms ?? out.reminders) as { sent: string[]; failed: string[] } | undefined;
      if (sent?.failed.length) toast({ title: "Some emails were not sent", description: `${sent.failed.join(", ")}. The 08:30 run tries again.`, variant: "destructive" });
      else toast({ title: ok, ...(sent ? { description: sent.sent.length ? `Emailed: ${sent.sent.join(", ")}` : "Nobody needed an email." } : {}) });
      router.refresh();
      return out;
    } catch (e) {
      toast({ title: "Not done", description: e instanceof Error ? e.message : "Please try again.", variant: "destructive" });
      return null;
    } finally {
      setBusy(null);
    }
  }
  return { busy, call };
}

/** No appraisal for this year yet. */
export function NewCycle({ year }: { year: number }) {
  const { busy, call } = useCall();
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <p className="allow-wrap text-sm text-gray-300">
          The {year} appraisal has not been prepared. The HRMS prepares it by itself and sends the forms on {prettyDay(formsDay(year + 1))} at 08:30. Prepare it now to check the rubrics, dates and appraisers first; nothing is sent until then.
        </p>
        <Button disabled={!!busy} onClick={() => call("new", "/api/appraisals/cycles", { year }, `${year} appraisal prepared`)}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />} Prepare the {year} appraisal</Button>
      </CardContent>
    </Card>
  );
}

const DATES: { key: keyof CycleDates; label: string }[] = [
  { key: "periodStart", label: "Period from" }, { key: "periodEnd", label: "Period to" },
  { key: "scoreDue", label: "Appraisers score by" }, { key: "staffDue", label: "Staff sign by" }, { key: "closeDue", label: "Appraisers sign off by" },
];
const WEIGHTS: { key: keyof AppraisalTemplate["weights"]; label: string }[] = [
  { key: "job", label: "Job responsibilities" }, { key: "attitude", label: "Attitude" }, { key: "initiative", label: "Initiatives" }, { key: "goals", label: "Goals" },
];

/** One year's appraisal, for the directors: who is in it, how far it is, its dates and its shared rubric. */
export function CyclePanel({ cycle }: { cycle: CycleOverview }) {
  const { busy, call } = useCall();
  const url = `/api/appraisals/cycles/${cycle.id}`;
  const [settings, setSettings] = useState(false);
  const [adding, setAdding] = useState<string[] | null>(null);
  const draft = cycle.status === "DRAFT";
  const count = (s: string[]) => cycle.rows.filter((r) => s.includes(r.status)).length;
  const scores = cycle.rows.map((r) => Number(r.overall)).filter((n) => n > 0);
  const tiles = [
    { label: "People", value: cycle.rows.length },
    { label: "Scored", value: count(["STAFF_REVIEW", "SIGN_OFF", "COMPLETED"]) },
    { label: "Signed by staff", value: count(["SIGN_OFF", "COMPLETED"]) },
    { label: "Completed", value: count(["COMPLETED"]) },
    { label: "Average score / 10", value: scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2) : "–" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-white">{cycle.title}</h2>
        <Badge className={draft ? "border-gray-700 bg-gray-800 text-gray-200" : cycle.status === "OPEN" ? "border-green-800 bg-green-900 text-green-200" : "border-gray-700 bg-gray-800 text-gray-200"}>{draft ? "Prepared, not sent" : cycle.status === "OPEN" ? "Running" : "Closed"}</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {cycle.status !== "CLOSED" && <Button size="sm" variant="outline" onClick={() => setSettings(!settings)} aria-expanded={settings}><Settings2 className="mr-1 h-4 w-4" /> Settings</Button>}
          {cycle.status !== "CLOSED" && cycle.others.length > 0 && <Button size="sm" variant="outline" onClick={() => setAdding(adding ? null : [])} aria-expanded={!!adding}><Plus className="mr-1 h-4 w-4" /> Add people</Button>}
          {cycle.status === "OPEN" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => confirm("Email a reminder now to everyone an appraisal is waiting for?") && call("remind", url, { action: "REMIND" }, "Reminders sent")}><Bell className="mr-1 h-4 w-4" /> Send reminders</Button>}
          {draft && <Button size="sm" disabled={!!busy} onClick={() => confirm(`Send the ${cycle.year} forms to the appraisers now? The weights and shared items cannot change after this.`) && call("launch", url, { action: "LAUNCH" }, "Forms sent")}>{busy === "launch" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />} Send the forms now</Button>}
        </div>
      </div>
      {draft && <p className="allow-wrap text-sm text-gray-400">Nothing has been sent. The HRMS sends the forms by itself on {prettyDay(formsDay(cycle.year + 1))} at 08:30, or send them now. Open a person to check their rubric or change who appraises them.</p>}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map((t) => <div key={t.label} className="rounded-xl border border-gray-800 bg-card p-3"><dt className="text-xs text-gray-400">{t.label}</dt><dd className="mt-1 text-2xl font-bold tabular-nums text-white">{t.value}</dd></div>)}
      </dl>

      {adding && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Add people</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {cycle.others.map((o) => (
              <label key={o.id} className="flex items-center gap-2 text-sm text-gray-200">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={adding.includes(o.id)} onChange={(e) => setAdding(e.target.checked ? [...adding, o.id] : adding.filter((x) => x !== o.id))} /> {o.name}{o.note && <span className="text-xs text-gray-400">{o.note}</span>}
              </label>
            ))}
            <Button size="sm" disabled={!adding.length || !!busy} onClick={async () => (await call("add", url, { action: "ADD", employeeIds: adding }, "Added")) && setAdding(null)}>Add{cycle.status === "OPEN" ? " and email their forms" : ""}</Button>
          </CardContent>
        </Card>
      )}
      {settings && <CycleSettings cycle={cycle} busy={!!busy} save={async (b) => { if (await call("settings", url, b, "Settings saved")) setSettings(false); }} act={(action, ok) => call(action, url, { action }, ok)} />}

      <Card className="pt-2">
        <AppraisalTable
          rows={cycle.rows} notes={cycle.notes}
          actions={draft ? (r) => <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remove ${r.name}`} disabled={!!busy} onClick={() => confirm(`Remove ${r.name} from the ${cycle.year} appraisal?`) && call("remove", `/api/appraisals/${r.id}`, { action: "REMOVE" }, "Removed")}><Trash2 className="h-4 w-4" /></Button> : undefined}
        />
        {!cycle.rows.length && <p className="p-4 text-sm text-gray-400">Nobody is in this appraisal.</p>}
      </Card>
    </div>
  );
}

function CycleSettings({ cycle, busy, save, act }: { cycle: CycleOverview; busy: boolean; save: (body: unknown) => Promise<void>; act: (action: string, ok: string) => Promise<unknown> }) {
  const draft = cycle.status === "DRAFT";
  const [dates, setDates] = useState(cycle.dates);
  const [t, setT] = useState(cycle.template);
  const [questions, setQuestions] = useState(cycle.template.questions.map((q) => q.label).join("\n"));
  const problems = templateProblems(t);
  const template = (): AppraisalTemplate => ({
    ...t,
    questions: questions.split("\n").map((l) => l.trim()).filter(Boolean).map((label, i) => cycle.template.questions.find((q) => q.label === label) ?? { key: `q${i + 1}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 25)}`, label }),
  });
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Settings</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {DATES.map((d) => <Label key={d.key} className="block space-y-1.5">{d.label}<Input type="date" value={dates[d.key]} onChange={(e) => setDates({ ...dates, [d.key]: e.target.value })} /></Label>)}
        </div>
        {draft && (
          <>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Share of the overall score (%)</h3>
              <div className="grid gap-3 sm:grid-cols-4">
                {WEIGHTS.map((w) => <Label key={w.key} className="block space-y-1.5">{w.label}<Input type="number" min={0} max={100} value={t.weights[w.key]} onChange={(e) => setT({ ...t, weights: { ...t.weights, [w.key]: Math.round(Number(e.target.value)) || 0 } })} /></Label>)}
              </div>
              <p className="allow-wrap text-xs text-gray-400">For someone with no goals from last year, the share of the goals is spread over the other sections.</p>
              {problems.map((p) => <p key={p} className="text-sm text-red-400">{p}</p>)}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Items everyone is scored on</h3>
              <RubricEditor rubric={t.shared} sections={["ATTITUDE", "INITIATIVE"]} onChange={(shared) => setT({ ...t, shared })} />
            </div>
            <Label className="block space-y-1.5">Questions for the staff member, one per line (all optional to answer)<Textarea rows={5} value={questions} onChange={(e) => setQuestions(e.target.value)} /></Label>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || (draft && problems.length > 0)} onClick={() => save({ action: "SETTINGS", dates, ...(draft ? { template: template() } : {}) })}>Save settings</Button>
          {draft
            ? <Button size="sm" variant="ghost" className="ml-auto text-red-400" disabled={busy} onClick={() => confirm(`Delete the prepared ${cycle.year} appraisal? The HRMS prepares a new one in January.`) && act("DELETE", "Deleted")}>Delete this draft</Button>
            : <Button size="sm" variant="ghost" className="ml-auto text-red-400" disabled={busy} onClick={() => confirm("Close this year? Appraisals that are not completed stop where they are. You can reopen it.") && act("CLOSE", "Closed")}>Close this year</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

export function ReopenCycle({ id }: { id: string }) {
  const { busy, call } = useCall();
  return <Button size="sm" variant="outline" disabled={!!busy} onClick={() => call("reopen", `/api/appraisals/cycles/${id}`, { action: "REOPEN" }, "Reopened")}>Reopen this year</Button>;
}
