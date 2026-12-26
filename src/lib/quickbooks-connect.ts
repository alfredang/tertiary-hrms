import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { escapeHtml } from "@/lib/approval-result";

/** Shared by the two QuickBooks sign-in routes (connect and callback). Admins only. */
export const QBO_STATE_COOKIE = "qbo_connect_state";

export async function isQuickBooksAdmin(): Promise<boolean> {
  if (isDevAuthSkipped()) return true;
  const session = await auth();
  return session?.user?.role === "ADMIN";
}

/** The small result page in the sign-in window. Every value is escaped. */
export function resultPage(title: string, message: string, success: boolean, status = 200): NextResponse {
  const color = success ? "#22c55e" : "#ef4444";
  const icon = success ? "&#10004;" : "&#10008;";
  const res = new NextResponse(
    `<!DOCTYPE html>
<html><head><title>${escapeHtml(title)}</title></head>
<body style="font-family:system-ui;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0f172a;color:white;margin:0">
  <div style="text-align:center;max-width:500px;padding:40px">
    <div style="font-size:64px;color:${color};margin-bottom:16px">${icon}</div>
    <h1 style="margin:0 0 12px">${escapeHtml(title)}</h1>
    <p style="color:#94a3b8;line-height:1.6">${escapeHtml(message)}</p>
    <button onclick="window.close()" style="margin-top:24px;padding:10px 24px;background:#3b82f6;color:white;border:none;border-radius:8px;font-size:14px;cursor:pointer">Close Window</button>
  </div>
</body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
  res.cookies.set(QBO_STATE_COOKIE, "", { maxAge: 0, path: "/" });
  return res;
}
