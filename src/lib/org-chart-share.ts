import { SignJWT, jwtVerify } from "jose";

/**
 * View-only link to the organisation chart for people without an HRMS account (Alfred, 17 Dec 2026).
 * An admin makes it on /org-chart; it is a signed token that opens /share/org-chart/<token> and its PDF,
 * nothing else, and lapses after ORG_SHARE_DAYS. The shared view shows names and roles only:
 * no photos, no links to person pages, no server names.
 */
export const ORG_SHARE_DAYS = 30;
const PURPOSE = "org-chart-view";

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(s);
}

export async function makeOrgShareToken(now = new Date(), days = ORG_SHARE_DAYS): Promise<{ token: string; expires: Date }> {
  const expires = new Date(now.getTime() + days * 86_400_000);
  const token = await new SignJWT({ p: PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(expires.getTime() / 1000))
    .sign(secret());
  return { token, expires };
}

/** The link's expiry, or null when the token is not a valid, unexpired org chart link. */
export async function verifyOrgShareToken(token: string | null | undefined, now = new Date()): Promise<Date | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { currentDate: now, algorithms: ["HS256"] });
    if (payload.p !== PURPOSE || !payload.exp) return null;
    return new Date(payload.exp * 1000);
  } catch {
    return null;
  }
}
