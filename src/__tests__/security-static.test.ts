import { readFileSync, readdirSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/** Rules a later change could break without any other test noticing. */
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
function files(dir: string, ext: RegExp): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const p = path.join(dir, name);
    if (["node_modules", ".next", ".git", "uploads"].includes(name)) return [];
    return statSync(path.join(root, p)).isDirectory() ? files(p, ext) : ext.test(name) ? [p] : [];
  });
}

describe("pages check access themselves (a layout is not a gate)", () => {
  const settings = files("src/app/(dashboard)/settings", /^page\.tsx$/);
  // The leave-policy page runs in the browser and reads through APIs that check the role; /settings only redirects.
  const reading = settings.filter((f) => !read(f).startsWith('"use client"') && /export default async function/.test(read(f)));

  it("finds the settings pages", () => expect(reading.length).toBeGreaterThanOrEqual(6));

  it.each(reading)("%s starts with requireAdminPage()", (f) => {
    const src = read(f);
    const page = src.slice(src.indexOf("export default async function"));
    // The first thing the page awaits is the check.
    expect(page.slice(page.indexOf("await "))).toMatch(/^await requireAdminPage\(\);/);
    expect(page.slice(0, page.indexOf("await "))).not.toContain("prisma");
  });

  it("someone else's profile page needs ADMIN / HR / MANAGER", () => {
    expect(read("src/app/(dashboard)/employees/[id]/page.tsx")).toContain("!hasAdminAccess(session.user.role) && session.user.employeeId !== id");
  });
});

describe("uploaded files", () => {
  it("are read and named only through src/lib/upload-files.ts", () => {
    const own = files("src", /\.tsx?$/).filter((f) => !f.includes("__tests__") && f !== "src/lib/upload-files.ts");
    for (const f of own) {
      expect(read(f), f).not.toMatch(/process\.env\.UPLOAD_DIR|slice\(localPrefix/);
    }
  });
});

describe("no shared password", () => {
  it("nothing falls back to a written-in password", () => {
    const code = ["src", "scripts", "prisma", "e2e"].flatMap((d) => files(d, /\.tsx?$/)).filter((f) => !f.includes("__tests__"));
    for (const f of code) {
      expect(read(f), f).not.toMatch(/PASSWORD\s*(\|\||\?\?)\s*["'`][^"'`]/);
      if (f !== "src/lib/login-password.ts") expect(read(f), f).not.toContain("Password123");
    }
  });
});

describe("no real NRIC in this public repository", () => {
  /** Example numbers used in tests and placeholders. */
  const EXAMPLES = /^[STFGM](0123456|1234567|0000\d{3})[A-Z]$/;
  function realLooking(id: string): boolean {
    const sum = [2, 7, 6, 5, 4, 3, 2].reduce((t, w, i) => t + w * Number(id[i + 1]), 0);
    const first = id[0];
    if (first === "S" || first === "T") return "JZIHGFEDCBA"[(sum + (first === "T" ? 4 : 0)) % 11] === id[8];
    if (first === "F" || first === "G") return "XWUTRQPNMLK"[(sum + (first === "G" ? 4 : 0)) % 11] === id[8];
    return "KLJNPQRTUWX"[10 - ((sum + 3) % 11)] === id[8];
  }
  it("finds none in the code, scripts and documents", () => {
    const all = ["src", "scripts", "prisma", "docs", "e2e"].flatMap((d) => files(d, /\.(tsx?|mjs|js|md|json|sql|csv|txt|html)$/)).concat("README.md");
    const found = all.filter((f) => (read(f).match(/\b[STFGM]\d{7}[A-Z]\b/g) ?? []).some((id) => !EXAMPLES.test(id) && realLooking(id)));
    expect(found).toEqual([]);
  });
});

describe("server settings", () => {
  it("starting the container never changes the database", () => {
    const cmd = read("Dockerfile").split("\n").filter((l) => l.startsWith("CMD") || l.startsWith("RUN")).join("\n");
    expect(cmd).not.toMatch(/db push|accept-data-loss|migrate/);
  });
  it("response headers and pictures", () => {
    const cfg = read("next.config.mjs");
    expect(cfg).toContain("poweredByHeader: false");
    expect(cfg).toContain("unoptimized: true");
    expect(cfg).toContain("Strict-Transport-Security");
    expect(cfg).toContain("frame-ancestors 'none'");
  });
});
