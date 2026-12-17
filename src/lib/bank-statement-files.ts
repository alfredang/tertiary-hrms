import { getDriveClient, isDriveAuthRevoked, DRIVE_REAUTH_HINT } from "@/lib/drive";
import { parseExcelStatement } from "@/lib/parse-excel-statement";
import { prisma } from "@/lib/prisma";

/**
 * The bank statements page (Alfred, 17 Dec 2026): every file in the shared Drive folder
 * "40 Bank Statements" (where each upload on /accounting is mirrored; a file dropped in by hand is
 * listed too), with the first and last transaction date it covers, and a download. The dates are
 * read from the file once and kept in `BankStatementFile`. Admins and accountants only.
 */

export const BANK_STATEMENT_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID || "1U6MCWuKZQ4wWZqn36AVHUeOD7a-URAaY";
export const BANK_STATEMENT_FOLDER_URL = `https://drive.google.com/drive/folders/${BANK_STATEMENT_FOLDER_ID}`;
export const BANK_STATEMENTS_PER_PAGE = 30;

export interface BankStatementFileRow {
  id: string;
  name: string;
  sizeBytes: number | null;
  uploadedAt: string | null;
  /** First and last transaction date in the file, "YYYY-MM-DD"; null until read or when unreadable. */
  periodStart: string | null;
  periodEnd: string | null;
  transactions: number | null;
  /** Why the file has no dates (not a statement the importer reads). */
  note: string | null;
}

export interface DriveStatementFile {
  id: string;
  name: string;
  sizeBytes: number | null;
  uploadedAt: string | null;
}

/** First and last transaction date of parsed rows; null for none. Pure. */
export function statementPeriod(rows: { paymentDate: string }[]): { start: string; end: string } | null {
  const days = rows.map((r) => r.paymentDate.slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return days.length ? { start: days[0], end: days[days.length - 1] } : null;
}

/** Latest upload first; same time → by name. Pure. */
export function sortStatementFiles<T extends { uploadedAt: string | null; name: string }>(files: T[]): T[] {
  const t = (f: T) => (f.uploadedAt ? Date.parse(f.uploadedAt) : 0);
  return [...files].sort((a, b) => t(b) - t(a) || a.name.localeCompare(b.name));
}

/** The slice of `items` for a 1-based page, with the page clamped to what exists. Pure. */
export function pageOf<T>(items: T[], page: number, perPage: number = BANK_STATEMENTS_PER_PAGE) {
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  return { page: current, totalPages, total: items.length, items: items.slice((current - 1) * perPage, current * perPage) };
}

/** A "YYYY-MM-DD" query value that is a real day, else null. Pure. */
export function dayParam(value: string | undefined | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value;
}

/**
 * The date range filter (Alfred, 17 Dec 2026): a statement is kept when the dates it covers overlap
 * the range, so the statement holding a given day is always found. One end may be left open; a From
 * after the To is read the other way round. A file with no dates is dropped once a range is set. Pure.
 */
export function inDateRange<T extends { periodStart: string | null; periodEnd: string | null }>(
  rows: T[], from: string | null, to: string | null,
): T[] {
  if (!from && !to) return rows;
  const [lo, hi] = from && to && from > to ? [to, from] : [from, to];
  return rows.filter((r) => {
    if (!r.periodStart || !r.periodEnd) return false;
    return (!lo || r.periodEnd >= lo) && (!hi || r.periodStart <= hi);
  });
}

function rethrow(err: unknown): never {
  if (isDriveAuthRevoked(err)) throw new Error(DRIVE_REAUTH_HINT);
  throw err;
}

const FOLDER_MIME = "application/vnd.google-apps.folder";

/** Every file in the bank statement folder, latest upload first. */
export async function listBankStatementFiles(): Promise<DriveStatementFile[]> {
  try {
    const drive = await getDriveClient();
    const files: DriveStatementFile[] = [];
    let pageToken: string | undefined;
    do {
      const res = await drive.files.list({
        q: `'${BANK_STATEMENT_FOLDER_ID}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`,
        fields: "nextPageToken, files(id, name, size, createdTime)",
        pageSize: 200,
        pageToken,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      for (const f of res.data.files ?? []) {
        if (f.id && f.name) files.push({ id: f.id, name: f.name, sizeBytes: f.size ? Number(f.size) : null, uploadedAt: f.createdTime ?? null });
      }
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return sortStatementFiles(files);
  } catch (err) {
    rethrow(err);
  }
}

/** Download one file. Only a file inside the bank statement folder is served, never any other. */
export async function downloadBankStatementFile(fileId: string): Promise<{ name: string; mimeType: string; buffer: Buffer } | null> {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) return null;
  try {
    const drive = await getDriveClient();
    const meta = await drive.files
      .get({ fileId, fields: "id, name, parents, mimeType, trashed", supportsAllDrives: true })
      .catch(() => null);
    const data = meta?.data;
    if (!data || data.trashed || data.mimeType === FOLDER_MIME || !(data.parents ?? []).includes(BANK_STATEMENT_FOLDER_ID)) return null;
    const res = await drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
    return {
      name: data.name ?? "bank-statement.xls",
      mimeType: data.mimeType ?? "application/octet-stream",
      buffer: Buffer.from(res.data as ArrayBuffer),
    };
  } catch (err) {
    rethrow(err);
  }
}

const toDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
const keyOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Read one file's dates from Drive and keep them. A file the importer cannot read is kept with the reason. */
export async function readStatementPeriod(file: DriveStatementFile) {
  let period: { start: string; end: string } | null = null;
  let transactions = 0;
  let parseError: string | null = null;
  try {
    const got = await downloadBankStatementFile(file.id);
    if (!got) throw new Error("The file is no longer in the folder.");
    const rows = await parseExcelStatement(got.buffer);
    transactions = rows.length;
    period = statementPeriod(rows);
    if (!period) parseError = "No transactions found in this file.";
  } catch (err) {
    parseError = (err instanceof Error ? err.message : "Could not read this file.").slice(0, 300);
  }
  const data = {
    name: file.name,
    periodStart: period ? toDate(period.start) : null,
    periodEnd: period ? toDate(period.end) : null,
    transactions,
    parseError,
    parsedAt: new Date(),
  };
  return prisma.bankStatementFile.upsert({ where: { driveFileId: file.id }, create: { driveFileId: file.id, ...data }, update: data });
}

/**
 * The rows for the files shown, with their dates. A file not read yet is read now (a few at a time),
 * so a page of new uploads is slower the first time only.
 */
export async function withStatementPeriods(files: DriveStatementFile[]): Promise<BankStatementFileRow[]> {
  const known = new Map(
    (await prisma.bankStatementFile.findMany({ where: { driveFileId: { in: files.map((f) => f.id) } } })).map((r) => [r.driveFileId, r]),
  );
  const missing = files.filter((f) => !known.has(f.id));
  for (let i = 0; i < missing.length; i += 5) {
    const done = await Promise.all(missing.slice(i, i + 5).map((f) => readStatementPeriod(f).catch(() => null)));
    for (const r of done) if (r) known.set(r.driveFileId, r);
  }
  return files.map((f) => {
    const r = known.get(f.id);
    return {
      id: f.id, name: f.name, sizeBytes: f.sizeBytes, uploadedAt: f.uploadedAt,
      periodStart: r ? keyOf(r.periodStart) : null,
      periodEnd: r ? keyOf(r.periodEnd) : null,
      transactions: r && !r.parseError ? r.transactions : null,
      note: r?.parseError ?? null,
    };
  });
}
