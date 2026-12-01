import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withRole } from "@/lib/with-auth";
import { reminderUserScope } from "@/lib/reminder-filter";
import { dueReminderIds } from "@/lib/inactivity-reminder";
import { loadPendingFollowups } from "@/lib/incomplete-followup";

export const dynamic = "force-dynamic";

const REMINDER_ACTIONS = ["INACTIVITY_REMINDER_SENT", "INCOMPLETE_ENQUIRY_FOLLOWUP_SENT"] as const;
const FAILED_ACTIONS = ["INACTIVITY_REMINDER_FAILED", "INCOMPLETE_ENQUIRY_FOLLOWUP_FAILED"] as const;

/** Super admin: how many reminder emails each person has received (numbers only). */
export async function GET(req: Request) {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;

  const scope = reminderUserScope(new URL(req.url).searchParams);
  const scoped = Object.keys(scope).length > 0;
  const allowed = scoped ? (await prisma.user.findMany({ where: scope, select: { id: true } })).map((u) => u.id) : null;
  const entity = allowed ? { in: allowed } : { not: null as null };

  const groups = await prisma.auditLog.groupBy({
    by: ["entityId", "action"],
    where: { action: { in: [...REMINDER_ACTIONS, ...FAILED_ACTIONS] }, entityId: entity },
    _count: { _all: true },
  });
  // The list is everyone the reminders apply to (active Marketing people in a division) plus anyone who has a send on record,
  // so it is never empty just because nothing has been sent yet.
  const [due, pending] = await Promise.all([dueReminderIds(), loadPendingFollowups()]);
  const ids = [...new Set(groups.map((g) => g.entityId as number))];
  const users = await prisma.user.findMany({ where: { AND: [scope, { OR: [{ id: { in: ids } }, { role: "MARKETING", active: true, divisions: { some: {} } }] }] }, select: { id: true, name: true, email: true, active: true, organization: { select: { name: true } }, divisions: { select: { division: { select: { name: true } } } } } });
  const [divisions, organizations] = await Promise.all([
    prisma.division.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.organization.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const rows = users.map((u) => {
    const count = (a: string) => groups.find((g) => g.entityId === u.id && g.action === a)?._count._all ?? 0;
    const inactivity = count("INACTIVITY_REMINDER_SENT");
    const followup = count("INCOMPLETE_ENQUIRY_FOLLOWUP_SENT");
    const failed = count("INACTIVITY_REMINDER_FAILED") + count("INCOMPLETE_ENQUIRY_FOLLOWUP_FAILED");
    return { dueReminder: due.has(u.id), pendingFollowups: pending.get(u.id)?.rows.length ?? 0, failed, id: u.id, name: u.name, email: u.email, active: u.active, organization: u.organization?.name ?? null, divisions: u.divisions.map((d) => d.division.name).sort(), inactivity, followup, total: inactivity + followup };
  }).sort((a, b) => Number(b.dueReminder) - Number(a.dueReminder) || b.total - a.total || a.name.localeCompare(b.name));

  // Emails sent per day over the last 30 days (India dates), one count per email type.
  const IST = 330 * 60_000;
  const dayOf = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
  const since = new Date(Date.now() - 29 * 864e5);
  const recent = await prisma.auditLog.findMany({ where: { action: { in: [...REMINDER_ACTIONS] }, entityId: entity, createdAt: { gte: new Date(dayOf(since) + "T00:00:00+05:30") } }, select: { action: true, createdAt: true } });
  const daily = Array.from({ length: 30 }, (_, i) => {
    const key = dayOf(new Date(since.getTime() + i * 864e5));
    const inDay = recent.filter((r) => dayOf(r.createdAt) === key);
    return {
      label: new Date(key + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }),
      inactivity: inDay.filter((r) => r.action === "INACTIVITY_REMINDER_SENT").length,
      followup: inDay.filter((r) => r.action === "INCOMPLETE_ENQUIRY_FOLLOWUP_SENT").length,
    };
  });

  return NextResponse.json({
    daily, divisions, organizations,
    people: rows,
    totals: { due: rows.filter((r) => r.dueReminder).length, pendingFollowups: rows.reduce((n, r) => n + r.pendingFollowups, 0), failed: rows.reduce((s, r) => s + r.failed, 0), people: rows.filter((r) => r.total > 0).length, inactivity: rows.reduce((s, r) => s + r.inactivity, 0), followup: rows.reduce((s, r) => s + r.followup, 0) },
  });
}
