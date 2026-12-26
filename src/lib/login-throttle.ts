/**
 * Limits on sign-in attempts, kept in the process's memory (one container; a restart clears them).
 * globalThis, because Next.js bundles routes separately and each would otherwise count alone.
 */
type Hit = { times: number[] };
const store: Map<string, Hit> = ((globalThis as any).__hrmsLoginThrottle ??= new Map<string, Hit>());

const MINUTE = 60_000;
const MAX_KEYS = 10_000;

export const LIMITS = {
  /** Wrong passwords for one account. */
  password: { max: 10, windowMs: 15 * MINUTE },
  /** Wrong codes for one account, across every code it was sent. */
  otpWrong: { max: 15, windowMs: 60 * MINUTE },
  /** Codes emailed to one address. */
  otpSend: { max: 5, windowMs: 15 * MINUTE },
  /** Code requests from one network address. Generous: the whole office shares one. */
  otpSendIp: { max: 60, windowMs: 15 * MINUTE },
} as const;
export type LimitName = keyof typeof LIMITS;

/** Wrong tries allowed on one emailed code before it is cancelled. */
export const MAX_TRIES_PER_CODE = 5;
export const OTP_EXPIRY_MINUTES = 10;

const keyOf = (limit: LimitName | "code", id: string) => `${limit}:${id.trim().toLowerCase()}`;

function recent(key: string, windowMs: number, now: number): number[] {
  const hit = store.get(key);
  if (!hit) return [];
  hit.times = hit.times.filter((t) => now - t < windowMs);
  if (hit.times.length === 0) store.delete(key);
  return hit.times;
}

function add(key: string, now: number) {
  const hit = store.get(key) ?? { times: [] };
  hit.times.push(now);
  store.set(key, hit);
  if (store.size > MAX_KEYS) {
    const longest = Math.max(...Object.values(LIMITS).map((l) => l.windowMs));
    for (const [k, h] of Array.from(store)) if (now - h.times[h.times.length - 1] >= longest) store.delete(k);
    // Still full: drop the oldest entries.
    for (const k of Array.from(store.keys())) {
      if (store.size <= MAX_KEYS) break;
      store.delete(k);
    }
  }
}

export function isLimited(limit: LimitName, id: string, now = Date.now()): boolean {
  const { max, windowMs } = LIMITS[limit];
  return recent(keyOf(limit, id), windowMs, now).length >= max;
}

export function recordAttempt(limit: LimitName, id: string, now = Date.now()): void {
  recent(keyOf(limit, id), LIMITS[limit].windowMs, now);
  add(keyOf(limit, id), now);
}

export function clearAttempts(limit: LimitName, id: string): void {
  store.delete(keyOf(limit, id));
}

/** Counts a wrong try on one code; true when that code has had its last try. */
export function wrongTryUsesUpCode(codeId: string, now = Date.now()): boolean {
  const key = keyOf("code", codeId);
  recent(key, OTP_EXPIRY_MINUTES * MINUTE, now);
  add(key, now);
  return (store.get(key)?.times.length ?? 0) >= MAX_TRIES_PER_CODE;
}

/** The caller's address as the proxy in front of the app reports it (the last hop it added). */
export function callerIp(headers: Headers): string {
  const hops = (headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops[hops.length - 1] || headers.get("x-real-ip") || "unknown";
}

/** Tests only. */
export function resetLoginThrottle(): void {
  store.clear();
}
