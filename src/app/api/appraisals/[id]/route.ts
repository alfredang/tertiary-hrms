import { NextRequest } from "next/server";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { appraisalRoute } from "@/lib/appraisal-access";
import { buildRubric } from "@/lib/appraisal-rubric";
import { writeJobRubric } from "@/lib/appraisal-rubric-ai";
import { feedbackSchema, firstError, noteSchema, recommendSchema, reviewSchema, rubricSchema } from "@/lib/appraisal-schema";
import {
  createSignLink, recommend, removeAppraisal, resendPdf, rubricFor, saveFeedback, saveReview, setManager, setRubric, signAppraisal, signOff, takeBack, viewAppraisal,
} from "@/lib/appraisal-actions";
import { AppraisalError } from "@/lib/appraisal-store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// One person's appraisal. Who may see and do what, and when: viewerRoles(), appraisalView() and ACTIONS in
// src/lib/appraisal.ts. Every action answers with the appraisal as this viewer may see it now.
const signature = z.string().max(250_000);
const role = z.enum(["STAFF", "MANAGER"]);
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SAVE_REVIEW"), form: reviewSchema }),
  z.object({ action: z.literal("SAVE_FEEDBACK"), form: feedbackSchema }),
  z.object({ action: z.literal("SIGN"), role, signature }),
  z.object({ action: z.literal("SIGN_LINK"), role }),
  z.object({ action: z.literal("TAKE_BACK") }),
  z.object({ action: z.literal("SIGN_OFF"), note: noteSchema }),
  z.object({ action: z.literal("SEND_PDF") }),
  z.object({ action: z.literal("RECOMMEND"), form: recommendSchema }),
  z.object({ action: z.literal("SET_MANAGER"), managerId: z.string().min(1) }),
  z.object({ action: z.literal("SET_RUBRIC"), rubric: rubricSchema }),
  /** A new rubric to look at; nothing is saved until SET_RUBRIC. */
  z.object({ action: z.literal("DRAFT_RUBRIC"), by: z.enum(["RESPONSIBILITIES", "CLAUDE"]) }),
  z.object({ action: z.literal("REMOVE") }),
]);

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return appraisalRoute((v) => viewAppraisal(id, v));
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return appraisalRoute(async (v) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new AppraisalError(firstError(p.error));
    const b = p.data;
    let extra: Record<string, unknown> = {};
    switch (b.action) {
      case "SAVE_REVIEW": await saveReview(id, v, b.form); break;
      case "SAVE_FEEDBACK": await saveFeedback(id, v, b.form); break;
      case "SIGN": extra = await signAppraisal(id, v, b.role, b.signature, v.by); break;
      case "SIGN_LINK": return createSignLink(id, v, b.role);
      case "TAKE_BACK": await takeBack(id, v, v.by); break;
      case "SIGN_OFF": extra = await signOff(id, v, b.note, v.by); break;
      case "SEND_PDF": extra = await resendPdf(id, v, v.by); break;
      case "RECOMMEND": await recommend(id, v, b.form, v.by); break;
      case "SET_MANAGER": await setManager(id, v, b.managerId, v.by); break;
      case "SET_RUBRIC": await setRubric(id, v, b.rubric, v.by); break;
      case "DRAFT_RUBRIC": {
        const r = await rubricFor(id, v);
        const person = await prisma.employee.findUnique({ where: { id: r.employeeId }, select: { jobResponsibilities: true } });
        const fresh = buildRubric(person?.jobResponsibilities ?? [], r.shared);
        if (b.by === "RESPONSIBILITIES") return { rubric: fresh };
        try {
          return { rubric: await writeJobRubric(r.jobTitle, fresh) };
        } catch (err) {
          throw new AppraisalError(err instanceof Error ? err.message : "Claude could not write the rubric.", 502);
        }
      }
      case "REMOVE": return removeAppraisal(id, v, v.by);
    }
    return { ...(await viewAppraisal(id, v)), ...extra };
  });
}
