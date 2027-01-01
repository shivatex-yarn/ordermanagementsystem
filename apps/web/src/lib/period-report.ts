/**
 * Monthly, half-yearly and yearly enquiry reports to the Super admin, the Managing director and the extra recipient.
 * Same layout and PDFs as the weekly report, over a longer period, sent on the 1st of the month at 10:00 AM IST:
 *   - every 1st: monthly report for the previous month
 *   - 1 July: half-yearly report for January to June
 *   - 1 January: half-yearly report for July to December, and the yearly report for the whole of last year
 * Each report is its own email, sent once (see runReportOnce). If the 1st is missed, it goes out on a later day up to the 7th.
 */
import { DUE_IST_MINUTES, IST_OFFSET, runReportOnce, sendWeeklyReport, type ReportWindow, type WeeklyResult } from "@/lib/weekly-report";
import type { ReportPeriod } from "@/lib/weekly-report-render";

/** A report missed on the 1st is still sent by the next trigger up to this day of the month. */
const LAST_CATCH_UP_DAY = 7;

/** Midnight IST at the start of the given IST year and month (month may be negative or above 11). */
const istMonthStart = (year: number, month: number) => new Date(Date.UTC(year, month, 1) - IST_OFFSET);

/** The reports that fell due on the 1st of the current IST month: monthly, then half-yearly, then yearly. Empty after the catch-up days. */
export function reportsDueOn(now: Date): ReportWindow[] {
  const ist = new Date(now.getTime() + IST_OFFSET);
  if (ist.getUTCDate() > LAST_CATCH_UP_DAY) return [];
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth();
  const end = istMonthStart(y, m);
  const due: ReportWindow[] = [{ period: "MONTHLY", start: istMonthStart(y, m - 1), end }];
  if (m === 0 || m === 6) due.push({ period: "HALF_YEARLY", start: istMonthStart(y, m - 6), end });
  if (m === 0) due.push({ period: "YEARLY", start: istMonthStart(y - 1, 0), end });
  return due;
}

const NOTE: Record<Exclude<ReportPeriod, "WEEKLY">, string> = {
  MONTHLY: "1st of the month 10:00 IST monthly report",
  HALF_YEARLY: "1 July / 1 January 10:00 IST half-yearly report",
  YEARLY: "1 January 10:00 IST yearly report",
};

/**
 * Sends whichever of the monthly, half-yearly and yearly reports are due and not yet sent, from 10:00 AM IST on the 1st.
 * Called by Vercel Cron, the backend timer and the first signed-in request after that time. Never throws.
 */
export async function runPeriodReportsIfDue(now = new Date()): Promise<Partial<Record<ReportPeriod, WeeklyResult>>> {
  const windows = reportsDueOn(now);
  if (!windows.length) return {};
  const due = new Date(windows[0].end.getTime() + DUE_IST_MINUTES * 60_000);
  if (now < due) return {};
  const results: Partial<Record<ReportPeriod, WeeklyResult>> = {};
  for (const w of windows) {
    results[w.period] = await runReportOnce(w.period, due, NOTE[w.period as keyof typeof NOTE], () => sendWeeklyReport(now, w));
  }
  return results;
}
