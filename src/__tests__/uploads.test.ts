import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** One claim (e1), one leave document (e2), the company logo and a loose file, as rows of a tiny database. */
const { mockAuth, mockPrisma } = vi.hoisted(() => {
  const claims = [{ id: "c1", employeeId: "e1", receiptUrl: "/api/uploads/receipt.png" }];
  const leaves = [{ id: "l1", employeeId: "e2", documentUrl: "/uploads/mc.pdf" }];
  const find = (rows: any[], field: string) => vi.fn(async ({ where }: any) =>
    rows.find((r) => {
      const owner = where.employeeId;
      const ownerOk = owner === undefined || (typeof owner === "string" ? r.employeeId === owner : r.employeeId !== owner.not);
      return where[field].in.includes(r[field]) && ownerOk;
    }) ?? null);
  return {
    mockAuth: vi.fn(),
    mockPrisma: {
      companySettings: { findUnique: vi.fn(async () => ({ logo: "/api/uploads/logo.png" })) },
      expenseClaim: { findFirst: find(claims, "receiptUrl") },
      leaveRequest: { findFirst: find(leaves, "documentUrl") },
    },
  };
});
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/uploads/[...path]/route";
import { belongsToSomeoneElse, editedUploadUrl } from "@/lib/upload-access";
import { newUploadName, readUpload, resolveUploadPath, signUploadUrl, uploadSignatureValid, uploadedFileUrl } from "@/lib/upload-files";
import { isSafeImageUrl, safeDocumentUrl, uploadNameFromUrl } from "@/lib/upload-url";

const base = mkdtempSync(path.join(tmpdir(), "hrms-uploads-"));
const dir = path.join(base, "uploads");
const as = (employeeId: string, role = "STAFF", roles = [role]) => mockAuth.mockResolvedValue({ user: { employeeId, role, roles } });
const open = (name: string, query = "", accept = "*/*") =>
  GET(new NextRequest(`http://localhost/api/uploads/${name}${query}`, { headers: { accept } }), { params: Promise.resolve({ path: name.split("/") }) });

import { mkdirSync } from "fs";
mkdirSync(dir);
for (const f of ["receipt.png", "mc.pdf", "logo.png", "photo.jpg"]) writeFileSync(path.join(dir, f), f);
writeFileSync(path.join(base, "outside.txt"), "outside");
afterAll(() => rmSync(base, { recursive: true, force: true }));

beforeEach(() => {
  vi.stubEnv("UPLOAD_DIR", dir);
  vi.stubEnv("AUTH_SECRET", "test-secret");
  vi.stubEnv("SKIP_AUTH", "");
  mockAuth.mockReset().mockResolvedValue(null);
});

const BAD_LINKS = [
  "/api/uploads/../outside.txt", "/api/uploads/..%2Foutside.txt", "/api/uploads/a/../../outside.txt", "/api/uploads/sub/file.png",
  "/api/uploads/.env", "/api/uploads/", "/api/uploads/a\\..\\b", "/etc/passwd", "http://example.com/api/uploads/a.png", "javascript:alert(1)",
];

describe("links to uploaded files", () => {
  it.each(BAD_LINKS)("%s is not one of ours", async (url) => {
    expect(uploadNameFromUrl(url)).toBeNull();
    expect(await readUpload(url)).toBeNull();
    expect(uploadedFileUrl.safeParse(url).success).toBe(false);
  });

  it("reads a real one, and stores it without its signature", async () => {
    expect((await readUpload("/api/uploads/receipt.png"))?.buffer.toString()).toBe("receipt.png");
    expect(uploadedFileUrl.parse("/api/uploads/receipt.png?e=1&s=x")).toBe("/api/uploads/receipt.png");
    expect(uploadedFileUrl.parse("")).toBe("");
  });

  it("never resolves outside the folder, and new names cannot be guessed", () => {
    for (const n of ["..", "../outside.txt", "a/b", ".hidden", ""]) expect(resolveUploadPath(n)).toBeNull();
    expect(resolveUploadPath("receipt.png")).toBe(path.join(dir, "receipt.png"));
    expect(newUploadName(".png")).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(uploadNameFromUrl(`/api/uploads/${newUploadName(".png")}`)).not.toBeNull();
  });

  it("a preview opens our own files and https links only", () => {
    expect(safeDocumentUrl("/uploads/mc.pdf")).toBe("/api/uploads/mc.pdf");
    expect(safeDocumentUrl("https://utfs.io/f/abc")).toBe("https://utfs.io/f/abc");
    for (const u of ["javascript:alert(1)", "data:text/html,x", "http://example.com/x", "//example.com/x", "", null]) expect(safeDocumentUrl(u)).toBeNull();
    expect(isSafeImageUrl("data:image/png;base64,AAAA")).toBe(true);
    expect(isSafeImageUrl("data:image/svg+xml;base64,AAAA")).toBe(false);
  });
});

describe("GET /api/uploads/<name>", () => {
  it("without a session opens the company logo and nothing else", async () => {
    const logo = await open("logo.png");
    expect(logo.status).toBe(200);
    expect(logo.headers.get("cache-control")).toContain("public");
    for (const f of ["receipt.png", "mc.pdf", "photo.jpg", "missing.png"]) expect((await open(f)).status).toBe(401);
    const page = await open("receipt.png", "", "text/html");
    expect([page.status, page.headers.get("location")]).toEqual([307, "/login"]);
  });

  it("a receipt opens for its owner, the approvers and an accountant", async () => {
    as("e1");
    const own = await open("receipt.png");
    expect([own.status, own.headers.get("cache-control")]).toEqual([200, "private, max-age=3600"]);
    for (const role of ["ADMIN", "HR", "MANAGER"]) {
      as("e9", role);
      expect((await open("receipt.png")).status).toBe(200);
    }
    as("e9", "ACCOUNTANT");
    expect((await open("receipt.png")).status).toBe(200);
    for (const role of ["STAFF", "INTERN"]) {
      as("e9", role);
      expect((await open("receipt.png")).status).toBe(403);
    }
  });

  it("a leave document opens for its owner and the approvers, not for an accountant or a colleague", async () => {
    as("e2", "INTERN");
    expect((await open("mc.pdf")).status).toBe(200);
    as("e9", "ADMIN");
    expect((await open("mc.pdf")).status).toBe(200);
    for (const role of ["STAFF", "ACCOUNTANT"]) {
      as("e9", role);
      expect((await open("mc.pdf")).status).toBe(403);
    }
  });

  it("a profile photo opens for any signed-in user", async () => {
    as("e9");
    expect((await open("photo.jpg")).status).toBe(200);
  });

  it("the link in the apps opens without a session until it expires, for that file only", async () => {
    const signed = signUploadUrl("/api/uploads/receipt.png")!;
    const query = signed.slice(signed.indexOf("?"));
    expect((await open("receipt.png", query)).status).toBe(200);
    expect((await open("mc.pdf", query)).status).toBe(401);
    expect((await open("receipt.png", query.replace(/s=./, "s=_"))).status).toBe(401);
    expect((await open("receipt.png", query.replace(/e=\d+/, "e=99999999999"))).status).toBe(401);
  });

  it("refuses a path that is not a plain file name", async () => {
    as("e1", "ADMIN");
    for (const p of ["../outside.txt", "a/receipt.png", "..%2Foutside.txt"]) expect((await open(p)).status).toBe(400);
  });
});

describe("signed links", () => {
  const now = Date.UTC(2026, 11, 26, 10);
  it("stay the same all day and last between one and two days", () => {
    const url = signUploadUrl("/api/uploads/receipt.png", now)!;
    expect(signUploadUrl("/api/uploads/receipt.png", now + 3600_000)).toBe(url);
    const q = new URL(url, "http://x").searchParams;
    expect(uploadSignatureValid("receipt.png", q.get("e"), q.get("s"), now + 24 * 3600_000)).toBe(true);
    expect(uploadSignatureValid("receipt.png", q.get("e"), q.get("s"), now + 48 * 3600_000)).toBe(false);
  });
  it("leave other links and empty ones as they are, and need the server's secret", () => {
    expect(signUploadUrl(null)).toBeNull();
    expect(signUploadUrl("https://drive.example.com/x")).toBe("https://drive.example.com/x");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("NEXTAUTH_SECRET", "");
    delete process.env.AUTH_SECRET;
    expect(uploadSignatureValid("receipt.png", "99999999999", "")).toBe(false);
  });
});

describe("attaching a file to a request", () => {
  it("a colleague's file cannot be attached", async () => {
    expect(await belongsToSomeoneElse("/api/uploads/receipt.png", "e9")).toBe(true);
    expect(await belongsToSomeoneElse("/api/uploads/receipt.png", "e1")).toBe(false);
    expect(await belongsToSomeoneElse("/api/uploads/photo.jpg", "e9")).toBe(false);
  });
  it("editing keeps an unchanged link (an older https one too), removes on null, and takes a new upload", async () => {
    const old = "https://utfs.io/f/abc";
    expect(await editedUploadUrl(undefined, old, "e9")).toEqual({ ok: true, url: old });
    expect(await editedUploadUrl(old, old, "e9")).toEqual({ ok: true, url: old });
    expect(await editedUploadUrl(null, old, "e9")).toEqual({ ok: true, url: null });
    expect(await editedUploadUrl("/api/uploads/photo.jpg", old, "e9")).toEqual({ ok: true, url: "/api/uploads/photo.jpg" });
    for (const bad of ["https://example.com/x.png", "/api/uploads/../outside.txt", "/api/uploads/receipt.png"]) {
      expect(await editedUploadUrl(bad, old, "e9")).toEqual({ ok: false });
    }
  });
});
