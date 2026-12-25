import { Star } from "lucide-react";
import { AppraisalTable } from "@/components/appraisals/appraisal-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppraisalRow } from "@/lib/appraisal-overview";

/** Annual appraisals on the person page (Alfred, 26 Dec 2026). Admin only: the page renders it for nobody else. */
export function AppraisalsCard({ rows }: { rows: AppraisalRow[] }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Star className="h-4 w-4" /> Appraisals</CardTitle></CardHeader>
      <CardContent className="px-3">{rows.length ? <AppraisalTable rows={rows} by="year" /> : <p className="px-3 text-sm text-gray-400">None yet.</p>}</CardContent>
    </Card>
  );
}
