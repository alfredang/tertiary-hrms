import { describe, expect, it } from "vitest";
import { agentProfile, agentProfiles } from "@/lib/agent-profiles";
import { orgEmployeeIds } from "@/lib/org-chart";

describe("AI agent profiles", () => {
  it("each agent has its own ID, in a series no person uses", () => {
    expect(agentProfiles().map((a) => [a.employeeId, a.name])).toEqual([["A0001", "Kael"], ["A0002", "Jarvis"], ["A0003", "Orion"], ["A0004", "Tael"]]);
    expect(orgEmployeeIds().some((id) => id.startsWith("A"))).toBe(false);
  });
  it("opens by name, and nothing else", () => {
    expect(agentProfile("orion")?.employeeId).toBe("A0003");
    expect(agentProfile("nobody")).toBeNull();
  });
  it("lists jobs only with the day they were read, and a time short enough for the sidebar", () => {
    for (const a of agentProfiles()) {
      if (a.jobs.length) expect(a.jobsReadOn).toMatch(/^\d{4}-\d\d-\d\d$/);
      for (const j of a.jobs) expect(j.at.length).toBeLessThanOrEqual(5);
      expect(new Set(a.jobs.map((j) => j.title)).size).toBe(a.jobs.length);
    }
  });
});
