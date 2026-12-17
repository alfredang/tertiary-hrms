/**
 * NRIC / FIN masking (Alfred, 17 Dec 2026): only an admin sees a full NRIC. Everyone else, the person
 * included, sees the first four digits after the letter hidden: S1234567D → S****567D. Applied on the
 * server before the value leaves it (pages, the employee and profile APIs, the apps' profile).
 */
export const NRIC_MASK = "*";

export function maskNric(nric: string | null | undefined): string | null {
  if (!nric) return null;
  const v = nric.trim();
  if (!v) return v;
  // Letter + 7 digits + letter (S/T/F/G/M), else keep the first character and hide the next four.
  const m = /^([A-Za-z])(\d{4})(.*)$/.exec(v);
  if (m) return `${m[1]}${NRIC_MASK.repeat(4)}${m[3]}`;
  return v.length <= 1 ? NRIC_MASK : `${v[0]}${NRIC_MASK.repeat(Math.min(4, v.length - 1))}${v.slice(5)}`;
}

/** The NRIC as this viewer may see it: in full for an admin, masked for anyone else. */
export function nricFor(viewerRole: string | null | undefined, nric: string | null | undefined): string | null {
  return viewerRole === "ADMIN" ? (nric ?? null) : maskNric(nric);
}

/** A masked value sent back by a form: never saved over the real NRIC. */
export function isMaskedNric(value: string | null | undefined): boolean {
  return !!value && value.includes(NRIC_MASK);
}
