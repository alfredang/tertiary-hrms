import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ratingText, statusLabel } from "@/lib/appraisal";
import type { AppraisalRow } from "@/lib/appraisal-overview";
import { prettyDay } from "@/lib/probation";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  MANAGER_REVIEW: "border-amber-800 bg-amber-900 text-amber-200",
  STAFF_REVIEW: "border-blue-800 bg-blue-900 text-blue-200",
  SIGN_OFF: "border-amber-800 bg-amber-900 text-amber-200",
  COMPLETED: "border-green-800 bg-green-900 text-green-200",
};
export const AppraisalStatusBadge = ({ status, draft }: { status: string; draft?: boolean }) =>
  draft ? <Badge className="border-gray-700 bg-gray-800 text-gray-200">Not sent</Badge> : <Badge className={TONE[status]}>{statusLabel(status)}</Badge>;

/** One line per appraisal. `by` = lead with the year instead of the person. */
export function AppraisalTable({ rows, by = "person", notes = {}, actions }: { rows: AppraisalRow[]; by?: "person" | "year"; notes?: Record<string, string>; actions?: (r: AppraisalRow) => React.ReactNode }) {
  const draft = (r: AppraisalRow) => r.cycleStatus === "DRAFT";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-wide text-gray-400">
            <th className="px-3 py-2 font-medium">{by === "person" ? "Name" : "Appraisal"}</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Appraiser</th>
            <th className="px-3 py-2 font-medium">Due</th><th className="px-3 py-2 text-right font-medium">Score / 10</th><th className="px-3 py-2 font-medium">Rating</th>{actions && <th className="px-3 py-2"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-gray-900 last:border-0">
              <td className="px-3 py-2">
                <Link href={`/appraisals/${r.id}`} className="font-medium text-white hover:text-primary hover:underline">{by === "person" ? r.name : r.title}</Link>
                {by === "person" && <span className="ml-2 text-xs text-gray-400">{r.staffCode}{notes[r.staffCode] ? ` · ${notes[r.staffCode]}` : ""}</span>}
              </td>
              <td className="px-3 py-2"><AppraisalStatusBadge status={r.status} draft={draft(r)} />{r.cycleStatus === "OPEN" && !r.formSent && r.status === "MANAGER_REVIEW" && <span className="ml-2 text-xs text-red-400">Form not emailed</span>}</td>
              <td className="px-3 py-2 text-gray-300">{r.manager}</td>
              <td className={cn("px-3 py-2", r.overdue ? "text-red-400" : "text-gray-300")}>{r.due ? `${prettyDay(r.due)}${r.overdue ? " (late)" : ""}` : "–"}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums text-white">{r.overall ?? "–"}</td>
              <td className="px-3 py-2 text-gray-300">{r.rating ? ratingText(r.rating) : "–"}</td>
              {actions && <td className="px-3 py-2 text-right">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
