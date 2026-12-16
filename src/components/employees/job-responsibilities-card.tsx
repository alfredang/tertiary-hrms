"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { ClipboardList, Loader2, Pencil } from "lucide-react";

/**
 * Job Responsibilities on the person page (Alfred, 17 Dec 2026): the person's job functions as
 * bullet points. An admin edits them, one per line.
 */
export function JobResponsibilitiesCard({
  employeeId, title, initial, canEdit,
}: { employeeId: string; title: string | null; initial: string[]; canEdit: boolean }) {
  const { toast } = useToast();
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/responsibilities`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: text.split("\n") }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not save.");
      setItems(body.items);
      setEditing(false);
    } catch (e) {
      toast({ title: "Not saved", description: e instanceof Error ? e.message : "Could not save.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4" /> Job Responsibilities
          {title && <span className="text-sm font-normal text-gray-400">· {title}</span>}
        </CardTitle>
        {canEdit && !editing && (
          <Button variant="outline" size="sm" onClick={() => { setText(items.join("\n")); setEditing(true); }}>
            <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {editing ? (
          <>
            <p className="text-sm text-gray-400">One responsibility per line.</p>
            <Textarea rows={Math.max(6, text.split("\n").length + 1)} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={save} disabled={busy}>
                {busy && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />} Save
              </Button>
            </div>
          </>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-400">None listed yet.</p>
        ) : (
          <ul className="list-disc pl-5 space-y-1 text-sm text-gray-200 allow-wrap">
            {items.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
