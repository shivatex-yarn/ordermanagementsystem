import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { withRole } from "@/lib/with-auth";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  INACTIVITY_REMINDER_SENT: "Action required: no enquiry reminder",
  INCOMPLETE_ENQUIRY_FOLLOWUP_SENT: "Incomplete enquiries follow-up",
};

/** Super admin: Excel of every reminder email sent, one row per email. */
export async function GET() {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;

  const logs = await prisma.auditLog.findMany({ where: { action: { in: Object.keys(TYPE) }, entityId: { not: null } }, orderBy: { createdAt: "desc" } });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.entityId as number))] } }, select: { id: true, name: true, email: true, employeeCode: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  const fmt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Reminder emails");
  ws.columns = [
    { header: "Sent (IST)", key: "when", width: 24 }, { header: "Employee code", key: "code", width: 14 },
    { header: "Person", key: "name", width: 26 }, { header: "Email", key: "email", width: 32 },
    { header: "Reminder", key: "type", width: 38 }, { header: "Detail", key: "detail", width: 60 },
  ];
  for (const l of logs) {
    const u = byId.get(l.entityId as number);
    ws.addRow({ when: fmt(l.createdAt), code: u?.employeeCode ?? "", name: u?.name ?? l.entityLabel ?? "", email: u?.email ?? "", type: TYPE[l.action], detail: l.detail ?? "" });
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
