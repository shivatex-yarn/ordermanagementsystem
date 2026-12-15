import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { logAudit, notifyWithHeads, salesInDivision, superAdminIds } from "@/lib/activity";
import { withAuth } from "@/lib/with-auth";
import { getScopedOrder } from "@/lib/orders";
import { feedbackSchema } from "@/lib/validation";
import { appendTimeline } from "@/lib/timeline";
import { canPrice } from "@/lib/roles";
import { sendFeedbackEmails } from "@/lib/email-feedback";

/** Marketing records the client's feedback. Accepted / declined closes the enquiry. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await withAuth();
  if (auth.response) return auth.response;
  if (!canPrice(auth.payload.role)) return NextResponse.json({ error: "Only Marketing can record client feedback" }, { status: 403 });
  const id = Number((await ctx.params).id);
  const order = await getScopedOrder(id, auth.payload);
  if (!order) return NextResponse.json({ error: "Enquiry not found" }, { status: 404 });
  if (order.status === "CANCELLED") return NextResponse.json({ error: "This enquiry was cancelled" }, { status: 409 });
  if (!order.pricedAt && !order.justEnquiry) return NextResponse.json({ error: "Add pricing before recording client feedback" }, { status: 409 });
  const parsed = feedbackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { clientResponse, cantProceedReason } = parsed.data;
  if (clientResponse === "CANT_PROCEED" && !order.justEnquiry) return NextResponse.json({ error: "This option is only for enquiry-only requests" }, { status: 400 });
  const clientFeedback = clientResponse === "CANT_PROCEED" ? `Can't proceed (${cantProceedReason}). ${parsed.data.clientFeedback.trim()}` : parsed.data.clientFeedback;
  const word = clientResponse === "ACCEPTED" ? "accepted" : clientResponse === "CANT_PROCEED" ? "accepted, but we can't proceed" : "declined";
  const close = clientResponse !== "NEGOTIATING";
  const updated = await prisma.order.update({
    where: { id },
    data: {
      clientFeedback,
      clientResponse,
      clientFeedbackAt: new Date(),
      status: close ? "CLOSED" : "PRICED",
      closedAt: close ? new Date() : null,
    },
  });
  await appendTimeline({
    orderId: id,
    type: close ? "ENQUIRY_CLOSED" : "CLIENT_FEEDBACK",
    title: close ? `Client ${word}. Enquiry closed` : "Client is negotiating",
    detail: clientFeedback,
    actorId: Number(auth.payload.sub),
    metadata: { response: clientResponse, ...(cantProceedReason ? { reason: cantProceedReason } : {}) },
  });
  await logAudit({ actor: auth.payload, action: close ? "ENQUIRY_CLOSED" : "CLIENT_FEEDBACK", category: "ENQUIRY", entityType: "Order", entityId: id, entityLabel: order.orderNumber, detail: `${clientResponse}: ${clientFeedback.slice(0, 160)}`, req });
  after(() => notifyWithHeads(order.divisionId, [order.createdById, order.assignedToId], { type: "CLIENT_FEEDBACK", title: close ? `${order.orderNumber} closed: client ${word}` : `Client feedback on ${order.orderNumber}`, body: clientFeedback.slice(0, 140), link: `/orders/${id}` }, Number(auth.payload.sub)));
  // Every feedback entry emails the Super admin(s), after the response has gone out.
  after(async () => {
    const me = await prisma.user.findUnique({ where: { id: Number(auth.payload.sub) }, select: { name: true } });
    await sendFeedbackEmails(id, clientResponse, clientFeedback, me?.name ?? auth.payload.email);
  });
  return NextResponse.json(updated);
}
