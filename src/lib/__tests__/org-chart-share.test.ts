import { beforeAll, describe, expect, it } from "vitest";
import { makeOrgShareToken, verifyOrgShareToken } from "@/lib/org-chart-share";
import { buildOrgChartPdf } from "@/lib/org-chart-pdf";
import { buildOrgChart, orgEmployeeIds } from "@/lib/org-chart";

beforeAll(() => {
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-for-org-chart-links";
});

describe("org chart view-only link", () => {
  it("opens until it lapses after 30 days", async () => {
    const now = new Date("2026-12-17T03:00:00Z");
    const { token, expires } = await makeOrgShareToken(now);
    expect(expires.toISOString()).toBe("2027-01-16T03:00:00.000Z");
    expect(await verifyOrgShareToken(token, new Date("2027-01-10T00:00:00Z"))).toEqual(expires);
    expect(await verifyOrgShareToken(token, new Date("2027-01-17T00:00:00Z"))).toBeNull();
  });

  it("refuses a missing, edited or foreign token", async () => {
    const { token } = await makeOrgShareToken();
    expect(await verifyOrgShareToken(null)).toBeNull();
    expect(await verifyOrgShareToken(token.slice(0, -2) + "xx")).toBeNull();
    expect(await verifyOrgShareToken("not-a-token")).toBeNull();
  });
});

describe("org chart PDF", () => {
  it("draws a PDF, with or without server names", () => {
    const chart = buildOrgChart(
      orgEmployeeIds().map((employeeId) => ({
        id: employeeId, employeeId, position: null, avatarUrl: null, status: "ACTIVE", employmentType: "FULL_TIME",
        roles: employeeId.startsWith("I") ? ["INTERN"] : ["STAFF"],
      })),
    );
    const full = buildOrgChartPdf(chart, { companyName: "Test Co", generatedOn: "17 Dec 2026" });
    expect(full.subarray(0, 5).toString()).toBe("%PDF-");
    expect(full.toString("latin1")).toContain("Hostinger VPS");
    const shared = buildOrgChartPdf(chart, { showHosts: false });
    expect(shared.toString("latin1")).not.toContain("Hostinger VPS");
  });
});
