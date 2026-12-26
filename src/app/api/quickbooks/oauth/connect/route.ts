import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { isQuickBooksAdmin, QBO_STATE_COOKIE, resultPage } from "@/lib/quickbooks-connect";

export const dynamic = "force-dynamic"; // reads credentials per request; never prerender

const QBO_AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
const SCOPES = "com.intuit.quickbooks.accounting";

export async function GET(_req: NextRequest) {
  if (!(await isQuickBooksAdmin())) {
    return resultPage("Admins only", "Sign in to the HRMS as an admin, then connect QuickBooks from Settings.", false, 403);
  }

  const [clientIdRow, redirectUriRow] = await Promise.all([
    prisma.companyCredential.findUnique({ where: { keyName: "QUICKBOOKS_CLIENT_ID" } }),
    prisma.companyCredential.findUnique({ where: { keyName: "QUICKBOOKS_REDIRECT_URI" } }),
  ]);

  const clientId = clientIdRow?.keyValue;
  if (!clientId) {
    return resultPage("Configuration Error", "QuickBooks Client ID is not configured. Please save your credentials first.", false, 400);
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = redirectUriRow?.keyValue?.trim() || `${appUrl}/api/quickbooks/oauth/callback`;
  const state = randomBytes(16).toString("hex");

  const authUrl =
    `${QBO_AUTH_URL}` +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent(SCOPES)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&state=${encodeURIComponent(state)}`;

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(QBO_STATE_COOKIE, state, {
    httpOnly: true,
    secure: appUrl.startsWith("https"),
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}
