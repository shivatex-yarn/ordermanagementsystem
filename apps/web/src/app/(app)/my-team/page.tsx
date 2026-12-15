"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Hourglass, Search, Tag, Users } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, fmtDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/roles";
import { PageHeader, Panel, PanelHeader, PanelSkeleton, EmptyState } from "@/components/ui/panel";
import { NextStep } from "@/components/ui/guidance";
import { selectClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type Person = {
  id: number; name: string; email: string; phone: string | null; employeeCode: string | null;
  role: "MARKETING" | "SALES"; active: boolean; divisions: { id: number; name: string }[];
  logged: number; priced: number; waitingPricing: number; oldestWaitingDays: number | null; waitingClient: number; lastActive: string | null;
};
type Data = { days: number; people: Person[] };

const PERIODS = [{ d: 7, l: "7D" }, { d: 30, l: "30D" }, { d: 90, l: "90D" }];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const initials = (name: string) => name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");

/** Green today or yesterday, amber within a week, red after that or never. */
function lastSeen(iso: string | null): { text: string; tone: string } {
  if (!iso) return { text: "Never signed in", tone: "text-[var(--app-late-ink)]" };
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days <= 1) return { text: days === 0 ? "Today" : "Yesterday", tone: "text-[var(--app-done-ink)]" };
  return { text: `${days} days ago`, tone: days <= 7 ? "text-[var(--app-act-ink)]" : "text-[var(--app-late-ink)]" };
}

function Tile({ label, value, icon: Icon, tone }: { label: string; value: number; icon: React.ComponentType<{ className?: string }>; tone: string }) {
  return (
    <Panel className="flex items-center gap-3 p-4">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone)}><Icon className="h-5 w-5" /></span>
      <div><p className="tnum text-2xl font-extrabold leading-none text-[var(--app-ink)]">{value}</p><p className="mt-1 text-xs font-semibold text-[var(--app-ink-3)]">{label}</p></div>
    </Panel>
  );
}

const ownerLink = (p: Person, status?: string) => `/orders?ownerId=${p.id}&owner=${encodeURIComponent(p.name)}${status ? `&status=${status}` : ""}`;

/** My team: a Division head's view-only list of the people working in their divisions, counted in those divisions only. */
export default function MyTeamPage() {
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const { data, isLoading, isFetching } = useQuery({ queryKey: ["head-team", days], queryFn: () => api<Data>(`/api/head/team?days=${days}`), placeholderData: keepPreviousData, staleTime: 30_000 });
  if (isLoading || !data || !user) return <PanelSkeleton className="h-96" />;

  const active = data.people.filter((p) => p.active);
  const needle = q.trim().toLowerCase();
  const shown = data.people.filter((p) => (!role || p.role === role) && (!needle || [p.name, p.employeeCode, p.email, p.phone, roleLabel(p.role)].some((v) => v?.toLowerCase().includes(needle))));
  const waitingTotal = active.reduce((a, p) => a + p.waitingPricing, 0);
  const busiest = [...active].filter((p) => p.waitingPricing).sort((a, b) => (b.oldestWaitingDays ?? 0) - (a.oldestWaitingDays ?? 0) || b.waitingPricing - a.waitingPricing)[0];
  const divisionWord = user.divisions.length === 1 ? `${user.divisions[0].name} ` : "";

  let next: React.ReactNode;
  if (user.divisions.length === 0) {
    next = <NextStep tone="wait" title="You aren't mapped to a division yet" description="Ask the admin to map the divisions you head. The people who work in them will show up here." />;
  } else if (active.length === 0) {
    next = <NextStep tone="wait" title="Nobody works in your division yet" description="Ask the admin to map Marketing or Sales people to your division on the Team page." />;
  } else if (busiest) {
    const others = waitingTotal - busiest.waitingPricing;
    next = <NextStep title={`${busiest.name} has ${plural(busiest.waitingPricing, `${divisionWord}enquiry`, `${divisionWord}enquiries`)} waiting for pricing`} description={`The oldest has waited ${plural(busiest.oldestWaitingDays ?? 0, "day", "days")}.${others ? ` ${plural(others, "more is", "more are")} waiting with the rest of the team.` : ""} Follow up with them to get it priced.`} actionLabel="Show them" actionHref={ownerLink(busiest, "PLACED")} />;
  } else {
    next = <NextStep tone="done" eyebrow="All clear" title="Nothing is waiting on your team" description="Every enquiry in your division has a price. New ones will show up here." />;
  }

  return (
    <>
      <PageHeader title="My team" description={<>Everyone working in your division. View only.{user.divisions.length ? <span className="mt-2 flex flex-wrap gap-1.5">{user.divisions.map((d) => <span key={d.id} className="rounded-full bg-[var(--app-brand-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--app-brand)]">{d.name}</span>)}</span> : null}</>}>
        <div role="radiogroup" aria-label="Period" className="inline-flex rounded-xl border border-[var(--app-line)] bg-white p-1">
          {PERIODS.map((x) => (
            <button key={x.d} role="radio" aria-checked={days === x.d} onClick={() => setDays(x.d)}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-bold transition-colors", days === x.d ? "bg-[var(--app-brand)] text-white" : "text-[var(--app-ink-3)] hover:text-[var(--app-ink)]")}>{x.l}</button>
          ))}
        </div>
      </PageHeader>

      {next}

      <div className={cn("grid grid-cols-2 gap-4 transition-opacity lg:grid-cols-4", isFetching && "opacity-60")}>
        <Tile label="Team members" value={active.length} icon={Users} tone="bg-[var(--app-brand-tint)] text-[var(--app-brand)]" />
        <Tile label={`Enquiries logged, last ${data.days} days`} value={active.reduce((a, p) => a + p.logged, 0)} icon={ClipboardList} tone="bg-[var(--app-surface-sunk)] text-[var(--app-ink-2)]" />
        <Tile label={`Enquiries priced, last ${data.days} days`} value={active.reduce((a, p) => a + p.priced, 0)} icon={Tag} tone="bg-[var(--app-done-bg)] text-[var(--app-done-ink)]" />
        <Tile label="Waiting on team" value={waitingTotal} icon={Hourglass} tone="bg-[var(--app-act-bg)] text-[var(--app-act-ink)]" />
      </div>

      <Panel aria-busy={isFetching} className={cn("transition-opacity", isFetching && "opacity-60")}>
        <PanelHeader title={plural(shown.length, "person", "people")} caption={`Logged and priced in the last ${data.days} days, in your division only. "Waiting on them" is what's open right now.`} />
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--app-line-soft)] p-4">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-3)]" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, code, email or phone" aria-label="Search my team"
              className="h-10 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-sunk)] pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20" />
          </div>
          <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} className={cn(selectClass, "w-40")}>
            <option value="">All roles</option>
            <option value="MARKETING">Marketing</option>
            <option value="SALES">Sales</option>
          </select>
        </div>
        {shown.length === 0 ? (
          <EmptyState icon={Users} title={data.people.length ? "No one matches" : "No one here yet"} description={data.people.length ? "Try another name or role." : "When the admin maps people to your division, they appear here."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-[var(--app-line-soft)] text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--app-ink-3)]">
                  <th className="px-5 py-3">Person</th><th className="px-3 py-3 text-right">Logged</th><th className="px-3 py-3 text-right">Priced</th><th className="px-3 py-3">Waiting on them</th><th className="px-5 py-3">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-line-soft)]">
                {shown.map((p) => {
                  const seen = lastSeen(p.lastActive);
                  return (
                    <tr key={p.id} className={cn(!p.active && "opacity-55")}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--app-brand-tint)] text-xs font-bold text-[var(--app-brand)]" aria-hidden>{initials(p.name)}</span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--app-ink)]">{p.name}<span className="ml-2 rounded-full bg-[var(--app-surface-sunk)] px-2 py-0.5 text-[10px] font-bold text-[var(--app-ink-2)]">{roleLabel(p.role)}</span>{!p.active ? <span className="ml-1.5 text-[11px] font-semibold text-[var(--app-ink-3)]">Deactivated</span> : null}</p>
                            <p className="truncate text-xs text-[var(--app-ink-3)]">{[p.employeeCode, user.divisions.length > 1 ? p.divisions.map((d) => d.name).join(", ") : null].filter(Boolean).join(" · ") || p.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="tnum px-3 py-3.5 text-right font-semibold">{p.logged}</td>
                      <td className="tnum px-3 py-3.5 text-right font-semibold">{p.priced}</td>
                      <td className="px-3 py-3.5 text-xs">
                        {p.waitingPricing ? (
                          <Link href={ownerLink(p, "PLACED")} className="inline-flex rounded-full bg-[var(--app-act-bg)] px-2.5 py-1 font-bold text-[var(--app-act-ink)] hover:underline">{p.waitingPricing} need pricing{p.oldestWaitingDays ? ` · oldest ${p.oldestWaitingDays}d` : ""}</Link>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--app-done-bg)] px-2.5 py-1 font-bold text-[var(--app-done-ink)]"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />All clear</span>
                        )}
                        {p.waitingClient ? <p className="mt-1 text-[var(--app-ink-3)]">{plural(p.waitingClient, "quote", "quotes")} waiting for the client</p> : null}
                      </td>
                      <td className="px-5 py-3.5 text-xs"><p className={cn("font-semibold", seen.tone)}>{seen.text}</p>{p.lastActive ? <p className="text-[var(--app-ink-3)]">{fmtDateTime(p.lastActive)}</p> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="text-xs text-[var(--app-ink-3)]">To add someone, change their division or deactivate them, ask the admin.</p>
    </>
  );
}
