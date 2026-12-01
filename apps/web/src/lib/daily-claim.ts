import { prisma } from "@/lib/db";

const handled = new Map<string, string>();

/**
 * Once-a-day claim shared by the scheduled email jobs. Every trigger (Vercel Cron, the server timer, a signed-in request) calls it,
 * and only one of them runs the job per day, after the due time (given in UTC; India has no daylight saving).
 * Returns the job's result when this call ran it, null when it was not due or already done. Never throws.
 */
export async function runOncePerDay<T>(action: string, detail: string, utcHour: number, utcMinute: number, run: () => Promise<T>, now = new Date()): Promise<T | null> {
  try {
    const dayKey = now.toISOString().slice(0, 10);
    if (handled.get(action) === dayKey) return null;
    const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), utcHour, utcMinute, 0));
    if (now < due) return null;

    const where = { action, createdAt: { gte: due } };
    if (await prisma.auditLog.findFirst({ where, select: { id: true } })) { handled.set(action, dayKey); return null; }
    const claim = await prisma.auditLog.create({ data: { userName: "System", category: "TEAM", action, detail }, select: { id: true } });
    handled.set(action, dayKey);
    const first = await prisma.auditLog.findFirst({ where, orderBy: { id: "asc" }, select: { id: true } });
    if (first && first.id !== claim.id) return null;
    return await run();
  } catch (err) {
    console.error(`[${action}] daily check failed:`, err);
    return null;
  }
}
