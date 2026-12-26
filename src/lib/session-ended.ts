/**
 * Where a page sends someone with no session. "ended" tells the middleware to show the sign-in page
 * even when the browser still holds an unexpired token (the account left, or its password changed).
 */
export const SESSION_ENDED_URL = "/login?ended=1";
