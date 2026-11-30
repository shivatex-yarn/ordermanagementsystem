import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { sendEmail, sendEmailsThrottled } from "@/lib/email";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";

/** A Marketing person with no new enquiry for this many days gets a reminder email. */
export const REMINDER_AFTER_DAYS = 25;
const DAY = 864e5;
const LOGIN_URL = "https://enquiry.shivatex.in/login";
const HELP_NAME = "Mr. Praveen Kumar";
const HELP_EMAIL = "praveenk@shivatex.in";
const GUIDE_FILE = "Enquiries-Page-Guide.pdf";
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TASKS: [string, string][] = [
  ["Review existing enquiries", "check that all details are accurate and complete."],
  ["Update pending follow-ups", "record your latest customer discussions, next steps and expected follow-up dates."],
  ["Add new enquiries", "enter any enquiries you have received that are not yet recorded."],
  ["Update enquiry status", "mark enquiries as ongoing, completed or closed, as appropriate."],
];

export function renderInactivityReminderEmail(name: string): { subject: string; html: string; text: string } {
  const subject = "Action Required: Review and Update Your Enquiries";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Action required. Please log in and update your enquiries.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;padding:32px 12px;font-family:${FONT};-webkit-font-smoothing:antialiased;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e6e8f2;">
    <tr><td style="background:#4f46e5;padding:22px 28px;">
      <div style="font-size:16px;font-weight:800;color:#ffffff;">${esc(COMPANY_NAME)}</div>
      <div style="font-size:11px;font-weight:600;color:#c7d2fe;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">${esc(APP_NAME)}</div>
    </td></tr>
    <tr><td align="center" style="background:#fef3f2;border-bottom:3px solid #d92d20;padding:16px 28px;text-align:center;">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#d92d20;color:#ffffff;font-size:12px;font-weight:800;letter-spacing:0.12em;">ACTION REQUIRED</span>
    </td></tr>
    <tr><td style="padding:28px;">
      <h1 style="margin:0 0 14px;font-size:22px;color:#101828;">Review and update your enquiries</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#344054;">Hi ${esc(name)},</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#344054;">Our records show that there has been <b style="color:#101828;">no recent enquiry activity</b> from your account. Please log in to the enquiry management system and make sure your records reflect the latest status.</p>
      <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#101828;">Please take a moment to:</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:22px;">
        ${TASKS.map(([t, d], i) => `<tr><td style="padding:6px 0;font-size:14px;line-height:1.55;color:#344054;"><b style="color:#4f46e5;">${i + 1}.</b>&nbsp; <b>${esc(t)}:</b> ${esc(d)}</td></tr>`).join("")}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td style="background:#4f46e5;border-radius:12px;">
        <a href="${LOGIN_URL}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Log in and update enquiries</a>
      </td></tr></table>
      <div style="background:#eef0ff;border-radius:12px;padding:14px 16px;margin-bottom:22px;font-size:14px;line-height:1.55;color:#344054;">
        <b style="color:#101828;">Attached: Enquiries Page Guide (PDF).</b> It walks through the Enquiries page step by step.
      </div>
      <p style="margin:0 0 6px;font-size:14px;line-height:1.6;color:#344054;">Regular updates help the team coordinate follow-ups, maintain accurate records and respond to customers promptly.</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#344054;">If you need help accessing your account or updating your enquiries, please contact ${HELP_NAME} at <a href="mailto:${HELP_EMAIL}" style="color:#4f46e5;">${HELP_EMAIL}</a>.</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#344054;">Thank you for your cooperation.<br>Regards,<br><b>${esc(COMPANY_NAME)} IT Team</b></p>
    </td></tr>
    <tr><td style="background:#f9fafb;border-top:1px solid #eef0f4;padding:16px 28px;font-size:12px;line-height:1.5;color:#667085;">
      This is an automatically generated message. Please do not reply to this email. For assistance, contact ${HELP_NAME} using the email address above.
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
  const text = [
    "ACTION REQUIRED", "",
    `Hi ${name},`, "",
    "Our records show that there has been no recent enquiry activity from your account. Please log in to the enquiry management system and ensure your records reflect the latest status.", "",
    "Please take a moment to:", ...TASKS.map(([t, d], i) => `${i + 1}. ${t}: ${d}`), "",
    `Log in and update enquiries: ${LOGIN_URL}`, "",
    "The Enquiries Page Guide (PDF) is attached.", "",
    "Regular updates help the team coordinate follow-ups, maintain accurate records, and respond to customers promptly.", "",
    `If you need help accessing your account or updating your enquiries, please contact ${HELP_NAME} at ${HELP_EMAIL}.`, "",
    "Thank you for your cooperation.", "Regards,", `${COMPANY_NAME} IT Team`, "",
    `This is an automatically generated message. Please do not reply to this email. For assistance, contact ${HELP_NAME} using the email address above.`,
  ].join("\n");
  return { subject, html, text };
}

export type ReminderResult = { checked: number; inactive: number; sent: number; skippedRecent: number; failed: number };

/** Emails each active Marketing person with no enquiry for 25+ days (once per stretch of inactivity, never repeated). */
export async function runInactivityReminders(now = new Date()): Promise<ReminderResult> {
  const result: ReminderResult = { checked: 0, inactive: 0, sent: 0, skippedRecent: 0, failed: 0 };
  const people = await prisma.user.findMany({
    where: { role: "MARKETING", active: true, divisions: { some: {} } },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  result.checked = people.length;

  const due: { id: number; name: string; email: string; days: number }[] = [];
  for (const p of people) {
    const last = await prisma.order.findFirst({ where: { createdById: p.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    const since = last?.createdAt ?? p.createdAt;
    const days = Math.floor((now.getTime() - since.getTime()) / DAY);
    if (days < REMINDER_AFTER_DAYS) continue;
    result.inactive++;
    const prev = await prisma.auditLog.findFirst({
      where: { action: "INACTIVITY_REMINDER_SENT", entityType: "User", entityId: p.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    // One email per stretch of inactivity: already reminded since their last enquiry (or joining) means no more.
    if (prev && prev.createdAt > since) { result.skippedRecent++; continue; }
    due.push({ id: p.id, name: p.name, email: p.email, days });
  }
  if (!due.length) return result;

  let attachments: Array<{ filename: string; content: Buffer }> | undefined;
  try { attachments = [{ filename: GUIDE_FILE, content: await readFile(path.join(process.cwd(), "public", GUIDE_FILE)) }]; }
  catch (e) { console.error("[inactivity-reminder] guide PDF missing, sending without it:", e); }

  await sendEmailsThrottled(due.map((d) => async () => {
    const mail = renderInactivityReminderEmail(d.name);
    const r = await sendEmail({ to: d.email, ...mail, attachments });
    if (!r.ok) { result.failed++; console.error("[inactivity-reminder] not sent to", d.email, r.error); return r; }
    result.sent++;
    // Recorded only after a real send, so a failed one is retried on the next run.
    await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: "INACTIVITY_REMINDER_SENT", entityType: "User", entityId: d.id, entityLabel: d.name, detail: `Reminder emailed after ${d.days} days without an enquiry` } });
    return r;
  }));
  return result;
}

/** Daily send time: 10:40 AM IST = 05:10 UTC (India has no daylight saving). */
const DUE_UTC_HOUR = 5;
const DUE_UTC_MINUTE = 10;
let lastDayHandled = "";

/**
 * Same once-a-day claim pattern as the admin alert; every trigger (Vercel Cron, the server timer, a signed-in request) goes through it,
 * so the day's reminders go out exactly once. Returns the result when this call ran the job, null when it was not due or already done. Never throws.
 */
export async function runInactivityReminderIfDue(now = new Date()): Promise<ReminderResult | null> {
  try {
    const dayKey = now.toISOString().slice(0, 10);
    if (lastDayHandled === dayKey) return null;
    const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), DUE_UTC_HOUR, DUE_UTC_MINUTE, 0));
    if (now < due) return null;

    const where = { action: "INACTIVITY_REMINDER_RUN", createdAt: { gte: due } };
    if (await prisma.auditLog.findFirst({ where, select: { id: true } })) { lastDayHandled = dayKey; return null; }
    const claim = await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: "INACTIVITY_REMINDER_RUN", detail: "Daily 10:40 IST inactivity reminder" }, select: { id: true } });
    lastDayHandled = dayKey;
    const first = await prisma.auditLog.findFirst({ where, orderBy: { id: "asc" }, select: { id: true } });
    if (first && first.id !== claim.id) return null;
    return await runInactivityReminders(now);
  } catch (err) {
    console.error("[inactivity-reminder] daily check failed:", err);
    return null;
  }
}
