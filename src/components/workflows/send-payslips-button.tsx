"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Send a month's payslip emails now: all not sent yet, or one person's again. */
export function SendPayslipsButton({ month, employeeId, resend, label, disabled }: {
  month: string; employeeId?: string; resend?: boolean; label: string; disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function send() {
    if (resend && !window.confirm("Email this payslip again to the person, Bcc the directors?")) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/workflows/monthly-payslip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, employeeId, resend }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not send.");
      setNote(`${j.sent} sent${j.held?.length ? `, ${j.held.length} held: ${j.held.join("; ")}` : ""}${j.failed?.length ? `, ${j.failed.length} failed (${j.failed.join(", ")})` : ""}`);
      router.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant={resend ? "outline" : "default"} onClick={send} disabled={busy || disabled}>
        {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}
        {label}
      </Button>
      {note && <span className="text-xs text-gray-400">{note}</span>}
    </span>
  );
}
