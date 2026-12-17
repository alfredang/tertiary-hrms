"use client";

import { useState } from "react";
import { Download, Link2, Share2, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";

/**
 * Download PDF and Share on the organisation chart (Alfred, 17 Dec 2026).
 * Share → copy this page's link (people sign in to open it); admins can also copy a view-only
 * link that works without an account for 30 days (/api/org-chart/share).
 */
export function OrgChartActions({ pdfHref, canMakePublicLink }: { pdfHref: string; canMakePublicLink: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function copy(text: string, title: string, description: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title, description });
    } catch {
      // Clipboard blocked: show the link so it can be copied by hand.
      window.prompt("Copy this link", text);
    }
  }

  async function makePublicLink() {
    setBusy(true);
    try {
      const res = await fetch("/api/org-chart/share", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not make the link");
      const until = new Date(data.expires).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
      await copy(data.url, "View-only link copied", `Anyone with the link can view the chart until ${until}.`);
    } catch (err) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Could not make the link", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm">
        <a href={pdfHref} download>
          <Download className="mr-1.5 h-4 w-4" /> Download PDF
        </a>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" disabled={busy}>
            <Share2 className="mr-1.5 h-4 w-4" /> Share
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-gray-400">Share the organisation chart</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() => copy(`${window.location.origin}/org-chart`, "Link copied", "Colleagues sign in to the HRMS to open it.")}
          >
            <Link2 className="mr-2 h-4 w-4" />
            <div>
              <p>Copy link</p>
              <p className="text-[11px] text-gray-400">For colleagues: they sign in to open it</p>
            </div>
          </DropdownMenuItem>
          {canMakePublicLink && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void makePublicLink()}>
                <Globe className="mr-2 h-4 w-4" />
                <div>
                  <p>Copy view-only link</p>
                  <p className="text-[11px] text-gray-400">No sign-in needed; lapses after 30 days</p>
                </div>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
