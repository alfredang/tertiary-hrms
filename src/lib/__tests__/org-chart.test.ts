import { describe, expect, it } from "vitest";
import { ORG_DEPARTMENTS, buildOrgChart, initials, orgAgents, orgEmployeeIds, type OrgEmployee } from "@/lib/org-chart";

const emp = (employeeId: string, over: Partial<OrgEmployee> = {}): OrgEmployee => ({
  id: `id-${employeeId}`,
  employeeId,
  position: null,
  avatarUrl: null,
  status: "ACTIVE",
  employmentType: "FULL_TIME",
  roles: employeeId.startsWith("I") ? ["INTERN"] : ["STAFF"],
  ...over,
});

const everyone = () => orgEmployeeIds().map((id) => emp(id));

describe("org chart", () => {
  it("starts with the CEO, then the Director", () => {
    const { leaders } = buildOrgChart(everyone());
    expect(leaders.map((l) => [l.name, l.role])).toEqual([
      ["Dr. Alfred Ang", "CEO"],
      ["Tan Soik Ching", "Director"],
    ]);
  });

  it("groups by department, AI agents included", () => {
    const { departments } = buildOrgChart(everyone());
    expect(departments.map((d) => d.name)).toEqual(["Training", "Finance", "Operation", "Admin", "Customer Support"]);
    const op = departments.find((d) => d.id === "operation")!;
    expect(op.agents).toBe(2);
    expect(op.members.filter((m) => m.kind === "agent").map((m) => m.name)).toEqual(["Kael", "Jarvis"]);
  });

  it("leaves out anyone no longer active, and an empty department", () => {
    const rows = everyone().map((e) => (e.employeeId === "E0005" ? { ...e, status: "RESIGNED" } : e));
    const training = buildOrgChart(rows).departments.find((d) => d.id === "training")!;
    expect(training.members.map((m) => m.name)).not.toContain("Jyoti Chopra");
    const none = buildOrgChart(everyone().filter((e) => !["E0005", "E0010", "E0014"].includes(e.employeeId)));
    expect(none.departments.find((d) => d.id === "training")).toBeUndefined();
  });

  it("marks interns and part-time staff, and counts a person in two departments once", () => {
    const rows = everyone().map((e) => (e.employeeId === "E0003" ? { ...e, employmentType: "PART_TIME" } : e));
    const { departments, totals } = buildOrgChart(rows);
    const all = departments.flatMap((d) => d.members);
    expect(all.find((m) => m.name === "Cheryl Lim")).toMatchObject({ intern: true });
    expect(all.find((m) => m.name === "Ang Ming Xuan")).toMatchObject({ partTime: true });
    expect(totals.people).toBe(orgEmployeeIds().length);
    expect(totals.agents).toBe(4);
  });

  it("every agent has a platform and a host", () => {
    for (const m of ORG_DEPARTMENTS.flatMap((d) => d.members)) if (m.kind === "agent") expect(m.platform && m.host).toBeTruthy();
  });

  it("initials skip the Dr. title", () => {
    expect(initials("Dr. Alfred Ang")).toBe("AA");
    expect(initials("Tael")).toBe("T");
  });

  it("lists the four AI agents with their department", () => {
    expect(orgAgents().map((a) => [a.employeeId, a.name, a.department, a.platform, a.host])).toEqual([
      ["A0003", "Orion", "Finance", "OpenClaw", "Hostinger VPS 3"],
      ["A0001", "Kael", "Operation", "OpenClaw", "Hostinger VPS 2"],
      ["A0002", "Jarvis", "Operation", "Hermes Agent", "Hostinger VPS 1"],
      ["A0004", "Tael", "Customer Support", "Hermes Agent", "Hostinger VPS 2"],
    ]);
  });
});
