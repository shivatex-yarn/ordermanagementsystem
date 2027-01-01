import { NextResponse } from "next/server";
import { runPeriodReportsIfDue } from "@/lib/period-report";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Monthly (every 1st), half-yearly (1 July and 1 January) and yearly (1 January) reports at 10:00 AM IST,
 * triggered by Vercel Cron on the 1st, then daily to the 7th to catch up a missed run (see vercel.json). Vercel sends `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const results = await runPeriodReportsIfDue();
  const failed = Object.values(results).some((r) => r?.status === "failed");
  return NextResponse.json({ ok: !failed, ...results }, { status: failed ? 500 : 200 });
}
