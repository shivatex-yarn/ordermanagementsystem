import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { accessibleDivisionIds, withRole } from "@/lib/with-auth";

const DAY = 864e5;

/**
 * My team, for a Division head: everyone mapped to at least one of the head's divisions, view-only.
 * Per person: their role, which of the head's divisions they work in, what they logged and priced
 * in the period, what is waiting on them now, and when they were last active.
 * Counts only cover enquiries in the head's divisions.
 */
export async function GET(req: Request) {
  const auth = await withRole(["HEAD"]);
  if (auth.response) return auth.response;
  const mine = (await accessibleDivisionIds(auth.payload)) ?? [];
  const sp = new URL(req.url).searchParams;
  const days = [7, 15, 30, 90, 365].includes(Number(sp.get("days"))) ? Number(sp.get("days")) : 30;
  const since = new Date(Date.now() - days * DAY);
  if (mine.length === 0) return NextResponse.json({ days, people: [] });

  const users = await prisma.user.findMany({
    where: { id: { not: Number(auth.payload.sub) }, role: { in: ["MARKETING", "SALES"] }, divisions: { some: { divisionId: { in: mine } } } },
    select: {
      id: true, name: true, email: true, phone: true, employeeCode: true, role: true, active: true,
      divisions: { where: { divisionId: { in: mine } }, select: { division: { select: { id: true, name: true } } } },
      loginSessions: { orderBy: { loggedInAt: "desc" }, take: 1, select: { loggedInAt: true } },
    },
    orderBy: { name: "asc" },
  });
  const ids = users.map((u) => u.id);
  const inMine = { divisionId: { in: mine } };
  const [logged, priced, ownedOpen, lastEvents] = await Promise.all([
    prisma.order.groupBy({ by: ["createdById"], where: { ...inMine, createdById: { in: ids }, enquiryDate: { gte: since }, status: { not: "CANCELLED" } }, _count: { _all: true } }),
    prisma.order.groupBy({ by: ["pricedById"], where: { ...inMine, pricedById: { in: ids }, pricedAt: { gte: since } }, _count: { _all: true } }),
    // Open enquiries each person owns (logged by them or assigned to them).
    prisma.order.findMany({
      where: { ...inMine, status: { in: ["PLACED", "PRICED"] }, OR: [{ createdById: { in: ids } }, { assignedToId: { in: ids } }] },
      select: { status: true, createdById: true, assignedToId: true, enquiryDate: true },
    }),
    prisma.enquiryTimelineEvent.groupBy({ by: ["actorId"], where: { actorId: { in: ids } }, _max: { createdAt: true } }),
  ]);
  const loggedBy = new Map(logged.map((r) => [r.createdById, r._count._all]));
  const pricedBy = new Map(priced.map((r) => [r.pricedById, r._count._all]));
  const lastWork = new Map(lastEvents.map((r) => [r.actorId, r._max.createdAt]));
  const now = Date.now();

  const people = users.map((u) => {
    const owned = ownedOpen.filter((o) => (o.assignedToId ?? o.createdById) === u.id);
    const placed = owned.filter((o) => o.status === "PLACED");
    const oldest = placed.reduce<Date | null>((a, o) => (!a || o.enquiryDate < a ? o.enquiryDate : a), null);
    const login = u.loginSessions[0]?.loggedInAt ?? null;
    const work = lastWork.get(u.id) ?? null;
    const lastActive = [login, work].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
    return {
      id: u.id, name: u.name, email: u.email, phone: u.phone, employeeCode: u.employeeCode, role: u.role, active: u.active,
      divisions: u.divisions.map((d) => d.division),
      logged: loggedBy.get(u.id) ?? 0,
      priced: pricedBy.get(u.id) ?? 0,
      waitingPricing: placed.length,
      oldestWaitingDays: oldest ? Math.floor((now - oldest.getTime()) / DAY) : null,
      waitingClient: owned.filter((o) => o.status === "PRICED").length,
      lastActive: lastActive?.toISOString() ?? null,
    };
  });
  return NextResponse.json({ days, people });
}
