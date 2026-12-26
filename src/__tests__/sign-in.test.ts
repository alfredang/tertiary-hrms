import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  config: null as any,
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    otpCode: { findFirst: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    companyCredential: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: h.prisma }));
vi.mock("@/lib/send-email", () => ({ removeSenderInboxCopy: vi.fn() }));
vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    h.config = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
  CredentialsSignin: class extends Error {
    code = "credentials";
  },
}));
vi.mock("next-auth/providers/credentials", () => ({ default: (c: unknown) => c }));
vi.mock("next-auth/providers/google", () => ({ default: (c: unknown) => c }));

import "@/lib/auth";
import { POST as sendOtp } from "@/app/api/auth/send-otp/route";
import { passwordVersion } from "@/lib/login-password";
import { LIMITS, MAX_TRIES_PER_CODE, resetLoginThrottle } from "@/lib/login-throttle";

const EMAIL = "sample.person@tertiaryinfotech.com";
const provider = (id: string) => h.config.providers.find((p: any) => p.id === id);
const password = (email: string, pw: string) => provider("credentials").authorize({ email, password: pw });
const code = (otp: string) => provider("otp").authorize({ email: EMAIL, otp });
const account = (pw: string) => ({
  id: "u1", email: EMAIL, password: pw, roles: ["STAFF"],
  employee: { id: "e1", name: "SAMPLE PERSON", status: "ACTIVE", employmentType: "FULL_TIME" },
});

beforeEach(() => {
  vi.clearAllMocks();
  resetLoginThrottle();
  vi.stubEnv("AUTH_SECRET", "test-secret");
  vi.stubEnv("DEFAULT_EMPLOYEE_PASSWORD", "");
  h.prisma.companyCredential.findMany.mockResolvedValue([]);
  h.prisma.otpCode.updateMany.mockResolvedValue({ count: 1 });
});

describe("password sign-in", () => {
  it("signs in with the account's own password, whatever the case of the email", async () => {
    h.prisma.user.findUnique.mockImplementation(async ({ where }: any) => (where.email === EMAIL ? account(await bcrypt.hash("own-password", 4)) : null));
    expect(await password("Sample.Person@TertiaryInfotech.com", "own-password")).toMatchObject({ id: "u1", role: "STAFF", employeeId: "e1" });
  });

  it("an account with no password cannot sign in with one", async () => {
    h.prisma.user.findUnique.mockResolvedValue(account(""));
    for (const pw of ["Password123", "123456", "x"]) expect(await password(EMAIL, pw)).toBeNull();
  });

  it("the shared starting password is refused with its own code", async () => {
    h.prisma.user.findUnique.mockResolvedValue(account(await bcrypt.hash("Password123", 4)));
    await expect(password(EMAIL, "Password123")).rejects.toMatchObject({ code: "shared_password" });
  });

  it("stops after too many wrong passwords, the right one included", async () => {
    h.prisma.user.findUnique.mockResolvedValue(account(await bcrypt.hash("own-password", 4)));
    for (let i = 0; i < LIMITS.password.max; i++) expect(await password(EMAIL, `wrong${i}`)).toBeNull();
    await expect(password(EMAIL, "own-password")).rejects.toMatchObject({ code: "too_many_attempts" });
  });
});

describe("emailed code", () => {
  it("signs in once with the right code", async () => {
    h.prisma.otpCode.findFirst.mockResolvedValue({ id: "c1", code: "123987", used: false, expiresAt: new Date(Date.now() + 1000) });
    h.prisma.user.findUnique.mockResolvedValue(account(""));
    expect(await code("123987")).toMatchObject({ id: "u1" });
    h.prisma.otpCode.updateMany.mockResolvedValue({ count: 0 }); // another request took it first
    expect(await code("123987")).toBeNull();
  });

  it("cancels the code after a few wrong tries", async () => {
    h.prisma.otpCode.findFirst.mockResolvedValue({ id: "c1", code: "123987", used: false, expiresAt: new Date(Date.now() + 1000) });
    for (let i = 1; i < MAX_TRIES_PER_CODE; i++) await code("000000");
    expect(h.prisma.otpCode.updateMany).not.toHaveBeenCalled();
    await code("000000");
    expect(h.prisma.otpCode.updateMany).toHaveBeenCalledWith({ where: { id: "c1" }, data: { used: true } });
  });
});

describe("a session after the password changed", () => {
  const refresh = (token: Record<string, unknown>) => h.config.callbacks.jwt({ token: { email: EMAIL, role: "STAFF", rolesCheckedAt: 0, ...token } });

  it("ends when it was opened with the old password", async () => {
    h.prisma.user.findUnique.mockResolvedValue(account("new-hash"));
    expect(await refresh({ passwordVersion: passwordVersion("old-hash") })).toBeNull();
    expect(await refresh({ passwordVersion: passwordVersion("new-hash") })).toMatchObject({ role: "STAFF" });
  });

  it("a session from before this check carries on and takes the current version", async () => {
    h.prisma.user.findUnique.mockResolvedValue(account("hash"));
    expect(await refresh({})).toMatchObject({ passwordVersion: passwordVersion("hash") });
  });
});

describe("POST /api/auth/send-otp", () => {
  const ask = (email: unknown) =>
    sendOtp(new NextRequest("http://localhost/api/auth/send-otp", { method: "POST", body: JSON.stringify({ email }) }));

  it("says the same for an address with no account, a refused one, and sends nothing", async () => {
    h.prisma.user.findUnique.mockResolvedValueOnce(null);
    const unknown = await ask("nobody@example.com");
    h.prisma.user.findUnique.mockResolvedValueOnce({ id: "u2", employee: { employmentType: "FULL_TIME" } });
    const refused = await ask("full.time@gmail.com");
    expect([unknown.status, refused.status]).toEqual([200, 200]);
    expect(await unknown.json()).toEqual(await refused.json());
    expect(h.prisma.otpCode.create).not.toHaveBeenCalled();
  }, 10_000);

  it("limits how many codes one address can be sent, account or not", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    h.prisma.user.findUnique.mockResolvedValue(null);
    for (let i = 0; i < LIMITS.otpSend.max; i++) {
      const r = ask("nobody@example.com");
      await vi.advanceTimersByTimeAsync(3000);
      expect((await r).status).toBe(200);
    }
    vi.useRealTimers();
    expect((await ask("nobody@example.com")).status).toBe(429);
  });

  it("codes are six digits and last ten minutes; a mail fault says nothing about the server", async () => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "");
    h.prisma.user.findUnique.mockResolvedValue({ id: "u1", employee: { employmentType: "FULL_TIME" } });
    const res = await ask(EMAIL);
    const { data } = h.prisma.otpCode.create.mock.calls[0][0];
    expect(data.code).toMatch(/^[1-9]\d{5}$/);
    expect(data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);
    expect(res.status).toBe(503);
    expect((await res.json()).error).not.toMatch(/SMTP|Gmail|credential/i);
  });

  it("refuses a request without an email", async () => {
    expect((await ask(undefined)).status).toBe(400);
    expect((await ask({ contains: "@" })).status).toBe(400);
  });
});
