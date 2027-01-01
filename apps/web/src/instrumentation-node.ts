/**
 * Backend scheduler (Node runtime only). Starts once when the server boots and checks every few minutes whether a job is due:
 *   - daily 10:30 AM IST: inactivity alert (15 days without an enquiry) to the Super admin only
 *   - daily 10:15 AM IST: follow-up email to people with enquiries left without price / sample details for 14+ days
 *   - daily 10:30 AM IST (after the alert): list of who will get the 10-day reminder, to Super admin
 *   - 1st of the month 10:00 AM IST: monthly report; also half-yearly on 1 Jul and 1 Jan, and yearly on 1 Jan (same PDFs, same recipients)
 *   - Monday 10:00 AM IST: weekly enquiry report (5 PDFs: all, accepted, negotiating, declined, accepted but can't proceed) to Super admin, MD and the extra recipient
 * Each job records a claim in the audit log, so it runs once even if Vercel Cron, a signed-in request and this timer all fire.
 * On Vercel this timer is off; Vercel Cron (vercel.json) and signed-in requests run the jobs instead.
 */
import { runInactivityCheckIfDue } from "@/lib/inactivity";
import { runDailyReminderJobs } from "@/lib/inactivity-reminder";
import { runWeeklyReportIfDue } from "@/lib/weekly-report";
import { runPeriodReportsIfDue } from "@/lib/period-report";

const g = globalThis as { __schedulerStarted?: boolean };
// Not on Vercel: functions are frozen between requests, so the timer woke at random and hit dead database connections.
if (!g.__schedulerStarted && !process.env.VERCEL) {
  g.__schedulerStarted = true;
  const tick = async () => {
    await runInactivityCheckIfDue().catch((e) => console.error("[scheduler] inactivity:", e));
    await runDailyReminderJobs().catch((e) => console.error("[scheduler] reminder emails:", e));
    await runWeeklyReportIfDue().catch((e) => console.error("[scheduler] weekly report:", e));
    await runPeriodReportsIfDue().catch((e) => console.error("[scheduler] monthly / half-yearly / yearly report:", e));
  };
  const timer = setInterval(() => void tick(), 5 * 60_000);
  timer.unref?.();
  setTimeout(() => void tick(), 30_000).unref?.();
  console.log("[scheduler] started: inactivity daily 10:30 IST, enquiry follow-up 10:15 IST, reminder list 10:30 IST, reminders 10:40 IST, weekly report Mondays 10:00 IST, monthly / half-yearly / yearly reports on the 1st 10:00 IST");
}
