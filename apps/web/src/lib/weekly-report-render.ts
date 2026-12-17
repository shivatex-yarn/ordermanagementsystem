/**
 * Weekly enquiry report: the PDF and the cover email. Pure rendering, no database access,
 * so it can be tested with sample data. Data is gathered in weekly-report.ts.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";
import { RESPONSE_LABEL, type FeedbackItem, type FeedbackResponse } from "@/lib/feedback-report";

export type Tone = "good" | "grey" | "wait" | "warn";
export type WeeklyRow = {
  orderNumber: string; enquiryDate: Date; client: string; division: string;
  /** Product required, as the marketer entered it. */
  product: string;
  statusLabel: string; tone: Tone; price: string; response: string;
  priced: boolean; accepted: boolean; declined: boolean; negotiating: boolean; open: boolean; sampleSent: boolean; justEnquiry: boolean;
};
export type WeeklyPerson = {
  name: string; divisions: string[]; rows: WeeklyRow[];
  /** Last enquiry before this week, for people who logged nothing. */
  lastEntry: { orderNumber: string; at: Date } | null;
};
/** One organization's part of the report, e.g. title "Shivatex Yarn enquiries". */
export type WeeklySection = {
  title: string;
  people: WeeklyPerson[];
  byDivision: { name: string; count: number }[];
  attention: string[];
};
/** Which report this is. The weekly one is the default; the others reuse the same layout over a longer period. */
export type ReportPeriod = "WEEKLY" | "MONTHLY" | "HALF_YEARLY" | "YEARLY";
export const PERIODS: Record<ReportPeriod, { name: string; noun: string; file: string; when: string }> = {
  WEEKLY: { name: "Weekly", noun: "week", file: "Weekly", when: "Sent every Monday at 10:00 AM IST." },
  MONTHLY: { name: "Monthly", noun: "month", file: "Monthly", when: "Sent on the 1st of every month at 10:00 AM IST." },
  HALF_YEARLY: { name: "Half-yearly", noun: "half year", file: "Half-Yearly", when: "Sent on 1 July (January to June) and 1 January (July to December) at 10:00 AM IST." },
  YEARLY: { name: "Yearly", noun: "year", file: "Yearly", when: "Sent on 1 January at 10:00 AM IST, covering the whole of last year." },
};
export type WeeklyData = {
  /** Defaults to WEEKLY. */
  period?: ReportPeriod;
  start: Date;
  /** Last day shown (Sunday for the weekly report), not the exclusive end. */
  endDay: Date;
  generatedAt: Date;
  sections: WeeklySection[];
  /** Client feedback recorded during the report week, with remarks and who recorded each one. */
  feedback?: FeedbackItem[];
};

type RGB = [number, number, number];
const INDIGO: RGB = [79, 70, 229], INDIGO_D: RGB = [67, 56, 202], TINT: RGB = [238, 240, 255];
const INK: RGB = [16, 24, 40], MUTE: RGB = [102, 112, 133], LINE: RGB = [230, 232, 242], SOFT: RGB = [247, 248, 252];
const PILL: Record<Tone, { bg: RGB; fg: RGB }> = {
  good: { bg: [233, 247, 244], fg: [11, 107, 93] },
  grey: { bg: [242, 244, 247], fg: [102, 112, 133] },
  wait: { bg: [237, 242, 254], fg: [30, 66, 159] },
  warn: { bg: [253, 243, 227], fg: [138, 82, 0] },
};

const IST = "Asia/Kolkata";
const dShort = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: IST });
const dLong = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: IST });
const dFull = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: IST });
const weekLabel = (d: WeeklyData) => `${dShort(d.start)} - ${dLong(d.endDay)}`;
const mon = (d: Date, month: "short" | "long" = "short") => d.toLocaleDateString("en-IN", { month, timeZone: IST });
const yr = (d: Date) => d.toLocaleDateString("en-IN", { year: "numeric", timeZone: IST });
export const periodOf = (d: WeeklyData) => PERIODS[d.period ?? "WEEKLY"];
/** Short name of the period, for headers and subjects: "Week of 08 Dec - 14 Dec 2026", "November 2026", "Jul - Dec 2026", "Year 2026". */
export function periodTitle(d: WeeklyData) {
  switch (d.period ?? "WEEKLY") {
    case "MONTHLY": return `${mon(d.start, "long")} ${yr(d.start)}`;
    case "HALF_YEARLY": return `${mon(d.start)} - ${mon(d.endDay)} ${yr(d.endDay)}`;
    case "YEARLY": return `Year ${yr(d.start)}`;
    default: return `Week of ${weekLabel(d)}`;
  }
}
/** The period in a sentence: "last week", "in November 2026", "from July to December 2026", "in 2026". */
function periodPhrase(d: WeeklyData) {
  switch (d.period ?? "WEEKLY") {
    case "MONTHLY": return `in ${mon(d.start, "long")} ${yr(d.start)}`;
    case "HALF_YEARLY": return `from ${mon(d.start, "long")} to ${mon(d.endDay, "long")} ${yr(d.endDay)}`;
    case "YEARLY": return `in ${yr(d.start)}`;
    default: return "last week";
  }
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Shortens text with "..." so it fits in `width` mm at the document's current font and size. */
export function fitText(doc: jsPDF, text: string, width: number) {
  if (doc.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && doc.getTextWidth(`${t}...`) > width) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "") || "http://localhost:3000";

export function totalsOf(d: WeeklyData | WeeklySection) {
  const rows = ("sections" in d ? d.sections.flatMap((s) => s.people) : d.people).flatMap((p) => p.rows);
  return {
    logged: rows.length,
    priced: rows.filter((r) => r.priced).length,
    accepted: rows.filter((r) => r.accepted).length,
    declined: rows.filter((r) => r.declined).length,
    negotiating: rows.filter((r) => r.negotiating).length,
    open: rows.filter((r) => r.open).length,
    samples: rows.filter((r) => r.sampleSent).length,
    justEnquiries: rows.filter((r) => r.justEnquiry).length,
  };
}
const countsOf = (rows: WeeklyRow[]) => ({
  logged: rows.length, priced: rows.filter((r) => r.priced).length, accepted: rows.filter((r) => r.accepted).length,
  declined: rows.filter((r) => r.declined).length, negotiating: rows.filter((r) => r.negotiating).length,
  open: rows.filter((r) => r.open).length, samples: rows.filter((r) => r.sampleSent).length, justEnquiries: rows.filter((r) => r.justEnquiry).length,
});

/** What each column means, in plain words. Shown in the email and the PDF. */
export const GLOSSARY: [string, string][] = [
  ["Priced", "Sales has sent the quote (price) to the client. Counts every quoted enquiry, even if the client has answered since."],
  ["Samples", "A sample was requested for this enquiry and has been given or sent to the client."],
  ["Enquiry only", "The client only asked for a price or information. No sample or firm order was requested."],
  ["Accepted", "The client agreed to the price. The enquiry is closed as won."],
  ["Declined", "The client said no. The enquiry is closed as lost; it can be reopened if the client comes back."],
  ["Negotiating", "The client replied but has not agreed yet (asking for a better price or changes). The enquiry is still open."],
];

export function weeklyFileName(d: WeeklyData) {
  const f = (x: Date) => x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: IST }).replace(/\s/g, "");
  return `${periodOf(d).file}-Enquiry-Report-${f(d.start)}-${f(d.endDay)}-${d.endDay.toLocaleDateString("en-GB", { year: "numeric", timeZone: IST })}.pdf`;
}

export async function loadLogo(): Promise<string | null> {
  try {
    const res = await fetch(`${appUrl()}/company-logo.png`, { signal: AbortSignal.timeout(5000) });
    if (res.ok) return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch { /* fall back to the file on disk */ }
  try {
    return `data:image/png;base64,${(await readFile(path.join(process.cwd(), "public", "company-logo.png"))).toString("base64")}`;
  } catch {
    return null;
  }
}

/* ───────────────────────────── PDF ───────────────────────────── */
export async function renderWeeklyPdf(data: WeeklyData): Promise<Buffer> {
  const logo = await loadLogo();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 16, CW = W - 2 * M;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const heading = (text: string, y: number, size = 12) => { doc.setFont("helvetica", "bold").setFontSize(size).setTextColor(...INK).text(text, M, y); };

  const sectionBanner = (title: string, y: number) => {
    doc.setFillColor(...TINT).roundedRect(M, y - 7, CW, 14, 3, 3, "F");
    doc.setFillColor(...INDIGO).roundedRect(M, y - 7, 2.2, 14, 1, 1, "F");
    doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...INDIGO_D).text(title, M + 7, y + 2.6);
    return y + 14;
  };
  let y = 47;
  data.sections.forEach((sec, si) => {
  if (si > 0) { doc.addPage(); y = 47; }
  const T = totalsOf(sec);
  y = sectionBanner(sec.title, y + 3);
  heading(`${cap(periodOf(data).noun)} at a glance`, y, 14); y += 6;
  const sub = doc.setFont("helvetica", "normal").setFontSize(9.5).splitTextToSize(`Enquiries logged ${dFull(data.start)} to ${dFull(data.endDay)} · Generated ${dFull(data.generatedAt)}, ${data.generatedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: IST })} IST`, CW) as string[];
  doc.setTextColor(...MUTE);
  sub.forEach((ln, i) => doc.text(ln, M, y + i * 4.6));
  y += (sub.length - 1) * 4.6 + 8;
  const kpis: [string, number, RGB][] = [["Priced", T.priced, [55, 138, 221]], ["Samples given", T.samples, [124, 58, 237]], ["Accepted", T.accepted, [27, 175, 122]], ["Declined", T.declined, [152, 162, 179]], ["Negotiating", T.negotiating, [237, 161, 0]], ["Enquiry only", T.justEnquiries, [100, 116, 139]]];
  const gap = 3, kw = (CW - gap * 5) / 6;
  kpis.forEach(([label, v, col], i) => {
    const x = M + i * (kw + gap);
    doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.25).roundedRect(x, y, kw, 20, 3, 3, "FD");
    doc.setFillColor(...col).roundedRect(x + 0.1, y + 4, 1.2, 12, 0.6, 0.6, "F");
    doc.setFont("helvetica", "bold").setFontSize(6.8).setTextColor(...MUTE).text(label.toUpperCase(), x + 5, y + 7.5);
    doc.setFontSize(20).setTextColor(...INK).text(String(v), x + 5, y + 16);
  });
  y += 30;

  heading("Team performance", y); y += 3;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: 42 },
    head: [["Person", "Divisions", "Priced", "Samples", "Enquiry only", "Accepted", "Declined", "Negotiating"]],
    body: sec.people.map((p) => { const c = countsOf(p.rows); return [p.name, p.divisions.join(", ") || "-", String(c.priced), String(c.samples), String(c.justEnquiries), String(c.accepted), String(c.declined), String(c.negotiating)]; }),
    theme: "plain",
    styles: { font: "helvetica", fontSize: 9, cellPadding: { top: 2.8, bottom: 2.8, left: 3, right: 3 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: "middle", overflow: "linebreak" },
    headStyles: { fillColor: INDIGO, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7, lineWidth: 0, valign: "middle" },
    alternateRowStyles: { fillColor: SOFT },
    // Person and divisions take 72 mm; the six counts share the rest (about 17.7 mm each), wide enough for "Negotiating" on one line.
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 40 }, 1: { textColor: MUTE, cellWidth: 32, fontSize: 8 }, 2: { halign: "center" }, 3: { halign: "center" }, 4: { halign: "center" }, 5: { halign: "center" }, 6: { halign: "center" }, 7: { halign: "center" } },
    didParseCell: (h) => {
      if (h.column.index >= 2) h.cell.styles.cellPadding = { top: 2.8, bottom: 2.8, left: 1, right: 1 };
      if (h.section === "head" && h.column.index >= 2) h.cell.styles.halign = "center";
    },
  });
  y = lastY() + 9;

  if (sec.attention.length) {
    const lines = sec.attention.flatMap((a) => doc.setFont("helvetica", "normal").setFontSize(8.8).splitTextToSize(`•  ${a}`, CW - 10) as string[]);
    const h = 12 + lines.length * 5 + 2;
    doc.setFillColor(255, 247, 237).setDrawColor(254, 215, 170).setLineWidth(0.3).roundedRect(M, y, CW, h, 3, 3, "FD");
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(154, 52, 18).text("Needs attention", M + 5, y + 7);
    doc.setFont("helvetica", "normal").setFontSize(8.8).setTextColor(124, 45, 18);
    lines.forEach((l, i) => doc.text(l, M + 5, y + 13 + i * 5));
    y += h + 10;
  }

  if (y + 14 > H - 20) { doc.addPage(); y = 47; }
  heading("Enquiries by division", y); y += 7;
  const mx = Math.max(1, ...sec.byDivision.map((b) => b.count));
  doc.setFont("helvetica", "normal").setFontSize(8.5);
  const labelW = Math.min(62, Math.max(24, ...sec.byDivision.map((b) => doc.getTextWidth(b.name)))) + 4;
  const barW = CW - labelW - 12;
  sec.byDivision.forEach((b) => {
    if (y + 7 > H - 20) { doc.addPage(); y = 47; }
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTE).text(fitText(doc, b.name, labelW - 4), M, y + 2.2);
    doc.setFillColor(...LINE).roundedRect(M + labelW, y - 0.8, barW, 4, 2, 2, "F");
    if (b.count) doc.setFillColor(...INDIGO).roundedRect(M + labelW, y - 0.8, Math.max(4, (barW * b.count) / mx), 4, 2, 2, "F");
    doc.setFont("helvetica", "bold").setTextColor(...INK).text(String(b.count), M + CW, y + 2.2, { align: "right" });
    y += 7.5;
  });

  y += 6;
  const gl = GLOSSARY.map(([k, v]) => doc.setFont("helvetica", "normal").setFontSize(8.4).splitTextToSize(v, CW - 40) as string[]);
  const gh = 14 + gl.reduce((n, l) => n + l.length * 4.2 + 2.4, 0);
  if (y + gh > H - 20) { doc.addPage(); y = 47; }
  doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.25).roundedRect(M, y, CW, gh, 3, 3, "FD");
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("What the numbers mean", M + 5, y + 7);
  let gy = y + 13;
  GLOSSARY.forEach(([k], i) => {
    doc.setFont("helvetica", "bold").setFontSize(8.4).setTextColor(...INDIGO_D).text(k, M + 5, gy);
    doc.setFont("helvetica", "normal").setTextColor(...MUTE);
    gl[i].forEach((ln, j) => doc.text(ln, M + 35, gy + j * 4.2));
    gy += gl[i].length * 4.2 + 2.4;
  });

  /* ── Pages 2+: by person ── */
  doc.addPage();
  y = 47;
  y = sectionBanner(sec.title, y + 3); heading("Enquiries by person", y, 14); y += 3;
  sec.people.forEach((p) => {
    const c = countsOf(p.rows);
    const textW = CW - 20;
    const divLines = (doc.setFont("helvetica", "normal").setFontSize(8).splitTextToSize(p.divisions.join(", ") || "No division mapped", textW) as string[]).slice(0, 2);
    const boxH = 7 + 5 + divLines.length * 3.8 + 4.6 + 2;
    if (y + 6 + boxH + (p.rows.length ? 22 : 14) > H - 20) { doc.addPage(); y = 47; }
    y += 6;
    doc.setFillColor(...TINT).roundedRect(M, y, CW, boxH, 3, 3, "F");
    doc.setFillColor(...INDIGO).circle(M + 8, y + boxH / 2, 4.6, "F");
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(255, 255, 255).text(initials(p.name), M + 8, y + boxH / 2 + 1.1, { align: "center" });
    let ty = y + 6.2;
    doc.setFontSize(11).setTextColor(...INK).text(fitText(doc, p.name, textW), M + 16, ty);
    ty += 4.6;
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTE);
    divLines.forEach((ln) => { doc.text(ln, M + 16, ty); ty += 3.8; });
    ty += 0.8;
    doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(...INDIGO_D).text(fitText(doc, `${p.rows.length} logged · ${c.priced} priced · ${c.samples} samples · ${c.justEnquiries} enquiry only · ${c.accepted} accepted · ${c.declined} declined · ${c.negotiating} negotiating`, textW), M + 16, ty);
    y += boxH + 3;
    if (!p.rows.length) {
      const last = p.lastEntry ? `Last entry ${p.lastEntry.orderNumber} on ${dLong(p.lastEntry.at)} (${Math.floor((data.generatedAt.getTime() - p.lastEntry.at.getTime()) / 864e5)} days ago).` : "No enquiry has been entered yet.";
      const msg = doc.setFont("helvetica", "bold").setFontSize(8.5).splitTextToSize(`No enquiry entered this ${periodOf(data).noun}. ${last}`, CW - 8) as string[];
      const mh = 4.6 + msg.length * 4.2;
      doc.setFillColor(255, 241, 242).setDrawColor(254, 205, 211).setLineWidth(0.3).roundedRect(M, y, CW, mh, 2, 2, "FD");
      doc.setTextColor(190, 18, 60);
      msg.forEach((ln, i) => doc.text(ln, M + 4, y + 5.6 + i * 4.2));
      y += mh + 6;
      return;
    }
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 42 },
      head: [["Enquiry", "Date", "Client / division", "Product required", "Status", "Price", "Client feedback"]],
      body: p.rows.map((r) => [r.orderNumber, dShort(r.enquiryDate), `${r.client}\n${r.division}`, r.product, r.statusLabel, r.price, r.response]),
      theme: "plain",
      rowPageBreak: "avoid",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 3, bottom: 3, left: 2, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: "top", overflow: "linebreak" },
      headStyles: { textColor: MUTE, fontStyle: "bold", fontSize: 7, lineWidth: { bottom: 0.2 }, valign: "bottom" },
      columnStyles: { 0: { cellWidth: 20, fontStyle: "bold", textColor: INDIGO_D }, 1: { cellWidth: 15 }, 2: { cellWidth: 28 }, 3: { cellWidth: 32 }, 4: { cellWidth: 22, fontStyle: "bold", fontSize: 7.2 }, 5: { cellWidth: 24 }, 6: { textColor: [52, 64, 84] } },
      didParseCell: (h) => {
        if (h.section === "body" && h.column.index === 4) {
          const tone = p.rows[h.row.index]?.tone ?? "grey";
          h.cell.styles.fillColor = PILL[tone].bg; h.cell.styles.textColor = PILL[tone].fg;
        }
      },
    });
    y = lastY() + 6;
  });
  });

  /* ── Header and footer on every page, drawn last so the page count is known ── */
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(...INDIGO).rect(0, 0, W, 34, "F");
    doc.setFillColor(255, 255, 255).roundedRect(M, 8, 18, 18, 3.5, 3.5, "F");
    if (logo) doc.addImage(logo, "PNG", M + 2, 10, 14, 14);
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(255, 255, 255).text(COMPANY_NAME, M + 23, 16.5);
    doc.setFontSize(7.5).setTextColor(199, 210, 254).text(APP_NAME.toUpperCase(), M + 23, 22, { charSpace: 0.4 });
    doc.setFontSize(9).setTextColor(255, 255, 255).text(`${periodOf(data).name.toUpperCase()} ENQUIRY REPORT`, W - M, 15, { align: "right" });
    doc.setFont("helvetica", "normal").setTextColor(224, 231, 255).text(periodTitle(data), W - M, 20.5, { align: "right" });
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, H - 14, W - M, H - 14);
    doc.setFontSize(7.5).setTextColor(...MUTE)
      .text(`${COMPANY_NAME} · ${APP_NAME} · Confidential, for management use`, M, H - 9)
      .text(`Page ${i} of ${pages}`, W - M, H - 9, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}

/* ───────────────────────────── Email ───────────────────────────── */
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export function renderWeeklyEmail(data: WeeklyData, fileName: string): { subject: string; html: string; text: string } {
  const base = appUrl();
  const T = totalsOf(data);
  const P = periodOf(data);
  const subject = `${P.name} enquiry report: ${data.period && data.period !== "WEEKLY" ? periodTitle(data) : weekLabel(data)}`;
  const kpi = (label: string, v: number, col: string) => `<td style="background:#f7f8fc;border:1px solid #e6e8f2;border-radius:12px;padding:12px 12px;width:20%;"><div style="font-size:9px;font-weight:800;letter-spacing:.08em;color:#667085;text-transform:uppercase;">${label}</div><div style="font-size:26px;font-weight:800;color:${col};">${v}</div></td>`;
  const cell = "border-top:1px solid #e6e8f2;";
  const block = (sec: WeeklySection) => {
    const S = totalsOf(sec);
    const rows = sec.people.map((p) => {
      const c = countsOf(p.rows);
      return `<tr><td style="padding:9px 0;${cell}"><b>${esc(p.name)}</b></td><td align="center" style="${cell}">${c.priced}</td><td align="center" style="${cell}">${c.samples}</td><td align="center" style="${cell}">${c.justEnquiries}</td><td align="center" style="${cell}">${c.accepted}</td><td align="center" style="${cell}">${c.declined}</td><td align="center" style="${cell}">${c.negotiating}</td></tr>`;
    }).join("");
    const attn = sec.attention.length
      ? `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 16px;margin-top:14px;font-size:13px;line-height:1.7;color:#7c2d12;"><b>Needs attention</b><br>${sec.attention.map((a) => `&bull; ${esc(a)}`).join("<br>")}</div>`
      : "";
    return `<tr><td style="padding:26px 28px 4px;">
<div style="font-size:20px;font-weight:800;color:#4338ca;border-left:4px solid #4f46e5;padding-left:12px;margin-bottom:14px;">${esc(sec.title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="8" style="margin:-8px;"><tr>${kpi("Priced", S.priced, "#378add")}${kpi("Samples", S.samples, "#7c3aed")}${kpi("Accepted", S.accepted, "#1baf7a")}${kpi("Declined", S.declined, "#98a2b3")}${kpi("Negotiating", S.negotiating, "#eda100")}${kpi("Enquiry only", S.justEnquiries, "#64748b")}</tr></table>
<div style="font-size:13px;font-weight:800;color:#101828;margin:18px 0 8px;">By person</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;color:#344054;border-collapse:collapse;">
<tr style="color:#667085;font-size:11px;text-transform:uppercase;letter-spacing:.08em;"><td style="padding:6px 0;">Person</td><td align="center">Priced</td><td align="center">Samples</td><td align="center">Enquiry only</td><td align="center">Accepted</td><td align="center">Declined</td><td align="center">Negotiating</td></tr>${rows}</table>${attn}</td></tr>`;
  };
  const fb = data.feedback ?? [];
  const MAX_FB = 40;
  const tone: Record<FeedbackResponse, { bg: string; fg: string }> = {
    CANT_PROCEED: { bg: "#ffe4e6", fg: "#9f1239" }, ACCEPTED: { bg: "#e9f7f4", fg: "#0b6b5d" }, NEGOTIATING: { bg: "#fdf3e3", fg: "#8a5200" }, DECLINED: { bg: "#f2f4f7", fg: "#475467" },
  };
  const fbCard = (c: FeedbackItem) => `<div style="margin-top:12px;padding-top:12px;border-top:1px solid #e6e8f2;font-size:13px;line-height:1.6;color:#344054;"><b style="color:#101828;">${esc(c.orderNumber)} · ${esc(c.client)}</b> <span style="color:#667085;">${esc(c.division)} · ${esc(dShort(c.at))}</span>${c.product ? `<br><span style="color:#667085;">Product required:</span> ${esc(c.product)}` : ""}<br><span style="display:inline-block;margin:4px 6px 4px 0;padding:2px 10px;border-radius:999px;background:${tone[c.response].bg};color:${tone[c.response].fg};font-size:11px;font-weight:700;">${esc(RESPONSE_LABEL[c.response])}</span>${c.reason ? `<span style="display:inline-block;margin:4px 0;padding:2px 10px;border-radius:999px;background:#ffe4e6;color:#9f1239;font-size:11px;font-weight:700;">${esc(c.reason)}</span>` : ""}<br><span style="white-space:pre-wrap;">${esc(c.details || "No remarks.")}</span><br><span style="font-size:12px;color:#667085;">Remarks by ${esc(c.by)}</span></div>`;
  const count = (r: FeedbackResponse) => fb.filter((x) => x.response === r).length;
  const cantItems = fb.filter((x) => x.response === "CANT_PROCEED");
  const otherItems = fb.filter((x) => x.response !== "CANT_PROCEED");
  const chip = (label: string, n: number, t: { bg: string; fg: string }) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 11px;border-radius:999px;background:${t.bg};color:${t.fg};font-size:12px;font-weight:700;">${esc(label)} ${n}</span>`;
  const cantHtml = `<tr><td style="padding:22px 28px 0;"><div style="background:#f7f8fc;border:1px solid #e6e8f2;border-radius:12px;padding:16px 18px;">
<div style="font-size:15px;font-weight:800;color:#101828;">Client feedback <span style="font-weight:600;color:#667085;">(this ${P.noun}: ${fb.length})</span></div>
<div style="margin-top:10px;">${(["ACCEPTED", "NEGOTIATING", "DECLINED", "CANT_PROCEED"] as FeedbackResponse[]).map((r) => chip(RESPONSE_LABEL[r], count(r), tone[r])).join("")}</div>
${fb.length ? "" : `<div style="margin-top:4px;font-size:13px;color:#667085;">No client feedback this ${P.noun}.</div>`}
</div></td></tr>
${cantItems.length ? `<tr><td style="padding:14px 28px 0;"><div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:12px;padding:16px 18px;">
<div style="font-size:15px;font-weight:800;color:#9f1239;">Client accepted, but we can't proceed <span style="font-weight:600;color:#be123c;">(${cantItems.length})</span></div>
${cantItems.slice(0, MAX_FB).map(fbCard).join("")}${cantItems.length > MAX_FB ? `<div style="margin-top:10px;font-size:12px;color:#be123c;">and ${cantItems.length - MAX_FB} more in the dashboard.</div>` : ""}
</div></td></tr>` : ""}
${otherItems.length ? `<tr><td style="padding:14px 28px 0;"><div style="background:#ffffff;border:1px solid #e6e8f2;border-radius:12px;padding:16px 18px;">
<div style="font-size:15px;font-weight:800;color:#101828;">Other client responses <span style="font-weight:600;color:#667085;">(${otherItems.length})</span></div>
${otherItems.slice(0, MAX_FB).map(fbCard).join("")}${otherItems.length > MAX_FB ? `<div style="margin-top:10px;font-size:12px;color:#667085;">and ${otherItems.length - MAX_FB} more in the dashboard.</div>` : ""}
</div></td></tr>` : ""}`;
  const sectionsHtml = data.sections.map(block).join("") + cantHtml;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${T.logged} enquiries logged ${periodPhrase(data)}. Full report attached as PDF.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;padding:32px 12px;font-family:${FONT};-webkit-font-smoothing:antialiased;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e6e8f2;">
<tr><td style="background:#4f46e5;padding:22px 28px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:44px;height:44px;background:#fff;border-radius:12px;text-align:center;vertical-align:middle;"><img src="${base}/company-logo.png" width="34" height="34" alt="" style="display:inline-block;border:0;vertical-align:middle;"></td>
<td style="padding-left:14px;vertical-align:middle;"><div style="font-size:16px;font-weight:800;color:#fff;">${esc(COMPANY_NAME)}</div><div style="font-size:11px;font-weight:600;color:#c7d2fe;letter-spacing:.14em;text-transform:uppercase;margin-top:2px;">${esc(APP_NAME)}</div></td></tr></table></td></tr>
<tr><td style="padding:34px 28px 6px;"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#eef0ff;color:#4338ca;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;">${esc(P.name)} report</span>
<div style="font-size:30px;font-weight:800;color:#101828;letter-spacing:-.025em;margin:14px 0 6px;line-height:1.15;">Enquiries, ${esc(data.period && data.period !== "WEEKLY" ? periodTitle(data) : weekLabel(data))}</div>
<p style="margin:0;font-size:15px;line-height:1.65;color:#667085;">Good morning. The team logged <b style="color:#101828;">${T.logged} ${T.logged === 1 ? "enquiry" : "enquiries"}</b> ${esc(periodPhrase(data))}, shown separately for each organization below. The full report with each person's enquiries is attached as a PDF.</p></td></tr>
${sectionsHtml}
<tr><td style="padding:22px 28px 0;"><div style="background:#f7f8fc;border:1px solid #e6e8f2;border-radius:12px;padding:16px 18px;font-size:13px;line-height:1.6;color:#344054;"><div style="font-size:13px;font-weight:800;color:#101828;margin-bottom:8px;">What the numbers mean</div>${GLOSSARY.map(([k, v]) => `<div style="margin:0 0 6px;"><b style="color:#4338ca;">${k}</b> &mdash; ${esc(v)}</div>`).join("")}</div></td></tr>
<tr><td style="padding:22px 28px 30px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:#4f46e5;border-radius:12px;"><a href="${base}/overview" style="display:inline-block;padding:13px 22px;font-size:14px;font-weight:700;color:#fff;text-decoration:none;">Open the dashboard</a></td>
<td style="padding-left:12px;font-size:12px;color:#667085;">5 PDFs attached: the full report (${esc(fileName)}), and one each for accepted, negotiating, declined, and accepted but we can't proceed.</td></tr></table></td></tr>
</table>
<p style="font-size:12px;color:#a1a1aa;max-width:600px;margin:18px 0 0;text-align:left;">${esc(P.when)} This is an automated message from ${esc(COMPANY_NAME)}.</p>
</td></tr></table></body></html>`;
  const text = [
    subject, "",
    `${T.priced} priced, ${T.samples} samples given, ${T.justEnquiries} enquiry only, ${T.accepted} accepted, ${T.declined} declined, ${T.negotiating} negotiating.`, "",
    ...data.sections.flatMap((sec) => [
      "", sec.title.toUpperCase(),
      ...sec.people.map((p) => { const c = countsOf(p.rows); return `${p.name}: ${c.priced} priced, ${c.samples} samples, ${c.justEnquiries} enquiry only, ${c.accepted} accepted, ${c.declined} declined, ${c.negotiating} negotiating`; }),
      ...(sec.attention.length ? ["Needs attention:", ...sec.attention.map((a) => `- ${a}`)] : []),
    ]),
    "", `CLIENT FEEDBACK (this ${P.noun}: ${fb.length})`,
    ...(fb.length ? fb.map((c) => `${c.orderNumber} · ${c.client} (${c.division}, ${dShort(c.at)})${c.product ? ` [product: ${c.product}]` : ""} - ${RESPONSE_LABEL[c.response]}${c.reason ? ` (${c.reason})` : ""}: ${c.details || "No remarks."} [by ${c.by}]`) : ["None."]),
    "", "WHAT THE NUMBERS MEAN", ...GLOSSARY.map(([k, v]) => `${k}: ${v}`),
    "", `Attached: the full report (${fileName}) and one PDF each for accepted, negotiating, declined, and accepted but we can't proceed.`,
  ].join("\n");
  return { subject, html, text };
}
