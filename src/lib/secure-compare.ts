import { createHash, timingSafeEqual } from "crypto";

/** Compare two secrets in constant time. Empty or missing values never match. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** `Authorization: Bearer <secret>` check for the cron, sync and webhook callers. */
export function bearerMatches(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret) return false;
  return safeEqual(authorization, `Bearer ${secret}`);
}
