/**
 * Saved keys and passwords are write-only in Settings: the browser gets a mask, never the value.
 * A mask sent back by a form that was not touched means "keep the saved value".
 */
const DOT = "•";

/** Twelve dots, plus the last four characters when the value is long enough to spare them. */
export function maskSecret(value: string | null | undefined): string {
  if (!value) return "";
  return DOT.repeat(12) + (value.length >= 20 ? value.slice(-4) : "");
}

/** True for anything that holds a mask character: never a real key or password. */
export function isMaskedSecret(value: string | null | undefined): boolean {
  return !!value && value.includes(DOT);
}

/**
 * True for a mask exactly as maskSecret writes it: the form field was not touched. It does not have
 * to match the value saved now, because a token can be rotated while the page is open.
 */
export function isUntouchedMask(value: string | null | undefined): boolean {
  return !!value && /^•{12}[^•]{0,4}$/.test(value);
}

/** Shown when someone typed into a masked value instead of replacing it. */
export const PARTIAL_SECRET_MESSAGE = "Clear the field and enter the whole value. A hidden value cannot be edited in part.";

/** CompanyCredential rows that are secrets. The others (addresses, ids, URLs) are shown as saved. */
export const SECRET_CREDENTIAL_KEYS: ReadonlySet<string> = new Set([
  "QUICKBOOKS_CLIENT_ID",
  "QUICKBOOKS_CLIENT_SECRET",
  "QUICKBOOKS_REFRESH_TOKEN",
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "SMTP_PASS",
  "CLAUDE_API_KEY",
  "HABITAP_PASSWORD",
  "AGENT_API_KEY",
]);

export function credentialForBrowser(keyName: string, value: string | null | undefined): string {
  return SECRET_CREDENTIAL_KEYS.has(keyName) ? maskSecret(value) : (value ?? "");
}

/** A webhook as Settings may see it: its Bearer token masked (the endpoint URL is shown in full). */
export function webhookForBrowser<T extends { authToken: string | null }>(webhook: T): T {
  return { ...webhook, authToken: maskSecret(webhook.authToken) || null };
}
