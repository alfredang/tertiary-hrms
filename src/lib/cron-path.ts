/** The scheduled-job address "Run Now" may call: one of this app's own /api/cron/ routes, nothing else. */
export function cronJobUrl(appUrl: string, path: unknown): string | null {
  if (typeof path !== "string" || !/^\/api\/cron\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*(\?[A-Za-z0-9_=&-]*)?$/.test(path)) return null;
  try {
    const base = new URL(appUrl);
    const url = new URL(path, base.origin);
    return url.origin === base.origin ? url.toString() : null;
  } catch {
    return null;
  }
}
