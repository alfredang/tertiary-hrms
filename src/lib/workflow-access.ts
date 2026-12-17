import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";

/** Agentic Workflows pages and actions (Alfred, 17 Dec 2026): role ADMIN only. */
export async function getWorkflowAdmin(): Promise<{ allowed: boolean; name: string; userId: string | null }> {
  if (isDevAuthSkipped()) return { allowed: true, name: "Dev admin", userId: null };
  const session = await auth();
  const user = session?.user;
  return { allowed: user?.role === "ADMIN", name: user?.name ?? "", userId: user?.id ?? null };
}
