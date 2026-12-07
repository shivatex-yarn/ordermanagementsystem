import { prisma } from "@/lib/db";
import { sendEmail, sendEmailsThrottled } from "@/lib/email";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";

/** An enquiry still missing its price (or, for a sample, its sample details) this many days after it was entered gets a follow-up. */
export const FOLLOWUP_AFTER_DAYS = 14;
const DAY = 864e5;
const LOGIN_URL = "https://enquiry.shivatex.in/login";
const LOGO_URL = "https://enquiry.shivatex.in/company-logo.png";
const HELP_NAME = "Mr. Praveen Kumar";
const HELP_EMAIL = "praveenk@shivatex.in";
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type PendingEnquiry = { id: number; orderNumber: string; client: string; division: string; missing: string[]; details: [string, string][] };

export function renderIncompleteFollowupEmail(name: string, rows: PendingEnquiry[]): { subject: string; html: string; text: string } {
  const n = rows.length;
  const subject = n === 1 ? "Follow-up: please complete your enquiry" : `Follow-up: please complete your ${n} enquiries`;
  const tr = rows.map((r) => `<tr><td style="padding:12px 14px;border-bottom:1px solid #eef0f4;font-size:14px;color:#101828;"><b>${esc(r.orderNumber)}</b><br><span style="color:#667085;font-size:13px;">${esc(r.client)} · ${esc(r.division)}</span>${r.details.map(([k, v]) => `<br><span style="font-size:13px;color:#344054;"><span style="color:#667085;">${esc(k)}:</span> ${esc(v)}</span>`).join("")}</td><td style="padding:12px 14px;border-bottom:1px solid #eef0f4;font-size:14px;color:#b42318;">${esc(r.missing.join(", "))}</td></tr>`).join("");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Some of your enquiries are incomplete. Please add the missing details.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;padding:32px 12px;font-family:${FONT};-webkit-font-smoothing:antialiased;"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e6e8f2;">
    <tr><td style="background:#4f46e5;padding:22px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:44px;height:44px;background:#ffffff;border-radius:12px;text-align:center;vertical-align:middle;"><img src="${LOGO_URL}" width="34" height="34" alt="" style="display:inline-block;border:0;vertical-align:middle;"></td>
        <td style="padding-left:14px;vertical-align:middle;">
          <div style="font-size:16px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;">${esc(COMPANY_NAME)}</div>
          <div style="font-size:11px;font-weight:600;color:#c7d2fe;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">${esc(APP_NAME)}</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px;">
      <h1 style="margin:0 0 14px;font-size:22px;color:#101828;">${n === 1 ? "One enquiry needs" : `${n} enquiries need`} your attention</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#344054;">Hi ${esc(name)},</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#344054;">You entered ${n === 1 ? "this enquiry" : "these enquiries"}, but ${n === 1 ? "it is" : "they are"} still incomplete. Please add the missing details.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6e8f2;border-radius:12px;margin-bottom:22px;"><tr><th align="left" style="padding:10px 14px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;background:#f9fafb;">Enquiry</th><th align="left" style="padding:10px 14px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;background:#f9fafb;">Missing</th></tr>${tr}</table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td style="background:#4f46e5;border-radius:12px;">
        <a href="${LOGIN_URL}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Log in and complete enquiries</a>
      </td></tr></table>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#344054;">If you need help, please contact ${HELP_NAME} at <a href="mailto:${HELP_EMAIL}" style="color:#4f46e5;">${HELP_EMAIL}</a>.</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#344054;">Thank you for your cooperation.<br>Regards,<br><b>${esc(COMPANY_NAME)} IT Team</b></p>
    </td></tr>
    <tr><td style="background:#f9fafb;border-top:1px solid #eef0f4;padding:16px 28px;font-size:12px;line-height:1.5;color:#667085;">This is an automatically generated message. Please do not reply to this email.</td></tr>
  </table>
</td></tr></table>
</body></html>`;
  const text = [
    `Hi ${name},`, "",
    `You entered ${n === 1 ? "this enquiry" : "these enquiries"}, but ${n === 1 ? "it is" : "they are"} still incomplete. Please add the missing details:`, "",
    ...rows.map((r) => [`- ${r.orderNumber} (${r.client}, ${r.division}): missing ${r.missing.join(", ")}`, ...r.details.map(([k, v]) => `    ${k}: ${v}`)].join("\n")), "",
    `Log in and complete enquiries: ${LOGIN_URL}`, "",
    `If you need help, please contact ${HELP_NAME} at ${HELP_EMAIL}.`, "",
    "Thank you for your cooperation.", "Regards,", `${COMPANY_NAME} IT Team`,
  ].join("\n");
  return { subject, html, text };
}

type Pending = Map<number, { userId: number; name: string; email: string; rows: PendingEnquiry[] }>;

/** Open enquiries (not yet followed up) with no price / no sample details after 14 days, grouped by the person who entered them. */
export async function loadPendingFollowups(now = new Date()): Promise<Pending> {
  const byPerson: Pending = new Map();
  const cutoff = new Date(now.getTime() - FOLLOWUP_AFTER_DAYS * DAY);
  const orders = await prisma.order.findMany({
    where: {
      status: { in: ["PLACED", "PRICED"] },
      createdAt: { lte: cutoff },
      createdBy: { active: true },
      OR: [{ pricedAt: null }, { isSample: true, sampleSentAt: null }],
    },
    select: {
      id: true, orderNumber: true, customerName: true, companyName: true, customerPhone: true, productDetails: true, pricePerUnit: true, priceUnit: true, sampleCourierName: true, sampleTrackingId: true, isSample: true, sampleSentAt: true, pricedAt: true, createdById: true,
      division: { select: { name: true } }, createdBy: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (!orders.length) return byPerson;

  const done = await prisma.auditLog.findMany({
    where: { action: "INCOMPLETE_ENQUIRY_FOLLOWUP_ORDER", entityType: "Order", entityId: { in: orders.map((o) => o.id) } },
    select: { entityId: true },
  });
  const already = new Set(done.map((d) => d.entityId));

  for (const o of orders) {
    if (already.has(o.id)) continue;
    const missing: string[] = [];
    if (!o.pricedAt) missing.push("Price");
    if (o.isSample && !o.sampleSentAt) missing.push("Sample details");
    // Whatever details were already entered go into the email; anything not entered is simply left out.
    const details: [string, string][] = [];
    const add = (k: string, v?: string | null) => { if (v && v.trim()) details.push([k, v.trim().length > 140 ? v.trim().slice(0, 137) + "..." : v.trim()]); };
    if (o.companyName) add("Contact", o.customerName);
    add("Phone", o.customerPhone);
    add("Product", o.productDetails);
    if (o.pricePerUnit != null) add("Price", `${o.pricePerUnit}${o.priceUnit ? " / " + o.priceUnit : ""}`);
    add("Courier", o.sampleCourierName);
    add("Tracking ID", o.sampleTrackingId);
    const g = byPerson.get(o.createdById) ?? { userId: o.createdById, name: o.createdBy.name, email: o.createdBy.email, rows: [] };
    g.rows.push({ id: o.id, orderNumber: o.orderNumber, client: o.companyName || o.customerName, division: o.division.name, missing, details });
    byPerson.set(o.createdById, g);
  }
  return byPerson;
}

export type FollowupResult = { people: number; enquiries: number; sent: number; failed: number };

/** One digest per person for open enquiries with no price / no sample details after 14 days. Each enquiry is followed up once, never repeated. */
export async function runIncompleteEnquiryFollowups(now = new Date()): Promise<FollowupResult> {
  const result: FollowupResult = { people: 0, enquiries: 0, sent: 0, failed: 0 };
  const byPerson = await loadPendingFollowups(now);
  result.people = byPerson.size;

  await sendEmailsThrottled([...byPerson.values()].map((g) => async () => {
    const r = await sendEmail({ to: g.email, ...renderIncompleteFollowupEmail(g.name, g.rows) });
    if (!r.ok) { result.failed++; console.error("[incomplete-followup] not sent to", g.email, r.error); await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: "INCOMPLETE_ENQUIRY_FOLLOWUP_FAILED", entityType: "User", entityId: g.userId, entityLabel: g.name, detail: `Could not send: ${(r.error ?? "unknown error").slice(0, 200)}` } }).catch(() => undefined); return r; }
    result.sent++;
    result.enquiries += g.rows.length;
    // Recorded only after a real send, so a failed one is retried on the next run.
    await prisma.auditLog.createMany({
      data: [{ userName: "System", category: "TEAM", action: "INCOMPLETE_ENQUIRY_FOLLOWUP_SENT", entityType: "User", entityId: g.userId, entityLabel: g.name, detail: `Follow-up emailed for ${g.rows.length} incomplete ${g.rows.length === 1 ? "enquiry" : "enquiries"}` },
        ...g.rows.map((row) => ({ userName: "System", category: "TEAM", action: "INCOMPLETE_ENQUIRY_FOLLOWUP_ORDER", entityType: "Order", entityId: row.id, entityLabel: row.orderNumber, detail: `Follow-up emailed: missing ${row.missing.join(" and ").toLowerCase()}` }))],
    });
    return r;
  }));
  return result;
}
