import { PARTIAL_SECRET_MESSAGE, credentialForBrowser, isMaskedSecret, isUntouchedMask } from "@/lib/secret-mask";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDevAuthSkipped } from "@/lib/dev-auth";

const ALLOWED_KEYS = [
  "QUICKBOOKS_CLIENT_ID",
  "QUICKBOOKS_CLIENT_SECRET",
  "QUICKBOOKS_REFRESH_TOKEN",
  "QUICKBOOKS_REALM_ID",
  "QUICKBOOKS_REDIRECT_URI",
  "QUICKBOOKS_PROXY_URL",
  "GMAIL_EMAIL_USER",
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "SMTP_HOST",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_PORT",
  "SMTP_FROM",
  "SMTP_SECURE",
  "CLAUDE_API_KEY",
  "HABITAP_USERNAME",
  "HABITAP_PASSWORD",
  // Native app OAuth client ids, checked by /api/auth/google-mobile. Public
  // values (native clients carry no secret) kept here so a new mobile build can
  // be authorised without a redeploy.
  "GOOGLE_IOS_CLIENT_ID",
  "GOOGLE_ANDROID_CLIENT_ID",
  // Bearer key external AI agents send to /api/agent/*.
  "AGENT_API_KEY",
] as const;

type AllowedKey = (typeof ALLOWED_KEYS)[number];

async function requireAdmin() {
  if (isDevAuthSkipped()) return true;
  const session = await auth();
  if (!session?.user) return false;
  return session.user.role === "ADMIN";
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await prisma.companyCredential.findMany({
    where: { keyName: { in: [...ALLOWED_KEYS] } },
  });

  const credentials: Record<string, string> = {};
  for (const row of rows) credentials[row.keyName] = credentialForBrowser(row.keyName, row.keyValue);

  return NextResponse.json(credentials);
}

export async function PATCH(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: Record<string, string> = await req.json();

  // An untouched field comes back as its mask and keeps the saved value. A mask someone typed into
  // is refused before anything is saved, so a broken key can never replace a working one.
  const updates: [string, string][] = [];
  for (const [keyName, keyValue] of Object.entries(body)) {
    if (!ALLOWED_KEYS.includes(keyName as AllowedKey)) continue;
    const value = typeof keyValue === "string" ? keyValue.trim() : "";
    if (!value) continue;
    if (isUntouchedMask(value)) continue;
    if (isMaskedSecret(value)) {
      return NextResponse.json({ error: PARTIAL_SECRET_MESSAGE }, { status: 400 });
    }
    updates.push([keyName, value]);
  }

  for (const [keyName, value] of updates) {
    await prisma.companyCredential.upsert({
      where: { keyName },
      update: { keyValue: value },
      create: { keyName, keyValue: value },
    });
  }

  return NextResponse.json({ ok: true });
}
