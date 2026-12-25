/**
 * Staff History, the rules (Alfred, 25 Dec 2026): what happened to a person over time (pay raises,
 * job, status and probation changes), newest first, by the date each change took effect. Pure
 * functions; the database side is src/lib/staff-history-store.ts.
 *
 * Joining, leaving and a probation decided before this feature are read from the employee record,
 * so they are never stored twice.
 */
import Decimal from "decimal.js";
import { dayKey, sgtDayKey } from "./probation";

export const HISTORY_TYPES = ["PAY", "JOB", "STATUS", "PROBATION", "OTHER"] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number];

export const HISTORY_TYPE_LABEL: Record<HistoryType, string> = {
  PAY: "Pay",
  JOB: "Job",
  STATUS: "Status",
  PROBATION: "Probation",
  OTHER: "Other",
};

type Money = string | number | { toString(): string } | null | undefined;
type Day = Date | string | null | undefined;

const dec = (v: Money) => new Decimal(v === null || v === undefined || v === "" ? 0 : v.toString());

/** One change to record. */
export interface HistoryChange {
  type: HistoryType;
  title: string;
  detail?: string | null;
  amountFrom?: string | null;
  amountTo?: string | null;
}

/** One line on the card. `id` is null when the line is read from the employee record. */
export interface HistoryItem {
  id: string | null;
  date: string;
  type: HistoryType;
  title: string;
  detail: string | null;
  amountFrom: string | null;
  amountTo: string | null;
  createdBy: string | null;
  /** Recorded by the system, not typed in by an admin. */
  auto: boolean;
}

/** "$3,500", or "$3,500.50" when there are cents. */
export function money(v: Money): string {
  const d = dec(v);
  return "$" + d.toNumber().toLocaleString("en-SG", { minimumFractionDigits: d.isInteger() ? 0 : 2, maximumFractionDigits: 2 });
}

/** "Pay raise: +$300 a month". `word` is "Allowance" for an intern, whose pay is never called pay. */
export function payTitle(from: Money, to: Money, word = "Pay"): string {
  const a = dec(from);
  const b = dec(to);
  if (a.isZero()) return `${word} set: ${money(b)} a month`;
  if (a.equals(b)) return `${word} unchanged: ${money(b)} a month`;
  return b.greaterThan(a) ? `${word} raise: +${money(b.minus(a))} a month` : `${word} reduced: -${money(a.minus(b))} a month`;
}

interface PayFields {
  basicSalary?: Money;
  allowances?: Money;
}

/** The pay changes between two salary records. A field left out of `after` was not changed. */
export function payChanges(before: PayFields | null | undefined, after: PayFields, intern: boolean): HistoryChange[] {
  const out: HistoryChange[] = [];
  const add = (from: Money, to: Money, word: string, detail: string) => {
    if (to === undefined || to === null || dec(from).equals(dec(to))) return;
    out.push({ type: "PAY", title: payTitle(from, to, word), detail, amountFrom: dec(from).toFixed(2), amountTo: dec(to).toFixed(2) });
  };
  if (!intern) add(before?.basicSalary, after.basicSalary, "Pay", "Base salary");
  add(before?.allowances, after.allowances, "Allowance", intern ? "Monthly allowance" : "On top of base salary");
  return out;
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On leave",
  TERMINATED: "Terminated",
  RESIGNED: "Resigned",
  INACTIVE: "Inactive",
};
export const EMPLOYMENT_LABEL: Record<string, string> = { FULL_TIME: "Full Time", PART_TIME: "Part Time", CONTRACT: "Contract", INTERN: "Intern" };
const LEFT = ["TERMINATED", "RESIGNED", "INACTIVE"];

interface JobFields {
  status?: string | null;
  position?: string | null;
  employmentType?: string | null;
  department?: string | null;
}

/** Status, job title, employment type and department changes. A field left out of `after` was not changed. */
export function jobChanges(before: JobFields, after: JobFields): HistoryChange[] {
  const out: HistoryChange[] = [];
  const add = (type: HistoryType, name: string, from: string | null | undefined, to: string | null | undefined, labels: Record<string, string> = {}) => {
    const a = (from ?? "").trim();
    const b = (to ?? "").trim();
    if (!b || a === b) return;
    out.push({ type, title: `${name}: ${labels[b] ?? b}`, detail: a ? `Before: ${labels[a] ?? a}` : null });
  };
  add("STATUS", "Status", before.status, after.status, STATUS_LABEL);
  add("JOB", "Job title", before.position, after.position);
  add("JOB", "Employment type", before.employmentType, after.employmentType, EMPLOYMENT_LABEL);
  add("JOB", "Department", before.department, after.department);
  return out;
}

export function probationChange(decision: "PASS" | "FAIL"): HistoryChange {
  return decision === "PASS"
    ? { type: "PROBATION", title: "Passed probation", detail: "Confirmed" }
    : { type: "PROBATION", title: "Did not pass probation", detail: "Terminated" };
}

export interface HistoryPerson {
  status: string;
  employmentType?: string | null;
  startDate: Day;
  endDate?: Day;
  probationStatus?: string | null;
  probationEnd?: Day;
  probationDecidedAt?: Date | null;
}

/** The stored records plus what the employee record already says, newest first. */
export function buildHistory(person: HistoryPerson, stored: HistoryItem[]): HistoryItem[] {
  const items = [...stored];
  const fromRecord = (date: string | null, type: HistoryType, title: string, detail: string | null = null) => {
    if (date) items.push({ id: null, date, type, title, detail, amountFrom: null, amountTo: null, createdBy: null, auto: true });
  };
  const left = LEFT.includes(person.status);
  const endDate = dayKey(person.endDate);

  fromRecord(dayKey(person.startDate), "STATUS", person.employmentType === "INTERN" ? "Started internship" : "Joined the company");

  const decided = person.probationStatus === "PASSED" || person.probationStatus === "FAILED";
  if (decided && person.employmentType !== "INTERN" && !stored.some((s) => s.type === "PROBATION")) {
    // Decided by a director: that day. Set to passed when the feature came in: the day the period ended.
    const day = person.probationDecidedAt ? sgtDayKey(person.probationDecidedAt) : dayKey(person.probationEnd);
    const leftFirst = left && !!endDate && !!day && endDate < day;
    const change = probationChange(person.probationStatus === "PASSED" ? "PASS" : "FAIL");
    if (!leftFirst) fromRecord(day, "PROBATION", change.title, change.detail);
  }

  if (left && !stored.some((s) => s.type === "STATUS")) {
    fromRecord(endDate, "STATUS", person.employmentType === "INTERN" ? "Internship ended" : `Left the company: ${STATUS_LABEL[person.status]}`);
  }

  // Newest first. On the same day the line read from the record (joining) goes under a stored change.
  return items.sort((a, b) => b.date.localeCompare(a.date) || Number(a.id === null) - Number(b.id === null));
}
