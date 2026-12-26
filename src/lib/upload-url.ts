/**
 * Links to files in the uploads folder, as the server writes them: `/api/uploads/<name>` (older rows may
 * hold `/uploads/<name>`, which next.config rewrites). Pure, so the browser and the server share it.
 */
const PREFIXES = ["/api/uploads/", "/uploads/"];
const NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/;

export function isUploadName(name: string): boolean {
  return NAME.test(name) && !name.includes("..");
}

/** The plain file name in a link to an uploaded file (an access signature is dropped), else null. */
export function uploadNameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const prefix = PREFIXES.find((p) => url.startsWith(p));
  if (!prefix) return null;
  const name = url.slice(prefix.length).split("?")[0];
  return isUploadName(name) ? name : null;
}

export function uploadUrl(name: string): string {
  return `/api/uploads/${name}`;
}

/** A link that is safe to open from an employee's record: one of our uploads, or a plain https address. */
export function safeDocumentUrl(url: string | null | undefined): string | null {
  const name = uploadNameFromUrl(url);
  if (name) return uploadUrl(name);
  return isHttpsUrl(url) ? url : null;
}

/** A picture for a profile: one of our uploads, an https address or an embedded image. */
export function isSafeImageUrl(url: string): boolean {
  return uploadNameFromUrl(url) !== null || isHttpsUrl(url) || /^data:image\/(png|jpeg|gif|webp);base64,/.test(url);
}

function isHttpsUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}
