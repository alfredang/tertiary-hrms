import { describe, it, expect, vi, beforeEach } from "vitest";

// Pass / fail a probation (Alfred, 16 Dec 2026): pass ends it, fail terminates the account.
const { mockPrisma, emails } = vi.hoisted(() => {
  const emails = { outcome: vi.fn().mockResolvedValue(undefined), review: vi.fn().mockResolvedValue(undefined) };
  const tx = {
    employee: { updateMany: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    approvalToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
  return {
    emails,
    mockPrisma: {
      tx,
      employee: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      notification: { create: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({ count: 2 }) },
      user: { findMany: vi.fn().mockResolvedValue([{ id: "a1" }, { id: "a2" }]) },
      companySettings: { findUnique: vi.fn().mockResolvedValue({ probationMonths: 3 }) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("../prisma", () => ({ prisma: mockPrisma }));
vi.mock("../probation-email", () => ({ sendProbationOutcomeEmail: emails.outcome, sendProbationReviewEmail: emails.review }));

import { decideProbation, sendProbationReviews } from "@/lib/probation-store";

const staff = (over: Record<string, unknown> = {}) => ({
  id: "e1", name: "NEW STAFF", email: "new@tertiaryinfotech.com", employeeId: "E0099", status: "ACTIVE", employmentType: "FULL_TIME",
  startDate: new Date("2026-10-07T00:00:00Z"), endDate: null,
  probationStart: new Date("2026-10-07T00:00:00Z"), probationEnd: new Date("2027-01-06T00:00:00Z"), probationStatus: "ON_PROBATION",
  probationDecidedAt: null, probationDecidedBy: null, probationReviewSentAt: null,
  ccp: false, ccpStart: null, ccpEnd: null, userId: "u1", user: { roles: ["STAFF"] },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.tx.employee.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.employee.findUnique.mockResolvedValue(staff());
});

describe("decideProbation", () => {
  it("pass ends the probation and leaves the account active", async () => {
    const r = await decideProbation("e1", "PASS", { name: "Tan Soik Ching", userId: "a1" });
    expect(r.ok).toBe(true);
    const data = mockPrisma.tx.employee.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ probationStatus: "PASSED", probationDecidedBy: "Tan Soik Ching" });
    expect(data.status).toBeUndefined();
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: "u1", type: "PROBATION_PASSED" }) }));
    expect(emails.outcome).toHaveBeenCalledWith(expect.objectContaining({ name: "NEW STAFF" }), "PASS", "Tan Soik Ching");
  });

  it("fail terminates the account, sets the end date and tells no one but the directors", async () => {
    const r = await decideProbation("e1", "FAIL", { name: "Alfred Ang", userId: "a2" });
    expect(r.ok).toBe(true);
    const call = mockPrisma.tx.employee.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: "e1", probationStatus: "ON_PROBATION" });
    expect(call.data).toMatchObject({ probationStatus: "FAILED", status: "TERMINATED" });
    expect(call.data.endDate).toBeInstanceOf(Date);
    expect(mockPrisma.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "PROBATION_FAILED", entityId: "e1" }) }));
    expect(mockPrisma.notification.create).not.toHaveBeenCalled();
    expect(emails.outcome).toHaveBeenCalledWith(expect.anything(), "FAIL", "Alfred Ang");
  });

  it("keeps an end date already on file when failing", async () => {
    const end = new Date("2027-03-31T00:00:00Z");
    mockPrisma.employee.findUnique.mockResolvedValue(staff({ endDate: end }));
    await decideProbation("e1", "FAIL", { name: "Alfred Ang" });
    expect(mockPrisma.tx.employee.updateMany.mock.calls[0][0].data.endDate).toBe(end);
  });

  it("refuses the directors, interns and anyone not on probation", async () => {
    mockPrisma.employee.findUnique.mockResolvedValue(staff({ email: "tansc@tertiaryinfotech.com" }));
    expect(await decideProbation("e1", "FAIL", { name: "x" })).toMatchObject({ ok: false, reason: "EXEMPT" });
    mockPrisma.employee.findUnique.mockResolvedValue(staff({ employmentType: "INTERN", user: { roles: ["INTERN"] } }));
    expect(await decideProbation("e1", "FAIL", { name: "x" })).toMatchObject({ ok: false, reason: "EXEMPT" });
    mockPrisma.employee.findUnique.mockResolvedValue(staff({ probationStatus: "PASSED" }));
    expect(await decideProbation("e1", "FAIL", { name: "x" })).toMatchObject({ ok: false, reason: "NOT_ON_PROBATION" });
    mockPrisma.employee.findUnique.mockResolvedValue(null);
    expect(await decideProbation("e1", "PASS", { name: "x" })).toMatchObject({ ok: false, reason: "NOT_FOUND" });
    expect(mockPrisma.tx.employee.updateMany).not.toHaveBeenCalled();
  });

  it("applies once: a second decision racing the first changes nothing", async () => {
    mockPrisma.tx.employee.updateMany.mockResolvedValue({ count: 0 });
    expect(await decideProbation("e1", "FAIL", { name: "x" })).toMatchObject({ ok: false, reason: "NOT_ON_PROBATION" });
    expect(emails.outcome).not.toHaveBeenCalled();
  });
});

describe("sendProbationReviews", () => {
  it("emails the directors from 7 days before a probation ends, and records when", async () => {
    mockPrisma.employee.findMany.mockResolvedValue([
      staff(), // ends 6 Jan 2027
      staff({ id: "e2", employeeId: "E0100", name: "OLD STAFF", probationEnd: new Date("2026-12-31T00:00:00Z") }),
    ]);
    // 29 Dec: E0100 ends 31 Dec (due), the other ends 6 Jan (review from 30 Dec, not yet).
    const before = await sendProbationReviews(new Date("2026-12-29T00:30:00Z"));
    expect(before).toEqual({ probationDue: 1, probationEmailed: 1 });
    expect(emails.review).toHaveBeenCalledTimes(1);
    expect(emails.review).toHaveBeenCalledWith(expect.objectContaining({ id: "e2", end: "2026-12-31" }));
    expect(mockPrisma.employee.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "e2" } }));
  });

  it("does not repeat within 7 days", async () => {
    mockPrisma.employee.findMany.mockResolvedValue([
      staff({ probationEnd: new Date("2026-12-31T00:00:00Z"), probationReviewSentAt: new Date("2027-01-01T00:30:00Z") }),
    ]);
    expect(await sendProbationReviews(new Date("2027-01-04T00:30:00Z"))).toEqual({ probationDue: 0, probationEmailed: 0 });
    expect(await sendProbationReviews(new Date("2027-01-08T00:30:00Z"))).toEqual({ probationDue: 1, probationEmailed: 1 });
  });
});
