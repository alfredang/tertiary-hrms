import { describe, expect, it } from "vitest";
import { isMcRequest, requestFlowStatus, requestItem, type RequestItem } from "@/lib/request-workflow-rule";
import { REQUEST_WORKFLOW_IDS } from "@/lib/workflow-execution-rule";
import { WORKFLOWS } from "@/lib/workflow-flows";
import { ELEVATED_ROLE_HOLDERS } from "@/lib/role-policy";

const at = (s: string) => new Date(s);
const now = at("2026-12-25T10:00:00Z");
const leave = (over: Partial<RequestItem> = {}): RequestItem => ({
  id: "l1", workflow: "leave-application", name: "SOME STAFF", what: "Annual Leave, 3 Dec 2026, 1 day", status: "PENDING",
  createdAt: at("2026-12-01T02:00:00Z"), decidedAt: null, decidedBy: null,
  directorEmail: { sent: true, at: at("2026-12-01T02:00:05Z") }, decisionEmail: null, hasEmail: true, href: "/leave?request=l1", ...over,
});
const states = (r: RequestItem) => requestItem(r, now).steps.map((s) => s.status);

describe("one request", () => {
  it("waits for a director, then is confirmed and the person is told", () => {
    const pending = requestItem(leave(), now);
    expect(pending.status).toBe("processing");
    expect(pending.steps.map((s) => s.status)).toEqual(["completed", "completed", "processing", "waiting", "waiting"]);
    const done = requestItem(leave({ status: "APPROVED", decidedAt: at("2026-12-02T01:00:00Z"), decidedBy: "TAN SOIK CHING", decisionEmail: { sent: true, at: at("2026-12-02T01:00:04Z") } }), now);
    expect(done).toMatchObject({ status: "completed", finishedAt: "2026-12-02T01:00:04.000Z", href: "/leave?request=l1" });
    expect(done.steps[2].detail).toBe("Approved by TAN SOIK CHING");
  });

  it("says so when the decision came from the emailed link", () => {
    expect(requestItem(leave({ status: "REJECTED", decidedAt: now }), now).steps[2].detail).toBe("Rejected with the link in the email");
  });

  it("is Failed when the approval email did not go out, and a director can still decide", () => {
    for (const directorEmail of [null, { sent: false, at: at("2026-12-01T02:00:05Z") }]) {
      const e = requestItem(leave({ directorEmail }), now);
      expect(e.status).toBe("failed");
      expect(e.steps[2].status).toBe("processing");
    }
    // Just submitted: the email may still be on its way.
    expect(requestItem(leave({ directorEmail: null, createdAt: at("2026-12-25T09:58:00Z") }), now).status).toBe("processing");
    expect(requestItem(leave({ directorEmail: null, status: "APPROVED", decidedAt: now }), now).status).toBe("completed");
  });

  it("needs nothing more once cancelled, and flags a decision email that failed", () => {
    expect(states(leave({ status: "CANCELLED" }))).toEqual(["completed", "completed", "skipped", "skipped", "skipped"]);
    expect(requestItem(leave({ status: "CANCELLED" }), now).status).toBe("completed");
    expect(requestItem(leave({ status: "APPROVED", decidedAt: now, decisionEmail: { sent: false, at: now } }), now).status).toBe("failed");
  });

  it("shows the payment of a claim once the person confirms it", () => {
    const paid = requestItem(leave({ workflow: "expense-claim", status: "PAID", decidedAt: at("2026-12-02T01:00:00Z"), paidAt: at("2026-12-05T01:00:00Z") }), now);
    expect(paid.steps.map((s) => s.name)).toContain("Payment received");
    expect(paid.status).toBe("completed");
  });
});

it("an MC filed as No Pay Leave is an MC application", () => {
  expect(isMcRequest("MC", null)).toBe(true);
  expect(isMcRequest("NPL", "Sick leave (MC) — fever")).toBe(true);
  expect(isMcRequest("NPL", "Family matters")).toBe(false);
  expect(isMcRequest("AL", null)).toBe(false);
});

it("is Stopped only when the last approval email failed", () => {
  expect(requestFlowStatus(now, null).state).toBe("active");
  expect(requestFlowStatus(now, { sent: true, at: now }).state).toBe("active");
  expect(requestFlowStatus(now, { sent: false, at: now }).state).toBe("stopped");
});

it("every request workflow needs a director, and only the two directors can approve", () => {
  for (const id of REQUEST_WORKFLOW_IDS) {
    const flow = WORKFLOWS[id].flow;
    const approved = flow.findIndex((n) => n.kind === "decision" && n.system === "Director" && n.title === "Approved?");
    expect(approved).toBeGreaterThan(0);
    expect(flow.findIndex((n) => /confirmed|approved for payment/.test(n.title))).toBe(approved + 1);
  }
  const approvers = Object.entries(ELEVATED_ROLE_HOLDERS).filter(([, roles]) => roles.some((r) => ["ADMIN", "HR", "MANAGER"].includes(r)));
  expect(approvers.map(([email]) => email).sort()).toEqual(["angch@tertiaryinfotech.com", "tansc@tertiaryinfotech.com"]);
});
