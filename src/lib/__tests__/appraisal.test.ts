import { readFileSync, readdirSync } from "fs";
import { describe, expect, it } from "vitest";
import {
  ACTIONS, actionProblem, ALFRED_ID, appraisalScores, appraisalView, appraisalYear, appraiserIdFor, bandOf, bandRange, canonical, countedSections, countedShares, dateProblems, defaultDates, DEFAULT_TEMPLATE,
  eligibility, emptyFeedback, emptyReview, feedbackProblems, isSignatureImage, NO_SCORES, ratingFrom, reminderDue, reviewProblems, SOIK_CHING_ID, templateProblems, viewerRoles,
  type AppraisalContent, type Goal, type ReviewForm,
} from "@/lib/appraisal";
import { formsDay, formsWindow } from "@/lib/appraisal-forms-day";
import { buildRubric, DEFAULT_SHARED, jobCriteria, levelsFor, rubricProblems } from "@/lib/appraisal-rubric";
import { mergeJobRubric } from "@/lib/appraisal-rubric-ai";
import { reviewSchema } from "@/lib/appraisal-schema";
import { appraisalItem, appraisalRun, type AppraisalItem } from "@/lib/appraisal-workflow-rule";
import { ORG_DEPARTMENTS } from "@/lib/org-chart";

const rubric = buildRubric(["Handle customer enquiries", "Prepare the GST return"]);
const goal: Goal = { id: "g1", title: "Goal", measure: "Done", weight: 1 };
const all = (score: number, comment = ""): ReviewForm => ({
  ...emptyReview(), marks: Object.fromEntries(rubric.map((c) => [c.key, { rating: score, comment }])),
  strengths: "a", attitude: "b", initiatives: "c", improvements: "d", development: "e", nextGoals: [goal],
});

describe("appraisers (Alfred, 26 Dec 2026)", () => {
  it("Dr Alfred Ang: Deepa, Danny, Jyoti, Ang See Siang, Marcus; Tan Soik Ching: the rest", () => {
    const people = ORG_DEPARTMENTS.flatMap((d) => d.members).filter((m) => m.kind === "person") as { employeeId: string; name: string }[];
    const names = (by: string) => Array.from(new Set(people.filter((p) => p.employeeId.startsWith("E") && appraiserIdFor(p.employeeId) === by).map((p) => p.name))).sort();
    expect(names(ALFRED_ID)).toEqual(["Ang See Siang", "Danny Choy", "Deepa Arumugam", "Jyoti Chopra", "Marcus Woon"]);
    expect(names(SOIK_CHING_ID)).toContain("Tan Woei Ming");
    expect(appraiserIdFor("E9998")).toBe(SOIK_CHING_ID);
  });
});

describe("first week of January", () => {
  it("is the first working day after New Year, always by the 7th", () => {
    expect([2027, 2028, 2029, 2030, 2031, 2033].map(formsDay)).toEqual(["2027-01-04", "2028-01-03", "2029-01-02", "2030-01-02", "2031-01-02", "2033-01-03"]);
    // 1 January 2034 is a Sunday: Monday the 2nd is off.
    expect(formsDay(2034)).toBe("2034-01-03");
    for (let y = 2027; y < 2060; y++) expect(formsDay(y) <= `${y}-01-05`, String(y)).toBe(true);
  });
  it("opens that day and closes after the 7th", () => {
    expect(["2027-01-03", "2027-01-04", "2027-01-07", "2027-01-08", "2027-07-04", "2026-12-31"].map(formsWindow)).toEqual([false, true, true, false, false, false]);
  });
  it("dates start from the day the forms go out", () => {
    expect(defaultDates(2026, "2026-12-26")).toEqual({ periodStart: "2026-01-01", periodEnd: "2026-12-31", scoreDue: "2027-01-18", staffDue: "2027-01-25", closeDue: "2027-02-01" });
    expect(defaultDates(2026, "2027-01-06").scoreDue).toBe("2027-01-20");
    expect([appraisalYear("2026-12-26"), appraisalYear("2027-01-04"), appraisalYear("2027-06-30")]).toEqual([2026, 2026, 2026]);
    expect(dateProblems({ ...defaultDates(2026, "2026-12-26"), staffDue: "2027-01-01" })).toHaveLength(1);
  });
});

describe("rubric", () => {
  it("has one item per responsibility, then attitude and initiatives, each with five levels", () => {
    expect(rubric.filter((c) => c.section === "JOB").map((c) => c.label)).toEqual(["Handle customer enquiries", "Prepare the GST return"]);
    expect(rubric.filter((c) => c.section === "ATTITUDE")).toHaveLength(5);
    expect(rubric.filter((c) => c.section === "INITIATIVE")).toHaveLength(3);
    expect(rubricProblems(rubric)).toEqual([]);
    expect(levelsFor("Prepare the GST return")).not.toEqual(levelsFor("Handle customer enquiries"));
  });
  it("skips 'other duties', repeats and bullets, and has a fallback", () => {
    expect(jobCriteria(["- Teach classes", "Teach classes", "Other duties as assigned"]).map((c) => c.label)).toEqual(["Teach classes"]);
    expect(jobCriteria([])).toHaveLength(3);
  });
  it("takes Claude's text only when it covers every responsibility", () => {
    const answer = (n: number) => JSON.stringify({ criteria: Array.from({ length: n }, (_, i) => ({ label: `L${i}`, levels: ["1", "2", "3", "4", "5"] })) });
    const merged = mergeJobRubric(rubric, answer(2));
    expect(merged.slice(0, 2).map((c) => [c.key, c.label])).toEqual([["job1", "L0"], ["job2", "L1"]]);
    expect(merged.slice(2)).toEqual(DEFAULT_SHARED);
    expect(() => mergeJobRubric(rubric, answer(1))).toThrow(/current rubric is kept/);
    expect(() => mergeJobRubric(rubric, "sorry")).toThrow();
  });
});

describe("scores, 1 to 10", () => {
  it("accepts whole numbers from 1 to 10, N/A and empty only", () => {
    const ok = (rating: unknown) => reviewSchema.safeParse({ ...all(5), marks: { a: { rating, comment: "" } } }).success;
    expect([1, 10, "NA", null].map(ok)).toEqual([true, true, true, true]);
    expect([0, 11, 5.5, "7", -1].map(ok)).toEqual([false, false, false, false, false]);
  });
  it("every item the same gives that aggregate", () => {
    for (const n of [1, 6, 10]) expect(appraisalScores(rubric, [], all(n), DEFAULT_TEMPLATE.weights).overall).toBe(`${n}.00`);
  });
  it("weighs the sections, and items inside a section", () => {
    const f = all(5);
    for (const c of rubric) f.marks[c.key].rating = c.section === "JOB" ? 8 : c.section === "ATTITUDE" ? 6 : 10;
    // No goals: (8 × 50 + 6 × 20 + 10 × 15) ÷ 85
    const s = appraisalScores(rubric, [], f, DEFAULT_TEMPLATE.weights);
    expect(s).toEqual({ job: "8.00", attitude: "6.00", initiative: "10.00", goals: null, overall: "7.88" });
    const shares = { job: "58.8%", attitude: "23.5%", initiative: "17.6%", goals: "0%" };
    expect(countedShares(countedSections(rubric, [], f), DEFAULT_TEMPLATE.weights)).toEqual(shares);
    // The same before anything is scored, so the page never shows 0%.
    expect(countedShares(countedSections(rubric, [], emptyReview()), DEFAULT_TEMPLATE.weights)).toEqual(shares);
    expect(countedShares(countedSections(rubric, [goal], emptyReview()), DEFAULT_TEMPLATE.weights).goals).toBe("15%");
    const heavier = rubric.map((c) => (c.key === "job1" ? { ...c, weight: 3 } : c));
    f.marks.job1.rating = 10;
    f.marks.job2.rating = 6;
    expect(appraisalScores(heavier, [], f, DEFAULT_TEMPLATE.weights).job).toBe("9.00");
    // With a goal: (8 × 50 + 6 × 20 + 10 × 15 + 4 × 15) ÷ 100
    expect(appraisalScores(rubric, [goal], { ...f, goalMarks: { g1: { rating: 4, comment: "x" } } }, DEFAULT_TEMPLATE.weights).overall).toBe("7.30");
  });
  it("leaves N/A out, and has no score with nothing scored", () => {
    const f = all(8);
    f.marks.job1 = { rating: "NA", comment: "" };
    expect(appraisalScores(rubric, [], f, DEFAULT_TEMPLATE.weights).job).toBe("8.00");
    expect(appraisalScores(rubric, [], emptyReview(), DEFAULT_TEMPLATE.weights).overall).toBeNull();
    expect(ratingFrom(null)).toBeNull();
  });
  it("bands", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(bandOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(bandRange(4)).toBe("7–8");
    expect([["6.49", 3], ["6.50", 4], ["8.49", 4], ["8.50", 5], ["10.00", 5], ["1.00", 1]].map(([s, r]) => ratingFrom(s as string) === r)).toEqual(Array(6).fill(true));
  });
  it("needs a reason for 4 or below and 9 or above, every line, every answer and a goal", () => {
    expect(reviewProblems(rubric, [], all(7))).toEqual([]);
    for (const n of [1, 4, 9, 10]) expect(reviewProblems(rubric, [], all(n))[0]).toMatch(/Give a reason/);
    expect(reviewProblems(rubric, [], all(9, "because"))).toEqual([]);
    expect(reviewProblems(rubric, [goal], all(7))[0]).toMatch(/Still missing: Goal/);
    expect(reviewProblems(rubric, [], { ...all(7), nextGoals: [], attitude: " " })).toHaveLength(2);
    expect(feedbackProblems(emptyFeedback())).toHaveLength(1);
    expect(feedbackProblems({ answers: {}, comment: "", agreement: "DISAGREED" })).toHaveLength(1);
    expect(feedbackProblems({ answers: {}, comment: "", agreement: "AGREED" })).toEqual([]);
  });
  it("section weights add up to 100", () => {
    expect(templateProblems(DEFAULT_TEMPLATE)).toEqual([]);
    expect(templateProblems({ ...DEFAULT_TEMPLATE, weights: { job: 50, attitude: 20, initiative: 15, goals: 10 } })).toHaveLength(1);
  });
});

describe("who sees and does what", () => {
  const a: AppraisalContent = {
    employeeId: "s", reviewerId: "m", status: "MANAGER_REVIEW", review: { ...all(7), privateNote: "secret" }, feedback: { answers: {}, comment: "mine", agreement: null },
    scores: { ...NO_SCORES, overall: "7.00" }, rating: 4, closingNote: null, recommendations: ["BONUS"], recommendationNote: "note", proposedIncrement: "100.00", proposedBonus: "500.00",
  };
  it("roles; nobody directs their own", () => {
    expect(viewerRoles(a, { employeeId: "s", isAdmin: true })).toEqual(["STAFF"]);
    expect(viewerRoles(a, { employeeId: "m", isAdmin: true })).toEqual(["MANAGER", "DIRECTOR"]);
    expect(viewerRoles(a, { employeeId: "x", isAdmin: false })).toEqual([]);
    expect(viewerRoles(a, { employeeId: null, isAdmin: false })).toEqual([]);
  });
  it("the staff member sees no scores before the manager signs, and never the private parts", () => {
    const before = appraisalView(a, ["STAFF"]);
    expect([before.review, before.scores.overall, before.rating]).toEqual([null, null, null]);
    for (const status of ["STAFF_REVIEW", "SIGN_OFF", "COMPLETED"]) {
      const v = appraisalView({ ...a, status }, ["STAFF"]);
      expect(v.scores.overall).toBe("7.00");
      expect(JSON.stringify(v)).not.toMatch(/secret|note"|100\.00|500\.00|BONUS/);
    }
  });
  it("feedback stays with the staff member until they sign; recommendations with the directors", () => {
    expect(appraisalView({ ...a, status: "STAFF_REVIEW" }, ["MANAGER", "DIRECTOR"]).feedback).toBeNull();
    expect(appraisalView({ ...a, status: "SIGN_OFF" }, ["MANAGER"]).feedback?.comment).toBe("mine");
    expect(appraisalView({ ...a, status: "SIGN_OFF" }, ["MANAGER"]).proposedBonus).toBeNull();
    expect(appraisalView(a, ["DIRECTOR"]).review).toBeNull();
  });
  it("only the staff member signs for themselves, only the appraiser scores and signs off", () => {
    expect(ACTIONS.SIGN_STAFF.roles).toEqual(["STAFF"]);
    for (const x of ["SAVE_REVIEW", "SIGN_MANAGER", "SIGN_OFF"]) expect(ACTIONS[x].roles).toEqual(["MANAGER"]);
    expect(actionProblem("SIGN_STAFF", "STAFF_REVIEW", "OPEN", ["MANAGER", "DIRECTOR"])).toMatch(/cannot/);
    expect(actionProblem("SIGN_STAFF", "STAFF_REVIEW", "OPEN", ["STAFF"])).toBeNull();
    expect(actionProblem("SIGN_OFF", "STAFF_REVIEW", "OPEN", ["MANAGER"])).toMatch(/cannot be done now/);
    expect(actionProblem("SAVE_REVIEW", "MANAGER_REVIEW", "DRAFT", ["MANAGER"])).toMatch(/not started/);
    expect(actionProblem("SIGN_OFF", "SIGN_OFF", "CLOSED", ["MANAGER"])).toMatch(/closed/);
    expect(actionProblem("TAKE_BACK", "COMPLETED", "OPEN", ["MANAGER"])).not.toBeNull();
  });
});

describe("taking part", () => {
  const p = { email: "x@y.z", startDate: "2026-10-07", probationStart: "2026-10-07", probationEnd: "2027-01-06", probationStatus: "ON_PROBATION" };
  it("every staff member, also on probation; never interns, directors or later joiners", () => {
    expect(eligibility(p, "2026-12-31", "2027-01-04")).toEqual({ can: true, note: "On probation" });
    expect(eligibility({ ...p, probationStatus: "PASSED", startDate: "2026-11-02" }, "2026-12-31").note).toMatch(/less than 3 months/);
    expect(eligibility({ ...p, probationStatus: "PASSED", startDate: "2020-01-01" }, "2026-12-31")).toEqual({ can: true, note: null });
    expect(eligibility({ ...p, startDate: "2027-01-02" }, "2026-12-31").can).toBe(false);
    expect(eligibility({ ...p, isIntern: true }, "2026-12-31").can).toBe(false);
    for (const email of ["angch@tertiaryinfotech.com", "tansc@tertiaryinfotech.com"]) expect(eligibility({ ...p, email }, "2026-12-31").can).toBe(false);
  });
});

describe("reminders", () => {
  const p = { due: "2027-01-18", since: "2027-01-04", remindedOn: null };
  it("from 3 days before the due date, then every 7 days", () => {
    expect(["2027-01-14", "2027-01-15", "2027-01-25"].map((d) => reminderDue(p, d))).toEqual([false, true, true]);
    expect(["2027-01-21", "2027-01-22"].map((d) => reminderDue({ ...p, remindedOn: "2027-01-15" }, d))).toEqual([false, true]);
  });
  it("not within 3 days of the email that opened the step, nor for one from an earlier step", () => {
    expect(["2027-01-30", "2027-02-01"].map((d) => reminderDue({ due: "2027-01-25", since: "2027-01-29", remindedOn: "2027-01-28" }, d))).toEqual([false, true]);
    expect(reminderDue({ ...p, due: null }, "2027-02-01")).toBe(false);
  });
});

it("a signature is a small PNG and nothing else", () => {
  const png = `data:image/png;base64,iVBORw0KGgo${"A".repeat(400)}`;
  expect(isSignatureImage(png)).toBe(true);
  expect(isSignatureImage(png.replace("png", "svg+xml"))).toBe(false);
  expect(isSignatureImage(`${png}" onerror="x`)).toBe(false);
  expect(isSignatureImage(`data:image/png;base64,iVBORw0KGgo${"A".repeat(250_000)}`)).toBe(false);
  expect(isSignatureImage(null)).toBe(false);
});
it("the same content has the same text in any key order", () => {
  expect(canonical({ b: 1, a: [{ d: 1, c: undefined }] })).toBe(canonical({ a: [{ d: 1 }], b: 1 }));
});

describe("execution history", () => {
  const at = (d: string) => new Date(`${d}T00:30:00Z`);
  const base: AppraisalItem = {
    id: "1", name: "A", manager: "M", title: "Annual Appraisal 2026", launchedAt: at("2027-01-04"), formSentAt: at("2027-01-04"), managerSignedAt: null, staffSignedAt: null, completedAt: null, pdfEmailedAt: null,
    dates: { scoreDue: "2027-01-18", staffDue: "2027-01-25", closeDue: "2027-02-01" }, closed: false, reviewEmail: null, pdfFailed: false,
  };
  const now = at("2027-01-20");
  const states = (a: AppraisalItem) => appraisalItem(a, now).steps.map((s) => s.status);
  it("follows the steps", () => {
    expect(states(base)).toEqual(["completed", "processing", "waiting", "waiting", "waiting", "waiting"]);
    const done = { ...base, managerSignedAt: at("2027-01-10"), staffSignedAt: at("2027-01-12"), completedAt: at("2027-01-13"), reviewEmail: { sent: true, at: at("2027-01-10") } };
    expect(appraisalItem({ ...done, pdfFailed: true }, now).status).toBe("failed");
    expect(appraisalItem({ ...done, pdfEmailedAt: at("2027-01-13") }, now).status).toBe("completed");
    expect(appraisalItem({ ...base, closed: true }, now).status).toBe("completed");
  });
  it("lists a morning only when something went out or failed", () => {
    const run = (details: unknown) => ({ id: "r", jobId: "missed-clock-out-rollup", status: "SUCCESS", trigger: "SCHEDULE", startedAt: now, finishedAt: now, details, error: null });
    expect(appraisalRun(run({ missed: 0 }), now)).toBeNull();
    expect(appraisalRun(run({ appraisalStarted: 2026, appraisalFormsSent: ["M (4)"], appraisalFailed: [] }), now)).toMatchObject({ title: "2026 appraisal started", status: "completed" });
    expect(appraisalRun(run({ appraisalFailed: ["M (4)"] }), now)?.status).toBe("failed");
  });
});

it("nothing in the appraisal writes pay", () => {
  const files = [
    ...readdirSync("src/lib").filter((f) => f.startsWith("appraisal")).map((f) => `src/lib/${f}`),
    ...(readdirSync("src/app/api/appraisals", { recursive: true }) as string[]).filter((f) => f.endsWith(".ts")).map((f) => `src/app/api/appraisals/${f}`),
  ];
  expect(files.length).toBeGreaterThan(10);
  for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/prisma\.(salaryInfo|payslip)|tx\.(salaryInfo|payslip)/);
});

describe("part-time staff and Marcus (Alfred, 26 Dec 2026)", () => {
  it("part-time staff are not appraised", () => {
    expect(eligibility({ email: "x@y.z", startDate: "2020-01-01", probationStatus: "PASSED", partTime: true }, "2026-12-31")).toEqual({ can: false, note: "Part-time staff are not appraised" });
  });
  it("Dr Alfred appraises Marcus", () => {
    expect(appraiserIdFor("E0009")).toBe(ALFRED_ID);
  });
});
