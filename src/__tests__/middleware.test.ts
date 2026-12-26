import { beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { NextRequest } from "next/server";

vi.mock("@/lib/canonical-host", () => ({ canonicalRedirect: () => null }));
vi.mock("@/lib/mobile-app-version", () => ({ upgradeRequired: async () => null }));

import { middleware } from "@/middleware";

const SECRET = "test-secret";
const COOKIE = "authjs.session-token";
const session = (opts: { secret?: string; maxAge?: number } = {}) =>
  encode({ token: { sub: "u1", role: "STAFF" }, secret: opts.secret ?? SECRET, salt: COOKIE, maxAge: opts.maxAge ?? 3600 });
const visit = (path: string, cookie?: string, headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`http://localhost${path}`, { headers: { ...headers, ...(cookie ? { cookie: `${COOKIE}=${cookie}` } : {}) } }));
const passed = (res: Response) => res.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("SKIP_AUTH", "");
});

describe("middleware", () => {
  it("lets a real session through", async () => {
    expect(passed(await visit("/dashboard", await session()))).toBe(true);
    expect(passed(await visit("/api/mobile/expenses", await session()))).toBe(true);
  });

  it.each([
    ["no cookie", async () => undefined],
    ["a made-up cookie", async () => "anything"],
    ["a token signed with another secret", async () => session({ secret: "other" })],
    ["an expired token", async () => session({ maxAge: -120 })],
  ])("sends %s to the sign-in page, and answers 401 to a data call", async (_name, make) => {
    const cookie = await make();
    const page = await visit("/settings/credentials", cookie);
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get("location")!).pathname).toBe("/login");
    expect((await visit("/settings/credentials", cookie, { rsc: "1" })).status).toBe(307);
    expect((await visit("/api/settings/credentials", cookie)).status).toBe(401);
  });

  it("keeps the public routes open without a session", async () => {
    for (const p of ["/login", "/api/auth/session", "/api/cron/payroll", "/api/agent/leave-summary", "/api/public/branding", "/api/webhooks/abc", "/share/org-chart", "/sign/appraisal"]) {
      expect(passed(await visit(p))).toBe(true);
    }
  });

  it("shows the sign-in page when a page has just ended the session, instead of looping", async () => {
    expect((await visit("/login", await session())).headers.get("location")).toContain("/dashboard");
    expect(passed(await visit("/login?ended=1", await session()))).toBe(true);
  });
});
