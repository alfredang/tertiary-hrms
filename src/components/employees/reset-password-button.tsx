"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  employeeId: string;
  employeeName: string;
}

export function ResetPasswordButton({ employeeId, employeeName }: Props) {
  const [loading, setLoading] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [copied, setCopied] = useState(false);

  const handleReset = async () => {
    if (
      !confirm(
        `Give ${employeeName} a new temporary password? The current password stops working and they are signed out.`,
      )
    )
      return;
    setLoading(true);
    setTemporaryPassword("");
    setCopied(false);
    try {
      const res = await fetch(`/api/employees/${employeeId}/reset-password`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setTemporaryPassword(data.temporaryPassword ?? "");
      else alert(data.error ?? "Failed to reset password.");
    } catch {
      alert("Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
    } catch {
      // The password is on the screen to copy by hand.
    }
  };

  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        size="sm"
        onClick={handleReset}
        disabled={loading}
        className="border-gray-700 text-gray-400 hover:text-white"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
        ) : (
          <KeyRound className="h-3.5 w-3.5 mr-1.5" />
        )}
        Reset Password
      </Button>
      {temporaryPassword && (
        <div role="status" className="rounded-md border border-gray-700 p-3 text-sm text-gray-300 space-y-1">
          <div className="flex items-center gap-2">
            <span>Temporary password:</span>
            <code className="font-mono text-white select-all">{temporaryPassword}</code>
            <Button variant="ghost" size="sm" onClick={copy} aria-label="Copy the temporary password">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </div>
          <p className="text-xs text-gray-400">
            Shown only once. Give it to {employeeName} in person or by phone, and ask them to change it in My Profile.
          </p>
        </div>
      )}
    </div>
  );
}
