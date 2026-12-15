"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, fmtDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/roles";
import { PageHeader, Panel, PanelHeader, PanelSkeleton, EmptyState } from "@/components/ui/panel";
import { NextStep } from "@/components/ui/guidance";
import { cn } from "@/lib/utils";

type Person = {
  id: number; name: string; email: string; phone: string | null; employeeCode: string | null;
  role: "MARKETING" | "SALES"; active: boolean; divisions: { id: number; name: string }[];
  logged: number; priced: number; waitingPricing: number; oldestWaitingDays: number | null; waitingClient: number; lastActive: string | null;
};
type Data = { days: number; people: Person[] };

const PERIODS = [{ d: 7, l: "7 days" }, { d: 30, l: "30 days" }, { d: 90, l: "90 days" }];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");

function ago(iso: string | null): { text: string; stale: boolean } {
  if (!iso) return { text: "Never signed in", stale: true };
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days === 0) return { text: "Today", stale: false };
  if (days === 1) return { text: "Yesterday", stale: false };
  return { text: `${days} days ago`, stale: days >= 7 };
}

/** My team: a Division head's view-only list of the people working in their divisions. */
export default function MyTeamPage() {
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const { data, isLoading, isFetching } = useQuery({ queryKey: ["head-team", days], queryFn: () => api<Data>(`/api/head/team?days=${days}`), placeholderData: keepPreviousData, staleTime: 30_000 });
  if (isLoading || !data || !user) return <PanelSkeleton className="h-96" />;

  const active = data.people.filter((p) => p.active);
  const busiest = [...active].filter((p) => p.waitingPricing).sort((a, b) => (b.oldestWaitingDays ?? 0) - (a.oldestWaitingDays ?? 0))[0];
  const totalWaiting = active.reduce((a, p) => a + p.waitingPricing, 0);
  const quiet = active.filter((p) => ago(p.lastActive).stale);

  let next: React.ReactNode;
  if (user.divisions.length === 0) {
    next = <NextStep tone="wait" title="You aren't mapped to a division yet" description="Ask the admin to map the divisions you head. The people who work in them will show up here." />;
  } else if (active.length === 0) {
    next = <NextStep tone="wait" title="Nobody works in your divisions yet" description="Ask the admin to map Marketing or Sales people to your divisions on the Team page." />;
  } else if (busiest && (busiest.oldestWaitingDays ?? 0) >= 3) {
    next = <NextStep title={`${busiest.name} has ${plural(busiest.waitingPricing, "enquiry", "enquiries")} waiting for pricing`} description={`The oldest has waited ${busiest.oldestWaitingDays} days. ${totalWaiting > busiest.waitingPricing ? `${totalWaiting} are waiting across your team. ` : ""}Follow up with them to get it priced.`} actionLabel="See enquiries waiting for pricing" actionHref="/orders?status=PLACED" />;
  } else if (quiet.length) {
    next = <NextStep tone="wait" title={`${plural(quiet.length, "person hasn't", "people haven't")} been active for a week or more`} description={`${quiet.map((p) => p.name).join(", ")}. Check in with them.`} />;
  } else {
    next = <NextStep tone="done" eyebrow="All caught up" title="Your team is on top of things" description="Nothing has waited 3+ days for pricing, and everyone has been active this week." />;
  }

  return (
    <>
      <PageHeader title="My team" description={`The people who work in your divisions${user.divisions.length ? ` (${user.divisions.map((d) => d.name).join(", ")})` : ""}. View-only: the admin adds or changes people.`}>
        <div role="radiogroup" aria-label="Period" className="inline-flex rounded-xl border border-[var(--app-line)] bg-white p-1">
          {PERIODS.map((x) => (
            <button key={x.d} role="radio" aria-checked={days === x.d} onClick={() => setDays(x.d)}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-bold transition-colors", days === x.d ? "bg-[var(--app-brand)] text-white" : "text-[var(--app-ink-3)] hover:text-[var(--app-ink)]")}>{x.l}</button>
          ))}
        </div>
      </PageHeader>

      {next}

      <Panel aria-busy={isFetching} className={cn("transition-opacity", isFetching && "opacity-60")}>
        <PanelHeader title={plural(active.length, "person", "people")} caption={`Enquiries logged and priced in the last ${data.days} days, in your divisions only. "Waiting" is what's open on them right now.`} />
        {data.people.length === 0 ? (
          <EmptyState icon={Users} title="No one here yet" description="When the admin maps people to your divisions, they appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-[var(--app-line-soft)] text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--app-ink-3)]">
                  <th className="px-5 py-3">Person</th><th className="px-3 py-3">Divisions</th><th className="px-3 py-3 text-right">Logged</th><th className="px-3 py-3 text-right">Priced</th><th className="px-3 py-3">Waiting on them</th><th className="px-5 py-3">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-line-soft)]">
                {data.people.map((p) => {
                  const last = ago(p.lastActive);
                  return (
                    <tr key={p.id} className={cn(!p.active && "opacity-55")}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--app-brand-tint)] text-xs font-bold text-[var(--app-brand)]" aria-hidden>{initials(p.name)}</span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--app-ink)]">{p.name} <span className="ml-1 rounded-full bg-[var(--app-surface-sunk)] px-2 py-0.5 text-[10px] font-bold text-[var(--app-ink-2)]">{roleLabel(p.role)}</span>{!p.active ? <span className="ml-1 text-[11px] font-semibold text-[var(--app-ink-3)]">Deactivated</span> : null}</p>
                            <p className="truncate text-xs text-[var(--app-ink-3)]">{[p.employeeCode, p.email, p.phone].filter(Boolean).join(" · ")}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5"><div className="flex flex-wrap gap-1">{p.divisions.map((d) => <span key={d.id} className="rounded-full bg-[var(--app-brand-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--app-brand)]">{d.name}</span>)}</div></td>
                      <td className="tnum px-3 py-3.5 text-right font-semibold">{p.logged}</td>
                      <td className="tnum px-3 py-3.5 text-right font-semibold">{p.priced}</td>
                      <td className="px-3 py-3.5 text-xs">
                        {p.waitingPricing || p.waitingClient ? (
                          <div className="space-y-0.5">
                            {p.waitingPricing ? <p className={cn("font-semibold", (p.oldestWaitingDays ?? 0) >= 3 ? "text-[var(--app-late-ink)]" : "text-[var(--app-act-ink)]")}>{plural(p.waitingPricing, "enquiry", "enquiries")} waiting for pricing{p.oldestWaitingDays ? `, oldest ${p.oldestWaitingDays}d` : ""}</p> : null}
                            {p.waitingClient ? <p className="text-[var(--app-wait-ink)]">{plural(p.waitingClient, "quote", "quotes")} waiting for the client</p> : null}
                          </div>
                        ) : <span className="text-[var(--app-ink-3)]">Nothing open</span>}
                      </td>
                      <td className="px-5 py-3.5 text-xs"><p className={cn("font-semibold", last.stale ? "text-[var(--app-late-ink)]" : "text-[var(--app-ink)]")}>{last.text}</p>{p.lastActive ? <p className="text-[var(--app-ink-3)]">{fmtDateTime(p.lastActive)}</p> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="text-xs text-[var(--app-ink-3)]">To add someone, change their divisions or deactivate them, ask the admin. <Link href="/orders" className="font-semibold text-[var(--app-brand)] hover:underline">Open enquiries</Link></p>
    </>
  );
}
