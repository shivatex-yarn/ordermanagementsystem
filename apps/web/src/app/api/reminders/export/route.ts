import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { withRole } from "@/lib/with-auth";
import { reminderUserScope } from "@/lib/reminder-filter";
import { dueReminderIds } from "@/lib/inactivity-reminder";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  INACTIVITY_REMINDER_SENT: "Action required: no enquiry reminder",
  INCOMPLETE_ENQUIRY_FOLLOWUP_SENT: "Incomplete enquiries follow-up",
  INACTIVITY_REMINDER_FAILED: "Action required: no enquiry reminder",
  INCOMPLETE_ENQUIRY_FOLLOWUP_FAILED: "Incomplete enquiries follow-up",
};

/** Super admin: Excel of every reminder email sent, one row per email. */
export async function GET(req: Request) {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;

  const scope = reminderUserScope(new URL(req.url).searchParams);
  const allowed = Object.keys(scope).length ? (await prisma.user.findMany({ where: scope, select: { id: true } })).map((u) => u.id) : null;
  const logs = await prisma.auditLog.findMany({ where: { action: { in: Object.keys(TYPE) }, entityId: allowed ? { in: allowed } : { not: null } }, orderBy: { createdAt: "desc" } });
  const users = await prisma.user.findMany({
    // Everyone the reminders apply to, plus anyone with a send on record, so the file is useful before the first send too.
    where: { AND: [scope, { OR: [{ id: { in: [...new Set(logs.map((l) => l.entityId as number))] } }, { role: "MARKETING", active: true, divisions: { some: {} } }] }] },
    select: { id: true, name: true, email: true, employeeCode: true, organization: { select: { name: true } }, divisions: { select: { division: { select: { name: true } } } } },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const due = await dueReminderIds();
  // Each person's most recent sign-in, so the log shows whether they are actually using the system.
  const sessions = await prisma.userLoginSession.findMany({ where: { userId: { in: users.map((u) => u.id) } }, orderBy: { loggedInAt: "desc" }, select: { userId: true, loggedInAt: true, ipAddress: true, userAgent: true } });
  const lastLogin = new Map<number, (typeof sessions)[number]>();
  for (const x of sessions) if (!lastLogin.has(x.userId)) lastLogin.set(x.userId, x);
  const fmt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });

  const sp = new URL(req.url).searchParams;
  const [div, org] = await Promise.all([
    Number(sp.get("divisionId")) ? prisma.division.findUnique({ where: { id: Number(sp.get("divisionId")) }, select: { name: true } }) : null,
    Number(sp.get("organizationId")) ? prisma.organization.findUnique({ where: { id: Number(sp.get("organizationId")) }, select: { name: true } }) : null,
  ]);

  const INDIGO = "FF4F46E5", INK = "FF101828", MUTED = "FF667085", ZEBRA = "FFF9FAFB", LINE = "FFE6E8F2", TINT = "FFEEF0FF";
  const border = { top: { style: "thin", color: { argb: LINE } }, bottom: { style: "thin", color: { argb: LINE } }, left: { style: "thin", color: { argb: LINE } }, right: { style: "thin", color: { argb: LINE } } } as const;
  const font = { name: "Calibri", size: 11, color: { argb: INK } };
  const styleHeader = (row: ExcelJS.Row) => {
    row.height = 26;
    row.eachCell((c) => {
      c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INDIGO } };
      c.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      c.border = border;
    });
  };
  const styleBody = (row: ExcelJS.Row, i: number, centre: number[] = []) => {
    row.height = 22;
    row.eachCell({ includeEmpty: true }, (c, n) => {
      c.font = font;
      c.border = border;
      c.alignment = { vertical: "middle", horizontal: centre.includes(n) ? "center" : "left", indent: centre.includes(n) ? 0 : 1 };
      if (i % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } };
    });
  };
  const banner = (ws: ExcelJS.Worksheet, title: string, cols: number) => {
    ws.mergeCells(1, 1, 1, cols);
    const t = ws.getCell(1, 1);
    t.value = title;
    t.font = { name: "Calibri", size: 16, bold: true, color: { argb: INK } };
    t.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(1).height = 32;
    ws.mergeCells(2, 1, 2, cols);
    const f = ws.getCell(2, 1);
    f.value = `Division: ${div?.name ?? "All divisions"}   ·   Organization: ${org?.name ?? "All organizations"}   ·   Generated ${fmt(new Date())} IST`;
    f.font = { name: "Calibri", size: 10, color: { argb: MUTED } };
    f.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(2).height = 20;
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = "Enquiry Management System";

  // Sheet 1: one row per person, numbers only.
  const sum = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  banner(sum, "Reminder emails: summary", 8);
  sum.getRow(4).values = ["Person", "Organization", "Division(s)", "Next reminder", "No-enquiry reminders", "Incomplete-enquiry follow-ups", "Total sent", "Failed"];
  styleHeader(sum.getRow(4));
  const people = users.map((u) => {
    const mine = logs.filter((l) => l.entityId === u.id);
    const a = mine.filter((l) => l.action === "INACTIVITY_REMINDER_SENT").length;
    const f = mine.filter((l) => l.action === "INCOMPLETE_ENQUIRY_FOLLOWUP_SENT").length;
    const x = mine.filter((l) => l.action.endsWith("_FAILED")).length;
    return { u, a, f, x };
  }).sort((x, y) => y.a + y.f - (x.a + x.f) || x.u.name.localeCompare(y.u.name));
  people.forEach(({ u, a, f, x }, i) => {
    const r = sum.addRow([u.name, u.organization?.name ?? "", u.divisions.map((d) => d.division.name).join(", "), due.has(u.id) ? "Reminder due" : "Not due", a, f, a + f, x]);
    styleBody(r, i, [4, 5, 6, 7, 8]);
    r.getCell(7).font = { ...font, bold: true };
  });
  const tot = sum.addRow(["Total", "", "", "", people.reduce((n, p) => n + p.a, 0), people.reduce((n, p) => n + p.f, 0), people.reduce((n, p) => n + p.a + p.f, 0), people.reduce((n, p) => n + p.x, 0)]);
  tot.height = 24;
  tot.eachCell({ includeEmpty: true }, (c, n) => {
    c.font = { ...font, bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TINT } };
    c.border = border;
    c.alignment = { vertical: "middle", horizontal: n >= 4 ? "center" : "left", indent: n >= 4 ? 0 : 1 };
  });
  [28, 24, 28, 16, 22, 30, 12, 12].forEach((w, i) => (sum.getColumn(i + 1).width = w));
  sum.views = [{ showGridLines: false, state: "frozen", ySplit: 4 }];

  // Sheet 2: one row per email sent.
  const ws = wb.addWorksheet("Log", { views: [{ showGridLines: false }] });
  banner(ws, "Reminder emails: log", 12);
  ws.getRow(4).values = ["When (IST)", "Status", "Employee code", "Person", "Email", "Organization", "Division(s)", "Reminder", "Detail", "Last sign-in (IST)", "Last sign-in IP", "Last sign-in device"];
  styleHeader(ws.getRow(4));
  [24, 12, 14, 26, 32, 24, 28, 38, 46, 24, 18, 50].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  logs.forEach((l, i) => {
    const u = byId.get(l.entityId as number);
    const ll = lastLogin.get(l.entityId as number);
    const r = ws.addRow([
      fmt(l.createdAt), l.action.endsWith("_FAILED") ? "Failed" : "Sent", u?.employeeCode ?? "", u?.name ?? l.entityLabel ?? "", u?.email ?? "", u?.organization?.name ?? "", u?.divisions.map((d) => d.division.name).join(", ") ?? "",
      TYPE[l.action], l.action === "INACTIVITY_REMINDER_SENT" ? "Reminder emailed: no recent enquiry activity" : l.detail ?? "",
      ll ? fmt(ll.loggedInAt) : "Never signed in", ll?.ipAddress ?? "", ll?.userAgent ?? "",
    ]);
    styleBody(r, i);
  });
  ws.views = [{ showGridLines: false, state: "frozen", ySplit: 4 }];
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 12 } };
  wb.views = [{ x: 0, y: 0, width: 10000, height: 20000, firstSheet: 0, activeTab: 0, visibility: "visible" }];

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="reminder-emails-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
