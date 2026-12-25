/** What the appraisal routes accept (server side). Rules: src/lib/appraisal.ts. */
import * as z from "zod";
import { RECOMMENDATIONS, type AppraisalTemplate, type Goal, type ReviewForm, type StaffFeedback } from "./appraisal";
import { RUBRIC_SECTIONS, type Criterion } from "./appraisal-rubric";

const text = (max = 4000) => z.string().max(max, `Keep each answer under ${max} characters.`);
const key = z.string().regex(/^[\w-]{1,40}$/);
const mark = z.object({ rating: z.union([z.number().int().min(1, "Scores are 1 to 10.").max(10, "Scores are 1 to 10."), z.literal("NA"), z.null()]), comment: text(2000) });
const marks = z.record(key, mark).refine((r) => Object.keys(r).length <= 60, "Too many ratings.");
const goal: z.ZodType<Goal> = z.object({ id: key, title: text(200), measure: text(500), weight: z.number().int().min(1).max(10), carried: z.boolean().optional() });
const goals = z.array(goal).max(10, "Up to 10 goals.");

export const feedbackSchema: z.ZodType<StaffFeedback> = z.object({ answers: z.record(key, text()), comment: text(), agreement: z.enum(["AGREED", "DISAGREED"]).nullable() });
export const reviewSchema: z.ZodType<ReviewForm> = z.object({
  marks, goalMarks: marks, strengths: text(), attitude: text(), initiatives: text(), improvements: text(), development: text(), privateNote: text(), nextGoals: goals,
});
const amount = z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter the amount as a number, e.g. 300").nullable();
export const recommendSchema = z.object({
  recommendations: z.array(z.enum(Object.keys(RECOMMENDATIONS) as [keyof typeof RECOMMENDATIONS])).max(6),
  recommendationNote: text(2000),
  proposedIncrement: amount,
  proposedBonus: amount,
});
export type RecommendForm = z.infer<typeof recommendSchema>;
export const noteSchema = text(2000);

export const criterionSchema: z.ZodType<Criterion> = z.object({
  key, section: z.enum(RUBRIC_SECTIONS), label: z.string().trim().min(1, "Every criterion needs a name.").max(300),
  weight: z.number().int().min(1).max(10), levels: z.array(z.string().trim().max(500)).length(5),
});
export const rubricSchema = z.array(criterionSchema).min(1).max(30);
const share = z.number().int().min(0).max(100);
export const templateSchema: z.ZodType<AppraisalTemplate> = z.object({
  weights: z.object({ job: share, attitude: share, initiative: share, goals: share }),
  shared: z.array(criterionSchema).min(2).max(15),
  questions: z.array(z.object({ key, label: z.string().trim().min(1).max(300) })).max(12),
});

export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date").refine((s) => {
  const d = new Date(`${s}T00:00:00.000Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, "Choose the date");
export const datesSchema = z.object({ periodStart: daySchema, periodEnd: daySchema, scoreDue: daySchema, staffDue: daySchema, closeDue: daySchema });
export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Check what you entered.";
