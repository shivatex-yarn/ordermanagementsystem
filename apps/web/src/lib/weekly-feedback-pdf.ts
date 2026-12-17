/**
 * The four detail PDFs sent with the weekly report: one each for accepted, negotiating, declined and
 * "accepted, can't proceed". Each lists that week's entries with the remarks and who recorded them.
 * Pure rendering; the data comes from feedback-report.ts.
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";
import { GLOSSARY, fitText, loadLogo, periodOf, periodTitle, totalsOf, type WeeklyData } from "@/lib/weekly-report-render";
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
  return `${periodOf(d).file}-${KINDS[kind].file}-${f(d.start)}-${f(d.endDay)}-${d.endDay.toLocaleDateString("en-GB", { year: "numeric", timeZone: IST })}.pdf`;
}

export async function renderFeedbackPdf(kind: FeedbackResponse, items: FeedbackItem[], data: WeeklyData): Promise<Buffer> {
  const noun = periodOf(data).noun;
  const thisPeriod = (t: string) => t.replace("this week", `this ${noun}`);
  const K = { ...KINDS[kind], lead: thisPeriod(KINDS[kind].lead), empty: thisPeriod(KINDS[kind].empty) };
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
  const lines = doc.setFont("helvetica", "normal").setFontSize(9.5).splitTextToSize(`${K.lead} ${dLong(data.start)} to ${dLong(data.endDay)}.`, CW) as string[];
  doc.setTextColor(...MUTE);
  lines.forEach((ln, i) => doc.text(ln, M, y + i * 4.6));
  y += lines.length * 4.6 + 4;

  const heading = (text: string) => {
    if (y + 24 > H - 20) { doc.addPage(); y = 47; }
    doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(...INK).text(text, M, y); y += 7;
  };
  const need = (h: number) => { if (y + h > H - 20) { doc.addPage(); y = 47; } };

  /* Week at a glance: the same numbers as the full report, plus the four client responses. */
  const T = totalsOf(data);
  const all = data.feedback ?? [];
  const n = (r: FeedbackResponse) => all.filter((f) => f.response === r).length;
  heading(`${noun.charAt(0).toUpperCase() + noun.slice(1)} at a glance`);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTE);
  const sub = doc.splitTextToSize(`Enquiries logged ${dLong(data.start)} to ${dLong(data.endDay)} · this PDF: ${K.title.toLowerCase()}`, CW) as string[];
  sub.forEach((ln, i) => doc.text(ln, M, y + i * 4.4));
  y += (sub.length - 1) * 4.4 + 6;
  const kpis: [string, number, RGB, FeedbackResponse | null][] = [
    ["Logged", T.logged, [79, 70, 229], null], ["Priced", T.priced, [55, 138, 221], null], ["Samples given", T.samples, [124, 58, 237], null], ["Enquiry only", T.justEnquiries, [102, 112, 133], null],
    ["Accepted", n("ACCEPTED"), [27, 175, 122], "ACCEPTED"], ["Negotiating", n("NEGOTIATING"), [237, 161, 0], "NEGOTIATING"], ["Declined", n("DECLINED"), [152, 162, 179], "DECLINED"], ["Accepted, can't proceed", n("CANT_PROCEED"), [225, 29, 72], "CANT_PROCEED"],
  ];
  const gap = 3, kw = (CW - gap * 3) / 4;
  kpis.forEach(([label, v, col, r], i) => {
    const x = M + (i % 4) * (kw + gap), yy = y + Math.floor(i / 4) * (20 + gap);
    const mine = r === kind;
    doc.setFillColor(...(mine ? TINT : SOFT)).setDrawColor(...(mine ? col : LINE)).setLineWidth(mine ? 0.6 : 0.25).roundedRect(x, yy, kw, 20, 3, 3, "FD");
    doc.setFillColor(...col).roundedRect(x + 0.1, yy + 4, 1.2, 12, 0.6, 0.6, "F");
    doc.setFont("helvetica", "bold").setFontSize(6.6).setTextColor(...MUTE);
    doc.text(fitText(doc, label.toUpperCase(), kw - 7), x + 5, yy + 7.5);
    doc.setFontSize(16).setTextColor(...INK).text(String(v), x + 5, yy + 16);
  });
  y += 2 * 20 + gap + 12;

  /* Bars: how this week's entries split by division, by person and (can't proceed) by reason. */
  const bars = (title: string, entries: [string, number][]) => {
    if (!entries.length) return;
    heading(title);
    const max = Math.max(...entries.map((e) => e[1]));
    entries.forEach(([label, c]) => {
      need(7.5);
      doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTE).text(fitText(doc, label, 50), M, y + 3.2);
      doc.setFillColor(...K.accent).roundedRect(M + 54, y, Math.max(2, ((CW - 66) * c) / max), 4.4, 2.2, 2.2, "F");
      doc.setFont("helvetica", "bold").setTextColor(...INK).text(String(c), M + CW, y + 3.4, { align: "right" });
      y += 7.5;
    });
    y += 9;
  };
  const tally = (key: (i: FeedbackItem) => string) => {
    const m = new Map<string, number>();
    items.forEach((i) => m.set(key(i), (m.get(key(i)) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  if (items.length) {
    bars("Entries by division", tally((i) => i.division));
    if (kind === "CANT_PROCEED") bars("Reasons we can't proceed", tally((i) => i.reason ?? "Other"));
    bars("Recorded by", tally((i) => i.by));
  }

  heading(K.title);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTE).text(items.length ? `${items.length} ${items.length === 1 ? "entry" : "entries"} this ${noun}, with the remarks and who recorded them.` : K.empty, M, y);
  y += 5;

  if (!items.length) {
    doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(...MUTE).text(K.empty, M, y + 6);
  } else {
    const head = kind === "CANT_PROCEED"
      ? ["Enquiry", "Date", "Client / division", "Product required", "Reason", `${K.remarks} / recorded by`]
      : ["Enquiry", "Date", "Client / division", "Product required", `${K.remarks} / recorded by`];
    const clientCell = (i: FeedbackItem) => `${i.client}\n${i.division}`;
    const productCell = (i: FeedbackItem) => (i.product ? (i.product.length > 300 ? `${i.product.slice(0, 300)}...` : i.product) : "-");
    const remarksCell = (i: FeedbackItem) => `${i.details || "No remarks."}\n\nRecorded by ${i.by}`;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 42 },
      head: [head],
      body: items.map((i) => kind === "CANT_PROCEED"
        ? [i.orderNumber, dShort(i.at), clientCell(i), productCell(i), i.reason ?? "-", remarksCell(i)]
        : [i.orderNumber, dShort(i.at), clientCell(i), productCell(i), remarksCell(i)]),
      theme: "plain",
      rowPageBreak: "avoid",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 3, bottom: 3, left: 2, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: "top", overflow: "linebreak" },
      headStyles: { textColor: MUTE, fontStyle: "bold", fontSize: 7, lineWidth: { bottom: 0.2 }, valign: "bottom" },
      columnStyles: kind === "CANT_PROCEED"
        ? { 0: { cellWidth: 20, fontStyle: "bold", textColor: INDIGO_D }, 1: { cellWidth: 15 }, 2: { cellWidth: 30 }, 3: { cellWidth: 34 }, 4: { cellWidth: 24, fontStyle: "bold" }, 5: { cellWidth: "auto" } }
        : { 0: { cellWidth: 20, fontStyle: "bold", textColor: INDIGO_D }, 1: { cellWidth: 15 }, 2: { cellWidth: 32 }, 3: { cellWidth: 40 }, 4: { cellWidth: "auto" } },
    });
    y = lastY() + 8;
  }

  /* What the words mean, same wording as the full report. */
  const GLOSS: [string, string][] = [...GLOSSARY, ["Accepted, can't proceed", "The client agreed, but we cannot take the enquiry forward (for example we can't develop it). The enquiry is closed, with the reason and details recorded."]];
  const gl = GLOSS.map(([, v]) => doc.setFont("helvetica", "normal").setFontSize(8.4).splitTextToSize(v, CW - 52) as string[]);
  const gh = 14 + gl.reduce((t, l) => t + l.length * 4.2 + 2.4, 0);
  need(gh);
  doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.25).roundedRect(M, y, CW, gh, 3, 3, "FD");
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("What the numbers mean", M + 5, y + 7);
  let gy = y + 13;
  GLOSS.forEach(([k], i) => {
    doc.setFont("helvetica", "bold").setFontSize(8.4).setTextColor(...INDIGO_D).text(k, M + 5, gy);
    doc.setFont("helvetica", "normal").setTextColor(...MUTE);
    gl[i].forEach((ln, j) => doc.text(ln, M + 47, gy + j * 4.2));
    gy += gl[i].length * 4.2 + 2.4;
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(...INDIGO).rect(0, 0, W, 34, "F");
    doc.setFillColor(255, 255, 255).roundedRect(M, 8, 18, 18, 3.5, 3.5, "F");
    if (logo) doc.addImage(logo, "PNG", M + 2, 10, 14, 14);
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(255, 255, 255).text(COMPANY_NAME, M + 23, 16.5);
    doc.setFontSize(7.5).setTextColor(199, 210, 254).text(APP_NAME.toUpperCase(), M + 23, 22, { charSpace: 0.4 });
    doc.setFontSize(9).setTextColor(255, 255, 255).text(RESPONSE_LABEL[kind].toUpperCase(), W - M, 15, { align: "right" });
    doc.setFont("helvetica", "normal").setTextColor(224, 231, 255).text(periodTitle(data), W - M, 20.5, { align: "right" });
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, H - 14, W - M, H - 14);
    doc.setFontSize(7.5).setTextColor(...MUTE)
      .text(`${COMPANY_NAME} · ${APP_NAME} · Confidential, for management use`, M, H - 9)
      .text(`Page ${i} of ${pages}`, W - M, H - 9, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}
