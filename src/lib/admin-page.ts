import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { SESSION_ENDED_URL } from "@/lib/session-ended";

/**
 * First line of every Settings page. The layout's own check is not enough: a page can be rendered
 * without its layout, so each page checks for itself before it reads anything.
 */
export async function requireAdminPage(): Promise<void> {
  if (isDevAuthSkipped()) return;
  const session = await auth();
  if (!session?.user) redirect(SESSION_ENDED_URL);
  if (session.user.role !== "ADMIN") redirect("/dashboard");
}
