import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { generateTemporaryPassword, isSharedPassword, passwordMatches, passwordVersion } from "@/lib/login-password";
import { LIMITS, MAX_TRIES_PER_CODE, callerIp, clearAttempts, isLimited, recordAttempt, resetLoginThrottle, wrongTryUsesUpCode } from "@/lib/login-throttle";
import { bearerMatches, safeEqual } from "@/lib/secure-compare";

beforeEach(() => {
  resetLoginThrottle();
  vi.stubEnv("AUTH_SECRET", "test-secret");
  vi.stubEnv("DEFAULT_EMPLOYEE_PASSWORD", "");
});

describe("passwords", () => {
  it("an account without a password never matches, whatever is typed", async () => {
    for (const stored of ["", null, undefined]) {
      for (const typed of ["", "anything", "Password123"]) expect(await passwordMatches(stored, typed)).toBe(false);
    }
  });

  it("matches the account's own password only", async () => {
    const hash = await bcrypt.hash("own-password", 4);
    expect(await passwordMatches(hash, "own-password")).toBe(true);
    expect(await passwordMatches(hash, "other")).toBe(false);
  });

  it("knows the shared starting passwords, and the one configured on the server", () => {
    expect(isSharedPassword("Password123")).toBe(true);
    expect(isSharedPassword("own-password")).toBe(false);
    expect(isSharedPassword("")).toBe(false);
    vi.stubEnv("DEFAULT_EMPLOYEE_PASSWORD", "welcome-all");
    expect(isSharedPassword("welcome-all")).toBe(true);
  });

  it("temporary passwords are random and never a shared one", () => {
    const made = new Set(Array.from({ length: 200 }, () => generateTemporaryPassword()));
    expect(made.size).toBe(200);
    for (const p of Array.from(made)) {
      expect(p).toHaveLength(14);
      expect(isSharedPassword(p)).toBe(false);
    }
  });

  it("the password version changes with the password and does not contain it", () => {
    expect(passwordVersion("hash-a")).toBe(passwordVersion("hash-a"));
    expect(passwordVersion("hash-a")).not.toBe(passwordVersion("hash-b"));
    expect(passwordVersion("hash-a")).not.toContain("hash-a");
    expect(passwordVersion("")).toBe(passwordVersion(null));
  });
});

describe("sign-in limits", () => {
  it("stops after the limit, per account, and opens again after the window", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < LIMITS.password.max; i++) {
      expect(isLimited("password", "a@example.com", t0)).toBe(false);
      recordAttempt("password", "A@example.com ", t0);
    }
    expect(isLimited("password", "a@example.com", t0)).toBe(true);
    expect(isLimited("password", "b@example.com", t0)).toBe(false);
    expect(isLimited("password", "a@example.com", t0 + LIMITS.password.windowMs)).toBe(false);
  });

  it("a correct sign-in clears the count", () => {
    for (let i = 0; i < LIMITS.password.max; i++) recordAttempt("password", "a@example.com");
    clearAttempts("password", "a@example.com");
    expect(isLimited("password", "a@example.com")).toBe(false);
  });

  it("a code is used up after a few wrong tries", () => {
    for (let i = 1; i < MAX_TRIES_PER_CODE; i++) expect(wrongTryUsesUpCode("code1")).toBe(false);
    expect(wrongTryUsesUpCode("code1")).toBe(true);
    expect(wrongTryUsesUpCode("code2")).toBe(false);
  });

  it("counts by the address the proxy added, not one the caller typed", () => {
    expect(callerIp(new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(callerIp(new Headers())).toBe("unknown");
  });
});

describe("comparing secrets", () => {
  it("empty or missing values never match", () => {
    expect(safeEqual("", "")).toBe(false);
    expect(safeEqual(undefined, undefined)).toBe(false);
    expect(bearerMatches("Bearer ", "")).toBe(false);
    expect(bearerMatches("Bearer undefined", undefined)).toBe(false);
  });
  it("matches the whole value only", () => {
    expect(bearerMatches("Bearer s3cret", "s3cret")).toBe(true);
    expect(bearerMatches("Bearer s3cre", "s3cret")).toBe(false);
    expect(bearerMatches("s3cret", "s3cret")).toBe(false);
  });
});
