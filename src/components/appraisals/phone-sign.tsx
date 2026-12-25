"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGN_STATEMENT, type SignRole } from "@/lib/appraisal";
import { SignaturePad } from "./signature-pad";

/** The page a phone opens from the QR code. */
export function PhoneSign({ token, role, signer }: { token: string; role: SignRole; signer: string }) {
  const [png, setPng] = useState<string | null>(null);
  const [state, setState] = useState<"ready" | "busy" | "done">("ready");
  const [error, setError] = useState("");

  async function submit() {
    setState("busy");
    setError("");
    try {
      const res = await fetch("/api/public/appraisal-sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, signature: png }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Not signed. Please try again.");
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Not signed. Please try again.");
      setState("ready");
    }
  }

  if (state === "done") {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center" role="status">
        <CheckCircle2 className="h-14 w-14 text-green-400" />
        <h2 className="text-xl font-bold text-white">Signed</h2>
        <p className="text-gray-400">Thank you, {signer}. You can close this page.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-gray-200">{SIGN_STATEMENT[role]}</p>
      <SignaturePad name={signer} onChange={setPng} />
      {error && <p role="alert" className="rounded-lg bg-red-900 px-3 py-2 text-sm text-red-200">{error}</p>}
      <Button className="h-12 w-full text-base" disabled={!png || state === "busy"} onClick={submit}>
        {state === "busy" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Sign as {signer}
      </Button>
    </div>
  );
}
