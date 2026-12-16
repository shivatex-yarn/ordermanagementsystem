import { prisma } from "@/lib/db";
import { describeDevice } from "@/lib/activity";
import { roleLabel } from "@/lib/roles";

/**
 * Only Active accounts (Closed / deactivated people are left out), with their divisions,
 * last sign-in and latest recorded action. Most recently active first; people who never signed in last.
 * `q` filters by name, email, employee code, role or division (same as the search box on screen).
 */
export async function listActiveUsers(q?: string | null) {
  const users = await prisma.user.findMany({
    where: { active: true },
    select: {
      id: true, name: true, email: true, employeeCode: true, role: true,
      divisions: { select: { division: { select: { name: true } } } },
    },
  });
  const ids = users.map((u) => u.id);
  const [logins, actions] = await Promise.all([
    prisma.userLoginSession.findMany({
      where: { userId: { in: ids } }, distinct: ["userId"], orderBy: [{ userId: "asc" }, { loggedInAt: "desc" }],
      select: { userId: true, loggedInAt: true, ipAddress: true, userAgent: true },
    }),
    prisma.auditLog.findMany({
      where: { userId: { in: ids } }, distinct: ["userId"], orderBy: [{ userId: "asc" }, { createdAt: "desc" }],
      select: { userId: true, action: true, entityLabel: true, createdAt: true },
    }),
  ]);
  const loginOf = new Map(logins.map((l) => [l.userId, l]));
  const actionOf = new Map(actions.map((a) => [a.userId as number, a]));

  const term = q?.trim().toLowerCase() ?? "";
  const list = users
    .map((u) => {
      const login = loginOf.get(u.id);
      const action = actionOf.get(u.id);
      const lastActive = [login?.loggedInAt, action?.createdAt].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
      return {
        id: u.id, name: u.name, email: u.email, employeeCode: u.employeeCode, role: u.role,
        divisions: u.divisions.map((d) => d.division.name).sort(),
        lastLogin: login ? { at: login.loggedInAt, ip: login.ipAddress, device: describeDevice(login.userAgent) } : null,
        lastAction: action ? { at: action.createdAt, action: action.action, on: action.entityLabel } : null,
        lastActive,
      };
    })
    .filter((u) => !term || [u.name, u.email, u.employeeCode ?? "", roleLabel(u.role), ...u.divisions].some((v) => v.toLowerCase().includes(term)));
  list.sort((a, b) => (b.lastActive?.getTime() ?? 0) - (a.lastActive?.getTime() ?? 0) || a.name.localeCompare(b.name));
  return list;
}
