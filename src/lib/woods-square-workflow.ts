/**
 * Executions and status of the Woods Square Invite workflow (Alfred, 26 Dec 2026). Pure, no database; the loader
 * is src/lib/workflow-executions.ts. Every invite is a row in HabitapInviteLog, so past sends are read back from
 * it. Since 26 Dec 2026 each send is also logged (recordSendRun() in woods-square-scheduler.ts), which adds who
 * started it and the sends that failed before any invite was made.
 */
import { format, parse, parseISO } from "date-fns";
import { MONTH_NAMES } from "./month-names";
import { prettyDay, sgtDayKey } from "./probation";
import { coveringRange, HABITAP_DATE_FMT, SEND_DAY_OF_MONTH } from "./woods-square";
import type { ScheduleConfig } from "./woods-square-schedule";
import { buildExecution, runDetails, settleSteps, type FlowStatus, type RunRow, type WorkflowExecution } from "./workflow-execution-rule";

export const WOODS_SQUARE_JOB = "woods-square-invite";

export interface InviteRow {
  id: string;
  name: string;
  email: string;
  /** "01 Jan 2027" */
  fromDate: string;
  toDate: string;
  /** SENT | FAILED | SKIPPED (already had those dates) */
  status: string;
  error: string | null;
  createdAt: Date;
}

/** One send makes several events a minute or two apart; a longer pause is another send. */
const PAUSE_MS = 10 * 60_000;
const iso = (d: string) => format(parse(d, HABITAP_DATE_FMT, new Date()), "yyyy-MM-dd");
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const distinct = (rows: InviteRow[]) => new Set(rows.map((r) => r.email.toLowerCase())).size;
const SCHEDULE = `Schedule (${SEND_DAY_OF_MONTH}th, 12:00)`;

/** "January 2027" when the dates are one whole month, else null. */
function wholeMonth(from: string, to: string): string | null {
  const [y, m] = from.split("-").map(Number);
  return from.endsWith("-01") && to === format(new Date(y, m, 0), "yyyy-MM-dd") ? `${MONTH_NAMES[m - 1]} ${y}` : null;
}

/** Sent in the first minutes after 12:00 on the 15th, for the whole of the next month: the monthly send. */
function looksScheduled(at: Date, from: string, to: string): boolean {
  const sgt = new Date(at.getTime() + 8 * 3600_000);
  const next = new Date(Date.UTC(sgt.getUTCFullYear(), sgt.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  return sgt.getUTCDate() === SEND_DAY_OF_MONTH && sgt.getUTCHours() === 12 && sgt.getUTCMinutes() < 10 && from === next && !!wholeMonth(from, to);
}

function sendExecution(rows: InviteRow[], run: RunRow | null, now: Date): WorkflowExecution {
  const d = run ? runDetails(run) : {};
  const sent = rows.filter((r) => r.status === "SENT");
  const failed = rows.filter((r) => r.status === "FAILED");
  // Tried again in the same send and it went through: those days are covered now.
  const missing = failed.filter((f) => {
    const got = sent.filter((s) => s.email.toLowerCase() === f.email.toLowerCase()).map((s) => ({ from: parseISO(iso(s.fromDate)), to: parseISO(iso(s.toDate)) }));
    return !coveringRange(got, parseISO(iso(f.fromDate)), parseISO(iso(f.toDate)));
  });
  const from = rows.map((r) => iso(r.fromDate)).sort()[0] ?? null;
  const to = rows.map((r) => iso(r.toDate)).sort().pop() ?? null;
  const startedAt = run?.startedAt ?? rows[0].createdAt;
  const month = from && to ? wholeMonth(from, to) : typeof d.month === "string" ? wholeMonth(`${d.month}-01`, format(new Date(Number(d.month.slice(0, 4)), Number(d.month.slice(5)), 0), "yyyy-MM-dd")) : null;
  const test = d.mode === "test";
  const names = Array.from(new Set(missing.map((r) => r.name)));
  const partly = missing.every((m) => sent.some((r) => r.email.toLowerCase() === m.email.toLowerCase()));
  const problem = missing.length
    ? `${partly ? "Some dates were not sent to" : "Not sent to"} ${names.join(", ")}: ${missing[missing.length - 1].error ?? "no reason recorded"}`
    : run?.status === "FAILED" && (run.error || "The send failed; no reason was recorded.");
  const nobody = rows.length === 0 && !problem;
  const had = distinct(rows.filter((r) => r.status === "SKIPPED"));
  return buildExecution({
    id: run ? `run:${run.id}` : `send:${rows[0].id}`,
    title: `${test ? "Test: " : ""}${month ? `${month} invites` : from ? `Invites ${prettyDay(from)} to ${prettyDay(to)}` : "Invites"}`,
    subtitle: sent.length ? `${people(distinct(sent))} invited` : undefined,
    trigger: run ? (run.trigger === "MANUAL" ? (typeof d.by === "string" && d.by) || "Run Now" : SCHEDULE) : looksScheduled(startedAt, from!, to!) ? SCHEDULE : "Not recorded",
    kind: "run", startedAt, finishedAt: run?.finishedAt ?? rows[rows.length - 1].createdAt, now,
    href: "/woods-square", hrefLabel: "Open Woods Square Invite",
    steps: settleSteps([
      { name: "Send started", done: startedAt },
      {
        name: "Check who needs an invite", done: rows.length > 0, skipped: nobody ? "Nobody on the invite list" : rows.length === 0 && "Not recorded",
        detail: `${people(distinct(rows))}${had ? `; ${had} already had some or all of these dates` : ""}`,
      },
      {
        name: "Make the invites in Woods Square", failed: problem, done: sent.length > 0, skipped: "Nobody new to invite",
        detail: `${prettyDay(from)} to ${prettyDay(to)}, in periods of up to 7 days${failed.length ? ". The first try failed, the next one went through" : ""}`,
      },
      { name: "Tell each person", done: sent.length > 0, skipped: "Nobody new to tell", detail: "Woods Square emails the PIN; also a notice in the HRMS" },
    ]),
  });
}

/** Every send: the logged ones with their invites, then the older invites grouped into the sends they came from. */
export function woodsSquareExecutions(invites: InviteRow[], runs: RunRow[], now: Date = new Date()): WorkflowExecution[] {
  const rows = [...invites].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const used = new Set<string>();
  const logged = runs.map((run) => {
    const own = rows.filter((r) => !used.has(r.id) && r.createdAt >= run.startedAt && r.createdAt <= (run.finishedAt ?? now));
    own.forEach((r) => used.add(r.id));
    return sendExecution(own, run, now);
  });
  const groups: InviteRow[][] = [];
  for (const r of rows) {
    if (used.has(r.id)) continue;
    const last = groups[groups.length - 1];
    if (last && r.createdAt.getTime() - last[last.length - 1].createdAt.getTime() <= PAUSE_MS) last.push(r);
    else groups.push([r]);
  }
  return [...logged, ...groups.map((g) => sendExecution(g, null, now))];
}

/**
 * The monthly send has a timer of its own inside the HRMS. Stopped = turned off, in test mode, or two hours past
 * 12:00 on the 15th without this month's send.
 */
export function woodsSquareStatus(c: Pick<ScheduleConfig, "enabled" | "testMode" | "lastProdFiredAt">, now: Date = new Date()): FlowStatus {
  const lastRunAt = c.lastProdFiredAt;
  if (!c.enabled) return { state: "stopped", detail: "Turned off in Woods Square Invite → Manage.", lastRunAt };
  if (c.testMode) return { state: "stopped", detail: "In test mode in Woods Square Invite → Manage: it goes to the test people only.", lastRunAt };
  const month = sgtDayKey(now).slice(0, 7);
  const due = Date.parse(`${month}-${SEND_DAY_OF_MONTH}T12:00:00+08:00`);
  if (now.getTime() > due + 2 * 3600_000 && (!lastRunAt || sgtDayKey(new Date(lastRunAt)).slice(0, 7) < month)) {
    return { state: "stopped", detail: "This month's invites have not gone out. The HRMS keeps trying until the end of the month; an admin can also use Run now in Woods Square Invite → Manage.", lastRunAt };
  }
  return { state: "active", detail: "Running.", lastRunAt };
}
