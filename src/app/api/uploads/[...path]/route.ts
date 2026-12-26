import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { isCompanyLogo, mayOpenUpload } from "@/lib/upload-access";
import { resolveUploadPath, uploadSignatureValid } from "@/lib/upload-files";

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

/**
 * GET /api/uploads/<name> — receipts, medical certificates, profile photos and the company logo.
 * The logo is public (login page). Everything else needs a signed link (native apps) or a signed-in user
 * who may see it (src/lib/upload-access.ts).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    const { path: segments } = await params;
    const name = segments.length === 1 ? segments[0] : "";
    const filePath = resolveUploadPath(name);
    if (!filePath) return new Response("Invalid path", { status: 400 });

    const isPublic = await isCompanyLogo(name);
    if (!isPublic && !isDevAuthSkipped()) {
      const query = req.nextUrl.searchParams;
      if (!uploadSignatureValid(name, query.get("e"), query.get("s"))) {
        const session = await auth();
        if (!session?.user) {
          return req.headers.get("accept")?.includes("text/html")
            ? new Response(null, { status: 307, headers: { Location: "/login", "Cache-Control": "no-store" } })
            : new Response("Please sign in to open this file", { status: 401, headers: { "Cache-Control": "no-store" } });
        }
        if (!(await mayOpenUpload(name, session.user))) {
          return new Response("You do not have access to this file", { status: 403, headers: { "Cache-Control": "no-store" } });
        }
      }
    }

    try {
      await stat(filePath);
    } catch {
      return new Response("File not found", { status: 404 });
    }

    const buffer = await readFile(filePath);
    const contentType = EXT_TO_MIME[path.extname(name).toLowerCase()] || "application/octet-stream";

    return new Response(buffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": isPublic ? "public, max-age=86400" : "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Error serving upload:", error);
    return new Response("Internal server error", { status: 500 });
  }
}
