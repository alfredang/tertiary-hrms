"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarRange } from "lucide-react";
import type { PayMonthSummary } from "@/lib/pay-month-summary";

// Local copy: the summary module loads Prisma, so only its type is imported here.
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/**
 * The month's figures for working out this person's pay (Alfred, 26 Nov 2026), with a month filter:
 * Annual Leave, No Pay Leave, MC ("No Pay MC" for interns, "Paid MC" for staff) and Payback (off days
 * worked). Figures from `GET /api/employees/{id}/pay-month`, counted the way the payslip counts them.
 * Staff on probation get a "No Pay MC" card too: their MC is filed as No Pay Leave (25 Dec 2026).
 * Under each figure: the balance left today (annual leave, No Pay Leave, MC; an intern's MC comes out
 * of No Pay Leave) and how it is worked out.
 * Then Time Off (dates with approved time off, and their hours) and Clock In/Out (dates clocked in)
 * (Alfred, 2 Dec 2026); an older server without them shows the four.
 */
export function PayMonthCard({ employeeId }: { employeeId: string }) {
  const now = new Date();
  const [month, setMonth] = useState(monthKey(now.getFullYear(), now.getMonth() + 1));
  const [data, setData] = useState<PayMonthSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    fetch(`/api/employees/${employeeId}/pay-month?month=${month}`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `HTTP ${r.status}`);
        return r.json() as Promise<PayMonthSummary>;
      })
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load"));
    return () => {
      live = false;
    };
  }, [employeeId, month]);

  const days = (n: number) => {
    const r = Math.round(n * 100) / 100;
    return `${r} ${r === 1 || r === 0.5 ? "day" : "days"}`;
  };
  const loading = !data || data.month !== month;
  const b = data?.balances;
  const w = b?.annualLeaveWorking;
  // Each card: the month's days, then the balance left today (Alfred, 26 Nov 2026), with how it is worked out.
  type Tile = { label: string; value: number; hint: string; color: string; balance?: string; working?: string };
  const tiles: Tile[] = data
    ? [
        {
          label: "Annual Leave", value: data.annualLeaveDays, hint: "Taken this month (paid)", color: "#f59e0b",
          balance: b?.annualLeave != null ? days(b.annualLeave) : undefined,
          working: w
            ? `${w.yearly} × ${w.months} mo${w.internship ? " of internship" : ""} ÷ 12 = ${days(w.earned)} earned` +
              `${w.carriedOver ? ` + ${days(w.carriedOver)} carried` : ""} − ${days(w.used)} used` +
              `${b?.offInLieu ? ` · plus ${days(b.offInLieu)} Off In Lieu` : ""}`
            : undefined,
        },
        {
          label: "No Pay Leave", value: data.noPayLeaveDays - (data.noPayMcDays ?? 0), hint: "Taken this month (deducted)", color: "#64748b",
          balance: b?.noPayLeave != null ? days(b.noPayLeave) : undefined,
          working: b?.noPayLeaveCap != null ? `${b.noPayLeaveCap} a year, not prorated` : undefined,
        },
        ...(data.noPayMcDays
          ? [{
              label: "No Pay MC", value: data.noPayMcDays, hint: "Taken this month (deducted)", color: "#ec4899",
              balance: b?.noPayLeave != null ? days(b.noPayLeave) : undefined,
              working: "No paid MC on probation: it comes out of No Pay Leave",
            }]
          : []),
        data.mcPaid
          ? {
              label: data.mcLabel, value: data.mcDays, hint: "Taken this month (paid)", color: "#ec4899",
              balance: b?.mc != null ? days(b.mc) : undefined, working: "Prorated by months served",
            }
          : {
              label: data.mcLabel, value: data.mcDays, hint: "Taken this month (deducted)", color: "#ec4899",
              balance: b?.noPayLeave != null ? days(b.noPayLeave) : undefined,
              working: "Interns have no paid MC: it comes out of No Pay Leave",
            },
        { label: "Payback", value: data.paybackDays, hint: "Off days worked this month, added back", color: "#10b981" },
        ...(data.timeOffDays == null
          ? []
          : [
              { label: "Time Off", value: data.timeOffDays, hint: `${Math.round((data.timeOffHours ?? 0) * 100) / 100} h approved`, color: "#8b5cf6" },
              {
                label: "Clock In/Out", value: data.clockDays ?? 0, color: "#0ea5e9",
                hint: data.mustClockIn || data.clockDays ? "Days clocked in" : "Not required to clock in",
              },
            ]),
      ]
    : [];

  return (
    <Card className="bg-gray-950 border-gray-800">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-white">
          <CalendarRange className="h-5 w-5" />
          Month for Pay
        </CardTitle>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          Month
          <input
            type="month"
            value={month}
            max={monthKey(now.getFullYear() + 1, 12)}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="rounded-lg border border-gray-800 bg-gray-900 px-2 py-1 text-sm text-white"
            aria-label="Month"
          />
        </label>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-red-400">{error}</p>
        ) : (
          <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${loading ? "opacity-50" : ""}`}>
            {(tiles.length ? tiles : [1, 2, 3, 4, 5, 6].map((i): Tile => ({ label: "…".repeat(i), value: 0, hint: "", color: "#6b7280" }))).map((t) => (
              <div key={t.label} className="rounded-xl border border-gray-800 p-3">
                <div className="flex items-center gap-1.5 text-xs text-gray-400">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: t.color }} />
                  {t.label}
                </div>
                <div className="mt-1 text-xl font-semibold text-white">{tiles.length ? days(t.value) : "—"}</div>
                <div className="text-xs text-gray-500">{t.hint}</div>
                {t.balance && (
                  <div className="mt-2 border-t border-gray-800 pt-2">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-gray-400">Balance today</span>
                      <span className="font-semibold text-white">{t.balance}</span>
                    </div>
                    {t.working && <div className="allow-wrap mt-0.5 text-xs text-gray-500">{t.working}</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
