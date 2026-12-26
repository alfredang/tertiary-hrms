import bcrypt from "bcryptjs";
import { createHmac, randomInt } from "crypto";
import { safeEqual } from "@/lib/secure-compare";

/**
 * Password sign-in rules. An account with no password can never sign in with one, and the shared
 * starting password no longer signs anyone in: those people use Google or an emailed code, then set
 * their own password in My Profile, or an admin gives them a temporary one with Reset Password.
 */

/** Starting passwords that were shared between accounts: these, and the one configured on the server. */
const RETIRED_SHARED_PASSWORDS = ["Password123", "123456"];

export function isSharedPassword(input: string): boolean {
  const shared = [...RETIRED_SHARED_PASSWORDS, process.env.DEFAULT_EMPLOYEE_PASSWORD?.trim()];
  return shared.some((p) => safeEqual(input, p));
}

export async function passwordMatches(stored: string | null | undefined, input: string): Promise<boolean> {
  if (!stored || !input) return false;
  return bcrypt.compare(input, stored);
}

/** A random starting or temporary password, easy to read out: no 0/O, 1/l/I. */
export function generateTemporaryPassword(length = 14): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");
}

/**
 * A short fingerprint of the stored password, kept in the session token. When the password changes,
 * tokens issued before it no longer match and those sessions end at their next refresh. The token is
 * encrypted, and this is an HMAC with the server's secret, so it says nothing about the password.
 */
export function passwordVersion(stored: string | null | undefined): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
  return createHmac("sha256", secret).update(`password-version:${stored ?? ""}`).digest("base64url").slice(0, 16);
}
