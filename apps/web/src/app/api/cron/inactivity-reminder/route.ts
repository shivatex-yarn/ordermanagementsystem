import { NextResponse } from "next/server";
import { runDailyReminderJobs } from "@/lib/inactivity-reminder";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Daily email jobs: 10:15 IST follow-up for incomplete enquiries, 10:30 IST reminder list to Super Admins, 10:40 IST reminder to inactive Marketing people. Triggered by Vercel Cron (one call per time); refuses calls without CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const r = await runDailyReminderJobs();
    return NextResponse.json({ ok: true, ran: { followup: Boolean(r.followup), list: Boolean(r.list), reminders: Boolean(r.reminders) }, reminders: r.reminders });
  } catch (err) {
    console.error("[cron] inactivity-reminder failed:", err);
    return NextResponse.json({ error: "Check failed" }, { status: 500 });
  }
}
