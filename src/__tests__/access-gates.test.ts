import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockPrisma, qb } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    employee: { findUnique: vi.fn(), update: vi.fn() },
    user: { findUnique: vi.fn(), update: vi.fn() },
    companyCredential: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
    webhook: { findUnique: vi.fn(), findMany: vi.fn() },
    webhookLog: { create: vi.fn() },
  },
  qb: { getQBCreds: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/qb-api", () => ({ ...qb, getQBAccessToken: vi.fn(), qboBase: vi.fn(), QBO_MINOR_VERSION: 1 }));

import { GET as lookupNric } from "@/app/api/employees/lookup-nric/route";
import { POST as qbProxy } from "@/app/api/quickbooks/proxy/route";
import { GET as qboConnect } from "@/app/api/quickbooks/oauth/connect/route";
import { GET as qboCallback } from "@/app/api/quickbooks/oauth/callback/route";
import { PATCH as patchProfile } from "@/app/api/profile/route";
import { PATCH as patchEmployee } from "@/app/api/employees/[id]/route";
import { GET as getCredentials, PATCH as patchCredentials } from "@/app/api/settings/credentials/route";
import { POST as webhook } from "@/app/api/webhooks/[token]/route";
import { POST as runNow } from "@/app/api/cron/run-now/route";
import { cronJobUrl } from "@/lib/cron-path";

const as = (role: string, roles = [role], employeeId = "e1") =>
  mockAuth.mockResolvedValue({ user: { id: "u1", email: "sample.person@tertiaryinfotech.com", role, roles, employeeId } });
const req = (url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  new NextRequest(`http://localhost${url}`, { method: init.method, headers: init.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.stubEnv("SKIP_AUTH", "");
  vi.stubEnv("CRON_SECRET", "cron-secret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  mockAuth.mockResolvedValue(null);
  mockPrisma.companyCredential.findUnique.mockResolvedValue(null);
});

describe("NRIC lookup", () => {
  const call = () => lookupNric(req("/api/employees/lookup-nric?nric=S0000001A"));
  it("is for ADMIN / HR / MANAGER, who add employees", async () => {
    expect((await call()).status).toBe(401);
    for (const role of ["STAFF", "INTERN", "ACCOUNTANT"]) {
      as(role);
      expect((await call()).status).toBe(403);
    }
    expect(mockPrisma.employee.findUnique).not.toHaveBeenCalled();
    as("HR");
    mockPrisma.employee.findUnique.mockResolvedValue(null);
    expect(await (await call()).json()).toEqual({ found: false });
  });
});

describe("QuickBooks proxy", () => {
  const call = (body: unknown = { action: "query", entity: "invoice" }) => qbProxy(req("/api/quickbooks/proxy", { method: "POST", body }));
  it("follows the accounting gate, the accountant role included", async () => {
    expect((await call()).status).toBe(401);
    for (const role of ["STAFF", "INTERN"]) {
      as(role);
      expect((await call()).status).toBe(403);
    }
    expect(qb.getQBCreds).not.toHaveBeenCalled();
    as("ACCOUNTANT");
    expect((await call()).status).toBe(503); // past the gate: no QuickBooks login in this test
    as("STAFF", ["STAFF", "ACCOUNTANT"]);
    expect((await call()).status).toBe(503);
  });
  it("takes plain entity names and ids only", async () => {
    as("ADMIN");
    expect((await call({ action: "read", entity: "../x", id: "1" })).status).toBe(400);
    expect((await call({ action: "read", entity: "invoice", id: "1/../2" })).status).toBe(400);
  });
});

describe("connecting QuickBooks", () => {
  const creds = () => mockPrisma.companyCredential.findUnique.mockImplementation(async ({ where }: any) =>
    where.keyName === "QUICKBOOKS_REDIRECT_URI" ? null : { keyValue: "value" });

  it("is for an admin, at the start and at the end", async () => {
    for (const role of [null, "STAFF", "ACCOUNTANT"]) {
      if (role) as(role);
      expect((await qboConnect(req("/api/quickbooks/oauth/connect"))).status).toBe(403);
      expect((await qboCallback(req("/api/quickbooks/oauth/callback?code=x&realmId=1&state=y"))).status).toBe(403);
    }
    expect(mockPrisma.companyCredential.upsert).not.toHaveBeenCalled();
  });

  it("finishes only the sign-in this browser started", async () => {
    as("ADMIN");
    creds();
    const start = await qboConnect(req("/api/quickbooks/oauth/connect"));
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(start.headers.get("set-cookie")).toMatch(/HttpOnly/i);

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ refresh_token: "new-token" }) });
    vi.stubGlobal("fetch", fetchMock);
    const finish = (s: string, cookie: string) => qboCallback(req(`/api/quickbooks/oauth/callback?code=x&realmId=123&state=${s}`, { headers: { cookie } }));
    expect((await finish(state, "")).status).toBe(400);
    expect((await finish("other", `qbo_connect_state=${state}`)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await finish(state, `qbo_connect_state=${state}`)).status).toBe(200);
    expect(mockPrisma.companyCredential.upsert).toHaveBeenCalledTimes(2);
  });

  it("shows text from the address as text", async () => {
    as("ADMIN");
    const html = await (await qboCallback(req("/api/quickbooks/oauth/callback?error=%3Cimg%20src%3Dx%3E"))).text();
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toContain("<img");
  });
});

describe("Run Now calls this app's scheduled jobs only", () => {
  it("accepts the real job addresses", () => {
    expect(cronJobUrl("https://hrms.example.com/", "/api/cron/payroll")).toBe("https://hrms.example.com/api/cron/payroll");
    expect(cronJobUrl("https://hrms.example.com", "/api/cron/missed-clock-out?mode=rollup")).toBe("https://hrms.example.com/api/cron/missed-clock-out?mode=rollup");
  });
  it.each([".example.org/x", "@example.org/api/cron/x", "//example.org/api/cron/x", "/api/cron/../settings", "/api/employees", "/api/cron/", "https://example.org/api/cron/x", "/api/cron/x\\y", null, 7])(
    "refuses %s", async (path) => {
      expect(cronJobUrl("https://hrms.example.com", path)).toBeNull();
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      as("ADMIN");
      expect((await runNow(req("/api/cron/run-now", { method: "POST", body: { path } }))).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("editing your own record", () => {
  const personalInfo = {
    fullName: "Sample Person", email: "sample.person@tertiaryinfotech.com", dateOfBirth: "1990-01-01",
    gender: "MALE", nationality: "Singaporean", educationLevel: "DEGREE",
  };
  it("the sign-in email is changed by an admin only", async () => {
    as("STAFF");
    mockPrisma.employee.findUnique.mockResolvedValue({ id: "e1", email: "sample.person@tertiaryinfotech.com", user: { roles: ["STAFF"] } });
    const res = await patchEmployee(
      req("/api/employees/e1", { method: "PATCH", body: { personalInfo: { ...personalInfo, email: "someone.else@tertiaryinfotech.com" } } }),
      { params: Promise.resolve({ id: "e1" }) },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/ask an admin/);
  });

  it("the NRIC is neither changed nor shown in full through My Profile", async () => {
    as("STAFF");
    mockPrisma.user.findUnique.mockResolvedValue({ employee: { id: "e1" } });
    mockPrisma.employee.update.mockResolvedValue({ id: "e1", nric: "S0000001A" });
    const res = await patchProfile(req("/api/profile", { method: "PATCH", body: { phone: "80000000", nric: "S0000009Z" } }));
    expect(mockPrisma.employee.update.mock.calls[0][0].data).not.toHaveProperty("nric");
    expect((await res.json()).nric).toBe("S****001A");
  });
});

describe("Settings → Credentials", () => {
  const LONG = "abcdefghijklmnopqrstuvwxyz";
  const patch = (body: unknown) => patchCredentials(req("/api/settings/credentials", { method: "PATCH", body }));

  it("sends the browser a mask, never the value, and only to an admin", async () => {
    as("HR");
    expect((await getCredentials()).status).toBe(401);
    as("ADMIN");
    mockPrisma.companyCredential.findMany.mockResolvedValue([
      { keyName: "GMAIL_REFRESH_TOKEN", keyValue: LONG }, { keyName: "SMTP_PASS", keyValue: "short" }, { keyName: "SMTP_HOST", keyValue: "smtp.example.com" },
    ]);
    const res = await (await getCredentials()).json();
    expect(res).toEqual({ GMAIL_REFRESH_TOKEN: "••••••••••••wxyz", SMTP_PASS: "••••••••••••", SMTP_HOST: "smtp.example.com" });
  });

  it("an untouched mask keeps the saved value; a new value is saved", async () => {
    as("ADMIN");
    expect((await patch({ GMAIL_REFRESH_TOKEN: "••••••••••••wxyz", SMTP_PASS: "••••••••••••", SMTP_HOST: "smtp2.example.com" })).status).toBe(200);
    expect(mockPrisma.companyCredential.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.companyCredential.upsert.mock.calls[0][0]).toMatchObject({ where: { keyName: "SMTP_HOST" }, update: { keyValue: "smtp2.example.com" } });
  });

  it("a half-edited mask is refused before anything is saved", async () => {
    as("ADMIN");
    expect((await patch({ SMTP_HOST: "smtp2.example.com", SMTP_PASS: "••••••••••••more-text" })).status).toBe(400);
    expect(mockPrisma.companyCredential.upsert).not.toHaveBeenCalled();
  });
});

describe("incoming webhooks", () => {
  it("check the token and keep it out of the log", async () => {
    mockPrisma.webhook.findUnique.mockResolvedValue({ id: "w1", name: "Hook", enabled: true, httpMethod: "POST", authToken: "hook-token" });
    const call = (token: string) => webhook(req("/api/webhooks/t", { method: "POST", body: {}, headers: { authorization: `Bearer ${token}`, "x-source": "test" } }), { params: Promise.resolve({ token: "t" }) });
    expect((await call("wrong")).status).toBe(401);
    expect((await call("hook-token")).status).toBe(200);
    const logged = JSON.stringify(mockPrisma.webhookLog.create.mock.calls);
    expect(logged).not.toContain("hook-token");
    expect(logged).toContain("x-source");
  });
});
