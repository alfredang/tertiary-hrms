"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Check, Loader2, StickyNote, Trash2, Undo2 } from "lucide-react";

/**
 * Admin notes on the person page (Alfred, 16 Dec 2026): what the admins must remember for this
 * person, e.g. a pay deduction to make at month end. Only an admin sees or changes them; the page
 * does not render this card for anyone else and the API refuses them.
 */

export interface AdminNote {
  id: string;
  text: string;
  createdBy: string;
  createdAt: string;
  doneAt: string | null;
  doneBy: string | null;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });

export function AdminNotesCard({ employeeId, initial }: { employeeId: string; initial: AdminNote[] }) {
  const { toast } = useToast();
  const [notes, setNotes] = useState(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const open = notes.filter((n) => !n.doneAt).length;

  async function call(key: string, url: string, init: RequestInit) {
    setBusy(key);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not save the note.");
      setNotes(body.notes);
      return true;
    } catch (e) {
      toast({ title: "Not saved", description: e instanceof Error ? e.message : "Could not save the note.", variant: "destructive" });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const base = `/api/employees/${employeeId}/notes`;

  return (
    <Card className={open > 0 ? "border-amber-700" : undefined}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <StickyNote className="h-4 w-4" /> Admin Notes
        </CardTitle>
        {open > 0 && (
          <Badge variant="outline" className="bg-amber-900 text-amber-200 border-amber-800">
            {open} to do
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-gray-400">Only the admins see these notes. The person does not.</p>
        {notes.length === 0 && <p className="text-sm text-gray-400">No notes.</p>}
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-gray-800 p-3">
              <p className={`allow-wrap whitespace-pre-wrap text-sm ${n.doneAt ? "text-gray-500 line-through" : "text-white"}`}>{n.text}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-gray-400">
                  {n.createdBy}, {day(n.createdAt)}
                  {n.doneAt ? ` · Done by ${n.doneBy ?? "an admin"}, ${day(n.doneAt)}` : ""}
                </span>
                <span className="flex gap-2">
                  <Button
                    size="sm" variant="outline" disabled={busy !== null}
                    onClick={() => call(n.id, base, { method: "PATCH", body: JSON.stringify({ id: n.id, done: !n.doneAt }) })}
                  >
                    {busy === n.id ? <Loader2 className="h-4 w-4 animate-spin" /> : n.doneAt ? <Undo2 className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    <span className="ml-1">{n.doneAt ? "Not done" : "Mark done"}</span>
                  </Button>
                  <Button
                    size="sm" variant="outline" disabled={busy !== null} aria-label="Delete note"
                    onClick={() => { if (window.confirm("Delete this note?")) call(`del-${n.id}`, `${base}?noteId=${encodeURIComponent(n.id)}`, { method: "DELETE" }); }}
                  >
                    {busy === `del-${n.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note, e.g. a deduction to make in this month's pay" rows={2} maxLength={2000} />
          <Button
            size="sm" disabled={busy !== null || text.trim() === ""}
            onClick={async () => { if (await call("add", base, { method: "POST", body: JSON.stringify({ text }) })) setText(""); }}
          >
            {busy === "add" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Add note
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
