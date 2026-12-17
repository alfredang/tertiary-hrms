import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Download, ExternalLink, FolderOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/accounting/pagination";
import { getFinanceActor } from "@/lib/finance-access";
import { prettyDay } from "@/lib/probation";
import {
  BANK_STATEMENT_FOLDER_URL, BANK_STATEMENTS_PER_PAGE, dayParam, inDateRange, listBankStatementFiles, pageOf,
  withStatementPeriods,
  type BankStatementFileRow,
} from "@/lib/bank-statement-files";

export const dynamic = "force-dynamic";

// Every bank statement in the shared Drive folder, latest upload first, 30 a page, with the dates
// each one covers and a download (Alfred, 17 Dec 2026). Admins and accountants. The From / To filter
// keeps the statements whose dates overlap the range (`?from=&to=`, a plain GET form, so page goes back to 1).

const size = (bytes: number | null) =>
  bytes == null ? "—" : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const uploaded = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" }) : "—";

export default async function BankStatementsPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string; to?: string }> }) {
  const actor = await getFinanceActor();
  if (!actor.allowed) redirect("/dashboard");
  const { page: pageParam, from: fromParam, to: toParam } = await searchParams;
  const from = dayParam(fromParam);
  const to = dayParam(toParam);
  const filtered = Boolean(from || to);

  let rows: BankStatementFileRow[] = [];
  let paging = { page: 1, totalPages: 1, total: 0 };
  let problem: string | null = null;
  try {
    const all = await listBankStatementFiles();
    if (filtered) {
      // The dates are needed for every file to filter on them (kept in the table, so this is one query).
      const slice = pageOf(inDateRange(await withStatementPeriods(all), from, to), Number(pageParam) || 1);
      paging = { page: slice.page, totalPages: slice.totalPages, total: slice.total };
      rows = slice.items;
    } else {
      const slice = pageOf(all, Number(pageParam) || 1);
      paging = { page: slice.page, totalPages: slice.totalPages, total: slice.total };
      rows = await withStatementPeriods(slice.items);
    }
  } catch (err) {
    problem = err instanceof Error ? err.message : "Could not read the Drive folder.";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Bank Statements</h1>
          <p className="text-sm sm:text-base text-gray-400 mt-1">
            Every bank statement uploaded, latest first, with the dates it covers.
          </p>
        </div>
        <a
          href={BANK_STATEMENT_FOLDER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950 px-4 py-2 text-sm font-medium text-white hover:border-gray-700"
        >
          <FolderOpen className="h-4 w-4" /> Open Drive folder <ExternalLink className="h-4 w-4 text-gray-500" />
        </a>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium text-gray-400">
          From
          <input
            type="date" name="from" defaultValue={from ?? ""}
            className="mt-1 block rounded-xl border border-gray-800 bg-gray-950 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="text-xs font-medium text-gray-400">
          To
          <input
            type="date" name="to" defaultValue={to ?? ""}
            className="mt-1 block rounded-xl border border-gray-800 bg-gray-950 px-3 py-2 text-sm text-white"
          />
        </label>
        <button type="submit" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-color hover:opacity-90">
          Filter
        </button>
        {filtered && (
          <a href="/accounting/bank-statements" className="px-2 py-2 text-sm text-blue-300 hover:text-blue-200">Clear</a>
        )}
        {filtered && !problem && (
          <p className="py-2 text-sm text-gray-400">
            {paging.total} statement{paging.total === 1 ? "" : "s"} covering{" "}
            {from && to ? `${prettyDay(from < to ? from : to)} to ${prettyDay(from < to ? to : from)}` : from ? `${prettyDay(from)} onwards` : `up to ${prettyDay(to!)}`}
          </p>
        )}
      </form>

      {problem ? (
        <Card className="bg-gray-950 border-gray-800 p-5">
          <p className="text-sm text-red-300 allow-wrap">The statements could not be listed: {problem}</p>
          <p className="text-sm text-gray-400 mt-2">The files are still in the Drive folder (button above).</p>
        </Card>
      ) : (
        <Card className="bg-gray-950 border-gray-800 overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-400 border-b border-gray-800">
                <th className="px-3 py-2 font-medium">File</th>
                <th className="px-3 py-2 font-medium">Start Date</th>
                <th className="px-3 py-2 font-medium">End Date</th>
                <th className="px-3 py-2 font-medium text-right">Transactions</th>
                <th className="px-3 py-2 font-medium">Uploaded</th>
                <th className="px-3 py-2 font-medium text-right">Size</th>
                <th className="px-3 py-2 font-medium">Download</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-400">{filtered ? "No bank statement covers these dates." : "No bank statements in the folder yet."}</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-gray-900 last:border-0">
                  <td className="px-3 py-2 font-medium text-white">{r.name}</td>
                  <td className="px-3 py-2 text-gray-300" title={r.note ?? undefined}>{r.periodStart ? prettyDay(r.periodStart) : "—"}</td>
                  <td className="px-3 py-2 text-gray-300" title={r.note ?? undefined}>{r.periodEnd ? prettyDay(r.periodEnd) : "—"}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{r.transactions ?? "—"}</td>
                  <td className="px-3 py-2 text-gray-300">{uploaded(r.uploadedAt)}</td>
                  <td className="px-3 py-2 text-right text-gray-300">{size(r.sizeBytes)}</td>
                  <td className="px-3 py-2">
                    <a
                      href={`/api/accounting/bank-statements/${r.id}`}
                      className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200"
                      aria-label={`Download ${r.name}`}
                    >
                      <Download className="h-4 w-4" /> Download
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Suspense fallback={null}>
            <Pagination page={paging.page} totalPages={paging.totalPages} total={paging.total} pageSize={BANK_STATEMENTS_PER_PAGE} />
          </Suspense>
        </Card>
      )}
    </div>
  );
}
