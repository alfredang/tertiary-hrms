/** Who is asking, and one way to answer them, for every appraisal page and route. The rules: viewerRoles() and actionProblem() in appraisal.ts. */
import { NextResponse } from "next/server";
import type { Viewer } from "./appraisal";
import { AppraisalError, type By } from "./appraisal-store";
import { auth } from "./auth";
import { isDevAuthSkipped } from "./dev-auth";

export interface AppraisalViewer extends Viewer { by: By }

/** The real role, whatever view an admin has switched to. */
export async function getAppraisalViewer(): Promise<AppraisalViewer | null> {
  if (isDevAuthSkipped()) return { employeeId: null, isAdmin: true, by: { name: "Dev admin", userId: null } };
  const user = (await auth())?.user;
  if (!user) return null;
  return { employeeId: user.employeeId ?? null, isAdmin: user.role === "ADMIN", by: { name: user.name || user.email || "Unknown", userId: user.id ?? null } };
}

/** Run a route: signed in (and an admin when asked), with refusals sent as their own message. */
export async function appraisalRoute(run: (v: AppraisalViewer) => Promise<unknown>, o: { admin?: boolean } = {}): Promise<NextResponse> {
  const v = await getAppraisalViewer();
  if (!v) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (o.admin && !v.isAdmin) return NextResponse.json({ error: "Only a director can do this." }, { status: 403 });
  return answer(() => run(v));
}

export async function answer(run: () => Promise<unknown>): Promise<NextResponse> {
  try {
    const body = await run();
    return body instanceof NextResponse ? body : NextResponse.json(body ?? { ok: true });
  } catch (err) {
    if (err instanceof AppraisalError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[appraisal]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
