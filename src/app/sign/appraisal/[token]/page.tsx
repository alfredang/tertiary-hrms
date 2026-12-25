import { PhoneSign } from "@/components/appraisals/phone-sign";
import { signLinkInfo } from "@/lib/appraisal-actions";
import { AppraisalError } from "@/lib/appraisal-store";
import { getCompanyBranding } from "@/lib/company-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign the appraisal", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

// Opened by the QR code on an appraisal: sign on the phone, no sign-in (the one-time token is the permission).
// It names who signs what and shows no scores.
export default async function SignAppraisalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const company = (await getCompanyBranding().catch(() => null))?.name || "TIA HRMS";
  const link = await signLinkInfo(token).then((info) => ({ info, error: null }), (err) => {
    if (err instanceof AppraisalError) return { info: null, error: err.message };
    throw err;
  });
  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-5 p-5">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{company}</p>
        <h1 className="mt-1 text-2xl font-bold text-white">{link.info ? link.info.title : "This code no longer works"}</h1>
        {link.info && <p className="mt-1 text-gray-400">{link.info.role === "STAFF" ? "Your own appraisal" : `Appraisal of ${link.info.staff}`}</p>}
      </header>
      {link.info ? <PhoneSign token={token} role={link.info.role} signer={link.info.signer} /> : <p className="text-gray-300">{link.error}</p>}
    </main>
  );
}
