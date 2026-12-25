"use client";

import { useEffect, useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { Loader2, PenLine, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGN_LINK_MINUTES, SIGN_STATEMENT, type SignRole } from "@/lib/appraisal";
import { formatWhen } from "@/lib/workflow-execution-rule";
import { SignaturePad } from "./signature-pad";

export function Qr({ url, label }: { url: string; label: string }) {
  const svg = useMemo(() => renderSVG(url, { border: 2 }), [url]);
  // White in both themes: phones read dark on light.
  return <div role="img" aria-label={label} className="light h-44 w-44 shrink-0 overflow-hidden rounded-lg border border-gray-700 bg-on-color p-1 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * Sign on this page, or scan the QR code and sign on a phone. `version` changes when the form is edited: a code made
 * before that no longer works, so it is taken away.
 */
export function SignBox({ role, name, busy, version, button, onSign, onLink }: {
  role: SignRole; name: string; busy: boolean; version: number; button: string;
  onSign: (png: string) => void; onLink: () => Promise<{ url: string; expiresAt: string } | null>;
}) {
  const [png, setPng] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [making, setMaking] = useState(false);
  useEffect(() => setLink(null), [version]);

  return (
    <div className="space-y-4">
      <p className="allow-wrap text-sm text-gray-200">{SIGN_STATEMENT[role]}</p>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><PenLine className="h-4 w-4" /> Sign here</h3>
          <SignaturePad name={name} onChange={setPng} />
          <Button disabled={!png || busy} onClick={() => png && onSign(png)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{button}
          </Button>
        </div>
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><QrCode className="h-4 w-4" /> Or sign on your phone</h3>
          {link ? (
            <>
              <Qr url={link.url} label="QR code to sign on your phone" />
              <p className="allow-wrap text-sm text-gray-400">Scan it with your phone camera and sign there. It works once, until {formatWhen(link.expiresAt).slice(-8, -3)}. This page updates by itself.</p>
            </>
          ) : (
            <>
              <p className="allow-wrap text-sm text-gray-400">Shows a QR code for your own signature. It works once, for {SIGN_LINK_MINUTES} minutes, and needs no sign-in on the phone, so do not share it.</p>
              <Button variant="outline" disabled={making || busy} onClick={async () => { setMaking(true); setLink(await onLink()); setMaking(false); }}>
                {making ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <QrCode className="mr-2 h-4 w-4" />} Show QR code
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
