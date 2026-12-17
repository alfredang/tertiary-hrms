import jsPDF from "jspdf";
import type { OrgCard, OrgDepartmentView, OrgPersonCard } from "@/lib/org-chart";

/**
 * Organisation chart as a one-page vector PDF (Alfred, 17 Dec 2026), drawn with jsPDF so it is the
 * same on every browser: CEO → Director → one column per department. The page is sized to the chart.
 */

type Chart = { leaders: OrgPersonCard[]; departments: OrgDepartmentView[] };
type Opts = { companyName?: string; showHosts?: boolean; generatedOn?: string };

const M = 36; // page margin
const COL = 168; // department column width
const GAP = 14; // between columns
const LEAD_W = 210;
const LEAD_H = 40;
const HEAD_H = 34;
const PERSON_H = 30;
const AGENT_H = 40;
const ROW_GAP = 6;
const INDENT = 12;

const INK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [107, 114, 128];
const LINE: [number, number, number] = [156, 163, 175];
const BORDER: [number, number, number] = [209, 213, 219];
const PRIMARY: [number, number, number] = [59, 91, 219];

const tint = (rgb: [number, number, number], k: number): [number, number, number] =>
  rgb.map((c) => Math.round(c + (255 - c) * k)) as [number, number, number];

function cardHeight(m: OrgCard, showHosts: boolean): number {
  return m.kind === "agent" ? (showHosts ? AGENT_H : PERSON_H + 4) : PERSON_H;
}

/** Fit text into a width by trimming with an ellipsis. */
function fit(doc: jsPDF, text: string, width: number): string {
  if (doc.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && doc.getTextWidth(t + "…") > width) t = t.slice(0, -1);
  return t + "…";
}

export function buildOrgChartPdf(chart: Chart, opts: Opts = {}): Buffer {
  const showHosts = opts.showHosts ?? true;
  const n = Math.max(chart.departments.length, 1);
  const chartW = n * COL + (n - 1) * GAP;
  const pageW = Math.max(chartW, LEAD_W + 40) + 2 * M;

  const titleH = 46;
  const leadersH = chart.leaders.length * LEAD_H + Math.max(chart.leaders.length - 1, 0) * 18;
  const busGap = 22;
  const colHeights = chart.departments.map(
    (d) => HEAD_H + 12 + d.members.reduce((h, m) => h + cardHeight(m, showHosts) + ROW_GAP, 0),
  );
  const pageH = M + titleH + leadersH + busGap * 2 + Math.max(0, ...colHeights) + 30 + M;

  const doc = new jsPDF({ orientation: pageW >= pageH ? "landscape" : "portrait", unit: "pt", format: [pageW, pageH] });
  doc.setLineWidth(0.8);

  // Title
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK);
  doc.text("Organisation Chart", M, M + 14);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED);
  doc.text([opts.companyName, opts.generatedOn].filter(Boolean).join("  ·  "), M, M + 30);

  // Leaders, one above the other, centred
  const cx = pageW / 2;
  let y = M + titleH;
  chart.leaders.forEach((l, i) => {
    if (i > 0) {
      doc.setDrawColor(...LINE).line(cx, y - 18, cx, y);
    }
    const x = cx - LEAD_W / 2;
    doc.setDrawColor(...(i === 0 ? PRIMARY : BORDER)).setFillColor(255, 255, 255);
    doc.roundedRect(x, y, LEAD_W, LEAD_H, 6, 6, "FD");
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...INK);
    doc.text(l.name, cx, y + 17, { align: "center" });
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...PRIMARY);
    doc.text(l.role, cx, y + 31, { align: "center" });
    y += LEAD_H + 18;
  });
  y -= 18;

  // Bus line to the departments
  const left = (pageW - chartW) / 2;
  const centres = chart.departments.map((_, i) => left + i * (COL + GAP) + COL / 2);
  doc.setDrawColor(...LINE);
  doc.line(cx, y, cx, y + busGap);
  const busY = y + busGap;
  if (centres.length > 1) doc.line(centres[0], busY, centres[centres.length - 1], busY);
  const headY = busY + busGap;

  chart.departments.forEach((d, i) => {
    const x = left + i * (COL + GAP);
    const c = centres[i];
    doc.setDrawColor(...LINE).line(c, busY, c, headY);

    // Department header: tinted box with a coloured top bar
    doc.setDrawColor(...tint(d.rgb, 0.5)).setFillColor(...tint(d.rgb, 0.88));
    doc.roundedRect(x, headY, COL, HEAD_H, 5, 5, "FD");
    doc.setFillColor(...d.rgb).rect(x + 3, headY, COL - 6, 3, "F");
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...d.rgb.map((v) => Math.round(v * 0.75)) as [number, number, number]);
    doc.text(d.name.toUpperCase(), c, headY + 15, { align: "center" });
    const count = [d.people ? `${d.people} ${d.people === 1 ? "person" : "people"}` : "", d.agents ? `${d.agents} AI ${d.agents === 1 ? "agent" : "agents"}` : ""]
      .filter(Boolean)
      .join(" · ");
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...MUTED);
    doc.text(count, c, headY + 26, { align: "center" });

    // Members hang off one line down the left
    const spineX = x + 6;
    let my = headY + HEAD_H + 12;
    const cardX = spineX + INDENT;
    const cardW = COL - (cardX - x);
    let lastMid = my;
    for (const m of d.members) {
      const h = cardHeight(m, showHosts);
      const mid = my + h / 2;
      doc.setDrawColor(...LINE).setLineDashPattern([], 0).line(spineX, mid, cardX, mid);
      if (m.kind === "agent") {
        doc.setDrawColor(...PRIMARY).setFillColor(240, 244, 255).setLineDashPattern([2, 2], 0);
        doc.roundedRect(cardX, my, cardW, h, 4, 4, "FD");
        doc.setLineDashPattern([], 0);
        doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...INK);
        doc.text(m.name, cardX + 7, my + 12);
        const nameW = doc.getTextWidth(m.name);
        doc.setFont("helvetica", "bold").setFontSize(6).setTextColor(...PRIMARY);
        doc.text("AI AGENT", cardX + 7 + nameW + 5, my + 12);
        doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...MUTED);
        doc.text(fit(doc, m.platform, cardW - 14), cardX + 7, my + 22);
        if (showHosts) doc.text(fit(doc, m.host, cardW - 14), cardX + 7, my + 32);
      } else {
        doc.setDrawColor(...BORDER).setFillColor(255, 255, 255);
        doc.roundedRect(cardX, my, cardW, h, 4, 4, "FD");
        doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...INK);
        doc.text(fit(doc, m.name, cardW - 14), cardX + 7, my + 12);
        const tags = [m.intern && !/intern/i.test(m.role) ? "Intern" : "", m.partTime ? "Part Time" : ""].filter(Boolean).join(" · ");
        doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...MUTED);
        doc.text(fit(doc, [m.role, tags].filter(Boolean).join(" · "), cardW - 14), cardX + 7, my + 23);
      }
      lastMid = mid;
      my += h + ROW_GAP;
    }
    doc.setDrawColor(...LINE).line(spineX, headY + HEAD_H, spineX, lastMid);
  });

  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...MUTED);
  doc.text("AI agents are shown with a dashed border. Someone in two departments is shown in both.", M, pageH - M + 12);

  return Buffer.from(doc.output("arraybuffer"));
}
