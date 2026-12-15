"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart } from "recharts";
import { ArrowDownRight, ArrowRight, ArrowUpRight, FlaskConical, Siren, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, fmtDateTime } from "@/lib/format";
import { LatestEnquiries } from "@/components/dashboard/latest-enquiries";
import { PanelSkeleton } from "@/components/ui/panel";
import { NextStep } from "@/components/ui/guidance";
import { cn } from "@/lib/utils";

import { ExportMenu, rangeQuery } from "@/components/export-menu";

type Stats = { logged: number; priced: number; accepted: number; declined: number; replied: number; acceptRate: number | null; hoursToPrice: number | null; daysToClose: number | null; samples: number };
type Data = {
  days: number; comparedWith: { from: string; to: string }; current: Stats; previous: Stats;
  trend: { label: string; logged: number; priced: number; accepted: number }[];
  funnel: { label: string; value: number }[];
  divisions: { name: string; logged: number; accepted: number; open: number; acceptRate: number | null; hoursToPrice: number | null }[];
  ageing: { label: string; needsPricing: number; waiting: number }[];
  months: { label: string; logged: number; accepted: number }[];
  team: { name: string; role: "MARKETING" | "SALES"; count: number; hours: number | null }[];
  topClients: { name: string; count: number; accepted: number }[];
  attentionCounts: { noPrice: number; silent: number };
  attention: { id: number; orderNumber: string; client: string; division: string; kind: "No price yet" | "Client silent"; days: number }[];
  feedback: { orderId: number; orderNumber: string; client: string; division: string; at: string; response: "ACCEPTED" | "NEGOTIATING" | "DECLINED" | "CANT_PROCEED"; reason: string | null; details: string; by: string }[];
  openBook: { needsPricing: number; waiting: number };
  samples: { requested: number; sent: number; avgDaysToSend: number | null };
  activity: { id: number; title: string; detail: string | null; at: string; actor: string; orderId: number; orderNumber: string; client: string }[];
};

const P = { indigo: "#4f46e5", green: "#10b981", amber: "#f59e0b", rose: "#f43f5e", sky: "#0ea5e9", grid: "#eceef5", axis: "#667085" };
const tip = { background: "#ffffff", border: "1px solid #e6e8ec", borderRadius: 12, fontSize: 12, color: "#101828", boxShadow: "none" } as const;
const FB_LABEL = { ACCEPTED: "Accepted", NEGOTIATING: "Negotiating", DECLINED: "Declined", CANT_PROCEED: "Accepted, can't proceed" } as const;
const FB_STYLE = { ACCEPTED: "bg-emerald-50 text-emerald-700", NEGOTIATING: "bg-amber-50 text-amber-700", DECLINED: "bg-slate-100 text-slate-600", CANT_PROCEED: "bg-rose-50 text-rose-700" } as const;
const card = "rounded-2xl border border-[#e8e8f6] bg-[#fafaff]";
const PERIODS = [{ d: 7, l: "7D" }, { d: 15, l: "15D" }, { d: 30, l: "30D" }, { d: 90, l: "90D" }, { d: 365, l: "1Y" }];

function Delta({ cur, prev, lowerIsBetter }: { cur: number | null; prev: number | null; lowerIsBetter?: boolean }) {
  if (cur === null || prev === null || prev === 0) return <span className="rounded-full bg-[#eceef5] px-2 py-0.5 text-[11px] font-semibold text-indigo-700">{cur === null ? "—" : "new"}</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return <span className="rounded-full bg-[#eceef5] px-2 py-0.5 text-[11px] font-semibold text-indigo-700">no change</span>;
  const good = lowerIsBetter ? pct < 0 : pct > 0;
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold", good ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600")}><Icon className="h-3 w-3" aria-hidden />{Math.abs(pct)}%</span>;
}

function Kpi({ label, value, unit, cur, prev, lowerIsBetter, spark, color, hint, href, note }: { href?: string; note?: string; hint?: string; label: string; value: string; unit?: string; cur: number | null; prev: number | null; lowerIsBetter?: boolean; spark?: { v: number }[]; color: string }) {
  return (
    <div className={cn(card, "relative overflow-hidden p-5", href && "transition-colors hover:bg-[#f3f3ff]")}>
      {href ? <Link href={href} className="absolute inset-0 z-10" aria-label={`${label}: ${value}. Show them`} /> : null}
      <div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-[var(--app-ink-3)]">{label}</p>{note ? <span className="rounded-full bg-[#eceef5] px-2 py-0.5 text-[11px] font-semibold text-indigo-700">{note}</span> : <Delta cur={cur} prev={prev} lowerIsBetter={lowerIsBetter} />}</div>
      <p className="tnum mt-3 text-4xl font-extrabold tracking-tight">{value}{unit ? <span className="ml-1 text-base font-semibold text-[var(--app-ink-3)]">{unit}</span> : null}</p>
      {hint ? <p className="mt-2 text-xs leading-snug text-[var(--app-ink-3)]">{hint}</p> : null}
      {spark ? (
        <div className="-mx-5 -mb-5 mt-3 h-14" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
              <defs><linearGradient id={`sp-${label.replace(/\W/g, "")}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
              <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#sp-${label.replace(/\W/g, "")})`} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </div>
  );
}

function Gauge({ pct }: { pct: number | null }) {
  const r = 52, c = Math.PI * r, v = pct ?? 0;
  return (
    <div className="relative mx-auto w-56" role="img" aria-label={pct === null ? "No decided quotes yet" : `Win rate ${pct}%`}>
      <svg viewBox="0 0 140 84" className="w-full">
        <path d="M 18 70 A 52 52 0 0 1 122 70" fill="none" stroke="#eceef5" strokeWidth="11" strokeLinecap="round" />
        <path d="M 18 70 A 52 52 0 0 1 122 70" fill="none" stroke="url(#gauge)" strokeWidth="11" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} />
        <defs><linearGradient id="gauge" x1="0" x2="1"><stop offset="0%" stopColor="#4f46e5" /><stop offset="100%" stopColor="#10b981" /></linearGradient></defs>
      </svg>
      <div className="absolute inset-x-0 bottom-1 text-center"><p className="tnum text-4xl font-extrabold">{pct === null ? "—" : `${pct}%`}</p><p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--app-ink-3)]">win rate</p></div>
    </div>
  );
}

const H = ({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-sm font-bold tracking-tight">{title}</h2>{sub ? <p className="mt-0.5 text-xs text-[var(--app-ink-3)]">{sub}</p> : null}</div>{right}</div>
);

/**
 * The executive dashboard. The Managing director sees every division; a Division head (`forHead`)
 * sees the same view limited to the divisions mapped to them, with a "what needs attention" step on top.
 */
export function ExecutiveDashboard({ forHead = false }: { forHead?: boolean }) {
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [division, setDivision] = useState("");
  const [organization, setOrganization] = useState("");
  const [fbFilter, setFbFilter] = useState<"" | "ACCEPTED" | "NEGOTIATING" | "DECLINED" | "CANT_PROCEED">("");
  const { data: og } = useQuery({ queryKey: ["organizations"], queryFn: () => api<{ organizations: { id: number; name: string; active: boolean }[] }>("/api/organizations"), enabled: !forHead, staleTime: 60_000 });
  const qs = new URLSearchParams({ days: String(days) });
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (division) qs.set("divisionId", division);
  if (organization) qs.set("organizationId", organization);
  const unmapped = forHead && !!user && user.divisions.length === 0;
  const { data, isLoading, isFetching } = useQuery({ queryKey: ["md", forHead, days, from, to, division, organization], queryFn: () => api<Data>(`/api/md?${qs}`), placeholderData: keepPreviousData, staleTime: 30_000, enabled: !unmapped });
  if (unmapped) return <NextStep tone="wait" title="You aren't mapped to a division yet" description="Ask the admin to map the divisions you head. Your dashboard fills in as soon as you have one." />;
  if (isLoading || !data) return <PanelSkeleton className="h-[48rem]" />;
  const myDivisions = user?.divisions.map((d) => d.name).join(", ") ?? "";

  const c = data.current, p = data.previous;
  const custom = !!(from || to);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const sp = (k: "logged" | "priced" | "accepted") => data.trend.map((t) => ({ v: t[k] }));
  const top = Math.max(1, data.funnel[0]?.value ?? 1);
  const maxDiv = Math.max(1, ...data.divisions.map((d) => d.logged));
  const maxTeam = Math.max(1, ...data.team.map((t) => t.count));

  return (
    <div aria-busy={isFetching} className={cn("rounded-[28px] bg-white p-5 text-[var(--app-ink)] ring-1 ring-[var(--app-line)] transition-opacity sm:p-8", isFetching && "opacity-60")} style={{ backgroundImage: "radial-gradient(50rem 22rem at 90% -8%, rgba(99,102,241,0.09), transparent 60%)" }}>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--app-brand)]">{forHead ? "Division overview" : "Executive overview"}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[var(--app-ink)] sm:text-4xl">{greet}, {user?.name.split(" ")[0]}</h1>
          <p className="mt-1.5 text-sm text-[var(--app-ink-3)]">{custom ? "Your date range" : `Last ${data.days} days`} compared with the {data.days} days before it. Read-only.</p>
          {forHead ? <p className="mt-1 text-sm font-semibold text-[var(--app-ink-2)]">Your divisions: {myDivisions}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Period" className="inline-flex rounded-xl border border-[#e8e8f6] bg-white p-1">
            {PERIODS.map((x) => (
              <button key={x.d} role="radio" aria-checked={!custom && days === x.d} onClick={() => { setFrom(""); setTo(""); setDays(x.d); }}
                className={cn("rounded-lg px-3 py-1.5 text-xs font-bold transition-colors", !custom && days === x.d ? "bg-indigo-500 text-white" : "text-[var(--app-ink-3)] hover:text-[var(--app-ink)]")}>{x.l}</button>
            ))}
          </div>
          <div className={cn("flex items-center gap-1 rounded-xl border bg-white px-2 py-1", custom ? "border-indigo-400" : "border-[#e8e8f6]")}>
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="h-8 rounded-lg bg-transparent px-1 text-xs text-[var(--app-ink)] focus:outline-none" />
            <span className="text-[var(--app-ink-3)]">→</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="h-8 rounded-lg bg-transparent px-1 text-xs text-[var(--app-ink)] focus:outline-none" />
            {custom ? <button onClick={() => { setFrom(""); setTo(""); }} aria-label="Clear dates" className="rounded p-1 text-indigo-700 hover:bg-[#eceef5]"><X className="h-3.5 w-3.5" /></button> : null}
          </div>
          {(user?.divisions.length ?? 0) > 1 ? (
            <select aria-label="Division" value={division} onChange={(e) => setDivision(e.target.value)} className="h-10 rounded-xl border border-[#e8e8f6] bg-white px-3 text-xs font-semibold text-[var(--app-ink)] focus:outline-none">
              <option value="">All divisions</option>
              {user?.divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          ) : null}
          {user ? <ExportMenu generatedBy={user.name} query={rangeQuery(days, from, to, division, organization)} filters={[
            custom ? `${from || "start"} to ${to || "today"}` : `Last ${days} days`,
            ...(organization ? [`Organization: ${og?.organizations.find((o) => String(o.id) === organization)?.name ?? organization}`] : []),
            ...(division ? [`Division: ${user.divisions.find((d) => String(d.id) === division)?.name ?? division}`] : []),
          ]} /> : null}
          {(og?.organizations.length ?? 0) > 0 ? (
            <select aria-label="Organization" value={organization} onChange={(e) => setOrganization(e.target.value)} className="h-10 rounded-xl border border-[#e8e8f6] bg-white px-3 text-xs font-semibold text-[var(--app-ink)] focus:outline-none">
              <option value="">All organizations</option>
              {og?.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          ) : null}
        </div>
      </div>

      {forHead ? <HeadNextStep data={data} className="mt-6" /> : null}

      {/* KPIs */}
      {forHead ? (
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="Enquiries" value={String(c.logged)} cur={c.logged} prev={p.logged} spark={sp("logged")} color={P.indigo} href="/orders" />
          <Kpi label="Needs pricing" value={String(data.openBook.needsPricing)} cur={null} prev={null} note="open now" color={P.amber} href="/orders?status=PLACED" hint={data.attentionCounts.noPrice ? `${data.attentionCounts.noPrice} waiting 3+ days` : "None waiting 3+ days"} />
          <Kpi label="Waiting for client" value={String(data.openBook.waiting)} cur={null} prev={null} note="open now" color={P.sky} href="/orders?status=PRICED" hint={data.attentionCounts.silent ? `${data.attentionCounts.silent} silent 10+ days` : "No client silent 10+ days"} />
          <Kpi label="Won" value={String(c.accepted)} cur={c.accepted} prev={p.accepted} spark={sp("accepted")} color={P.green} hint={c.acceptRate === null ? undefined : `${c.acceptRate}% of decided quotes`} />
        </div>
      ) : (
      <div className="mt-7 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Enquiries" value={String(c.logged)} cur={c.logged} prev={p.logged} spark={sp("logged")} color={P.indigo} />
        <Kpi label="Quotes priced" value={String(c.priced)} cur={c.priced} prev={p.priced} spark={sp("priced")} color={P.sky} />
        <Kpi label="Deals won" value={String(c.accepted)} cur={c.accepted} prev={p.accepted} spark={sp("accepted")} color={P.green} />
        <Kpi label="Time to price" value={c.hoursToPrice === null ? "—" : c.hoursToPrice >= 48 ? String(Math.round(c.hoursToPrice / 24)) : String(c.hoursToPrice)} unit={c.hoursToPrice === null ? undefined : c.hoursToPrice >= 48 ? "days" : "hrs"} cur={c.hoursToPrice} prev={p.hoursToPrice} lowerIsBetter color={P.amber} hint="Average time from Marketing logging an enquiry to the price being added. Lower is better." />
      </div>
      )}

      {/* Trend + win rate + funnel */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className={cn(card, "p-5 lg:col-span-2")}>
          <H title="Pipeline activity" sub="Enquiries logged, quotes priced and deals won per day" />
          <div className="h-72" role="img" aria-label="Daily enquiries, quotes and deals">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trend} margin={{ left: -18, right: 8, top: 6 }}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={P.indigo} stopOpacity={0.4} /><stop offset="100%" stopColor={P.indigo} stopOpacity={0} /></linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={P.green} stopOpacity={0.3} /><stop offset="100%" stopColor={P.green} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={P.grid} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: P.axis }} tickLine={false} axisLine={false} minTickGap={36} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: P.axis }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: P.axis }} />
                <Area type="monotone" dataKey="logged" name="Logged" stroke={P.indigo} strokeWidth={2.2} fill="url(#g1)" />
                <Area type="monotone" dataKey="priced" name="Priced" stroke={P.sky} strokeWidth={2} fill="none" />
                <Area type="monotone" dataKey="accepted" name="Won" stroke={P.green} strokeWidth={2.2} fill="url(#g2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className={cn(card, "p-5")}>
          <H title="Conversion" sub="Win rate and where enquiries drop off" />
          <Gauge pct={c.acceptRate} />
          <ul className="mt-5 space-y-3">
            {data.funnel.map((s, i) => {
              const prev = i ? data.funnel[i - 1].value : null;
              return (
                <li key={s.label}>
                  <div className="mb-1 flex items-baseline justify-between text-xs"><span className="font-semibold text-[var(--app-ink-2)]">{s.label}</span><span className="tnum text-[var(--app-ink-3)]">{s.value}{prev ? <span className="ml-1.5 text-[var(--app-ink-3)]">{Math.round((s.value / prev) * 100)}%</span> : null}</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#eceef5]"><div className="h-full rounded-full" style={{ width: `${(s.value / top) * 100}%`, background: `linear-gradient(90deg, ${P.indigo}, ${P.green})`, opacity: 1 - i * 0.16 }} /></div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Divisions + ageing */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className={cn(card, "p-5 lg:col-span-2")}>
          <H title="Division leaderboard" sub="Volume, win rate and pricing speed" />
          {data.divisions.length === 0 ? <p className="py-8 text-center text-sm text-[var(--app-ink-3)]">No enquiries in this period.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[var(--app-ink-3)]"><th className="pb-2 pr-3">Division</th><th className="pb-2 pr-3">Enquiries</th><th className="pb-2 pr-3 text-center">Won</th><th className="pb-2 pr-3 text-center">Win rate</th><th className="pb-2 pr-3 text-center">Open</th><th className="pb-2 text-right">Time to price</th></tr></thead>
                <tbody>
                  {data.divisions.map((d, i) => (
                    <tr key={d.name} className="border-t border-[#eeeef8]">
                      <td className="py-3 pr-3"><span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-md bg-indigo-50 text-[10px] font-bold text-indigo-700">{i + 1}</span><span className="font-semibold">{d.name}</span></td>
                      <td className="py-3 pr-3"><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#eceef5]"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${(d.logged / maxDiv) * 100}%` }} /></div><span className="tnum text-xs text-[var(--app-ink-2)]">{d.logged}</span></div></td>
                      <td className="tnum py-3 pr-3 text-center text-emerald-600">{d.accepted}</td>
                      <td className="tnum py-3 pr-3 text-center">{d.acceptRate === null ? "—" : `${d.acceptRate}%`}</td>
                      <td className="tnum py-3 pr-3 text-center text-amber-600">{d.open}</td>
                      <td className="tnum py-3 text-right text-[var(--app-ink-2)]">{d.hoursToPrice === null ? "—" : d.hoursToPrice >= 48 ? `${Math.round(d.hoursToPrice / 24)} d` : `${d.hoursToPrice} h`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className={cn(card, "p-5")}>
          <H title="Open book by age" sub={`${data.openBook.needsPricing} need pricing · ${data.openBook.waiting} waiting on clients`} />
          <div className="h-60" role="img" aria-label="Open enquiries by age">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.ageing} margin={{ left: -22, right: 4, top: 6 }}>
                <CartesianGrid stroke={P.grid} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: P.axis }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: P.axis }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} cursor={{ fill: "#f3f3ff" }} />
                <Bar dataKey="needsPricing" name="Needs pricing" stackId="a" fill={P.amber} />
                <Bar dataKey="waiting" name="Waiting for client" stackId="a" fill={P.sky} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Six months + team */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className={cn(card, "p-5")}>
          <H title="Six-month view" sub="Enquiries against deals won, by month" />
          <div className="h-64" role="img" aria-label="Monthly enquiries and deals won">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.months} margin={{ left: -22, right: 8, top: 6 }}>
                <CartesianGrid stroke={P.grid} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: P.axis }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: P.axis }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} cursor={{ fill: "#f3f3ff" }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: P.axis }} />
                <Bar dataKey="logged" name="Enquiries" fill={P.indigo} radius={[6, 6, 0, 0]} barSize={26} />
                <Line type="monotone" dataKey="accepted" name="Won" stroke={P.green} strokeWidth={2.5} dot={{ r: 3.5, fill: P.green }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className={cn(card, "p-5")}>
          <H title={forHead ? "Team activity" : "Team performance"} sub="Enquiries logged and quotes priced, per person" right={forHead ? <Link href="/my-team" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--app-brand)] hover:underline">My team <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link> : undefined} />
          {data.team.length === 0 ? <p className="py-8 text-center text-sm text-[var(--app-ink-3)]">No activity in this period.</p> : (
            <ul className="space-y-3.5">
              {data.team.map((t) => (
                <li key={t.role + t.name}>
                  <div className="mb-1 flex items-center justify-between text-sm"><span className="font-semibold">{t.name}<span className={cn("ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold", t.role === "MARKETING" ? "bg-indigo-50 text-indigo-700" : "bg-emerald-50 text-emerald-600")}>{t.role === "MARKETING" ? "logged" : "priced"}</span></span><span className="tnum text-xs text-[var(--app-ink-2)]">{t.count}{t.hours !== null ? <span className="ml-2 text-[var(--app-ink-3)]">avg {t.hours >= 48 ? `${Math.round(t.hours / 24)}d` : `${t.hours}h`}</span> : null}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#eceef5]"><div className={cn("h-full rounded-full", t.role === "MARKETING" ? "bg-indigo-500" : "bg-emerald-500")} style={{ width: `${(t.count / maxTeam) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Every enquiry, read-only */}
      <div className="mt-4"><LatestEnquiries division={division} dateFrom={from} dateTo={to} organization={organization} /></div>

      {/* Every client response, with the remarks and who recorded them */}
      <section className={cn(card, "mt-4 p-5")}>
        <H title="Client feedback and reasons" sub={`What clients said and why, last ${data.days} days`} right={<span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">{data.feedback.length}</span>} />
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter client feedback">
          <button type="button" onClick={() => setFbFilter("")} aria-pressed={!fbFilter} className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-[#e8e8f6]", !fbFilter ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-[var(--app-ink-2)] hover:bg-[#f3f3ff]")}>All {data.feedback.length}</button>
          {(["ACCEPTED", "NEGOTIATING", "DECLINED", "CANT_PROCEED"] as const).map((r) => (
            <button type="button" key={r} onClick={() => setFbFilter(fbFilter === r ? "" : r)} aria-pressed={fbFilter === r} className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold transition-shadow", FB_STYLE[r], fbFilter === r ? "ring-2 ring-indigo-600" : "hover:ring-1 hover:ring-current")}>{FB_LABEL[r]} {data.feedback.filter((f) => f.response === r).length}</button>
          ))}
        </div>
        {(() => {
          const shown = data.feedback.filter((f) => !fbFilter || f.response === fbFilter);
          if (shown.length === 0) return <p className="py-4 text-sm text-[var(--app-ink-3)]">{data.feedback.length === 0 ? "No client feedback in this period." : `No ${FB_LABEL[fbFilter as keyof typeof FB_LABEL] ?? ""} responses in this period.`}</p>;
          return (
          <ul className="space-y-2.5">
            {[...shown].sort((a, b) => Number(b.response === "CANT_PROCEED") - Number(a.response === "CANT_PROCEED")).map((f, i) => (
              <li key={`${f.orderId}-${f.at}-${i}`}>
                <Link href={`/orders/${f.orderId}`} className="block rounded-xl border border-[#e8e8f6] bg-white px-4 py-3 transition-colors hover:bg-[#f3f3ff]">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{f.orderNumber} · {f.client}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", FB_STYLE[f.response])}>{FB_LABEL[f.response]}</span>
                    {f.reason ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">{f.reason}</span> : null}
                    <span className="text-[11px] text-[var(--app-ink-3)]">{f.division} · {new Date(f.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
                  </span>
                  <span className="mt-1 block whitespace-pre-wrap text-sm text-[var(--app-ink-2)]">{f.details || "No remarks."}</span>
                  <span className="mt-1 block text-[11px] text-[var(--app-ink-3)]">Remarks by {f.by}</span>
                </Link>
              </li>
            ))}
          </ul>
          );
        })()}
      </section>

      {/* Attention, clients, activity */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className={cn(card, "p-5")}>
          <H title="Needs your attention" sub="Stuck for too long" right={<Siren className="h-4 w-4 text-rose-600" aria-hidden />} />
          {data.attention.length === 0 ? <p className="py-6 text-sm text-emerald-600">Nothing is stuck. All moving.</p> : (
            <ul className="space-y-2.5">
              {data.attention.map((a) => (
                <li key={`${a.id}-${a.kind}`}>
                  <Link href={`/orders/${a.id}`} className="flex items-center gap-3 rounded-xl border border-[#e8e8f6] bg-white px-3 py-2.5 transition-colors hover:bg-[#f3f3ff]">
                    <span className={cn("shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold", a.kind === "No price yet" ? "bg-amber-50 text-amber-600" : "bg-sky-50 text-sky-600")}>{a.days}d</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.orderNumber} · {a.client}</span><span className="block text-[11px] text-[var(--app-ink-3)]">{a.kind} · {a.division}</span></span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--app-ink-3)]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={cn(card, "p-5")}>
          <H title="Top clients" sub="By enquiries in the period" />
          {data.topClients.length === 0 ? <p className="py-6 text-sm text-[var(--app-ink-3)]">No clients yet.</p> : (
            <ul className="space-y-3">
              {data.topClients.map((cl, i) => (
                <li key={cl.name} className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{cl.name}</span><span className="text-[11px] text-[var(--app-ink-3)]">{cl.accepted} won</span></span>
                  <span className="tnum text-sm font-bold">{cl.count}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-[#e8e8f6] bg-white p-3">
            <FlaskConical className="h-5 w-5 shrink-0 text-[var(--app-brand)]" aria-hidden />
            <p className="text-xs text-[var(--app-ink-2)]"><b className="tnum">{data.samples.requested}</b> sample requests, <b className="tnum">{data.samples.sent}</b> sent{data.samples.avgDaysToSend !== null ? <>, <b className="tnum">{data.samples.avgDaysToSend}</b> days on average to send</> : null}.</p>
          </div>
        </section>
        <section className={cn(card, "p-5")}>
          <H title="Live activity" sub={forHead ? "Latest across your divisions" : "Latest across all divisions"} />
          <ol className="relative space-y-4 border-l border-[#e8e8f6] pl-4">
            {data.activity.map((a) => (
              <li key={a.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-white" />
                <p className="text-sm font-semibold leading-snug">{a.title}</p>
                <p className="text-xs text-[var(--app-ink-3)]"><Link href={`/orders/${a.orderId}`} className="font-bold text-[var(--app-brand)] hover:underline">{a.orderNumber}</Link> · {a.client}</p>
                <p className="text-[11px] text-[var(--app-ink-3)]">{a.actor} · {fmtDateTime(a.at)}</p>
              </li>
            ))}
            {data.activity.length === 0 ? <li className="text-sm text-[var(--app-ink-3)]">No activity yet.</li> : null}
          </ol>
        </section>
      </div>
    </div>
  );
}

/** The one thing a Division head should do next: chase what's stuck, or know that nothing is. */
function HeadNextStep({ data, className }: { data: Data; className?: string }) {
  const { noPrice, silent } = data.attentionCounts;
  const oldest = data.attention[0];
  if (oldest) {
    const parts = [
      noPrice ? `${noPrice} ${noPrice === 1 ? "has" : "have"} waited 3+ days for a price` : null,
      silent ? `${silent} ${silent === 1 ? "has" : "have"} had no client reply for 10+ days` : null,
    ].filter(Boolean).join(", and ");
    const n = noPrice + silent;
    return <NextStep className={className} title={`${n} ${n === 1 ? "enquiry needs" : "enquiries need"} a follow-up`} description={`${parts}. Open the oldest and chase whoever is handling it.`} actionLabel={`Open ${oldest.orderNumber}`} actionHref={`/orders/${oldest.id}`} secondary={<Link href="/orders" className="text-sm font-semibold text-[var(--app-brand)] hover:underline">See all enquiries</Link>} />;
  }
  if (data.openBook.needsPricing || data.openBook.waiting) {
    return <NextStep className={className} tone="wait" title="Nothing is stuck. Work is moving." description={`${data.openBook.needsPricing} enquiries are waiting for a price and ${data.openBook.waiting} for the client, all within normal time.`} actionLabel="See open enquiries" actionHref="/orders?status=PLACED" />;
  }
  return <NextStep className={className} tone="done" eyebrow="All caught up" title="Every enquiry in your divisions is priced and answered" description="New enquiries will show up here." actionLabel="Open enquiries" actionHref="/orders" />;
}
