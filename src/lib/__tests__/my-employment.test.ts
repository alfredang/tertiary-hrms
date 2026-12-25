import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, findMany } = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { employee: { findUnique, findMany } } }));

import { loadMyEmployment, managerIdsOf } from "@/lib/my-employment";

const row = {
  id: "e1", employeeId: "E0014", startDate: new Date("2026-06-08T00:00:00Z"), employmentType: "FULL_TIME", position: "Trainer",
  managerId: "m1", managerIds: [] as string[], jobResponsibilities: ["Deliver classes"], department: { name: "Training" },
};

beforeEach(() => { findUnique.mockReset(); findMany.mockReset(); });

describe("managerIdsOf", () => {
  it("uses the Manager(s) card list first, then the manager set at creation", () => {
    expect(managerIdsOf({ managerIds: ["a", "b"], managerId: "c" })).toEqual(["a", "b"]);
    expect(managerIdsOf({ managerIds: [], managerId: "c" })).toEqual(["c"]);
    expect(managerIdsOf({ managerIds: [], managerId: null })).toEqual([]);
  });
});

describe("loadMyEmployment", () => {
  it("gives the details and responsibilities shown on the dashboard", async () => {
    findUnique.mockResolvedValue(row);
    findMany.mockResolvedValue([{ name: "TAN SOIK CHING" }]);
    expect(await loadMyEmployment("e1")).toEqual({
      id: "e1", employeeId: "E0014", startDate: "8 Jun 2026", employmentType: "Full Time", department: "Training",
      managers: ["TAN SOIK CHING"], position: "Trainer", responsibilities: ["Deliver classes"],
    });
    expect(findMany.mock.calls[0][0].where).toEqual({ id: { in: ["m1"] } });
  });

  it("leaves blanks for what is not on file, without a manager lookup", async () => {
    findUnique.mockResolvedValue({ ...row, startDate: null, department: null, managerId: null, employmentType: "PART_TIME" });
    expect(await loadMyEmployment("e1")).toMatchObject({ startDate: null, department: null, managers: [], employmentType: "Part Time" });
    expect(findMany).not.toHaveBeenCalled();
  });
});
