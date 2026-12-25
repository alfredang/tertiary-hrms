/**
 * Logs an upload that takes two calls (read the file, then save what it holds) as ONE run in CronJobRun, so
 * the Execution tab of CPF Submission and Bank Statement Import shows it, failures included. The first call
 * returns the run id and the second finishes it. Never throws: a missing log line must not stop an upload.
 */
import { prisma } from "./prisma";
import type { Prisma } from "@prisma/client";

const warn = (what: string, err: unknown) => console.warn(`[upload-run-log] ${what}:`, err instanceof Error ? err.message : err);

export async function startUploadRun(jobId: string, details: Record<string, unknown>): Promise<string | null> {
  try {
    return (await prisma.cronJobRun.create({ data: { jobId, trigger: "MANUAL", status: "RUNNING", details: details as Prisma.InputJsonValue }, select: { id: true } })).id;
  } catch (err) {
    warn(`${jobId} not started`, err);
    return null;
  }
}

/** Adds to the run's details, and closes it when a status is given. Only an open run of the same job can be changed. */
export async function updateUploadRun(jobId: string, id: unknown, change: { details?: Record<string, unknown>; status?: "SUCCESS" | "FAILED"; error?: string }): Promise<void> {
  if (typeof id !== "string" || !id) return;
  try {
    const run = await prisma.cronJobRun.findFirst({ where: { id, jobId, status: "RUNNING" }, select: { startedAt: true, details: true } });
    if (!run) return;
    const before = run.details && typeof run.details === "object" && !Array.isArray(run.details) ? run.details : {};
    const now = new Date();
    await prisma.cronJobRun.update({
      where: { id },
      data: {
        details: { ...before, ...change.details } as Prisma.InputJsonValue,
        ...(change.status ? { status: change.status, finishedAt: now, durationMs: now.getTime() - run.startedAt.getTime(), error: change.error?.slice(0, 2000) ?? null } : {}),
      },
    });
  } catch (err) {
    warn(`${jobId} not updated`, err);
  }
}
