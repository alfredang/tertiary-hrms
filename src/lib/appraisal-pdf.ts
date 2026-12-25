/**
 * The appraisal as a PDF (Alfred, 26 Dec 2026), emailed to the staff member, Cc the manager, when the manager signs
 * off. Built from the staff member's own view (appraisalView), so the directors' notes and recommendations are
 * never in it.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  AGREEMENT_LABEL, bandOf, bandRange, countedSections, countedShares, FEEDBACK_FIELDS, RATING_LABEL, RATINGS, ratingText, SCORE_KEY, SIGN_STATEMENT, type Mark,
} from "./appraisal";
import type { AppraisalDetail } from "./appraisal-actions";
import { RUBRIC_SECTIONS, SECTION_LABEL } from "./appraisal-rubric";
import { prettyDay } from "./probation";
import { formatWhen } from "./workflow-execution-rule";

type RGB = [number, number, number];
const NAVY: RGB = [27, 58, 107];
const INK: RGB = [17, 24, 39];
const MUTED: RGB = [107, 114, 128];
const LINE: RGB = [209, 213, 219];
const M = 40;

/** The built-in PDF font has Western letters only: the usual look-alikes are swapped, anything else becomes "?". */
export function pdfText(v: string | null | undefined): string {
  return (v ?? "")
    .replace(/[\u00a0\u2007\u202f\t]/g, " ").replace(/[\u200b-\u200d\ufe0f\ufeff]/g, "").replace(/\r\n?/g, "\n")
    .replace(/[≥]/g, ">=").replace(/[≤]/g, "<=").replace(/[→]/g, "->").replace(/[✓✔✅]/g, "Yes")
    .replace(/[\ud800-\udbff][\udc00-\udfff]|[^\n\x20-\x7e\u00a1-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2122]/g, "?");
}

export function buildAppraisalPdf(a: AppraisalDetail, o: { company: string }): Buffer {
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = M;

  const room = (need: number) => {
    if (y + need <= H - 56) return;
    doc.addPage();
    y = M;
  };
  /** A heading is never left alone at the foot of a page: it moves with the first `need` points under it. */
  const heading = (t: string, need = 70) => {
    room(26 + need);
    y += 10;
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...NAVY).text(pdfText(t), M, y + 10);
    doc.setDrawColor(...LINE).setLineWidth(0.8).line(M, y + 16, W - M, y + 16);
    y += 26;
  };
  const paragraph = (label: string, body: string | null | undefined) => {
    const lines: string[] = doc.setFont("helvetica", "normal").setFontSize(10).splitTextToSize(pdfText(body?.trim() || "Nothing written"), W - 2 * M);
    room(16 + Math.min(lines.length, 3) * 13);
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...MUTED).text(pdfText(label), M, y + 8);
    y += 21;
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK);
    for (const l of lines) {
      room(13);
      doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK).text(l, M, y);
      y += 13;
    }
    y += 5;
  };
  const table = (head: string[], body: string[][], columnStyles: Parameters<typeof autoTable>[1]["columnStyles"]) => {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: M, bottom: 56 }, head: [head.map(pdfText)], body: body.map((r) => r.map(pdfText)), theme: "grid", rowPageBreak: "avoid",
      styles: { font: "helvetica", fontSize: 9, cellPadding: 5, textColor: INK, lineColor: LINE, lineWidth: 0.5, valign: "top" },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold" }, columnStyles,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  };

  // Title and the person
  doc.setFillColor(...NAVY).rect(0, 0, W, 74, "F");
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(205, 215, 235).text(pdfText(o.company), M, 30);
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(255, 255, 255).text(pdfText(a.title), M, 53);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(205, 215, 235).text("Private and confidential", W - M, 53, { align: "right" });
  y = 90;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "plain", styles: { font: "helvetica", fontSize: 10, cellPadding: { top: 3, bottom: 3, left: 0, right: 8 }, textColor: INK },
    columnStyles: { 0: { cellWidth: 72, textColor: MUTED }, 1: { cellWidth: 200, fontStyle: "bold" }, 2: { cellWidth: 72, textColor: MUTED }, 3: { fontStyle: "bold" } },
    body: [
      ["Name", a.name, "Period", `${prettyDay(a.dates.periodStart)} to ${prettyDay(a.dates.periodEnd)}`],
      ["Employee ID", a.staffCode, "Manager", a.managerName],
      ["Job title", a.jobTitle || "Not given", "Department", a.department || "Not given"],
    ].map((r) => r.map(pdfText)),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;

  // The aggregate score
  const boxW = 168;
  doc.setFillColor(239, 244, 255).setDrawColor(...NAVY).roundedRect(M, y, boxW, 116, 6, 6, "FD");
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTED).text("Overall score", M + boxW / 2, y + 22, { align: "center" });
  doc.setFont("helvetica", "bold").setFontSize(32).setTextColor(...NAVY).text(a.scores.overall ?? "–", M + boxW / 2, y + 60, { align: "center" });
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTED).text("out of 10", M + boxW / 2, y + 75, { align: "center" });
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK).text(ratingText(a.rating), M + boxW / 2, y + 98, { align: "center" });
  const shares = countedShares(countedSections(a.rubric, a.goals, a.review ?? { marks: {}, goalMarks: {} }), a.weights);
  autoTable(doc, {
    startY: y, margin: { left: M + boxW + 16, right: M }, theme: "grid", head: [["Section", "Share", "Score"]],
    body: [
      ...RUBRIC_SECTIONS.map((s) => [SECTION_LABEL[s], shares[SCORE_KEY[s]], a.scores[SCORE_KEY[s]] ?? "–"]),
      ["Goals", shares.goals, a.scores.goals ?? "None set"],
    ],
    styles: { font: "helvetica", fontSize: 10, cellPadding: 5.6, textColor: INK, lineColor: LINE, lineWidth: 0.5 }, headStyles: { fillColor: NAVY, textColor: [255, 255, 255] },
    columnStyles: { 1: { halign: "right", cellWidth: 70 }, 2: { halign: "right", cellWidth: 70, fontStyle: "bold" } },
  });
  y = Math.max(y + 116, (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY) + 14;
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  doc.text(pdfText(`Scores: ${RATINGS.map((r) => `${bandRange(r)} ${RATING_LABEL[r]}`).join("  ·  ")}`), M, y);
  y += 8;

  // Every line
  const line = (label: string, m: Mark | undefined, levels: string[]) => {
    const score = m?.rating;
    const meaning = typeof score === "number" ? levels[bandOf(score) - 1] ?? "" : "";
    return [label, typeof score === "number" ? String(score) : "N/A", [meaning, m?.comment?.trim() ? `Manager: ${m.comment.trim()}` : ""].filter(Boolean).join("\n") || (score === "NA" ? "Does not apply" : "")];
  };
  const cols = { 0: { cellWidth: 178, fontStyle: "bold" as const }, 1: { cellWidth: 42, halign: "center" as const, fontStyle: "bold" as const }, 2: {} };
  for (const s of RUBRIC_SECTIONS) {
    heading(SECTION_LABEL[s]);
    table(["Item", "Score", "What it means"], a.rubric.filter((c) => c.section === s).map((c) => line(c.label, a.review?.marks[c.key], c.levels)), cols);
  }
  if (a.goals.length) {
    heading("Goals for this year");
    table(["Goal", "Score", "How it was measured"], a.goals.map((g) => {
      const m = a.review?.goalMarks[g.id];
      return [g.title, typeof m?.rating === "number" ? String(m.rating) : "N/A", [g.measure, m?.comment?.trim() ? `Manager: ${m.comment.trim()}` : ""].filter(Boolean).join("\n")];
    }), cols);
  }

  heading("Manager's feedback");
  for (const f of FEEDBACK_FIELDS) paragraph(f.label, a.review?.[f.key]);
  if (a.review?.nextGoals.length) {
    heading("Goals for next year");
    table(["Goal", "How it will be measured"], a.review.nextGoals.map((g) => [g.title, g.measure]), { 0: { cellWidth: 220, fontStyle: "bold" }, 1: {} });
  }

  heading("Staff member's feedback");
  for (const q of a.questions) if (a.feedback?.answers[q.key]?.trim()) paragraph(q.label, a.feedback.answers[q.key]);
  paragraph("Comments on this appraisal", a.feedback?.comment);
  paragraph("Do they agree?", a.feedback?.agreement ? AGREEMENT_LABEL[a.feedback.agreement] : null);
  if (a.closingNote) paragraph("Manager's note when signing off", a.closingNote);

  // Signatures
  heading("Signatures", 166);
  const half = (W - 2 * M - 20) / 2;
  const signature = (x: number, title: string, name: string, statement: string, image: string | null, at: string | null, via: string | null) => {
    doc.setDrawColor(...LINE).setFillColor(255, 255, 255).roundedRect(x, y, half, 138, 5, 5, "FD");
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...MUTED).text(title, x + 10, y + 17);
    if (image) {
      const p = doc.getImageProperties(image);
      const k = Math.min((half - 20) / p.width, 54 / p.height);
      doc.addImage(image, "PNG", x + 10, y + 24, p.width * k, p.height * k);
    }
    doc.setDrawColor(...LINE).line(x + 10, y + 82, x + half - 10, y + 82);
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK).text(doc.splitTextToSize(pdfText(name), half - 20)[0], x + 10, y + 96);
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
    doc.text(at ? `Signed ${formatWhen(at)}${via === "QR" ? " on a phone (QR code)" : ""}` : "Not signed", x + 10, y + 109);
    doc.text(doc.splitTextToSize(statement, half - 20).slice(0, 2), x + 10, y + 121);
  };
  signature(M, "Staff member", a.name, SIGN_STATEMENT.STAFF, a.staffSignature, a.staffSignedAt, a.staffSignedVia);
  signature(M + half + 20, "Manager", a.managerName, SIGN_STATEMENT.MANAGER, a.managerSignature, a.managerSignedAt, a.managerSignedVia);
  y += 154;
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED);
  if (a.completedAt) doc.text(pdfText(`Signed off by ${a.managerName} on ${formatWhen(a.completedAt)} (Singapore time).`), M, y);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
    doc.text(pdfText(`${a.title}  ·  ${a.name}  ·  Reference ${(a.contentHash ?? "").slice(0, 16)}`), M, H - 28);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 28, { align: "right" });
  }
  doc.setProperties({ title: `${a.title} - ${a.name}`, author: o.company });
  return Buffer.from(doc.output("arraybuffer"));
}
