import { NextRequest } from "next/server";
import * as z from "zod";
import { answer } from "@/lib/appraisal-access";
import { signByLink } from "@/lib/appraisal-actions";
import { AppraisalError } from "@/lib/appraisal-store";

export const dynamic = "force-dynamic";

// Signing on a phone from the QR code: no sign-in, the one-time token is the permission (15 minutes, once, for the
// signer who made the code). The page: /sign/appraisal/<token>.
export async function POST(req: NextRequest) {
  return answer(async () => {
    const p = z.object({ token: z.string().max(100), signature: z.string().max(250_000) }).safeParse(await req.json().catch(() => null));
    if (!p.success) throw new AppraisalError("Please sign in the box first.");
    await signByLink(p.data.token, p.data.signature);
  });
}
