import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { canonicalRedirect } from "@/lib/canonical-host";
import { upgradeRequired } from "@/lib/mobile-app-version";
import { hasValidSession } from "@/lib/session-cookie";

// The middleware checks that the session cookie is a token this server issued and that it has not
// expired (src/lib/session-cookie.ts). It is a first gate only: roles, people who have left and
// changed passwords are checked by each page and API route through auth(). A layout is never the
// only check on a page, because Next.js can render a page without its layout.

/** A page visit in a browser (redirect to sign-in) or a data call (401 JSON, which the apps understand). */
function wantsPage(req: NextRequest): boolean {
  if (!req.nextUrl.pathname.startsWith("/api/")) return true;
  return (req.headers.get("accept") ?? "").includes("text/html");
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

  const isLoggedIn = await hasValidSession(req.headers, req.cookies.getAll().map((c) => c.name));

  if (!isLoggedIn && !isPublicRoute) {
    if (!wantsPage(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  // "?ended=1": a page found the session closed (left, password changed) although its token has not
  // expired. Show the sign-in page instead of sending the person back and forth.
  const ended = pathname === "/login" && req.nextUrl.searchParams.get("ended") === "1";
  if (isLoggedIn && !ended && (pathname === "/login" || pathname === "/register" || pathname === "/")) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
