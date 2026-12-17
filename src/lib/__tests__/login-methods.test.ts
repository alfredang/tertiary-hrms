import { describe, expect, it } from "vitest";
import { loginMethods } from "@/lib/login-policy";

// Login Details card (Alfred, 17 Dec 2026): Social Login (Google) for staff with a company account.
describe("login methods", () => {
  it("gives staff with a company email Google, the email code and the password", () => {
    expect(loginMethods("deepa@tertiaryinfotech.com", "FULL_TIME")).toEqual({ allowed: true, google: true, emailCode: true, password: true });
  });
  it("gives a personal email (interns, part-time) the email code and password, not Google", () => {
    expect(loginMethods("someone@gmail.com", "INTERN")).toEqual({ allowed: true, google: false, emailCode: true, password: true });
    expect(loginMethods("someone@gmail.com", "PART_TIME")).toMatchObject({ google: false, emailCode: true });
  });
  it("refuses a full-time staff member on a personal email", () => {
    expect(loginMethods("someone@gmail.com", "FULL_TIME")).toEqual({ allowed: false, google: false, emailCode: false, password: false });
  });
});
