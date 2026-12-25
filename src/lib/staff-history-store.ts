/**
 * Staff History, database side (rules: src/lib/staff-history.ts). Admin only on every screen and
 * route: it holds pay.
 */
import { prisma } from "./prisma";
import { dayKey, sgtDayKey } from "./probation";
import { buildHistory, type HistoryChange, type HistoryItem, type HistoryType } from "./staff-history";

/** The person's whole history, newest first, or null when there is no such person. */
export async function loadStaffHistory(employeeId: string): Promise<HistoryItem[] | null> {
  const person = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { status: true, employmentType: true, startDate: true, endDate: true, probationStatus: true, probationEnd: true, probationDecidedAt: true },
  });
  if (!person) return null;
  const rows = await prisma.staffHistory.findMany({ where: { employeeId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
  return buildHistory(
    person,
    rows.map((r) => ({
      id: r.id,
      date: dayKey(r.date) ?? "",
      type: r.type as HistoryType,
      title: r.title,
      detail: r.detail,
      amountFrom: r.amountFrom ? r.amountFrom.toString() : null,
      amountTo: r.amountTo ? r.amountTo.toString() : null,
      createdBy: r.createdBy,
      auto: r.source === "AUTO",
    })),
  );
}

/**
 * Record changes as they are saved, dated today (Singapore). Never throws: the change itself is
 * already saved, and a history line must not turn it into an error.
 */
export async function recordStaffHistory(employeeId: string, changes: HistoryChange[], by: string): Promise<void> {
  if (changes.length === 0) return;
  try {
    const date = new Date(`${sgtDayKey()}T00:00:00.000Z`);
    await prisma.staffHistory.createMany({
      data: changes.map((c) => ({
        employeeId, date, type: c.type, title: c.title, detail: c.detail ?? null,
        amountFrom: c.amountFrom ?? null, amountTo: c.amountTo ?? null, source: "AUTO", createdBy: by,
      })),
    });
  } catch (err) {
    console.error("[staff-history] not recorded:", err instanceof Error ? err.message : err);
  }
}
