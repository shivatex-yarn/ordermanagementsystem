import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withRole } from "@/lib/with-auth";

export const dynamic = "force-dynamic";

const REMINDER_ACTIONS = ["INACTIVITY_REMINDER_SENT", "INCOMPLETE_ENQUIRY_FOLLOWUP_SENT"] as const;

/** Super admin: how many reminder emails each person has received (numbers only). */
export async function GET() {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;

  const groups = await prisma.auditLog.groupBy({
    by: ["entityId", "action"],
    where: { action: { in: [...REMINDER_ACTIONS] }, entityId: { not: null } },
    _count: { _all: true },
  });
  const ids = [...new Set(groups.map((g) => g.entityId as number))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, active: true } });

  const rows = users.map((u) => {
    const count = (a: string) => groups.find((g) => g.entityId === u.id && g.action === a)?._count._all ?? 0;
    const inactivity = count("INACTIVITY_REMINDER_SENT");
    const followup = count("INCOMPLETE_ENQUIRY_FOLLOWUP_SENT");
    return { id: u.id, name: u.name, email: u.email, active: u.active, inactivity, followup, total: inactivity + followup };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return NextResponse.json({
    people: rows,
    totals: { people: rows.length, inactivity: rows.reduce((s, r) => s + r.inactivity, 0), followup: rows.reduce((s, r) => s + r.followup, 0) },
  });
}
