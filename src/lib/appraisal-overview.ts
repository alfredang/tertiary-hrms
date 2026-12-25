/** Lists of appraisals for the Appraisals page and the person page (rules: appraisal.ts). A score shows only once the manager has signed. */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { stepDue, type AppraisalTemplate, type CycleDates } from "./appraisal";
import { datesOf, loadCandidates, parties, templateOf } from "./appraisal-store";
import { sgtDayKey } from "./probation";

export interface AppraisalRow {
  id: string;
  title: string;
  cycleStatus: string;
  name: string;
  staffCode: string;
  manager: string;
  status: string;
  due: string | null;
  overdue: boolean;
  overall: string | null;
  rating: number | null;
  formSent: boolean;
}

async function rows(where: Prisma.AppraisalWhereInput): Promise<AppraisalRow[]> {
  const list = await prisma.appraisal.findMany({
    where, orderBy: { cycle: { year: "desc" } },
    select: { id: true, employeeId: true, reviewerId: true, status: true, overallScore: true, rating: true, formSentAt: true, cycle: true },
  });
  const people = await parties(list.flatMap((a) => [a.employeeId, a.reviewerId]));
  const today = sgtDayKey();
  return list
    .map((a) => {
      const due = a.cycle.status === "OPEN" ? stepDue(a.status, datesOf(a.cycle)) : null;
      return {
        id: a.id, title: a.cycle.title, cycleStatus: a.cycle.status, name: people.get(a.employeeId)?.name ?? "Unknown", staffCode: people.get(a.employeeId)?.employeeId ?? "",
        manager: people.get(a.reviewerId)?.name ?? "Unknown", status: a.status, due, overdue: !!due && due < today,
        overall: a.overallScore?.toFixed(2) ?? null, rating: a.rating, formSent: !!a.formSentAt,
      };
    })
    .sort((a, b) => b.title.localeCompare(a.title) || a.name.localeCompare(b.name));
}

/** What this person has to do now: score, sign off, or review their own. */
export const waitingFor = (employeeId: string) =>
  rows({ cycle: { status: "OPEN" }, OR: [{ reviewerId: employeeId, status: { in: ["MANAGER_REVIEW", "SIGN_OFF"] } }, { employeeId, status: "STAFF_REVIEW" }] });
/** Every appraisal of one person, except in a year still being prepared. */
export const appraisalsOf = (employeeId: string) => rows({ employeeId, cycle: { status: { not: "DRAFT" } } });
/** The ones this person scores (an appraiser who is not a director has no other list). */
export const appraisedBy = (employeeId: string) => rows({ reviewerId: employeeId, cycle: { status: { not: "DRAFT" } } });

export interface CycleOverview {
  id: string;
  year: number;
  title: string;
  status: string;
  dates: CycleDates;
  template: AppraisalTemplate;
  rows: AppraisalRow[];
  /** What to consider about someone ("On probation"), by staff code. */
  notes: Record<string, string>;
  /** Staff who are not in it. */
  others: { id: string; name: string; note: string | null }[];
}

export async function loadCycle(year: number): Promise<CycleOverview | null> {
  const c = await prisma.appraisalCycle.findUnique({ where: { year } });
  if (!c) return null;
  const dates = datesOf(c);
  const [list, candidates, inCycle] = await Promise.all([rows({ cycleId: c.id }), loadCandidates(dates.periodEnd), prisma.appraisal.findMany({ where: { cycleId: c.id }, select: { employeeId: true } })]);
  const ids = new Set(inCycle.map((a) => a.employeeId));
  return {
    id: c.id, year: c.year, title: c.title, status: c.status, dates, template: templateOf(c), rows: list,
    notes: Object.fromEntries(candidates.filter((x) => x.note && ids.has(x.e.id)).map((x) => [x.e.employeeId, x.note!])),
    others: candidates.filter((x) => !ids.has(x.e.id)).map((x) => ({ id: x.e.id, name: x.e.name, note: x.note })),
  };
}
