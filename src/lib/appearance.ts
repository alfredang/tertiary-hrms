/**
 * Appearance (Alfred, 19 Nov 2026): each person picks Light, Dark or System in
 * My Profile -> Appearance. The choice is saved in this browser (localStorage), not on the
 * account. Nothing saved = Light.
 */
export const APPEARANCE_STORAGE_KEY = "tia-hrms-theme";

export const APPEARANCE_OPTIONS = ["light", "dark", "system"] as const;
export type Appearance = (typeof APPEARANCE_OPTIONS)[number];

/**
 * Everyone starts on Light (Alfred, 17 Dec 2026; before that System, with Light for the two
 * directors only). A person who picked Dark or System in My Profile keeps their choice.
 */
export const DEFAULT_APPEARANCE: Appearance = "light";

export function defaultAppearanceFor(_email?: string | null): Appearance {
  return DEFAULT_APPEARANCE;
}

export function isAppearance(value: unknown): value is Appearance {
  return typeof value === "string" && (APPEARANCE_OPTIONS as readonly string[]).includes(value);
}
