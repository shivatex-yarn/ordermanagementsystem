import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { withRole } from "@/lib/with-auth";
import { reminderUserScope } from "@/lib/reminder-filter";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  INACTIVITY_REMINDER_SENT: "Action required: no enquiry reminder",
  INCOMPLETE_ENQUIRY_FOLLOWUP_SENT: "Incomplete enquiries follow-up",
};

/** Super admin: Excel of every reminder email sent, one row per email. */
export async function GET(req: Request) {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;

  const scope = reminderUserScope(new URL(req.url).searchParams);
  const allowed = Object.keys(scope).length ? (await prisma.user.findMany({ where: scope, select: { id: true } })).map((u) => u.id) : null;
  const logs = await prisma.auditLog.findMany({ where: { action: { in: Object.keys(TYPE) }, entityId: allowed ? { in: allowed } : { not: null } }, orderBy: { createdAt: "desc" } });
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(logs.map((l) => l.entityId as number))] } },
    select: { id: true, name: true, email: true, employeeCode: true, organization: { select: { name: true } }, divisions: { select: { division: { select: { name: true } } } } },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  // Each person's most recent sign-in, so the log shows whether they are actually using the system.
  const sessions = await prisma.userLoginSession.findMany({ where: { userId: { in: users.map((u) => u.id) } }, orderBy: { loggedInAt: "desc" }, select: { userId: true, loggedInAt: true, ipAddress: true, userAgent: true } });
  const lastLogin = new Map<number, (typeof sessions)[number]>();
  for (const x of sessions) if (!lastLogin.has(x.userId)) lastLogin.set(x.userId, x);
  const fmt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Reminder emails");
  ws.columns = [
    { header: "Sent (IST)", key: "when", width: 24 }, { header: "Employee code", key: "code", width: 14 },
    { header: "Person", key: "name", width: 26 }, { header: "Email", key: "email", width: 32 },
    { header: "Organization", key: "org", width: 24 }, { header: "Division(s)", key: "div", width: 28 },
    { header: "Reminder", key: "type", width: 38 }, { header: "Detail", key: "detail", width: 60 },
    { header: "Last sign-in (IST)", key: "login", width: 24 }, { header: "Last sign-in IP", key: "ip", width: 18 }, { header: "Last sign-in device", key: "device", width: 50 },
  ];
  for (const l of logs) {
    const u = byId.get(l.entityId as number);
    const ll = lastLogin.get(l.entityId as number);
    ws.addRow({ when: fmt(l.createdAt), code: u?.employeeCode ?? "", name: u?.name ?? l.entityLabel ?? "", email: u?.email ?? "", org: u?.organization?.name ?? "", div: u?.divisions.map((d) => d.division.name).join(", ") ?? "", type: TYPE[l.action], detail: l.action === "INACTIVITY_REMINDER_SENT" ? "Reminder emailed: no recent enquiry activity" : l.detail ?? "",
      login: ll ? fmt(ll.loggedInAt) : "Never signed in", ip: ll?.ipAddress ?? "", device: ll?.userAgent ?? "" });
  }
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="reminder-emails-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
