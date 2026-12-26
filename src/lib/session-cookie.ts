import { getToken } from "next-auth/jwt";

/**
 * Reads the session cookie for the middleware (edge runtime: no database, no Node-only imports).
 * The cookie is decrypted with the same secret and salt (the cookie's own name) NextAuth uses, so
 * there is no second NextAuth instance whose key could differ from the main one.
 */
export const SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

/** Cookies present in the request, chunked ones ("name.0") included. */
export function sessionCookiesIn(cookieNames: string[]): string[] {
  return SESSION_COOKIE_NAMES.filter((n) => cookieNames.some((c) => c === n || c.startsWith(`${n}.`)));
}

/** True when the request carries a session token this server issued and that has not expired. */
export async function hasValidSession(
  headers: Headers,
  cookieNames: string[],
  secret: string | undefined = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
): Promise<boolean> {
  const present = sessionCookiesIn(cookieNames);
  if (present.length === 0) return false;
  if (!secret) {
    // Nothing to verify with. The pages and API routes check the session themselves.
    console.error("[middleware] AUTH_SECRET is not set: the session cookie could not be verified here");
    return true;
  }
  for (const cookieName of present) {
    // The cookie only: getToken would otherwise fall back to an Authorization header.
    const token = await getToken({
      req: { headers: new Headers({ cookie: headers.get("cookie") ?? "" }) },
      cookieName,
      salt: cookieName,
      secret,
      secureCookie: cookieName.startsWith("__Secure-"),
    });
    if (token) return true;
  }
  return false;
}
