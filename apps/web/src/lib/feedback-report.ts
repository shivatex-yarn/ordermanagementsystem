import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseCantProceed } from "@/lib/cant-proceed";

export type FeedbackResponse = "ACCEPTED" | "NEGOTIATING" | "DECLINED" | "CANT_PROCEED";
export type FeedbackItem = {
  orderId: number; orderNumber: string; client: string; division: string; at: Date;
  /** What the client asked for (the enquiry's product details). */
  product: string;
  response: FeedbackResponse;
  /** Only for "accepted, can't proceed". */
  reason: string | null;
  /** The remarks the person wrote. */
  details: string;
  /** Who recorded it. */
  by: string;
};

export const RESPONSE_LABEL: Record<FeedbackResponse, string> = {
  ACCEPTED: "Accepted", NEGOTIATING: "Negotiating", DECLINED: "Declined", CANT_PROCEED: "Accepted, can't proceed",
};

/** Every client feedback entry recorded between two moments, newest first, with the remarks and who recorded them. */
export async function loadFeedback(from: Date, to: Date, orderWhere?: Prisma.OrderWhereInput): Promise<FeedbackItem[]> {
  const events = await prisma.enquiryTimelineEvent.findMany({
    where: { type: { in: ["CLIENT_FEEDBACK", "ENQUIRY_CLOSED"] }, createdAt: { gte: from, lte: to }, ...(orderWhere ? { order: orderWhere } : {}) },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      title: true, detail: true, metadata: true, createdAt: true, actor: { select: { name: true } },
      order: { select: { id: true, orderNumber: true, customerName: true, companyName: true, productDetails: true, division: { select: { name: true } } } },
    },
  });
  return events.map((e) => {
    const m = ((e.metadata ?? {}) as { response?: string }).response;
    const response: FeedbackResponse = m === "ACCEPTED" || m === "DECLINED" || m === "NEGOTIATING" || m === "CANT_PROCEED" ? m
      : /accepted, but we can't/i.test(e.title) ? "CANT_PROCEED" : /accepted/i.test(e.title) ? "ACCEPTED" : /declined/i.test(e.title) ? "DECLINED" : "NEGOTIATING";
    const parts = response === "CANT_PROCEED" ? parseCantProceed(e.detail) : null;
    return {
      orderId: e.order.id, orderNumber: e.order.orderNumber, client: e.order.companyName || e.order.customerName, division: e.order.division.name,
      product: (e.order.productDetails ?? "").trim(),
      at: e.createdAt, response, reason: parts?.reason ?? null, details: parts ? parts.details : (e.detail ?? "").trim(), by: e.actor?.name ?? "System",
    };
  });
}
