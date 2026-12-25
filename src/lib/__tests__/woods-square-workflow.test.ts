import { describe, expect, it } from "vitest";
import type { RunRow } from "@/lib/workflow-execution-rule";
import { woodsSquareExecutions, woodsSquareStatus, type InviteRow } from "@/lib/woods-square-workflow";

let n = 0;
const invite = (time: string, fromDate: string, toDate: string, over: Partial<InviteRow> = {}): InviteRow => ({
  id: `i${n++}`, name: "Ann", email: "ann@x.com", fromDate, toDate, status: "SENT", error: null, createdAt: new Date(time), ...over,
});
const JANUARY = [["01", "07"], ["08", "14"], ["15", "21"], ["22", "28"], ["29", "31"]];
const january = (who: Partial<InviteRow> = {}) => JANUARY.map(([a, b], i) => invite(`2026-12-15T04:0${i + 1}:30Z`, `${a} Jan 2027`, `${b} Jan 2027`, who));
const now = new Date("2026-12-26T00:00:00Z");
const run = (over: Partial<RunRow> = {}): RunRow => ({
  id: "r", jobId: "woods-square-invite", status: "SUCCESS", trigger: "SCHEDULED", startedAt: new Date("2026-12-15T04:00:28Z"), finishedAt: new Date("2026-12-15T04:06:11Z"),
  details: { mode: "production", month: "2027-01", recipients: 2 }, error: null, ...over,
});

describe("Woods Square sends", () => {
  it("reads an older monthly send back from its invites, as one execution", () => {
    const list = woodsSquareExecutions([...january(), ...january({ name: "Bob", email: "bob@x.com" })], [], now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ title: "January 2027 invites", subtitle: "2 people invited", trigger: "Schedule (15th, 12:00)", status: "completed" });
  });
  it("a send at another time does not claim to be the schedule", () => {
    const [e] = woodsSquareExecutions([invite("2026-10-29T09:30:00Z", "30 Oct 2026", "31 Oct 2026")], [], now);
    expect(e).toMatchObject({ title: "Invites 30 Oct 2026 to 31 Oct 2026", trigger: "Not recorded" });
  });
  it("Failed with the name only when the days were not sent in a later try of the same send", () => {
    const bad = invite("2026-10-29T09:29:00Z", "29 Oct 2026", "31 Oct 2026", { status: "FAILED", error: "event not found" });
    const [failed] = woodsSquareExecutions([bad], [], now);
    expect(failed.status).toBe("failed");
    expect(failed.steps[2].detail).toBe("Not sent to Ann: event not found");
    expect(failed.steps[3].status).toBe("skipped");
    const [part] = woodsSquareExecutions([bad, invite("2026-10-29T09:33:00Z", "30 Oct 2026", "31 Oct 2026")], [], now);
    expect(part.steps[2].detail).toBe("Some dates were not sent to Ann: event not found");
    const [fixed] = woodsSquareExecutions([bad, invite("2026-10-29T09:33:00Z", "29 Oct 2026", "31 Oct 2026")], [], now);
    expect(fixed.status).toBe("completed");
  });
  it("a logged send takes its own invites, and names who clicked", () => {
    const list = woodsSquareExecutions([...january(), invite("2026-12-20T04:00:00Z", "20 Dec 2026", "21 Dec 2026")], [run({ trigger: "MANUAL", details: { mode: "production", by: "Alfred Ang", month: "2027-01" } })], now);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ title: "January 2027 invites", trigger: "Alfred Ang", status: "completed" });
  });
  it("a send that failed before any invite is still listed", () => {
    const [e] = woodsSquareExecutions([], [run({ status: "FAILED", error: "credentials not set" })], now);
    expect(e).toMatchObject({ title: "January 2027 invites", status: "failed" });
    expect(e.steps[2].detail).toBe("credentials not set");
  });
});

describe("status", () => {
  const on = { enabled: true, testMode: false, lastProdFiredAt: "2026-12-15T04:06:11Z" };
  it("Active after this month's send, and before the next 15th", () => {
    expect(woodsSquareStatus(on, now).state).toBe("active");
    expect(woodsSquareStatus(on, new Date("2027-01-15T03:00:00Z")).state).toBe("active");
  });
  it("Stopped when turned off, in test mode, or the 15th went by without it", () => {
    expect(woodsSquareStatus({ ...on, enabled: false }, now).state).toBe("stopped");
    expect(woodsSquareStatus({ ...on, testMode: true }, now).state).toBe("stopped");
    expect(woodsSquareStatus(on, new Date("2027-01-15T07:00:00Z")).state).toBe("stopped");
  });
});
