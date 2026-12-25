import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { BUILT_IN_CRON_JOBS } from "@/lib/cron-jobs";
import { HR_CRON_JOBS } from "@/lib/hr-cron-jobs";
import { WORKFLOW_CATEGORIES, WORKFLOW_IDS } from "@/lib/workflow-list";
import { WORKFLOWS } from "@/lib/workflow-flows";
import { nextDue, runName, scheduleCategory, schedulesByTime, schedulesOf, scheduleWords, WORKFLOW_SCHEDULES } from "@/lib/workflow-schedules";

// "the Schedule and Agentic workflows should align" (Alfred, 25 Dec 2026).

const JOBS = new Map([...BUILT_IN_CRON_JOBS, ...HR_CRON_JOBS].map((j) => [j.id, j]));
/** "30 0 * * 1" (UTC) → "08:30" (Singapore). */
const sgt = (cron: string) => {
  const [minute, hour] = cron.split(" ").map(Number);
  return `${String((hour + 8) % 24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
};
/** The weekday in Singapore: 23:00 UTC on Sunday is already Monday. */
const sgtWeekday = (cron: string) => {
  const [, hour, , , day] = cron.split(" ");
  return day === "*" ? undefined : (Number(day) + (Number(hour) + 8 >= 24 ? 1 : 0)) % 7;
};
const find = (id: string) => WORKFLOW_SCHEDULES.find((s) => s.id === id)!;

describe("one timetable", () => {
  it("has the times the jobs are really called at", () => {
    for (const s of WORKFLOW_SCHEDULES) {
      const job = JOBS.get(s.jobId);
      expect(job, s.id).toBeDefined();
      expect(sgt(job!.cron), s.id).toBe(s.time);
      expect(sgtWeekday(job!.cron), s.id).toBe(s.weekday);
    }
  });

  it("a workflow is on Schedules exactly when its chart has a schedule step, at the same time", () => {
    for (const id of WORKFLOW_IDS) {
      const timers = WORKFLOWS[id].flow.filter((n) => n.kind === "timer").map((n) => (n.lines ?? []).join(" ").match(/\d\d:\d\d/)?.[0]);
      expect(timers.sort(), id).toEqual(schedulesOf(id).map((s) => s.time).sort());
    }
  });

  it("every scheduled job is on Schedules", () => {
    const listed = new Set(WORKFLOW_SCHEDULES.map((s) => s.jobId));
    // The payroll job is a manual trigger: the month end itself rides the 08:30 roll-up.
    expect(Array.from(JOBS.keys()).filter((id) => id !== "monthly-payroll" && !listed.has(id))).toEqual([]);
  });

  it("every workflow has one category and one chart, and every row a category", () => {
    expect(WORKFLOW_CATEGORIES.flatMap((c) => c.items.map((i) => i.id)).sort()).toEqual([...WORKFLOW_IDS].sort());
    for (const id of WORKFLOW_IDS) expect(WORKFLOWS[id].flow.length).toBeGreaterThan(2);
    for (const s of WORKFLOW_SCHEDULES) expect(scheduleCategory(s), s.id).not.toBe("");
    expect(WORKFLOW_CATEGORIES.map((c) => c.label)).toEqual(["Onboarding", "Performance", "Applications", "Payroll", "Finance", "Alerts", "Building Access"]);
  });

  it("the pages read the one list", () => {
    const src = (p: string) => readFileSync(p, "utf8");
    expect(src("src/app/(dashboard)/schedules/page.tsx")).toContain("WORKFLOW_SCHEDULES");
    expect(src("src/components/workflows/workflow-view.tsx")).toContain("schedulesOf(");
    expect(src("src/components/layout/sidebar.tsx")).toContain("WORKFLOW_CATEGORIES");
    expect(src("src/components/layout/sidebar.tsx")).toContain("schedulesByTime()");
  });
});

it("the sidebar lists every scheduled task, by time of day", () => {
  const rows = schedulesByTime();
  // Two rows with one title and time look the same there.
  expect(new Set(rows.map((s) => `${s.title} ${s.time}`)).size).toBe(rows.length);
  expect(rows.map((s) => s.id).sort()).toEqual(WORKFLOW_SCHEDULES.map((s) => s.id).sort());
  expect(rows.map((s) => s.time)).toEqual(rows.map((s) => s.time).sort());
});

describe("next due", () => {
  const now = new Date("2026-12-25T10:00:00Z"); // Friday 25 Dec, 18:00 in Singapore
  it("follows each rule", () => {
    // Only when a review is due: on its day, or at the next run when that day is past; never when nobody is on probation.
    expect(nextDue(find("probation-confirmation"), now)).toBeNull();
    expect(nextDue(find("probation-confirmation"), now, ["2027-02-01", "2026-12-30"])).toBe("2026-12-30T00:30:00.000Z");
    expect(nextDue(find("probation-confirmation"), now, ["2026-12-20"])).toBe("2026-12-26T00:30:00.000Z");
    expect(nextDue(find("clock-in-out-reminder"), now)).toBe("2026-12-25T13:00:00.000Z");
    expect(nextDue(find("month-end-payroll"), now)).toBe("2027-01-01T00:30:00.000Z");
    expect(nextDue(find("monthly-payslip"), now)).toBe("2027-01-03T00:30:00.000Z");
    expect(nextDue(find("bank-reconciliation"), now)).toBe("2026-12-28T00:00:00.000Z");
    expect(nextDue(find("annual-leave-reset"), now)).toBe("2027-01-01T00:30:00.000Z");
    expect(nextDue(find("woods-square-invite"), now)).toBe("2027-01-15T04:00:00.000Z");
    // The first working day after New Year: Monday 4 January 2027.
    expect(nextDue(find("annual-appraisal-forms"), now)).toBe("2027-01-04T00:30:00.000Z");
  });
  it("says it in words", () => {
    expect(scheduleWords(find("month-end-payroll"))).toBe("1st to 3rd of the month at 08:30");
    expect([runName(find("hr-compliance")), runName(find("quickbooks-check"))]).toEqual(["Monday 08:30 run", "Monday 07:00 run"]);
  });
});
