import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { canonicalRedirect } from "@/lib/canonical-host";
import { upgradeRequired } from "@/lib/mobile-app-version";

// Middleware only checks for the *presence* of a session cookie, not its
// validity. Validating the JWT in middleware required a second NextAuth
// instance whose derived encryption key drifted from the main one's after
// session refreshes — causing valid sessions to look invalid here and
// bouncing users to /login mid-action. Real auth + role checks happen in
// the layout and pages, which use the full NextAuth config from auth.ts.

const SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

function hasSessionCookie(req: NextRequest): boolean {
  for (const name of SESSION_COOKIE_NAMES) {
    if (req.cookies.get(name)) return true;
  }
  return false;
}

export async function middleware(req: NextRequest) {
  if (isDevAuthSkipped()) return NextResponse.next();

  const moved = canonicalRedirect(req);
  if (moved) return moved;

  const { pathname } = req.nextUrl;

  // Force update: an app older than the store's version gets 426 on its data calls
  // (src/lib/mobile-app-version.ts). Sign-in and /api/public stay open.
  if (pathname.startsWith("/api/mobile/")) {
    const upgrade = await upgradeRequired(req.headers);
    if (upgrade) return NextResponse.json(upgrade, { status: 426 });
  }

  const publicRoutes = [
    "/login",
    "/register",
    "/api/auth",
    "/api/cron",
    "/api/agent",
    "/api/uploadthing",
    "/api/public",
    "/api/webhooks",
    "/privacy-policy",
    "/sign/appraisal", // signing an appraisal on a phone, checked by its one-time token (src/lib/appraisal-actions.ts)
    "/share/org-chart", // view-only org chart link, checked by its signed token (src/lib/org-chart-share.ts)
    "/myinfo",
    "/api/myinfo/auth",
    "/api/myinfo/callback",
  ];
  const isPublicRoute = publicRoutes.some((route) => pathname.startsWith(route));

  const isLoggedIn = hasSessionCookie(req);

  if (!isLoggedIn && !isPublicRoute) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  if (isLoggedIn && (pathname === "/login" || pathname === "/register" || pathname === "/")) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
