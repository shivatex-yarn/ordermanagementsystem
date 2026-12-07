"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BellRing, Info, ChevronLeft, ChevronRight, ClipboardCheck, Download, Loader2, MailX, Search, Users } from "lucide-react";
import { api } from "@/lib/format";
import { EmptyState, PageHeader, Panel, PanelSkeleton } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import { selectClass } from "@/components/ui/field";
import { DailyChart, PeopleBars, type Daily } from "./charts";

type Row = { id: number; name: string; email: string; active: boolean; organization: string | null; divisions: string[]; inactivity: number; followup: number; failed: number; total: number; dueReminder: boolean; pendingFollowups: number };
type Opt = { id: number; name: string };
type Data = { daily: Daily[]; divisions: Opt[]; organizations: Opt[]; people: Row[]; totals: { due: number; pendingFollowups: number; failed: number; people: number; inactivity: number; followup: number } };

const PAGE_SIZE = 10;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** A count as a pill: muted when zero so the people who were actually reminded stand out. */
function Count({ n, tone }: { n: number; tone: "brand" | "wait" }) {
  return (
    <span className={cn("tnum inline-flex min-w-9 justify-center rounded-full border px-2.5 py-1 text-xs font-bold",
      n === 0 ? "border-[var(--app-line)] bg-[var(--app-surface-sunk)] text-[var(--app-ink-3)]"
        : tone === "brand" ? "border-[var(--app-brand-line)] bg-[var(--app-brand-tint)] text-[var(--app-brand)]"
        : "border-[var(--app-wait-line)] bg-[var(--app-wait-bg)] text-[var(--app-wait-ink)]")}>{n}</span>
  );
}

export default function RemindersPage() {
  const [divisionId, setDivisionId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const filterQs = new URLSearchParams();
  if (divisionId) filterQs.set("divisionId", divisionId);
  if (organizationId) filterQs.set("organizationId", organizationId);
  const { data, isLoading } = useQuery({ queryKey: ["reminders", divisionId, organizationId], queryFn: () => api<Data>(`/api/reminders?${filterQs}`), staleTime: 10_000 });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setExporting(true);
    setError("");
    try {
      const res = await fetch(`/api/reminders/export?${filterQs}`);
      if (!res.ok) throw new Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `reminder-emails-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      setError("Couldn't prepare the download. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  const t = data?.totals;
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.people ?? []).filter((p) => !s || p.name.toLowerCase().includes(s) || p.email.toLowerCase().includes(s));
  }, [data, q]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const pageRows = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const first = rows.length ? (current - 1) * PAGE_SIZE + 1 : 0;
  const last = Math.min(rows.length, current * PAGE_SIZE);

  const cards = [
    { label: "Due for reminder", n: t?.due, icon: BellRing, hint: "No enquiry for 10+ days and not yet reminded. They get the reminder at the next 10:40 AM run", chip: t?.due ? "bg-[var(--app-act-bg)] text-[var(--app-act-ink)]" : "bg-[var(--app-surface-sunk)] text-[var(--app-ink-3)]" },
    { label: "People reminded", n: t?.people, icon: Users, hint: "Received at least one reminder email", chip: "bg-[var(--app-brand-tint)] text-[var(--app-brand)]" },
    { label: "No-enquiry reminders", n: t?.inactivity, icon: MailX, hint: "Sent when a person has created no new enquiry for 10+ days", chip: "bg-[var(--app-act-bg)] text-[var(--app-act-ink)]" },
    { label: "Incomplete-enquiry follow-ups", n: t?.followup, icon: ClipboardCheck, hint: "Sent when an enquiry still has no price or sample details after 14 days", chip: "bg-[var(--app-wait-bg)] text-[var(--app-wait-ink)]" },
    { label: "Failed sends", n: t?.failed, icon: AlertTriangle, hint: "Emails that could not be delivered; they are tried again on the next day's run", chip: t?.failed ? "bg-red-50 text-red-600" : "bg-[var(--app-surface-sunk)] text-[var(--app-ink-3)]" },
  ];

  return (
    <>
      <PageHeader title="Reminder emails" description="How many reminder emails each person has received. The download follows the division and organization you pick.">
        <div className="flex flex-col items-end gap-1">
          <button onClick={download} disabled={exporting || !data}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--app-brand)] px-4 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/30 disabled:cursor-not-allowed disabled:opacity-50">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            {exporting ? "Preparing…" : "Download logs"}
          </button>
          {error ? <p role="alert" className="text-xs font-semibold text-red-600">{error}</p> : null}
        </div>
      </PageHeader>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((c) => (
          <Panel key={c.label} className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--app-ink-3)]">{c.label}</p>
                <p className="tnum mt-1.5 text-4xl font-extrabold tracking-tight text-[var(--app-ink)]">{c.n ?? "—"}</p>
              </div>
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", c.chip)}><c.icon className="h-5 w-5" aria-hidden /></span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--app-ink-3)]">{c.hint}</p>
          </Panel>
        ))}
      </div>

      <Panel className="mb-5 p-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--app-brand-tint)] text-[var(--app-brand)]"><Info className="h-4 w-4" aria-hidden /></span>
          <h2 className="text-sm font-bold text-[var(--app-ink)]">How these reminders work</h2>
        </div>
        <div className="grid gap-4 text-sm leading-relaxed text-[var(--app-ink-2)] md:grid-cols-3">
          <div>
            <p className="mb-1 font-bold text-[var(--app-ink)]">Due for reminder</p>
            <p>A Marketing person is <b>due</b> when both are true: they have created <b>no new enquiry for more than 10 days</b> (counted from the day their account was created if they have never created one), and they have <b>not already been reminded</b> for this stretch of inactivity. Everyone marked <i>Reminder due</i> gets the &ldquo;Action Required&rdquo; email at the next 10:40 AM run. After that they show as <i>Not due</i> until they create a new enquiry and go quiet again.</p>
          </div>
          <div>
            <p className="mb-1 font-bold text-[var(--app-ink)]">No-enquiry reminder</p>
            <p>Sent to the person themselves, once per stretch of inactivity, with the Enquiries Page Guide attached. You, as Super Admin, get the list of recipients and a sample at 10:30 AM, ten minutes before it goes out.</p>
          </div>
          <div>
            <p className="mb-1 font-bold text-[var(--app-ink)]">Incomplete-enquiry follow-up</p>
            <p>Sent at 10:15 AM to the person who entered an enquiry that is still open <b>14 days</b> later with <b>no price</b>, or, for a sample, <b>no sample details</b>. It is one email per person listing all their incomplete enquiries, and each enquiry is followed up only once. &ldquo;N to follow up&rdquo; in the list counts these.</p>
          </div>
        </div>
      </Panel>

      {t?.people ? (
        <div className="mb-5 grid gap-3 lg:grid-cols-5">
          <Panel className="lg:col-span-3">
            <div className="px-5 pt-4"><h2 className="text-sm font-bold text-[var(--app-ink)]">Emails sent per day</h2><p className="text-xs text-[var(--app-ink-3)]">Last 30 days</p></div>
            <DailyChart data={data!.daily} />
          </Panel>
          <Panel className="lg:col-span-2">
            <div className="px-5 pt-4"><h2 className="text-sm font-bold text-[var(--app-ink)]">Most reminded people</h2><p className="text-xs text-[var(--app-ink-3)]">Top {Math.min(6, data!.people.length)} by emails received</p></div>
            <PeopleBars data={data!.people.slice(0, 6).map((p) => ({ name: p.name, inactivity: p.inactivity, followup: p.followup }))} />
          </Panel>
        </div>
      ) : null}

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-line-soft)] p-4">
          <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-3)]" aria-hidden />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search by name or email" aria-label="Search people"
              className="h-10 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-sunk)] pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Division" value={divisionId} onChange={(e) => { setDivisionId(e.target.value); setPage(1); }} className={cn(selectClass, "w-44")}>
              <option value="">All divisions</option>
              {data?.divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select aria-label="Organization" value={organizationId} onChange={(e) => { setOrganizationId(e.target.value); setPage(1); }} className={cn(selectClass, "w-48")}>
              <option value="">All organizations</option>
              {data?.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            {divisionId || organizationId ? <button onClick={() => { setDivisionId(""); setOrganizationId(""); setPage(1); }} className="h-10 rounded-xl px-3 text-xs font-semibold text-[var(--app-ink-3)] hover:bg-[var(--app-surface-sunk)]">Clear</button> : null}
            {t?.people ? <p className="tnum text-xs font-semibold text-[var(--app-ink-3)]">{rows.length} of {t.people} people</p> : null}
          </div>
        </div>

        {isLoading && !data ? <PanelSkeleton className="m-4 h-64" /> : !data?.people.length ? (
          <EmptyState icon={BellRing} title="No people to show" description="Active Marketing people assigned to a division are listed here, with how many reminder emails each has received." />
        ) : !rows.length ? (
          <EmptyState icon={Search} title="No one matches" description="Try a different name or email." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm">
              <thead><tr className="bg-[var(--app-surface-sunk)] text-left text-[11px] font-bold uppercase tracking-wide text-[var(--app-ink-3)]">
                <th className="px-5 py-3">Person</th><th className="px-3 py-3">Organization</th><th className="px-3 py-3">Division</th><th className="px-3 py-3">Next reminder</th><th className="px-3 py-3 text-center">No-enquiry reminders</th><th className="px-3 py-3 text-center">Incomplete-enquiry follow-ups</th><th className="px-3 py-3 text-center">Failed</th><th className="px-5 py-3 text-right">Total sent</th>
              </tr></thead>
              <tbody>
                {pageRows.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--app-line-soft)] transition-colors hover:bg-[var(--app-surface-sunk)]">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--app-brand-tint)] text-xs font-bold text-[var(--app-brand)]">{initials(p.name)}</span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--app-ink)]">{p.name}{!p.active ? <span className="ml-2 rounded-full bg-[var(--app-surface-sunk)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--app-ink-3)]">Inactive</span> : null}</p>
                          <p className="truncate text-xs text-[var(--app-ink-3)]">{p.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-[var(--app-ink-2)]">{p.organization ?? "—"}</td>
                    <td className="px-3 py-3.5">{p.divisions.length ? <div className="flex flex-wrap gap-1">{p.divisions.map((d) => <span key={d} className="rounded-full border border-[var(--app-line)] bg-[var(--app-surface-sunk)] px-2 py-0.5 text-[11px] font-semibold text-[var(--app-ink-2)]">{d}</span>)}</div> : <span className="text-[var(--app-ink-3)]">—</span>}</td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        {p.dueReminder ? <span className="rounded-full border border-[var(--app-act-line)] bg-[var(--app-act-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--app-act-ink)]">Reminder due</span> : <span className="text-xs text-[var(--app-ink-3)]">Not due</span>}
                        {p.pendingFollowups ? <span className="rounded-full border border-[var(--app-wait-line)] bg-[var(--app-wait-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--app-wait-ink)]">{p.pendingFollowups} to follow up</span> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-center"><Count n={p.inactivity} tone="brand" /></td>
                    <td className="px-3 py-3.5 text-center"><Count n={p.followup} tone="wait" /></td>
                    <td className="px-3 py-3.5 text-center"><span className={cn("tnum inline-flex min-w-9 justify-center rounded-full border px-2.5 py-1 text-xs font-bold", p.failed ? "border-red-200 bg-red-50 text-red-600" : "border-[var(--app-line)] bg-[var(--app-surface-sunk)] text-[var(--app-ink-3)]")}>{p.failed}</span></td>
                    <td className="tnum px-5 py-3.5 text-right text-base font-extrabold text-[var(--app-ink)]">{p.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--app-line-soft)] px-5 py-3 text-sm">
            <p className="tnum text-[var(--app-ink-3)]">Showing {first}–{last} of {rows.length}</p>
            {pages > 1 ? (
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(current - 1)} disabled={current <= 1} aria-label="Previous page" className="rounded-lg border border-[var(--app-line)] p-2 hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                <span className="tnum px-3 text-xs font-semibold text-[var(--app-ink-2)]">Page {current} of {pages}</span>
                <button onClick={() => setPage(current + 1)} disabled={current >= pages} aria-label="Next page" className="rounded-lg border border-[var(--app-line)] p-2 hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Panel>
    </>
  );
}
