import { cookies } from "next/headers";
import { encode, getToken } from "next-auth/jwt";
import { passwordVersion } from "@/lib/login-password";
import { SESSION_COOKIE_NAMES } from "@/lib/session-cookie";

const MAX_AGE = 30 * 24 * 60 * 60;

/**
 * Changing a password ends the account's other sessions (src/lib/auth.ts, jwt callback). The browser
 * or app that made the change stays signed in: its token is written again with the new version.
 */
export async function keepThisSession(requestHeaders: Headers, newPasswordHash: string): Promise<void> {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return;
  const store = await cookies();
  for (const name of SESSION_COOKIE_NAMES) {
    if (!store.get(name)) continue;
    const secure = name.startsWith("__Secure-");
    const token = await getToken({
      req: { headers: new Headers({ cookie: requestHeaders.get("cookie") ?? "" }) },
      cookieName: name, salt: name, secret, secureCookie: secure,
    });
    if (!token) continue;
    const value = await encode({
      token: { ...token, passwordVersion: passwordVersion(newPasswordHash) },
      secret, salt: name, maxAge: MAX_AGE,
    });
    store.set(name, value, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: MAX_AGE });
  }
}
