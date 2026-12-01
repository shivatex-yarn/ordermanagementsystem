import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { sendEmail, sendEmailsThrottled } from "@/lib/email";
import { APP_NAME, COMPANY_NAME } from "@/lib/branding";
import { runIncompleteEnquiryFollowups } from "@/lib/incomplete-followup";
import { runOncePerDay } from "@/lib/daily-claim";

/** A Marketing person with no new enquiry for this many days gets a reminder email. */
export const REMINDER_AFTER_DAYS = 25;
const DAY = 864e5;
const LOGIN_URL = "https://enquiry.shivatex.in/login";
const HELP_NAME = "Mr. Praveen Kumar";
const HELP_EMAIL = "praveenk@shivatex.in";
const GUIDE_FILE = "Enquiries-Page-Guide.pdf";
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const LOGO_URL = "https://enquiry.shivatex.in/company-logo.png";
const BRAND_HEADER = `<tr><td style="background:#4f46e5;padding:22px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:44px;height:44px;background:#ffffff;border-radius:12px;text-align:center;vertical-align:middle;"><img src="${LOGO_URL}" width="34" height="34" alt="" style="display:inline-block;border:0;vertical-align:middle;"></td>
        <td style="padding-left:14px;vertical-align:middle;">
          <div style="font-size:16px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;">${esc(COMPANY_NAME)}</div>
          <div style="font-size:11px;font-weight:600;color:#c7d2fe;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">${esc(APP_NAME)}</div>
        </td>
      </tr></table>
    </td></tr>`;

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
    ${BRAND_HEADER}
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

type DueRow = { id: number; name: string; email: string; days: number };

/** Summary for Super Admins: exactly who is about to get the reminder. */
export function renderReminderListEmail(rows: DueRow[]): { subject: string; html: string; text: string } {
  const n = rows.length;
  const subject = `Inactivity reminders being sent: ${n} Marketing ${n === 1 ? "person" : "people"}`;
  const tr = rows.map((r) => `<tr><td style="padding:12px 14px;border-bottom:1px solid #eef0f4;font-size:14px;color:#101828;">${esc(r.name)}</td><td style="padding:12px 14px;border-bottom:1px solid #eef0f4;font-size:14px;color:#344054;">${esc(r.email)}</td></tr>`).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;padding:32px 12px;font-family:${FONT};-webkit-font-smoothing:antialiased;"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e6e8f2;">
    ${BRAND_HEADER}
    <tr><td style="padding:28px;">
      <h1 style="margin:0 0 10px;font-size:22px;color:#101828;">${n} reminder ${n === 1 ? "email is" : "emails are"} being sent</h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#344054;">These Marketing people have had no recent enquiry activity. Each gets one "Action Required" email with the Enquiries Page Guide. Nothing is needed from you.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6e8f2;border-radius:12px;"><tr><th align="left" style="padding:10px 14px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;background:#f9fafb;">Name</th><th align="left" style="padding:10px 14px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;background:#f9fafb;">Email</th></tr>${tr}</table>
    </td></tr>
    <tr><td style="background:#f9fafb;border-top:1px solid #eef0f4;padding:16px 28px;font-size:12px;line-height:1.5;color:#667085;">This is an automatically generated message for Super Admins. Please do not reply to this email.</td></tr>
  </table>
</td></tr></table></body></html>`;
  const text = [`${n} reminder email(s) are being sent to Marketing people with no recent enquiry activity:`, "", ...rows.map((r) => `- ${r.name} <${r.email}>`)].join("\n");
  return { subject, html, text };
}

/** A failed send is written to the audit log (so the Reminder emails page and download show it) and retried on the next day's run. */
async function logFailure(action: string, userId: number | null, name: string, error?: string) {
  await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action, entityType: userId ? "User" : null, entityId: userId, entityLabel: name, detail: `Could not send: ${(error ?? "unknown error").slice(0, 200)}` } }).catch(() => undefined);
}

export type ReminderResult = { checked: number; inactive: number; sent: number; skippedRecent: number; failed: number };

async function loadGuide(): Promise<Array<{ filename: string; content: Buffer }> | undefined> {
  try { return [{ filename: GUIDE_FILE, content: await readFile(path.join(process.cwd(), "public", GUIDE_FILE)) }]; }
  catch (e) { console.error("[inactivity-reminder] guide PDF missing, sending without it:", e); return undefined; }
}

/** Active Marketing people with no enquiry for 25+ days who have not yet been reminded for this stretch of inactivity. */
async function findDueReminders(now: Date): Promise<{ result: ReminderResult; due: DueRow[] }> {
  const result: ReminderResult = { checked: 0, inactive: 0, sent: 0, skippedRecent: 0, failed: 0 };
  const people = await prisma.user.findMany({
    where: { role: "MARKETING", active: true, divisions: { some: {} } },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  result.checked = people.length;

  // Two bulk queries instead of two per person: each person's latest enquiry, and every reminder already sent.
  const ids = people.map((p) => p.id);
  const [lastOrders, sent] = await Promise.all([
    prisma.order.groupBy({ by: ["createdById"], where: { createdById: { in: ids } }, _max: { createdAt: true } }),
    prisma.auditLog.groupBy({ by: ["entityId"], where: { action: "INACTIVITY_REMINDER_SENT", entityType: "User", entityId: { in: ids } }, _max: { createdAt: true } }),
  ]);
  const lastOrder = new Map(lastOrders.map((o) => [o.createdById, o._max.createdAt]));
  const lastSent = new Map(sent.map((x) => [x.entityId as number, x._max.createdAt]));

  const due: DueRow[] = [];
  for (const p of people) {
    const since = lastOrder.get(p.id) ?? p.createdAt;
    const days = Math.floor((now.getTime() - since.getTime()) / DAY);
    if (days < REMINDER_AFTER_DAYS) continue;
    result.inactive++;
    // One email per stretch of inactivity: already reminded since their last enquiry (or joining) means no more.
    const prev = lastSent.get(p.id);
    if (prev && prev > since) { result.skippedRecent++; continue; }
    due.push({ id: p.id, name: p.name, email: p.email, days });
  }
  return { result, due };
}

/** Ids of the people who would get the 25-day reminder on the next run (used by the Reminder emails page). */
export async function dueReminderIds(now = new Date()): Promise<Set<number>> {
  return new Set((await findDueReminders(now)).due.map((d) => d.id));
}

/** 10:30 AM IST: tells every Super Admin who will get the reminder at 10:40, plus a sample of the email. Sends nothing when nobody is due. */
export async function emailReminderListToAdmins(now = new Date()): Promise<{ due: number; admins: number }> {
  const { due } = await findDueReminders(now);
  if (!due.length) return { due: 0, admins: 0 };
  const admins = await prisma.user.findMany({ where: { role: "SUPER_ADMIN", active: true }, select: { email: true } });
  const attachments = await loadGuide();
  const list = renderReminderListEmail([...due].sort((a, b) => b.days - a.days));
  const sample = renderInactivityReminderEmail(due[0].name);
  await sendEmailsThrottled(admins.flatMap((a) => [
    async () => { const r = await sendEmail({ to: a.email, ...list }); if (!r.ok) await logFailure("INACTIVITY_LIST_FAILED", null, a.email, r.error); return r; },
    async () => { const r = await sendEmail({ to: a.email, ...sample, subject: `[Sample] ${sample.subject}`, attachments }); if (!r.ok) await logFailure("INACTIVITY_LIST_FAILED", null, a.email, r.error); return r; },
  ]));
  return { due: due.length, admins: admins.length };
}

/** 10:40 AM IST: emails each active Marketing person with no enquiry for 25+ days (once per stretch of inactivity, never repeated). */
export async function runInactivityReminders(now = new Date()): Promise<ReminderResult> {
  const { result, due } = await findDueReminders(now);
  if (!due.length) return result;
  const attachments = await loadGuide();

  await sendEmailsThrottled(due.map((d) => async () => {
    const mail = renderInactivityReminderEmail(d.name);
    const r = await sendEmail({ to: d.email, ...mail, attachments });
    if (!r.ok) { result.failed++; console.error("[inactivity-reminder] not sent to", d.email, r.error); await logFailure("INACTIVITY_REMINDER_FAILED", d.id, d.name, r.error); return r; }
    result.sent++;
    // Recorded only after a real send, so a failed one is retried on the next run.
    await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: "INACTIVITY_REMINDER_SENT", entityType: "User", entityId: d.id, entityLabel: d.name, detail: "Reminder emailed: no recent enquiry activity" } });
    return r;
  }));
  return result;
}

/** Daily times (UTC; India has no daylight saving): 10:15 AM IST = 04:45, 10:30 AM IST = 05:00, 10:40 AM IST = 05:10. */
export const runIncompleteFollowupIfDue = (now = new Date()) =>
  runOncePerDay("INCOMPLETE_FOLLOWUP_RUN", "Daily 10:15 IST follow-up for incomplete enquiries", 4, 45, () => runIncompleteEnquiryFollowups(now), now);
export const runReminderListIfDue = (now = new Date()) =>
  runOncePerDay("INACTIVITY_LIST_RUN", "Daily 10:30 IST reminder list to Super Admins", 5, 0, () => emailReminderListToAdmins(now), now);
export const runInactivityReminderIfDue = (now = new Date()) =>
  runOncePerDay("INACTIVITY_REMINDER_RUN", "Daily 10:40 IST inactivity reminder", 5, 10, () => runInactivityReminders(now), now);

/** All three daily email jobs in time order; each one waits for its own time and runs once a day. Never throws. */
export async function runDailyReminderJobs(now = new Date()): Promise<{ followup: unknown; list: unknown; reminders: unknown }> {
  const followup = await runIncompleteFollowupIfDue(now);
  const list = await runReminderListIfDue(now);
  const reminders = await runInactivityReminderIfDue(now);
  return { followup, list, reminders };
}
