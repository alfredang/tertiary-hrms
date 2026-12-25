"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Scale } from "lucide-react";
import type { PayrollCpfRecon, ReconFigures, ReconStatus } from "@/lib/payroll-cpf-recon";

interface ReconResponse {
  statement: { name: string; webViewLink: string | null } | null;
  recon: PayrollCpfRecon | null;
}

const STATUS: Record<ReconStatus, { label: string; tone: string }> = {
  MATCH: { label: "Match", tone: "text-green-400" },
  DIFFERENT: { label: "Different", tone: "text-red-400" },
  NO_PAYSLIP: { label: "No payslip", tone: "text-amber-400" },
  NOT_IN_HRMS: { label: "Not in HRMS", tone: "text-amber-400" },
  NOT_ON_CPF: { label: "Not on CPF", tone: "text-amber-400" },
};

const COLUMNS: { key: keyof ReconFigures; label: string }[] = [
  { key: "gross", label: "Gross" },
  { key: "cpfEmployee", label: "Employee CPF" },
  { key: "cpfEmployer", label: "Employer CPF" },
  { key: "net", label: "Take-home" },
];

const money = (n: number) => n.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Payroll and CPF side by side; red where both sides have a figure and they differ. */
function FigureCells({ payroll, cpf }: { payroll: ReconFigures | null; cpf: ReconFigures | null }) {
  return (
    <>
      {COLUMNS.map(({ key }) => {
        const differs = payroll && cpf && Math.abs(payroll[key] - cpf[key]) >= 0.005;
        const tone = differs ? "text-red-400 font-semibold" : "text-gray-300";
        return [
          <td key={`${key}-p`} className={`px-2 py-2 text-sm text-right tabular-nums border-l border-gray-800 ${tone}`}>
            {payroll ? money(payroll[key]) : "—"}
          </td>,
          <td key={`${key}-c`} className={`px-2 py-2 text-sm text-right tabular-nums ${tone}`}>
            {cpf ? money(cpf[key]) : "—"}
          </td>,
        ];
      })}
    </>
  );
}

/** The month's payslips against the CPF statement filed for it. `refreshKey` reloads it after a payroll run. */
export function PayrollCpfReconciliation({
  month,
  year,
  periodLabel,
  refreshKey = 0,
}: {
  month: string;
  year: string;
  periodLabel: string;
  refreshKey?: number;
}) {
  const [data, setData] = useState<ReconResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current; // a slower answer for another month is dropped
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const res = await fetch(`/api/payroll/cpf-submission/reconcile?month=${month}&year=${year}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not compare payroll with CPF");
      if (request === latest.current) setData(body);
    } catch (err) {
      if (request === latest.current) setError(err instanceof Error ? err.message : "Could not compare payroll with CPF");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const recon = data?.recon ?? null;

  return (
    <Card className="bg-gray-950 border-gray-800">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 gap-3">
        <CardTitle className="flex items-center gap-2 text-white">
          <Scale className="h-5 w-5 shrink-0" />
          Payroll vs CPF: {periodLabel}
        </CardTitle>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={load}
          disabled={loading}
          className="border-gray-700 hover:bg-gray-800"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          <span className="ml-2">Refresh</span>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <p className="text-sm text-red-400">{error}</p>
        ) : loading ? (
          <p className="text-sm text-gray-400 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Comparing payslips with the CPF statement…
          </p>
        ) : !recon ? (
          <p className="text-sm text-gray-400">
            No CPF statement has been uploaded for {periodLabel}, so there is nothing to compare yet.
          </p>
        ) : (
          <>
            {recon.toCheck === 0 ? (
              <p className="text-sm font-medium text-green-400 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                All {recon.matched} staff payslips match the CPF statement.
              </p>
            ) : (
              <p className="text-sm font-medium text-amber-400 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {recon.toCheck} to check, {recon.matched} match.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th rowSpan={2} className="text-left align-bottom text-sm font-medium text-gray-400 px-2 py-2">Name</th>
                    <th rowSpan={2} className="text-left align-bottom text-sm font-medium text-gray-400 px-2 py-2">Result</th>
                    {COLUMNS.map((c) => (
                      <th key={c.key} colSpan={2} className="text-center text-sm font-medium text-gray-400 px-2 pt-2 border-l border-gray-800">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                  <tr className="border-b border-gray-800">
                    {COLUMNS.map((c) => [
                      <th key={`${c.key}-p`} className="text-right text-xs font-medium text-gray-500 px-2 pb-2 border-l border-gray-800">Payroll</th>,
                      <th key={`${c.key}-c`} className="text-right text-xs font-medium text-gray-500 px-2 pb-2">CPF</th>,
                    ])}
                  </tr>
                </thead>
                <tbody>
                  {recon.rows.map((r, i) => (
                    <tr key={`${r.name}-${i}`} className="border-b border-gray-800/60 hover:bg-gray-900/60">
                      <td className="px-2 py-2 text-sm font-medium text-white">{r.name}</td>
                      <td className={`px-2 py-2 text-sm font-medium ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</td>
                      <FigureCells payroll={r.payroll} cpf={r.cpf} />
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td className="px-2 py-2 text-sm text-white" colSpan={2}>Total</td>
                    <FigureCells payroll={recon.totals.payroll} cpf={recon.totals.cpf} />
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Compared with {data?.statement?.name}. CPF take-home is the wages less the employee&apos;s CPF.
              {recon.internsLeftOut > 0 &&
                ` ${recon.internsLeftOut} intern payslip${recon.internsLeftOut === 1 ? " is" : "s are"} left out: interns have no CPF.`}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
