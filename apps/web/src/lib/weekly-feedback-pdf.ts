/**
 * The four detail PDFs sent with the weekly report: one each for accepted, negotiating, declined and
 * "accepted, can't proceed". Each lists that week's entries with the remarks and who recorded them.
 * Pure rendering; the data comes from feedback-report.ts.
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";
import { loadLogo, type WeeklyData } from "@/lib/weekly-report-render";
import { RESPONSE_LABEL, type FeedbackItem, type FeedbackResponse } from "@/lib/feedback-report";

type RGB = [number, number, number];
const INDIGO: RGB = [79, 70, 229], INDIGO_D: RGB = [67, 56, 202], TINT: RGB = [238, 240, 255];
const INK: RGB = [16, 24, 40], MUTE: RGB = [102, 112, 133], LINE: RGB = [230, 232, 242], SOFT: RGB = [247, 248, 252];
const IST = "Asia/Kolkata";
const dShort = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: IST });
const dLong = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: IST });

const KINDS: Record<FeedbackResponse, { title: string; file: string; remarks: string; lead: string; empty: string; accent: RGB }> = {
  ACCEPTED: { title: "Accepted enquiries", file: "Accepted", remarks: "Why the client accepted", lead: "Enquiries the client accepted this week, with the reason and remarks recorded.", empty: "No enquiry was accepted this week.", accent: [27, 175, 122] },
  NEGOTIATING: { title: "Negotiating enquiries", file: "Negotiating", remarks: "Negotiation details", lead: "Enquiries where the client replied but has not agreed yet, with the negotiation details recorded.", empty: "No enquiry was in negotiation this week.", accent: [237, 161, 0] },
  DECLINED: { title: "Declined enquiries", file: "Declined", remarks: "Reason for declining", lead: "Enquiries the client turned down this week, with the reason recorded.", empty: "No enquiry was declined this week.", accent: [152, 162, 179] },
  CANT_PROCEED: { title: "Accepted, but we can't proceed", file: "Accepted-Cant-Proceed", remarks: "Details from the team", lead: "Enquiries the client accepted but we could not take forward, with why.", empty: "No accepted enquiry was stopped this week.", accent: [225, 29, 72] },
};

export const FEEDBACK_KINDS = Object.keys(KINDS) as FeedbackResponse[];

export function feedbackPdfFileName(kind: FeedbackResponse, d: WeeklyData) {
  const f = (x: Date) => x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: IST }).replace(/\s/g, "");
  return `Weekly-${KINDS[kind].file}-${f(d.start)}-${f(d.endDay)}-${d.endDay.toLocaleDateString("en-GB", { year: "numeric", timeZone: IST })}.pdf`;
}

export async function renderFeedbackPdf(kind: FeedbackResponse, items: FeedbackItem[], data: WeeklyData): Promise<Buffer> {
  const K = KINDS[kind];
  const logo = await loadLogo();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 16, CW = W - 2 * M;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  let y = 47;
  doc.setFillColor(...TINT).roundedRect(M, y - 4, CW, 14, 3, 3, "F");
  doc.setFillColor(...K.accent).roundedRect(M, y - 4, 2.2, 14, 1, 1, "F");
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...INDIGO_D).text(K.title, M + 7, y + 5.6);
  y += 18;
  const lines = doc.setFont("helvetica", "normal").setFontSize(9.5).splitTextToSize(`${K.lead} Week of ${dLong(data.start)} to ${dLong(data.endDay)}.`, CW) as string[];
  doc.setTextColor(...MUTE);
  lines.forEach((ln, i) => doc.text(ln, M, y + i * 4.6));
  y += lines.length * 4.6 + 4;

  // Count and a split by division.
  const byDiv = new Map<string, number>();
  items.forEach((i) => byDiv.set(i.division, (byDiv.get(i.division) ?? 0) + 1));
  doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.25).roundedRect(M, y, CW, 18, 3, 3, "FD");
  doc.setFillColor(...K.accent).roundedRect(M + 0.1, y + 4, 1.2, 10, 0.6, 0.6, "F");
  doc.setFont("helvetica", "bold").setFontSize(22).setTextColor(...INK).text(String(items.length), M + 7, y + 12.4);
  doc.setFontSize(8).setTextColor(...MUTE).text(items.length === 1 ? "ENTRY THIS WEEK" : "ENTRIES THIS WEEK", M + 22, y + 8);
  const split = [...byDiv.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join("  ·  ");
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...INK).text(split || "-", M + 22, y + 13.5, { maxWidth: CW - 28 });
  y += 24;

  if (!items.length) {
    doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(...MUTE).text(K.empty, M, y + 6);
  } else {
    const head = kind === "CANT_PROCEED"
      ? ["Enquiry", "Date", "Client", "Division", "Reason", K.remarks, "Recorded by"]
      : ["Enquiry", "Date", "Client", "Division", K.remarks, "Recorded by"];
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 42 },
      head: [head],
      body: items.map((i) => kind === "CANT_PROCEED"
        ? [i.orderNumber, dShort(i.at), i.client, i.division, i.reason ?? "-", i.details || "No remarks.", i.by]
        : [i.orderNumber, dShort(i.at), i.client, i.division, i.details || "No remarks.", i.by]),
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 2.6, bottom: 2.6, left: 2, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: "top", overflow: "linebreak" },
      headStyles: { textColor: MUTE, fontStyle: "bold", fontSize: 7, lineWidth: { bottom: 0.2 } },
      columnStyles: kind === "CANT_PROCEED"
        ? { 0: { cellWidth: 19, fontStyle: "bold", textColor: INDIGO_D }, 1: { cellWidth: 13 }, 2: { cellWidth: 28 }, 3: { cellWidth: 20 }, 4: { cellWidth: 22, fontStyle: "bold" }, 5: { cellWidth: "auto" }, 6: { cellWidth: 22 } }
        : { 0: { cellWidth: 19, fontStyle: "bold", textColor: INDIGO_D }, 1: { cellWidth: 14 }, 2: { cellWidth: 32 }, 3: { cellWidth: 22 }, 4: { cellWidth: "auto" }, 5: { cellWidth: 24 } },
    });
    y = lastY() + 4;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(...INDIGO).rect(0, 0, W, 34, "F");
    doc.setFillColor(255, 255, 255).roundedRect(M, 8, 18, 18, 3.5, 3.5, "F");
    if (logo) doc.addImage(logo, "PNG", M + 2, 10, 14, 14);
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(255, 255, 255).text(COMPANY_NAME, M + 23, 16.5);
    doc.setFontSize(7.5).setTextColor(199, 210, 254).text(APP_NAME.toUpperCase(), M + 23, 22, { charSpace: 0.4 });
    doc.setFontSize(9).setTextColor(255, 255, 255).text(RESPONSE_LABEL[kind].toUpperCase(), W - M, 15, { align: "right" });
    doc.setFont("helvetica", "normal").setTextColor(224, 231, 255).text(`Week of ${dShort(data.start)} - ${dLong(data.endDay)}`, W - M, 20.5, { align: "right" });
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, H - 14, W - M, H - 14);
    doc.setFontSize(7.5).setTextColor(...MUTE)
      .text(`${COMPANY_NAME} · ${APP_NAME} · Confidential, for management use`, M, H - 9)
      .text(`Page ${i} of ${pages}`, W - M, H - 9, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}
