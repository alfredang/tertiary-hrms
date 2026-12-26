import { prisma } from "@/lib/prisma";
import { hasAdminAccess } from "@/lib/utils";
import { uploadNameFromUrl, uploadUrl } from "@/lib/upload-url";

type Viewer = { role?: string; roles?: string[]; employeeId?: string } | null | undefined;

/** Stored links may be in the older `/uploads/…` form. */
const linksTo = (name: string) => ({ in: [uploadUrl(name), `/uploads/${name}`] });

/** An expense claim and a leave request the file is attached to. findFirst: lists leave out the demo account. */
function attachedTo(name: string, where: { employeeId?: string | { not: string } } = {}) {
  const select = { id: true } as const;
  return Promise.all([
    prisma.expenseClaim.findFirst({ where: { ...where, receiptUrl: linksTo(name) }, select }),
    prisma.leaveRequest.findFirst({ where: { ...where, documentUrl: linksTo(name) }, select }),
  ]);
}

/** The company logo is on the login page, so it opens for anyone. */
export async function isCompanyLogo(name: string): Promise<boolean> {
  const settings = await prisma.companySettings.findUnique({
    where: { id: "company_settings" },
    select: { logo: true },
  });
  return uploadNameFromUrl(settings?.logo) === name;
}

/**
 * A receipt or a leave document opens for the person it belongs to and the approvers (ADMIN / HR /
 * MANAGER); accountants process claims, so they open receipts too. Anything else (profile photos, a file
 * uploaded a moment ago and not submitted yet) opens for any signed-in user.
 */
export async function mayOpenUpload(name: string, viewer: Viewer): Promise<boolean> {
  if (!viewer) return false;
  if (viewer.role && hasAdminAccess(viewer.role)) return true;
  const [claim, leave] = await attachedTo(name);
  if (!claim && !leave) return true;
  if (viewer.employeeId) {
    const own = await attachedTo(name, { employeeId: viewer.employeeId });
    if (own.some(Boolean)) return true;
  }
  return Boolean(claim) && !leave && Boolean(viewer.roles?.includes("ACCOUNTANT"));
}

/** True when the file is already attached to a colleague's claim or leave, so it cannot be attached here. */
export async function belongsToSomeoneElse(url: string | null | undefined, employeeId: string): Promise<boolean> {
  const name = uploadNameFromUrl(url);
  if (!name) return false;
  return (await attachedTo(name, { employeeId: { not: employeeId } })).some(Boolean);
}

/**
 * The link to store when someone edits their own request: nothing sent or the same file keeps what is
 * stored (older rows may hold an https link), null removes it, and a new file must be one just uploaded.
 */
export async function editedUploadUrl(
  sent: string | null | undefined,
  stored: string | null,
  employeeId: string,
): Promise<{ ok: true; url: string | null } | { ok: false }> {
  if (sent === undefined || sent === stored) return { ok: true, url: stored };
  if (!sent) return { ok: true, url: null };
  const name = uploadNameFromUrl(sent);
  if (!name) return { ok: false };
  if (name === uploadNameFromUrl(stored)) return { ok: true, url: stored };
  if (await belongsToSomeoneElse(sent, employeeId)) return { ok: false };
  return { ok: true, url: uploadUrl(name) };
}
