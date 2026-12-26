import { SESSION_ENDED_URL } from "@/lib/session-ended";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppraisalTable } from "@/components/appraisals/appraisal-table";
import { CyclePanel, NewCycle, ReopenCycle } from "@/components/appraisals/cycle-panel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { appraisalYear } from "@/lib/appraisal";
import { getAppraisalViewer } from "@/lib/appraisal-access";
import { appraisalsOf, appraisedBy, loadCycle, waitingFor } from "@/lib/appraisal-overview";
import { prisma } from "@/lib/prisma";
import { sgtDayKey } from "@/lib/probation";
import { cn } from "@/lib/utils";
import { getViewMode } from "@/lib/view-mode";

export const dynamic = "force-dynamic";

// Annual appraisals (Alfred, 26 Dec 2026). Everyone sees what is waiting for them and their own; the directors, in
// the admin view, also see the whole year. Rules: src/lib/appraisal.ts, .claude/rules/appraisals.md.
export default async function AppraisalsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const viewer = await getAppraisalViewer();
  if (!viewer) redirect(SESSION_ENDED_URL);
  const me = viewer.employeeId;
  const director = viewer.isAdmin && (await getViewMode()) === "admin";
  const now = appraisalYear(sgtDayKey());
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked > 2000 && asked < 2101 ? asked : now;

  const [waiting, mine, scored, cycle, years] = await Promise.all([
    me ? waitingFor(me) : [],
    me ? appraisalsOf(me) : [],
    me && !director ? appraisedBy(me) : [],
    director ? loadCycle(year) : null,
    director ? prisma.appraisalCycle.findMany({ select: { year: true }, orderBy: { year: "desc" } }) : [],
  ]);
  const choices = Array.from(new Set([now, year, ...years.map((y) => y.year)])).sort((a, b) => b - a);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{director ? "Appraisals" : "My Appraisal"}</h1>
        <p className="allow-wrap mt-1 text-sm text-gray-400">
          {director ? "The appraiser scores and signs, the staff member adds feedback and signs, the appraiser signs off, and the PDF is emailed." : "Your manager scores your appraisal, you add your feedback and sign, and the signed PDF is emailed to you."}
        </p>
      </div>

      {waiting.length > 0 && (
        <Card className="border-primary">
          <CardHeader className="pb-2"><CardTitle className="text-lg">Waiting for you ({waiting.length})</CardTitle></CardHeader>
          <CardContent className="px-3"><AppraisalTable rows={waiting} /></CardContent>
        </Card>
      )}

      {director && (
        <>
          {choices.length > 1 && (
            <nav aria-label="Appraisal year" className="flex flex-wrap gap-2">
              {choices.map((y) => <Link key={y} href={`/appraisals?year=${y}`} aria-current={y === year ? "page" : undefined} className={cn("rounded-lg border px-3 py-1.5 text-sm", y === year ? "border-primary bg-primary text-on-color" : "border-gray-700 text-gray-200 hover:bg-gray-800")}>{y}</Link>)}
            </nav>
          )}
          {cycle ? <CyclePanel key={`${cycle.id}:${cycle.status}`} cycle={cycle} /> : <NewCycle year={year} />}
          {cycle?.status === "CLOSED" && <ReopenCycle id={cycle.id} />}
        </>
      )}

      {!director && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-lg">My appraisals</CardTitle></CardHeader>
          <CardContent className="px-3">{mine.length ? <AppraisalTable rows={mine} by="year" /> : <p className="allow-wrap px-3 text-sm text-gray-400">None yet. The forms go to the appraisers in the first week of January, and you get an email when yours is ready to review.</p>}</CardContent>
        </Card>
      )}
      {scored.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-lg">People I appraise</CardTitle></CardHeader>
          <CardContent className="px-3"><AppraisalTable rows={scored} /></CardContent>
        </Card>
      )}
    </div>
  );
}
