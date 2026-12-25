"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { History, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { HISTORY_TYPES, HISTORY_TYPE_LABEL, money, payTitle, type HistoryItem, type HistoryType } from "@/lib/staff-history";
import { prettyDay, sgtDayKey } from "@/lib/probation";

/**
 * Staff History on the person page (Alfred, 25 Dec 2026): pay raises, job, status and probation
 * changes by the date they took effect. Admin only, because it holds pay: the page does not render
 * this card for anyone else and the API refuses them.
 */

/** Lines shown before "Show all". */
const FIRST = 6;

const TONE: Record<HistoryType, string> = {
  PAY: "bg-green-900 text-green-200 border-green-800",
  JOB: "bg-blue-900 text-blue-200 border-blue-800",
  STATUS: "bg-gray-800 text-gray-200 border-gray-700",
  PROBATION: "bg-amber-900 text-amber-200 border-amber-800",
  OTHER: "bg-gray-800 text-gray-200 border-gray-700",
};

interface Form {
  id: string | null;
  date: string;
  type: HistoryType;
  title: string;
  detail: string;
  amountFrom: string;
  amountTo: string;
}

const blank = (): Form => ({ id: null, date: sgtDayKey(), type: "PAY", title: "", detail: "", amountFrom: "", amountTo: "" });

export function StaffHistoryCard({ employeeId, intern, initial }: { employeeId: string; intern: boolean; initial: HistoryItem[] }) {
  const { toast } = useToast();
  const [items, setItems] = useState(initial);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST);
  const base = `/api/employees/${employeeId}/history`;
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  async function call(key: string, url: string, init: RequestInit) {
    setBusy(key);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not save the record.");
      setItems(body.history);
      return true;
    } catch (e) {
      toast({ title: "Not saved", description: e instanceof Error ? e.message : "Could not save the record.", variant: "destructive" });
      return false;
    } finally {
      setBusy(null);
    }
  }

  function edit(h: HistoryItem) {
    // A title made from the amounts is left empty, so it is made again if the amounts are corrected.
    const made = h.amountTo && ["Pay", "Allowance"].some((w) => payTitle(h.amountFrom, h.amountTo, w) === h.title);
    setForm({ id: h.id, date: h.date, type: h.type, title: made ? "" : h.title, detail: h.detail ?? "", amountFrom: h.amountFrom ?? "", amountTo: h.amountTo ?? "" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const { id, amountFrom, amountTo, ...rest } = form;
    const pay = form.type === "PAY";
    const body = { ...rest, ...(id ? { id } : {}), amountFrom: pay && amountFrom ? amountFrom : null, amountTo: pay && amountTo ? amountTo : null };
    if (await call("save", base, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) })) setForm(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4" /> {intern ? "Intern History" : "Staff History"}
        </CardTitle>
        {!form && (
          <Button size="sm" variant="outline" onClick={() => setForm(blank())}>
            <Plus className="mr-1 h-4 w-4" /> Add record
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-gray-400">
          Pay, job, status and probation changes saved in the HRMS are added here by themselves. Only the admins see this.
        </p>

        {form && (
          <form onSubmit={save} className="space-y-3 rounded-lg border border-gray-800 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="history-date">Effective date</Label>
                <Input id="history-date" type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="history-type">Type</Label>
                <Select value={form.type} onValueChange={(v) => set({ type: v as HistoryType })}>
                  <SelectTrigger id="history-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {HISTORY_TYPES.map((t) => <SelectItem key={t} value={t}>{HISTORY_TYPE_LABEL[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {form.type === "PAY" && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="history-from">Monthly amount before ($)</Label>
                    <Input id="history-from" type="number" min="0" step="0.01" value={form.amountFrom} onChange={(e) => set({ amountFrom: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="history-to">Monthly amount after ($)</Label>
                    <Input id="history-to" type="number" min="0" step="0.01" value={form.amountTo} onChange={(e) => set({ amountTo: e.target.value })} />
                  </div>
                </>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="history-title">What happened</Label>
              <Input
                id="history-title" maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })}
                placeholder={form.type === "PAY" ? "Leave empty to use the amounts" : "e.g. Promoted to Senior Executive"}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="history-detail">Details (optional)</Label>
              <Textarea id="history-detail" rows={2} maxLength={2000} value={form.detail} onChange={(e) => set({ detail: e.target.value })} />
            </div>
            {form.type === "PAY" && <p className="text-xs text-gray-400">This is a record only. To change the salary itself, use the Compensation card.</p>}
            <div className="flex gap-2">
              <Button size="sm" type="submit" disabled={busy !== null}>
                {busy === "save" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} {form.id ? "Save" : "Add"}
              </Button>
              <Button size="sm" type="button" variant="outline" disabled={busy !== null} onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </form>
        )}

        {items.length === 0 && <p className="text-sm text-gray-400">No history yet.</p>}
        <ol className="space-y-3">
          {shown.map((h, i) => (
            <li key={h.id ?? `record-${h.type}-${h.date}-${i}`} className="flex flex-col gap-1 border-b border-gray-800 pb-3 last:border-0 last:pb-0 sm:flex-row sm:gap-4">
              <span className="w-28 shrink-0 text-sm text-gray-400">{prettyDay(h.date)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-white">{h.title}</span>
                  <Badge variant="outline" className={TONE[h.type] ?? TONE.OTHER}>{HISTORY_TYPE_LABEL[h.type] ?? "Other"}</Badge>
                </div>
                {h.amountTo && (
                  <p className="text-sm text-gray-300">{h.amountFrom ? `${money(h.amountFrom)} → ${money(h.amountTo)} a month` : `${money(h.amountTo)} a month`}</p>
                )}
                {h.detail && <p className="whitespace-pre-wrap text-sm text-gray-400">{h.detail}</p>}
                {h.createdBy && <p className="text-xs text-gray-500">{h.auto ? `Saved by ${h.createdBy}` : `Added by ${h.createdBy}`}</p>}
              </div>
              {h.id && (
                <span className="flex shrink-0 gap-2">
                  <Button
                    size="sm" variant="outline" disabled={busy !== null} aria-label={`Edit ${h.title}`}
                    onClick={() => edit(h)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm" variant="outline" disabled={busy !== null} aria-label={`Delete ${h.title}`}
                    onClick={() => { if (window.confirm("Delete this record from the history?")) call(`del-${h.id}`, `${base}?recordId=${encodeURIComponent(h.id!)}`, { method: "DELETE" }); }}
                  >
                    {busy === `del-${h.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ol>
        {items.length > FIRST && (
          <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${items.length}`}</Button>
        )}
      </CardContent>
    </Card>
  );
}
