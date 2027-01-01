import { prisma } from "@/lib/db";
import { loadFeedback } from "@/lib/feedback-report";
import { FEEDBACK_KINDS, feedbackPdfFileName, renderFeedbackPdf } from "@/lib/weekly-feedback-pdf";
import { sendEmail } from "@/lib/email";
import { PERIODS, totalsOf, renderWeeklyEmail, renderWeeklyPdf, weeklyFileName, type ReportPeriod, type Tone, type WeeklyData, type WeeklyPerson, type WeeklyRow, type WeeklySection } from "@/lib/weekly-report-render";

/** Always copied on the report, in addition to every active Super admin and Managing director. Override with WEEKLY_REPORT_EXTRA_EMAILS (comma separated). */
const DEFAULT_EXTRA = "vishnuprasad@shivatex.in";
/** Never sent the reports, even with a Super admin or Managing director role. Override with WEEKLY_REPORT_EXCLUDE_EMAILS (comma separated). */
const DEFAULT_EXCLUDED = "superadmin@shivatex.in";
const emailList = (s: string) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

/** Who gets the weekly, monthly, half-yearly and yearly reports, given the active Super admins' and Managing directors' emails. */
export function reportRecipients(leaderEmails: string[]): string[] {
  const extra = emailList(process.env.WEEKLY_REPORT_EXTRA_EMAILS ?? DEFAULT_EXTRA);
  const excluded = new Set(emailList(process.env.WEEKLY_REPORT_EXCLUDE_EMAILS ?? DEFAULT_EXCLUDED));
  return [...new Set([...leaderEmails.map((e) => e.trim().toLowerCase()), ...extra])].filter((e) => !excluded.has(e));
}

const DAY = 864e5;
export const IST_OFFSET = 330 * 60_000; // India has no daylight saving
/** Reports are due at 10:00 AM IST, in minutes after IST midnight. */
export const DUE_IST_MINUTES = 10 * 60;

/** Previous Monday 00:00 IST up to (not including) this Monday 00:00 IST, for a given moment. */
export function weekWindow(now: Date) {
  const shifted = new Date(now.getTime() + IST_OFFSET);
  const sinceMonday = (shifted.getUTCDay() + 6) % 7;
  const thisMonday = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() - sinceMonday) - IST_OFFSET;
  const start = new Date(thisMonday - 7 * DAY);
  const end = new Date(thisMonday);
  return { start, end, endDay: new Date(end.getTime() - DAY) };
}

function describe(o: { status: string; clientResponse: string | null }): { label: string; tone: Tone } {
  if (o.status === "CANCELLED") return { label: "Cancelled", tone: "grey" };
  if (o.status === "CLOSED") return o.clientResponse === "ACCEPTED" ? { label: "Closed - accepted", tone: "good" } : o.clientResponse === "CANT_PROCEED" ? { label: "Closed - can't proceed", tone: "grey" } : { label: "Closed - declined", tone: "grey" };
  if (o.status === "PRICED") return o.clientResponse === "NEGOTIATING" ? { label: "Negotiating", tone: "warn" } : { label: "Waiting for client", tone: "wait" };
  return { label: "Needs pricing", tone: "warn" };
}

type OrderRow = Awaited<ReturnType<typeof loadOrders>>[number];
const loadOrders = (start: Date, end: Date) =>
  prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true, orderNumber: true, enquiryDate: true, customerName: true, companyName: true, productDetails: true, status: true, isSample: true, justEnquiry: true, sampleSentAt: true,
      pricePerUnit: true, priceUnit: true, pricedAt: true, clientResponse: true, clientFeedback: true,
      division: { select: { name: true } }, createdBy: { select: { id: true, name: true, organizationId: true, active: true } },
    },
  });
type Marketer = { id: number; name: string; organizationId: number | null; divisions: { division: { name: string } }[] };

/** One organization's slice of the report: its own people, its own division counts, its own attention list. */
async function buildSection(title: string, orders: OrderRow[], marketers: Marketer[], start: Date, now: Date, noun: string): Promise<WeeklySection> {
  const byUser = new Map<number, WeeklyPerson>();
  const person = (id: number, name: string, divs: string[]) => {
    let p = byUser.get(id);
    if (!p) byUser.set(id, (p = { name, divisions: divs, rows: [], lastEntry: null }));
    return p;
  };
  marketers.forEach((m) => person(m.id, m.name, m.divisions.map((d) => d.division.name).sort()));

  for (const o of orders) {
    const { label, tone } = describe(o);
    const price = o.pricePerUnit ? `Rs ${Number(o.pricePerUnit.toString()).toLocaleString("en-IN", { minimumFractionDigits: 2 })}\nper ${o.priceUnit ?? "unit"}` : "-";
    // The client's feedback in full (long remarks are cut at 400 characters so one enquiry can't fill a page).
    const fb = (o.clientFeedback ?? "").trim();
    const response = o.clientResponse
      ? (o.clientResponse === "ACCEPTED" ? "Accepted" : o.clientResponse === "DECLINED" ? "Declined" : o.clientResponse === "CANT_PROCEED" ? "Accepted, can't proceed" : "Negotiating") + (fb ? `: ${fb.length > 400 ? `${fb.slice(0, 400)}...` : fb}` : "")
      : "No feedback yet";
    const product = (o.productDetails ?? "").trim();
    const row: WeeklyRow = {
      orderNumber: o.orderNumber, enquiryDate: o.enquiryDate, client: o.companyName || o.customerName, division: o.division.name,
      product: product ? (product.length > 300 ? `${product.slice(0, 300)}...` : product) : "-",
      statusLabel: label, tone, price, response,
      priced: o.pricedAt !== null, accepted: o.status === "CLOSED" && o.clientResponse === "ACCEPTED", declined: o.status === "CLOSED" && o.clientResponse === "DECLINED",
      negotiating: o.status === "PRICED" && o.clientResponse === "NEGOTIATING",
      open: o.status === "PLACED" || o.status === "PRICED", sampleSent: o.isSample && o.sampleSentAt !== null, justEnquiry: o.justEnquiry,
    };
    person(o.createdBy.id, o.createdBy.name, []).rows.push(row);
  }

  // People with nothing this week: when did they last log an enquiry?
  for (const [id, p] of byUser) {
    if (p.rows.length) continue;
    const last = await prisma.order.findFirst({ where: { createdById: id, createdAt: { lt: start } }, orderBy: { createdAt: "desc" }, select: { orderNumber: true, createdAt: true } });
    p.lastEntry = last ? { orderNumber: last.orderNumber, at: last.createdAt } : null;
  }

  const people = [...byUser.values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name));
  const counts = new Map<string, number>();
  orders.forEach((o) => counts.set(o.division.name, (counts.get(o.division.name) ?? 0) + 1));
  // Show this organization's divisions even when they had no enquiries.
  people.forEach((p) => p.divisions.forEach((d) => { if (!counts.has(d)) counts.set(d, 0); }));
  const byDivision = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const attention: string[] = [];
  for (const p of people) {
    if (p.rows.length) continue;
    const dShort = p.lastEntry ? p.lastEntry.at.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }) : "";
    const days = p.lastEntry ? Math.floor((now.getTime() - p.lastEntry.at.getTime()) / DAY) : 0;
    attention.push(p.lastEntry ? `${p.name} logged no enquiry this ${noun} (last entry ${dShort}, ${days} days ago).` : `${p.name} has never entered an enquiry.`);
  }
  for (const o of orders) if (o.status === "PLACED") attention.push(`${o.orderNumber} (${o.companyName || o.customerName}) is still waiting for a price.`);
  for (const o of orders) if (o.status === "PRICED" && o.clientResponse === "NEGOTIATING") attention.push(`${o.orderNumber} is under negotiation.`);
  const shown = attention.slice(0, 6);
  if (attention.length > shown.length) shown.push(`...and ${attention.length - shown.length} more.`);

  return { title, people, byDivision, attention: shown };
}

export type ReportWindow = { period: ReportPeriod; start: Date; end: Date };

/** Builds the report as one separate section per organization ("Shivatex Yarn enquiries", "Abirami Ecoplast enquiries", ...). */
export async function gatherWeeklyData(now = new Date(), window?: ReportWindow): Promise<WeeklyData> {
  const period = window?.period ?? "WEEKLY";
  const noun = PERIODS[period].noun;
  const { start, end } = window ?? weekWindow(now);
  const endDay = new Date(end.getTime() - DAY);
  const [orders, marketers, organizations] = await Promise.all([
    // Only active people appear in the report: enquiries logged by a deactivated person are left out.
    loadOrders(start, end).then((rows) => rows.filter((o) => o.createdBy.active)),
    prisma.user.findMany({
      where: { role: "MARKETING", active: true, divisions: { some: {} } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, organizationId: true, divisions: { select: { division: { select: { name: true } } } } },
    }),
    prisma.organization.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const sections: WeeklySection[] = [];
  for (const org of organizations) {
    const o = orders.filter((x) => x.createdBy.organizationId === org.id);
    const m = marketers.filter((x) => x.organizationId === org.id);
    if (o.length || m.length) sections.push(await buildSection(`${org.name} enquiries`, o, m, start, now, noun));
  }
  const knownIds = new Set(organizations.map((o) => o.id));
  const loose = orders.filter((x) => !x.createdBy.organizationId || !knownIds.has(x.createdBy.organizationId));
  const looseMarketers = marketers.filter((x) => !x.organizationId || !knownIds.has(x.organizationId));
  if (loose.length || looseMarketers.length) {
    sections.push(await buildSection(sections.length ? "Other enquiries" : "All enquiries", loose, looseMarketers, start, now, noun));
  }
  if (!sections.length) sections.push(await buildSection("All enquiries", [], [], start, now, noun));

  // Client feedback recorded during the report period, with the remarks and who recorded each one.
  const feedback = await loadFeedback(start, new Date(end.getTime() - 1));

  return { period, start, endDay, generatedAt: now, sections, feedback };
}

export type WeeklyResult = { status: "sent" | "skipped" | "failed"; reason?: string; recipients?: number; enquiries?: number };

/** Builds the report's PDFs and emails them (this week's, unless a window is given). Does not check the clock or the "already sent" record. */
export async function sendWeeklyReport(now = new Date(), window?: ReportWindow): Promise<WeeklyResult> {
  const leaders = await prisma.user.findMany({ where: { role: { in: ["SUPER_ADMIN", "MANAGING_DIRECTOR"] }, active: true }, select: { email: true } });
  const to = reportRecipients(leaders.map((l) => l.email));
  if (!to.length) return { status: "skipped", reason: "no recipients" };
  const data = await gatherWeeklyData(now, window);
  const fileName = weeklyFileName(data);
  const pdf = await renderWeeklyPdf(data);
  const feedback = data.feedback ?? [];
  const detailPdfs = await Promise.all(FEEDBACK_KINDS.map(async (k) => ({ filename: feedbackPdfFileName(k, data), content: await renderFeedbackPdf(k, feedback.filter((f) => f.response === k), data) })));
  const mail = renderWeeklyEmail(data, fileName);
  const r = await sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text, attachments: [{ filename: fileName, content: pdf }, ...detailPdfs] });
  if (!r.ok) return { status: "failed", reason: r.error, recipients: to.length };
  const enquiries = totalsOf(data).logged;
  await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: `${window?.period ?? "WEEKLY"}_REPORT_SENT`, detail: `${fileName} to ${to.length} recipient(s), ${enquiries} enquiries` } }).catch(() => {});
  return { status: "sent", recipients: to.length, enquiries };
}

const handled = new Set<string>();

/** A send takes a minute or two at most, so an older claim belongs to a run that was cut off. It must not block the report forever. */
const STALE_CLAIM_MS = 15 * 60_000;

/**
 * Runs `send` once for the report due at `due`. A claim row in the audit log ("<PREFIX>_REPORT_CLAIM") keeps two
 * requests or servers from both sending; a failed send releases the claim so the next request retries. Never throws.
 */
export async function runReportOnce(prefix: ReportPeriod, due: Date, note: string, send: () => Promise<WeeklyResult>): Promise<WeeklyResult> {
  const SENT = `${prefix}_REPORT_SENT`, CLAIM = `${prefix}_REPORT_CLAIM`;
  const key = `${prefix}:${due.toISOString()}`;
  try {
    if (handled.has(key)) return { status: "skipped", reason: "already handled" };
    if (await prisma.auditLog.findFirst({ where: { action: SENT, createdAt: { gte: due } }, select: { id: true } })) {
      handled.add(key);
      return { status: "skipped", reason: "already sent" };
    }
    await prisma.auditLog.deleteMany({ where: { action: CLAIM, createdAt: { gte: due, lt: new Date(Date.now() - STALE_CLAIM_MS) } } });
    if (await prisma.auditLog.findFirst({ where: { action: CLAIM, createdAt: { gte: due } }, select: { id: true } })) return { status: "skipped", reason: "another run in progress" };

    const claim = await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action: CLAIM, detail: note }, select: { id: true } });
    const first = await prisma.auditLog.findFirst({ where: { action: CLAIM, createdAt: { gte: due } }, orderBy: { id: "asc" }, select: { id: true } });
    if (first && first.id !== claim.id) return { status: "skipped", reason: "another run claimed it" };

    const result = await send();
    if (result.status === "sent") handled.add(key);
    else {
      console.error(`[${prefix.toLowerCase()}-report] not sent, will retry:`, result.reason);
      await prisma.auditLog.delete({ where: { id: claim.id } }).catch(() => {});
    }
    return result;
  } catch (err) {
    console.error(`[${prefix.toLowerCase()}-report] failed:`, err);
    return { status: "failed", reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Runs the weekly report once per week, due Monday 10:00 AM IST. If Monday's run is missed, the next trigger that week
 * (Vercel Cron runs daily, or a signed-in request) sends it. Never throws.
 */
export async function runWeeklyReportIfDue(now = new Date()): Promise<WeeklyResult> {
  // weekWindow ends at this week's Monday 00:00 IST; the report is due 10 hours later.
  const due = new Date(weekWindow(now).end.getTime() + DUE_IST_MINUTES * 60_000);
  if (now < due) return { status: "skipped", reason: "before Monday 10:00 IST" };
  return runReportOnce("WEEKLY", due, "Monday 10:00 IST weekly report", () => sendWeeklyReport(now));
}
