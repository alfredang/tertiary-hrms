import { createHmac, randomUUID } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import * as z from "zod";
import { safeEqual } from "@/lib/secure-compare";
import { isUploadName, uploadNameFromUrl, uploadUrl } from "@/lib/upload-url";

/** The uploads folder (receipts, medical certificates, profile photos, the company logo) on the server. */
export function uploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));
}

/** Where an uploaded file is on disk; null for anything that is not a plain file name in the folder. */
export function resolveUploadPath(name: string): string | null {
  if (!isUploadName(name)) return null;
  const dir = uploadDir();
  const file = path.resolve(dir, name);
  return path.dirname(file) === dir ? file : null;
}

export function newUploadName(ext: string): string {
  return `${randomUUID()}${ext}`;
}

/** Reads the uploaded file a stored link points to; null when the link is not to one of our uploads. */
export async function readUpload(url: string | null | undefined): Promise<{ name: string; ext: string; buffer: Buffer } | null> {
  const name = uploadNameFromUrl(url);
  const file = name && resolveUploadPath(name);
  if (!name || !file) return null;
  return { name, ext: path.extname(name).toLowerCase(), buffer: await readFile(file) };
}

export const UPLOAD_LINK_MESSAGE = "Please attach the file again.";

/** A link a form sends for a file it has just uploaded, stored without any access signature. */
export const uploadedFileUrl = z
  .string()
  .refine((url) => url === "" || uploadNameFromUrl(url) !== null, UPLOAD_LINK_MESSAGE)
  .transform((url) => {
    const name = uploadNameFromUrl(url);
    return name ? uploadUrl(name) : "";
  });

/* ---- Signed links for the native apps, which open receipts and photos without the sign-in cookie ---- */

const DAY_MS = 24 * 60 * 60 * 1000;

function signature(name: string, expires: number): string | null {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update(`upload:${name}:${expires}`).digest("base64url");
}

/**
 * The same link with a signature that lets it open without a session until the end of the next day (UTC),
 * so it stays the same all day and the apps can cache the picture. Other links are returned unchanged.
 */
export function signUploadUrl<T extends string | null | undefined>(url: T, now = Date.now()): T | string {
  const name = uploadNameFromUrl(url);
  if (!name) return url;
  const expires = (Math.floor(now / DAY_MS) + 2) * (DAY_MS / 1000);
  const sig = signature(name, expires);
  return sig ? `${uploadUrl(name)}?e=${expires}&s=${sig}` : url;
}

export function uploadSignatureValid(name: string, expires: string | null, sig: string | null, now = Date.now()): boolean {
  if (!expires || !sig || !/^\d{1,12}$/.test(expires)) return false;
  if (Number(expires) * 1000 <= now) return false;
  return safeEqual(sig, signature(name, Number(expires)));
}
