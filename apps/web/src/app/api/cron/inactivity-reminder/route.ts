import { NextResponse } from "next/server";
import { runInactivityReminderIfDue } from "@/lib/inactivity-reminder";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Daily 10:40 IST reminder to Marketing people with no enquiry for 25+ days. Triggered by Vercel Cron; refuses calls without CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runInactivityReminderIfDue();
    return NextResponse.json({ ok: true, ran: Boolean(result), ...(result ?? {}) });
  } catch (err) {
    console.error("[cron] inactivity-reminder failed:", err);
    return NextResponse.json({ error: "Check failed" }, { status: 500 });
  }
}
