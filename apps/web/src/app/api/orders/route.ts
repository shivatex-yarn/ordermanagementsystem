import { NextResponse, after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { headsInDivision, logAudit, notify, salesInDivision, superAdminIds } from "@/lib/activity";
import { sendEnquiryCreatedEmails } from "@/lib/email-enquiry";
import { withAuth, accessibleDivisionIds } from "@/lib/with-auth";
import { createOrderSchema } from "@/lib/validation";
import { canCreateEnquiry, seesClientFeedback } from "@/lib/roles";
import { createOrderRow, orderListSelect } from "@/lib/orders";
import { buildOrderWhere } from "@/lib/order-filters";
import { appendTimeline } from "@/lib/timeline";
import { parseCantProceed } from "@/lib/cant-proceed";

const DEFAULT_PAGE_SIZE = 10;

/** List enquiries the person can see. Filters: status, divisionId, from, to (enquiry date), q (search), mine=1. Paged by 10 (or 5 with pageSize=5). */
export async function GET(req: Request) {
  const auth = await withAuth();
  if (auth.response) return auth.response;
  const sp = new URL(req.url).searchParams;
  const { base, where } = await buildOrderWhere(sp, auth.payload);

  const PAGE_SIZE = [5, 10].includes(Number(sp.get("pageSize"))) ? Number(sp.get("pageSize")) : DEFAULT_PAGE_SIZE;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  // MD and Division head also see the latest client feedback on each row; it is loaded in the same query, not one after another.
  const withFeedback = seesClientFeedback(auth.payload.role);
  const [found, total, counts, enquiryOnly, cantProceed] = await Promise.all([
    prisma.order.findMany({
      where, orderBy: [{ enquiryDate: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: {
        ...orderListSelect,
        ...(withFeedback ? {
          clientFeedback: true, clientFeedbackAt: true,
          timelineEvents: {
            where: { type: { in: ["CLIENT_FEEDBACK", "ENQUIRY_CLOSED"] } }, orderBy: { createdAt: "desc" }, take: 1,
            select: { detail: true, createdAt: true, actor: { select: { name: true } } },
          },
        } : {}),
      },
    }),
    prisma.order.count({ where }),
    prisma.order.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
    prisma.order.count({ where: { ...base, justEnquiry: true } }),
    prisma.order.count({ where: { ...base, clientResponse: "CANT_PROCEED" } }),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));

  type Extra = { clientFeedback?: string | null; clientFeedbackAt?: Date | null; timelineEvents?: { detail: string | null; createdAt: Date; actor: { name: string } | null }[] };
  const rows = found.map((row) => {
    const { clientFeedback, clientFeedbackAt, timelineEvents, ...o } = row as typeof row & Extra;
    if (!withFeedback) return o;
    const e = timelineEvents?.[0];
    if (!e && !clientFeedback) return { ...o, feedback: null };
    const raw = e?.detail ?? clientFeedback ?? "";
    const parts = o.clientResponse === "CANT_PROCEED" ? parseCantProceed(raw) : null;
    return { ...o, feedback: { reason: parts?.reason ?? null, text: (parts ? parts.details : raw).trim(), by: e?.actor?.name ?? "", at: (e?.createdAt ?? clientFeedbackAt)?.toISOString() ?? null } };
  });
  return NextResponse.json({ orders: rows, total, page, pageSize: PAGE_SIZE, counts: { ...byStatus, ENQUIRY: enquiryOnly, CANT_PROCEED: cantProceed } });
}

/** Marketing logs a new enquiry. Phone is optional. */
export async function POST(req: Request) {
  const auth = await withAuth();
  if (auth.response) return auth.response;
  if (!canCreateEnquiry(auth.payload.role)) {
    return NextResponse.json({ error: "Only Marketing can log enquiries" }, { status: 403 });
  }
  const parsed = createOrderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const d = parsed.data;
  const allowed = await accessibleDivisionIds(auth.payload);
  if (allowed !== null && !allowed.includes(d.divisionId)) {
    return NextResponse.json(
      { error: "You don't have access to that division. Request access from the admin." },
      { status: 403 }
    );
  }
  const enquiryDate = new Date(d.enquiryDate);
  if (Number.isNaN(enquiryDate.getTime())) {
    return NextResponse.json({ error: "Enquiry date is not valid" }, { status: 400 });
  }
  const order = await createOrderRow({
    enquiryDate,
    customerName: d.customerName,
    companyName: d.companyName,
    customerPhone: d.customerPhone ?? null,
    customerEmail: d.customerEmail || null,
    customerAddress: d.customerAddress ?? null,
    gstNumber: d.gstNumber ?? null,
    gstCopyUrl: d.gstCopyUrl ?? null,
    divisionId: d.divisionId,
    productDetails: d.productDetails,
    isSample: d.isSample,
    justEnquiry: d.justEnquiry && !d.isSample,
    // An enquiry-only request has no pricing step, so it starts out waiting for the client.
    ...(d.justEnquiry && !d.isSample ? { status: "PRICED" as const } : {}),
    assignedToId: d.assignedToId ?? null,
    createdById: Number(auth.payload.sub),
  });
  const me = Number(auth.payload.sub);
  await appendTimeline({
    orderId: order.id,
    type: "ENQUIRY_CREATED",
    title: "Enquiry logged",
    detail: d.isSample ? "Client wants a sample." : d.justEnquiry ? "Enquiry only (price / information)." : null,
    actorId: Number(auth.payload.sub),
  });
  // Audit + notifications are best-effort and nobody waits on them: run them after the response has gone out.
  after(async () => {
    await Promise.all([
      logAudit({ actor: auth.payload, action: "ENQUIRY_CREATED", category: "ENQUIRY", entityType: "Order", entityId: order.id, entityLabel: order.orderNumber, detail: `${d.companyName || d.customerName}${d.isSample ? " · sample" : ""}`, req }),
      salesInDivision(d.divisionId).then((ids) => notify(ids, { type: "ENQUIRY_NEW", title: `New enquiry ${order.orderNumber}`, body: `${d.companyName || d.customerName} ${d.justEnquiry && !d.isSample ? "sent an enquiry only (no price needed)" : "needs pricing"}${d.isSample ? " (sample requested)" : ""}.`, link: `/orders/${order.id}` }, me)),
      headsInDivision(d.divisionId).then((ids) => notify(ids, { type: "ENQUIRY_NEW", title: `New enquiry ${order.orderNumber}`, body: `${d.companyName || d.customerName} logged by ${auth.payload.email}.`, link: `/orders/${order.id}` }, me)),
      superAdminIds().then((ids) => notify(ids, { type: "ENQUIRY_NEW", title: `New enquiry ${order.orderNumber}`, body: `${d.companyName || d.customerName} logged by ${auth.payload.email}.`, link: `/orders/${order.id}` }, me)),
    ]);
  });
  // Email the Super admin(s) and the person who logged it, after the response has gone out.
  after(() => sendEnquiryCreatedEmails(order.id));
  return NextResponse.json(order, { status: 201 });
}
