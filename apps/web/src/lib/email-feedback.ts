import { prisma } from "@/lib/db";
import { sendEmail, sendEmailsThrottled } from "@/lib/email";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";
import { parseCantProceed } from "@/lib/cant-proceed";

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LOGIN_URL = "https://enquiry.shivatex.in/login";

const WORDS: Record<string, { label: string; bg: string; fg: string }> = {
  ACCEPTED: { label: "Client accepted", bg: "#e9f7f4", fg: "#0b6b5d" },
  NEGOTIATING: { label: "Client is negotiating", bg: "#fdf3e3", fg: "#8a5200" },
  DECLINED: { label: "Client declined", bg: "#f2f4f7", fg: "#475467" },
  CANT_PROCEED: { label: "Client accepted, but we can't proceed", bg: "#fff1f2", fg: "#9f1239" },
};

export type FeedbackMail = { orderNumber: string; client: string; division: string; response: string; feedback: string; recordedBy: string; recordedAt?: Date };

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "") || "http://localhost:3000";
const fmtDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const pill = (txt: string, bg: string, fg: string) => `<span style="display:inline-block;padding:3px 11px;border-radius:999px;background:${bg};color:${fg};font-size:12px;font-weight:700;">${esc(txt)}</span>`;
const row = (label: string, value: string) => `<tr>
    <td style="padding:11px 0;border-bottom:1px solid #eef0f4;font-size:13px;color:#667085;width:38%;vertical-align:top;">${esc(label)}</td>
    <td style="padding:11px 0;border-bottom:1px solid #eef0f4;font-size:14px;font-weight:600;color:#101828;vertical-align:top;">${value}</td>
  </tr>`;

/** Same look as the "enquiry created" email: header bar, eyebrow pill, big number, details table, quoted block, button, footer. */
export function renderFeedbackEmail(f: FeedbackMail): { subject: string; html: string; text: string } {
  const w = WORDS[f.response] ?? WORDS.NEGOTIATING;
  const cant = f.response === "CANT_PROCEED";
  const parts = cant ? parseCantProceed(f.feedback) : null;
  const subject = cant ? `Accepted, but we can't proceed: ${f.orderNumber} · ${f.client}` : `${w.label}: ${f.orderNumber} · ${f.client}`;
  const base = appUrl();
  const logo = `${base}/company-logo.png`;
  const eyebrow = cant ? "Can't proceed" : "Client feedback";
  const headline = cant ? "The client accepted, but we can't take this forward" : `${esc(f.client)} gave feedback`;
  const lead = cant
    ? `<b style="color:#101828;">${esc(f.client)}</b> agreed, but the team can't go ahead. The enquiry is now closed. The reason and details are below.`
    : f.response === "NEGOTIATING"
      ? `<b style="color:#101828;">${esc(f.client)}</b> wants changes. The enquiry stays open.`
      : `<b style="color:#101828;">${esc(f.client)}</b> responded. ${f.response === "ACCEPTED" || f.response === "DECLINED" ? "The enquiry is now closed." : ""}`;
  const details = [
    row("Client", esc(f.client)),
    row("Division", esc(f.division)),
    row("Client response", pill(w.label, w.bg, w.fg)),
    parts ? row("Why we can't proceed", pill(parts.reason, "#ffe4e6", "#9f1239")) : "",
    row("Recorded by", esc(f.recordedBy)),
    row("Date", esc(fmtDate(f.recordedAt ?? new Date()))),
  ].join("");
  const quoteTitle = cant ? "Details from the team" : "What the client said";
  const quote = parts ? parts.details : f.feedback;
  const accent = cant ? "#e11d48" : "#4f46e5";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(f.orderNumber)} · ${esc(f.client)} · ${esc(w.label)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;padding:32px 12px;font-family:${FONT};-webkit-font-smoothing:antialiased;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e6e8f2;">
    <tr><td style="background:#4f46e5;padding:22px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:44px;height:44px;background:#ffffff;border-radius:12px;text-align:center;vertical-align:middle;"><img src="${logo}" width="34" height="34" alt="" style="display:inline-block;border:0;vertical-align:middle;"></td>
        <td style="padding-left:14px;vertical-align:middle;">
          <div style="font-size:16px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;">${esc(COMPANY_NAME)}</div>
          <div style="font-size:11px;font-weight:600;color:#c7d2fe;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">${esc(APP_NAME)}</div>
        </td>
      </tr></table>
    </td></tr>

    <tr><td style="padding:34px 28px 8px;">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${w.bg};color:${w.fg};font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;">${esc(eyebrow)}</span>
      <div style="font-size:34px;font-weight:800;color:#101828;letter-spacing:-0.025em;margin:14px 0 6px;line-height:1.1;">${esc(f.orderNumber)}</div>
      <div style="font-size:18px;font-weight:700;color:#344054;margin-bottom:12px;">${headline}</div>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#667085;">${lead}</p>
    </td></tr>

    <tr><td style="padding:20px 28px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafaff;border:1px solid #e8e8f6;border-radius:14px;"><tr><td style="padding:6px 20px 10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${details}</table>
      </td></tr></table>
    </td></tr>

    <tr><td style="padding:16px 28px 0;">
      <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#98a2b3;margin-bottom:8px;">${quoteTitle}</div>
      <div style="border-left:3px solid ${accent};background:#f8f9fc;border-radius:0 12px 12px 0;padding:14px 16px;font-size:14px;line-height:1.6;color:#344054;white-space:pre-wrap;">${esc(quote.length > 1200 ? quote.slice(0, 1200) + "…" : quote)}</div>
    </td></tr>

    <tr><td align="center" style="padding:30px 28px 34px;">
      <a href="${LOGIN_URL}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 34px;border-radius:12px;">View enquiry</a>
      <div style="margin-top:14px;font-size:12px;color:#98a2b3;word-break:break-all;">Or open ${esc(LOGIN_URL)}</div>
    </td></tr>

    <tr><td style="background:#fafafd;border-top:1px solid #eef0f4;padding:18px 28px;">
      <div style="font-size:12px;line-height:1.6;color:#98a2b3;">This is an automated message from ${esc(COMPANY_NAME)}. Please do not reply to this email.</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [
    subject, "",
    `${f.orderNumber} · ${f.client} · ${f.division}`,
    `Client response: ${w.label}`,
    parts ? `Why we can't proceed: ${parts.reason}` : "",
    `Recorded by: ${f.recordedBy}`,
    `\n${quoteTitle}:\n${quote}`,
    `\nView the enquiry: ${LOGIN_URL}`,
  ].filter(Boolean).join("\n");
  return { subject, html, text };
}

/** Emails every active Super admin when client feedback is recorded. Never throws. */
export async function sendFeedbackEmails(orderId: number, response: string, feedback: string, recordedBy: string): Promise<void> {
  try {
    const o = await prisma.order.findUnique({ where: { id: orderId }, select: { orderNumber: true, customerName: true, companyName: true, division: { select: { name: true } } } });
    if (!o) return;
    const admins = await prisma.user.findMany({ where: { role: "SUPER_ADMIN", active: true }, select: { email: true } });
    const m = renderFeedbackEmail({ orderNumber: o.orderNumber, client: o.companyName || o.customerName, division: o.division.name, response, feedback, recordedBy });
    const seen = new Set<string>();
    const sends = admins.filter((a) => { const k = a.email.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; })
      .map((a) => () => sendEmail({ to: a.email, subject: m.subject, html: m.html, text: m.text }));
    await sendEmailsThrottled(sends);
  } catch (err) {
    console.error("[email] feedback emails failed:", err);
  }
}
