"use client";

import { useState } from "react";
import { Loader2, Lock, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { RECOMMENDATIONS, type Recommendation } from "@/lib/appraisal";
import type { AppraisalDetail } from "@/lib/appraisal-actions";
import { RUBRIC_SECTIONS, type Criterion } from "@/lib/appraisal-rubric";
import { RubricEditor } from "./rubric-editor";

/** For the directors only: who appraises, the person's rubric, and the recommendation (never shown to the staff member). */
export function DirectorPanel({ a, managers, busy, act, call, onRemoved }: {
  a: AppraisalDetail; managers: { id: string; name: string }[]; busy: boolean;
  act: (name: string, body: Record<string, unknown>, ok: string) => Promise<boolean>; call: (body: unknown) => Promise<any>; onRemoved: () => void;
}) {
  const { toast } = useToast();
  const before = a.status === "MANAGER_REVIEW" && a.cycleStatus !== "CLOSED";
  const [rubric, setRubric] = useState<Criterion[] | null>(null);
  const [drafting, setDrafting] = useState<string | null>(null);
  const [rec, setRec] = useState({ recommendations: a.recommendations as Recommendation[], recommendationNote: a.recommendationNote ?? "", proposedIncrement: a.proposedIncrement ?? "", proposedBonus: a.proposedBonus ?? "" });
  const failed = (e: unknown) => toast({ title: "Not done", description: e instanceof Error ? e.message : "Please try again.", variant: "destructive" });

  async function draft(by: "RESPONSIBILITIES" | "CLAUDE") {
    setDrafting(by);
    try {
      setRubric((await call({ action: "DRAFT_RUBRIC", by })).rubric);
      toast({ title: "New rubric below", description: "Check it, then save it." });
    } catch (e) {
      failed(e);
    } finally {
      setDrafting(null);
    }
  }
  const toggle = (k: Recommendation) => setRec((r) => ({ ...r, recommendations: r.recommendations.includes(k) ? r.recommendations.filter((x) => x !== k) : [...r.recommendations, k] }));

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Lock className="h-4 w-4" /> For the directors</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        {before && (
          <>
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor="appraiser">Appraiser</Label>
              <Select value={a.reviewerId} disabled={busy} onValueChange={(managerId) => managerId !== a.reviewerId && confirm(`Change the appraiser?${a.cycleStatus === "OPEN" ? " The form is emailed to them now, and any scores drafted so far are cleared." : ""}`) && act("manager", { action: "SET_MANAGER", managerId }, "Appraiser changed")}>
                <SelectTrigger id="appraiser"><SelectValue /></SelectTrigger>
                <SelectContent>{managers.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Rubric</h3>
              <p className="allow-wrap text-sm text-gray-400">Made from the person&apos;s job responsibilities, with the shared items for attitude and initiatives. Claude is given the job title and responsibilities only, never the name.</p>
              <div className="flex flex-wrap gap-2">
                {!rubric && <Button size="sm" variant="outline" onClick={() => setRubric(a.rubric)}>Edit the rubric</Button>}
                <Button size="sm" variant="outline" disabled={!!drafting} onClick={() => draft("RESPONSIBILITIES")}>{drafting === "RESPONSIBILITIES" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Make again from job responsibilities</Button>
                <Button size="sm" variant="outline" disabled={!!drafting} onClick={() => draft("CLAUDE")}>{drafting === "CLAUDE" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />} Write with Claude</Button>
              </div>
              {rubric && (
                <>
                  <RubricEditor rubric={rubric} sections={RUBRIC_SECTIONS} onChange={setRubric} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => act("rubric", { action: "SET_RUBRIC", rubric }, "Rubric saved")}>Save rubric</Button>
                    <Button size="sm" variant="outline" onClick={() => setRubric(null)}>Cancel</Button>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {a.status !== "MANAGER_REVIEW" && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Recommendation</h3>
            <p className="allow-wrap text-sm text-gray-400">Seen by the directors only and never in the PDF. It changes no pay: to change a salary, use the Compensation card on the person&apos;s page.</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {(Object.keys(RECOMMENDATIONS) as Recommendation[]).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm text-gray-200"><input type="checkbox" className="h-4 w-4 accent-primary" checked={rec.recommendations.includes(k)} onChange={() => toggle(k)} /> {RECOMMENDATIONS[k]}</label>
              ))}
            </div>
            <div className="grid max-w-lg gap-3 sm:grid-cols-2">
              {rec.recommendations.includes("INCREMENT") && <Label className="space-y-1.5">Proposed increment ($ a month)<Input inputMode="decimal" value={rec.proposedIncrement} onChange={(e) => setRec({ ...rec, proposedIncrement: e.target.value })} /></Label>}
              {rec.recommendations.includes("BONUS") && <Label className="space-y-1.5">Proposed bonus ($)<Input inputMode="decimal" value={rec.proposedBonus} onChange={(e) => setRec({ ...rec, proposedBonus: e.target.value })} /></Label>}
            </div>
            <Textarea aria-label="Note on the recommendation" rows={2} maxLength={2000} placeholder="Note (optional)" value={rec.recommendationNote} onChange={(e) => setRec({ ...rec, recommendationNote: e.target.value })} />
            <Button size="sm" disabled={busy} onClick={() => act("recommend", { action: "RECOMMEND", form: { ...rec, proposedIncrement: rec.proposedIncrement.trim() || null, proposedBonus: rec.proposedBonus.trim() || null } }, "Recommendation saved")}>Save recommendation</Button>
          </div>
        )}

        {a.status !== "COMPLETED" && a.cycleStatus !== "CLOSED" && (
          <Button size="sm" variant="ghost" className="text-red-400" disabled={busy} onClick={async () => {
            if (!confirm(`Remove ${a.name} from this year's appraisal? Scores and feedback written so far are deleted.`)) return;
            try { await call({ action: "REMOVE" }); onRemoved(); } catch (e) { failed(e); }
          }}><Trash2 className="mr-1 h-4 w-4" /> Remove from this year</Button>
        )}
      </CardContent>
    </Card>
  );
}
