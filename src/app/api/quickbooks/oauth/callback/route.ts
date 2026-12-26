import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { isQuickBooksAdmin, QBO_STATE_COOKIE, resultPage as html } from "@/lib/quickbooks-connect";
import { safeEqual } from "@/lib/secure-compare";

const QBO_TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";

export async function GET(req: NextRequest) {
  if (!(await isQuickBooksAdmin())) {
    return html("Admins only", "Sign in to the HRMS as an admin, then connect QuickBooks from Settings.", false, 403);
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const realmId = searchParams.get("realmId");
  const oauthError = searchParams.get("error");

  if (oauthError) {
    return html("Authorization Failed", `QuickBooks returned an error: ${oauthError}`, false);
  }

  if (!code || !realmId) {
    return html("Missing Parameters", "Missing authorization code or realmId.", false);
  }

  // Only the window this admin opened from Settings a moment ago may finish the sign-in.
  if (!safeEqual(searchParams.get("state"), req.cookies.get(QBO_STATE_COOKIE)?.value)) {
    return html("Please start again", "This sign-in did not start from Settings, or it took too long. Close this window and press Connect again.", false, 400);
  }
  if (!/^\d{1,30}$/.test(realmId)) {
    return html("Missing Parameters", "The company ID returned by QuickBooks is not valid.", false, 400);
  }

  const [clientIdRow, clientSecretRow, redirectUriRow] = await Promise.all([
    prisma.companyCredential.findUnique({ where: { keyName: "QUICKBOOKS_CLIENT_ID" } }),
    prisma.companyCredential.findUnique({ where: { keyName: "QUICKBOOKS_CLIENT_SECRET" } }),
    prisma.companyCredential.findUnique({ where: { keyName: "QUICKBOOKS_REDIRECT_URI" } }),
  ]);

  const clientId = clientIdRow?.keyValue;
  const clientSecret = clientSecretRow?.keyValue;

  if (!clientId || !clientSecret) {
    return html("Configuration Error", "QuickBooks Client ID or Client Secret not found. Please save your credentials first.", false);
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = redirectUriRow?.keyValue?.trim() || `${appUrl}/api/quickbooks/oauth/callback`;

  try {
    const tokenRes = await fetch(QBO_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: `grant_type=authorization_code&code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(redirectUri)}`,
    });

    if (!tokenRes.ok) {
      console.error("[quickbooks-oauth] token exchange failed:", tokenRes.status);
      return html("Token Exchange Failed", `QuickBooks refused the sign-in (${tokenRes.status}). Check the Client ID, Client Secret and Redirect URI, then try again.`, false);
    }

    const tokenData = await tokenRes.json();
    const refreshToken = tokenData.refresh_token;

    if (!refreshToken) {
      return html("No Refresh Token", "Token response did not include a refresh token.", false);
    }

    // Save refresh token and realm ID to DB
    await Promise.all([
      prisma.companyCredential.upsert({
        where: { keyName: "QUICKBOOKS_REFRESH_TOKEN" },
        update: { keyValue: refreshToken },
        create: { keyName: "QUICKBOOKS_REFRESH_TOKEN", keyValue: refreshToken },
      }),
      prisma.companyCredential.upsert({
        where: { keyName: "QUICKBOOKS_REALM_ID" },
        update: { keyValue: realmId },
        create: { keyName: "QUICKBOOKS_REALM_ID", keyValue: realmId },
      }),
    ]);

    return html(
      "QuickBooks Connected!",
      `Authorization successful. Realm ID: ${realmId}. You can close this window.`,
      true
    );
  } catch (err) {
    console.error("[quickbooks-oauth] failed:", err instanceof Error ? err.message : err);
    return html("Error", "Something went wrong while connecting QuickBooks. Please try again.", false);
  }
}
