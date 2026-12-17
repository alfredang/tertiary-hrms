import { Check, KeyRound, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ResetPasswordButton } from "@/components/employees/reset-password-button";

/**
 * Login Details on a person's page (Alfred, 17 Dec 2026), admin only: the sign-in email and the ways
 * this person can sign in, from loginMethods() (src/lib/login-policy.ts), with Reset Password.
 */
export function LoginDetailsCard({ employeeId, employeeName, email, methods, signInBlocked }: {
  employeeId: string;
  employeeName: string;
  email: string | null;
  methods: { allowed: boolean; google: boolean; emailCode: boolean; password: boolean };
  signInBlocked: boolean;
}) {
  const rows: { label: string; on: boolean; hint: string }[] = [
    { label: "Social Login (Google)", on: methods.google, hint: methods.google ? "Company Google account" : "Company accounts only" },
    { label: "Email code", on: methods.emailCode, hint: "A one-time code sent to the sign-in email" },
    { label: "Email and Password", on: methods.password, hint: "The password can be reset below" },
  ];
  return (
    <Card className="bg-gray-950 border-gray-800">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-white">
          <KeyRound className="h-5 w-5" />
          Login Details
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm">
          <span className="text-gray-400">Sign-in email</span>
          <p className="font-medium text-white">{email ?? "—"}</p>
        </div>
        {signInBlocked && (
          <p className="text-sm text-red-300 allow-wrap">This account is inactive (Terminated or Resigned) and cannot sign in.</p>
        )}
        {!methods.allowed && !signInBlocked && (
          <p className="text-sm text-amber-300 allow-wrap">Staff must sign in with a company email (@tertiaryinfotech.com); this address is refused.</p>
        )}
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-3 text-sm">
              <span
                className={`flex h-4 w-4 items-center justify-center rounded border ${r.on && !signInBlocked ? "bg-primary border-primary" : "bg-gray-900 border-gray-700"}`}
                aria-label={r.on ? "On" : "Off"}
              >
                {r.on && !signInBlocked ? <Check className="h-3 w-3 text-on-color" /> : <X className="h-3 w-3 text-gray-600" />}
              </span>
              <span className={r.on && !signInBlocked ? "text-white" : "text-gray-500"}>{r.label}</span>
              <span className="text-xs text-gray-500">{r.hint}</span>
            </li>
          ))}
        </ul>
        <div className="pt-1">
          <ResetPasswordButton employeeId={employeeId} employeeName={employeeName} />
        </div>
      </CardContent>
    </Card>
  );
}
