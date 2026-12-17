"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { BadgeCheck, GraduationCap, Loader2, ShieldAlert } from "lucide-react";
import { prettyDay, PROBATION_UNPAID_RULE, type CcpView } from "@/lib/probation";
import type { ProbationJson } from "@/lib/probation-store";

/**
 * Probation and Career Conversion Programme on the staff page (Alfred, 16 Dec 2026). Everyone who
 * can open the page sees the period and status; only an admin edits the dates, ticks CCP, or
 * passes / fails the probation (fail terminates the account, after a confirm step).
 */

export const PROBATION_BADGE: Record<ProbationJson["phase"], string> = {
  NONE: "bg-gray-900 text-gray-300 border-gray-800",
  EXEMPT: "bg-gray-900 text-gray-300 border-gray-800",
  NOT_STARTED: "bg-sky-900 text-sky-200 border-sky-800",
  ON_PROBATION: "bg-amber-900 text-amber-200 border-amber-800",
  REVIEW_DUE: "bg-red-900 text-red-200 border-red-800",
  PASSED: "bg-green-900 text-green-200 border-green-800",
  FAILED: "bg-red-900 text-red-200 border-red-800",
};

export const CCP_BADGE: Record<CcpView["phase"], string> = {
  NONE: "bg-gray-900 text-gray-300 border-gray-800",
  NOT_STARTED: "bg-sky-900 text-sky-200 border-sky-800",
  ACTIVE: "bg-indigo-900 text-indigo-200 border-indigo-800",
  OVER: "bg-gray-900 text-gray-300 border-gray-800",
};

interface Props {
  employeeId: string;
  employeeName: string;
  probation: ProbationJson;
  ccp: CcpView;
  /** The default probation length, for the hint under the dates. */
  defaultMonths: number;
  canEdit: boolean;
}

export function ProbationCcpCard({ employeeId, employeeName, probation: p0, ccp: c0, defaultMonths, canEdit }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [p, setP] = useState(p0);
  const [c, setC] = useState(c0);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(p0.start ?? "");
  const [end, setEnd] = useState(p0.end ?? "");
  const [confirmFail, setConfirmFail] = useState(false);
  const [editingCcp, setEditingCcp] = useState(false);
  const [ccpStart, setCcpStart] = useState(c0.start ?? "");
  const [ccpEnd, setCcpEnd] = useState(c0.end ?? "");

  async function call(key: string, method: "PATCH" | "POST", body: unknown, done: string): Promise<boolean> {
    setBusy(key);
    try {
      const res = await fetch(`/api/employees/${employeeId}/probation`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Could not save");
      setP(json.probation);
      setC(json.ccp);
      setStart(json.probation.start ?? "");
      setEnd(json.probation.end ?? "");
      setCcpStart(json.ccp.start ?? "");
      setCcpEnd(json.ccp.end ?? "");
      toast({ title: done });
      router.refresh();
      return true;
    } catch (e) {
      toast({ title: "Not saved", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const saveDates = async (reopen: boolean) => {
    if (await call("dates", "PATCH", { probationStart: start, probationEnd: end, ...(reopen ? { reopen: true } : {}) }, "Probation period saved")) setEditing(false);
  };
  const onProbation = p.phase === "ON_PROBATION" || p.phase === "REVIEW_DUE" || p.phase === "NOT_STARTED";
  const tone =
    p.phase === "REVIEW_DUE" || p.phase === "FAILED" ? "border-red-800 bg-red-950/30"
    : p.phase === "ON_PROBATION" || p.phase === "NOT_STARTED" ? "border-amber-800 bg-amber-950/30"
    : p.phase === "PASSED" ? "border-green-800 bg-green-950/20"
    : "border-gray-800 bg-gray-900/40";

  return (
    <Card className="bg-gray-950 border-gray-800" data-testid="probation-ccp-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-white">
          <ShieldAlert className="h-5 w-5" />
          Probation and CCP
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Probation */}
        <div className={`rounded-lg border p-4 space-y-3 ${tone}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-white">Probation</p>
            <Badge className={PROBATION_BADGE[p.phase]} data-testid="probation-badge">{p.label}</Badge>
          </div>

          {p.applies && p.start && p.end ? (
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-gray-400 text-xs">Start</p><p className="text-white font-medium">{prettyDay(p.start)}</p></div>
              <div><p className="text-gray-400 text-xs">End</p><p className="text-white font-medium">{prettyDay(p.end)}</p></div>
            </div>
          ) : null}

          <p className="text-sm text-gray-300 allow-wrap">{p.detail}</p>
          {p.phase === "NOT_STARTED" && <p className="text-xs text-gray-400 allow-wrap">{PROBATION_UNPAID_RULE}</p>}
          {p.decidedAt && (p.phase === "PASSED" || p.phase === "FAILED") && (
            <p className="text-xs text-gray-400">
              Decided {prettyDay(p.decidedAt.slice(0, 10))}{p.decidedBy ? ` by ${p.decidedBy}` : ""}
            </p>
          )}

          {canEdit && p.applies && p.phase !== "FAILED" && (
            <div className="space-y-3 pt-1">
              {editing ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-gray-300 text-xs">Probation start</Label>
                      <DatePicker id="probationStart" value={start} onChange={setStart} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-gray-300 text-xs">Probation end (last day)</Label>
                      <DatePicker id="probationEnd" value={end} onChange={setEnd} />
                    </div>
                  </div>
                  <p className="text-xs text-gray-400 allow-wrap">
                    The default is {defaultMonths} month{defaultMonths === 1 ? "" : "s"} from the start date. Move the end date to extend or shorten it.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={!start || !end || busy !== null} onClick={() => saveDates(!onProbation)}>
                      {busy === "dates" && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                      {onProbation ? "Save dates" : "Save and put on probation"}
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEditing(false)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {p.canDecide && !confirmFail && (
                    <>
                      <Button size="sm" className="bg-green-600 hover:bg-green-700 text-on-color" disabled={busy !== null}
                        onClick={() => call("pass", "POST", { action: "pass" }, `${employeeName} passed probation`)}>
                        {busy === "pass" && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                        Approve: Confirmed
                      </Button>
                      <Button size="sm" className="bg-red-600 hover:bg-red-700 text-on-color" disabled={busy !== null} onClick={() => setConfirmFail(true)}>
                        Reject: Terminated
                      </Button>
                    </>
                  )}
                  {!confirmFail && (
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEditing(true)}>
                      {onProbation ? "Edit dates" : "Put back on probation"}
                    </Button>
                  )}
                </div>
              )}

              {confirmFail && (
                <div className="rounded-md border border-red-800 bg-red-950/40 p-3 space-y-2">
                  <p className="text-sm text-red-200 allow-wrap">
                    Reject {employeeName}&apos;s probation? This terminates the account: they can no longer sign in to the HRMS or the apps.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" className="bg-red-600 hover:bg-red-700 text-on-color" disabled={busy !== null}
                      onClick={async () => { await call("fail", "POST", { action: "fail" }, `${employeeName} failed probation: account terminated`); setConfirmFail(false); }}>
                      {busy === "fail" && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                      Reject and terminate account
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirmFail(false)}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Career Conversion Programme */}
        <div className={`rounded-lg border p-4 space-y-3 ${c.phase === "ACTIVE" ? "border-indigo-800 bg-indigo-950/30" : "border-gray-800 bg-gray-900/40"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-white flex items-center gap-2"><GraduationCap className="h-4 w-4" />Career Conversion Programme (CCP)</p>
            {c.ccp && <Badge className={CCP_BADGE[c.phase]} data-testid="ccp-badge">{c.label}</Badge>}
          </div>

          <label className={`flex items-center gap-2 text-sm text-gray-200 ${canEdit ? "cursor-pointer" : ""}`}>
            <input
              type="checkbox"
              data-testid="ccp-checkbox"
              checked={c.ccp}
              disabled={!canEdit || busy !== null}
              onChange={(e) => call("ccp", "PATCH", { ccp: e.target.checked }, e.target.checked ? "CCP ticked" : "CCP removed")}
              className="h-4 w-4 rounded border-gray-700 bg-gray-900 text-primary focus:ring-primary"
            />
            <span>On the Career Conversion Programme</span>
            {busy === "ccp" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          </label>

          {c.ccp && c.start && c.end && (
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-gray-400 text-xs">CCP start</p><p className="text-white font-medium">{prettyDay(c.start)}</p></div>
              <div><p className="text-gray-400 text-xs">CCP end</p><p className="text-white font-medium">{prettyDay(c.end)}</p></div>
            </div>
          )}
          <p className="text-sm text-gray-300 allow-wrap">
            {c.ccp ? c.detail : "Not on the Career Conversion Programme."}
            {c.ccp && c.phase === "ACTIVE" ? <BadgeCheck className="inline h-4 w-4 ml-1 text-indigo-300" /> : null}
          </p>
          <p className="text-xs text-gray-400 allow-wrap">The CCP period is one year from the start date.</p>

          {canEdit && c.ccp && (
            editingCcp ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-gray-300 text-xs">CCP start</Label>
                    <DatePicker id="ccpStart" value={ccpStart} onChange={setCcpStart} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-gray-300 text-xs">CCP end (last day)</Label>
                    <DatePicker id="ccpEnd" value={ccpEnd} onChange={setCcpEnd} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={!ccpStart || !ccpEnd || busy !== null}
                    onClick={async () => { if (await call("ccpDates", "PATCH", { ccpStart, ccpEnd }, "CCP period saved")) setEditingCcp(false); }}>
                    {busy === "ccpDates" && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Save dates
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy !== null}
                    onClick={async () => { if (await call("ccpReset", "PATCH", { ccpStart: null, ccpEnd: null }, "CCP period reset to one year from the start date")) setEditingCcp(false); }}>
                    Reset to one year from start
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEditingCcp(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEditingCcp(true)}>Edit CCP dates</Button>
            )
          )}
        </div>
      </CardContent>
    </Card>
  );
}
