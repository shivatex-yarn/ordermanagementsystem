import ExcelJS from "exceljs";
import { listActiveUsers } from "@/lib/active-users";
import { logAudit } from "@/lib/activity";
import { roleLabel } from "@/lib/roles";
import { withRole } from "@/lib/with-auth";

export const dynamic = "force-dynamic";

/** Super admin: Excel of the Active users list only (Closed people left out). `q` matches the on-screen search. */
export async function GET(req: Request) {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;
  const users = await listActiveUsers(new URL(req.url).searchParams.get("q"));
  const fmt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const pretty = (a: string) => a.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Active users");
  ws.columns = [
    { header: "Name", key: "name", width: 26 }, { header: "Employee code", key: "code", width: 14 },
    { header: "Role", key: "role", width: 16 }, { header: "Email", key: "email", width: 30 },
    { header: "Divisions", key: "divs", width: 30 }, { header: "Status", key: "status", width: 10 },
    { header: "Last sign-in (IST)", key: "login", width: 22 }, { header: "Device", key: "device", width: 20 },
    { header: "IP address", key: "ip", width: 18 }, { header: "Latest action", key: "action", width: 30 },
    { header: "Latest action on", key: "on", width: 26 }, { header: "Latest action at (IST)", key: "actionAt", width: 22 },
  ];
  for (const u of users) {
    ws.addRow({
      name: u.name, code: u.employeeCode ?? "", role: roleLabel(u.role), email: u.email,
      divs: u.divisions.length ? u.divisions.join(", ") : u.role === "MARKETING" || u.role === "SALES" || u.role === "HEAD" ? "No division yet" : "All divisions",
      status: "Active",
      login: u.lastLogin ? fmt(u.lastLogin.at) : "Never signed in", device: u.lastLogin?.device ?? "", ip: u.lastLogin?.ip ?? "",
      action: u.lastAction ? pretty(u.lastAction.action) : "", on: u.lastAction?.on ?? "", actionAt: u.lastAction ? fmt(u.lastAction.at) : "",
    });
  }
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  await logAudit({ actor: auth.payload, action: "ACTIVE_USERS_EXPORTED", category: "TEAM", detail: `Downloaded ${users.length} active users`, req });
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="active-users-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
