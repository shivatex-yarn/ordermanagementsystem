import { prisma } from "@/lib/db";
import { sendEmail, sendEmailsThrottled } from "@/lib/email";
import { COMPANY_NAME } from "@/lib/branding";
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

export type FeedbackMail = { orderNumber: string; client: string; division: string; response: string; feedback: string; recordedBy: string };

export function renderFeedbackEmail(f: FeedbackMail): { subject: string; html: string; text: string } {
  const w = WORDS[f.response] ?? WORDS.NEGOTIATING;
  const cant = f.response === "CANT_PROCEED";
  const parts = cant ? parseCantProceed(f.feedback) : null;
  const subject = cant ? `Accepted, but we can't proceed: ${f.orderNumber} · ${f.client}` : `${w.label}: ${f.orderNumber} · ${f.client}`;
  const body = parts
    ? `<div style="margin-top:14px;"><div style="font-size:12px;color:#667085;">Why we can't proceed</div><div style="font-size:15px;font-weight:700;color:#101828;">${esc(parts.reason)}</div></div>
       <div style="margin-top:12px;"><div style="font-size:12px;color:#667085;">Details</div><div style="font-size:14px;line-height:1.6;color:#101828;white-space:pre-wrap;">${esc(parts.details)}</div></div>`
    : `<div style="margin-top:14px;"><div style="font-size:12px;color:#667085;">What the client said</div><div style="font-size:14px;line-height:1.6;color:#101828;white-space:pre-wrap;">${esc(f.feedback)}</div></div>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;font-family:${FONT};">
<tr><td style="padding:26px 28px 6px;"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${w.bg};color:${w.fg};font-size:12px;font-weight:700;">${esc(w.label)}</span>
<h1 style="margin:12px 0 4px;font-size:20px;color:#101828;">${esc(f.orderNumber)} · ${esc(f.client)}</h1>
<div style="font-size:13px;color:#667085;">${esc(f.division)} · recorded by ${esc(f.recordedBy)}</div>${body}</td></tr>
<tr><td align="center" style="padding:22px 28px 26px;"><a href="${LOGIN_URL}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 30px;border-radius:12px;">View enquiry</a></td></tr>
<tr><td style="background:#fafafd;border-top:1px solid #eef0f4;padding:16px 28px;font-size:12px;line-height:1.6;color:#98a2b3;">This is an automated message from ${esc(COMPANY_NAME)}. Please do not reply to this email.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [subject, "", `${f.orderNumber} · ${f.client} · ${f.division}`, `Recorded by: ${f.recordedBy}`, "", f.feedback, "", `View the enquiry: ${LOGIN_URL}`].join("\n");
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
