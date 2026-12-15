"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, FlaskConical, MessageSquareQuote, Plus, Search, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, fmtDate, fmtMoney } from "@/lib/format";
import { Panel, PageHeader, EmptyState, PanelSkeleton } from "@/components/ui/panel";
import { NextStep } from "@/components/ui/guidance";
import { StatusPill } from "@/components/ui/status-pill";
import { buttonVariants } from "@/components/ui/button";
import { selectClass } from "@/components/ui/field";
import { canCreateEnquiry, isDivisionScoped, seesClientFeedback } from "@/lib/roles";
import { ExportMenu } from "@/components/export-menu";
import { cn } from "@/lib/utils";

type Row = {
  id: number;
  orderNumber: string;
  status: string;
  enquiryDate: string;
  customerName: string;
  companyName: string | null;
  productDetails: string | null;
  isSample: boolean;
  justEnquiry: boolean;
  sampleSentAt: string | null;
  pricePerUnit: string | null;
  priceUnit: string | null;
  clientResponse: string | null;
  feedback?: { reason: string | null; text: string; by: string; at: string | null } | null;
  division: { id: number; name: string };
  createdBy: { name: string };
};
type Data = { orders: Row[]; total: number; page: number; pageSize: number; counts: Record<string, number> };

const FB_LABEL = { ACCEPTED: "Accepted", NEGOTIATING: "Negotiating", DECLINED: "Declined", CANT_PROCEED: "Accepted, can't proceed" } as const;
const FB_STYLE = { ACCEPTED: "bg-emerald-50 text-emerald-700", NEGOTIATING: "bg-amber-50 text-amber-700", DECLINED: "bg-slate-100 text-slate-600", CANT_PROCEED: "bg-rose-50 text-rose-700" } as const;
const FB_EDGE = { ACCEPTED: "border-l-emerald-500", NEGOTIATING: "border-l-amber-500", DECLINED: "border-l-slate-400", CANT_PROCEED: "border-l-rose-500" } as const;
const initials = (name: string) => name.split(/[\s/]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

const TABS = [
  { key: "", label: "All" },
  { key: "PLACED", label: "Needs pricing" },
  { key: "PRICED", label: "Waiting for client" },
  { key: "ENQUIRY", label: "Enquiry only" },
  { key: "CANT_PROCEED", label: "Can't proceed" },
  { key: "CLOSED", label: "Closed" },
  { key: "CANCELLED", label: "Cancelled" },
];

function List() {
  const { user } = useAuth();
  const sp = useSearchParams();
  const [status, setStatus] = useState(sp.get("status") ?? "");
  const [division, setDivision] = useState("");
  const [organization, setOrganization] = useState("");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  // From My team: "Show them" opens the list limited to one person's enquiries.
  const [owner, setOwner] = useState(sp.get("ownerId") ? { id: sp.get("ownerId")!, name: sp.get("owner") ?? "this person" } : null);
  const change = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(1); };

  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  if (division) qs.set("divisionId", division);
  if (organization) qs.set("organizationId", organization);
  if (q.trim()) qs.set("q", q.trim());
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (owner) qs.set("ownerId", owner.id);
  const exportQuery = qs.toString();
  qs.set("page", String(page));
  const { data, isLoading } = useQuery({
    queryKey: ["orders", status, division, organization, q, from, to, owner?.id, page],
    queryFn: () => api<Data>(`/api/orders?${qs}`),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const counts = data?.counts ?? {};
  const total = Object.entries(counts).reduce((a, [k, b]) => (k === "ENQUIRY" || k === "CANT_PROCEED" ? a : a + b), 0);
  const filtered = !!(status || division || organization || q.trim() || from || to || owner);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 10)));
  const firstRow = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const lastRow = data ? Math.min(data.total, data.page * data.pageSize) : 0;
  const role = user?.role;
  const divisions = user?.divisions ?? [];
  const canFilterOrg = role === "SUPER_ADMIN" || role === "MANAGING_DIRECTOR" || role === "ACCOUNTS";
  const { data: og } = useQuery({ queryKey: ["organizations"], queryFn: () => api<{ organizations: { id: number; name: string }[] }>("/api/organizations"), enabled: canFilterOrg, staleTime: 60_000 });
  const organizations = og?.organizations ?? [];
  const viewer = role === "ACCOUNTS" || role === "MANAGING_DIRECTOR" || role === "HEAD";
  const isMd = seesClientFeedback(role);
  // Someone who only works in one division doesn't need a Division column repeating it on every row.
  const showDivision = !isDivisionScoped(role) || divisions.length !== 1;

  let next: React.ReactNode = null;
  if (user && data) {
    if (canCreateEnquiry(role) && role === "MARKETING") {
      next = divisions.length === 0 ? (
        <NextStep tone="wait" title="You aren't mapped to a division yet" description="Ask the admin to map you to a division, or request access, then you can log enquiries." actionLabel="Request division access" actionHref="/divisions" />
      ) : (
        counts.PLACED ? (
          <NextStep title={`${counts.PLACED} enquiries need your pricing`} description="Open one, add the price, then record the sample and client feedback as they happen." actionLabel="Show them" onAction={() => { setStatus("PLACED"); setPage(1); }} />
        ) : counts.PRICED ? (
          <NextStep tone="wait" title={`${counts.PRICED} priced enquiries are waiting for the client`} description="Record what the client says as soon as you hear back." actionLabel="Show them" onAction={() => { setStatus("PRICED"); setPage(1); }} />
        ) : (
          <NextStep title="Log the next client enquiry" description="Enter the client, pick the division and say whether it's a sample." actionLabel="New enquiry" actionHref="/orders/new" />
        )
      );
    } else if (role === "HEAD" && divisions.length === 0) {
      next = <NextStep tone="wait" title="You aren't mapped to a division yet" description="Ask the admin to map the divisions you head. Their enquiries will show up here." />;
    } else if (role === "SALES") {
      next = counts.PLACED ? (
        <NextStep title={`${counts.PLACED} enquiries need your pricing`} description="Open one, add the price, then record the sample and client feedback as they happen." actionLabel="Show them" onAction={() => { setStatus("PLACED"); setPage(1); }} />
      ) : counts.PRICED ? (
        <NextStep tone="wait" title={`${counts.PRICED} priced enquiries are waiting for the client`} description="Record what the client says as soon as you hear back." actionLabel="Show them" onAction={() => { setStatus("PRICED"); setPage(1); }} />
      ) : (
        <NextStep tone="done" eyebrow="All caught up" title="Nothing needs your pricing right now" description="New enquiries from Marketing will show up here." />
      );
    }
  }

  return (
    <>
      <PageHeader title="Enquiries" description={total ? `${total} enquiries across ${isDivisionScoped(role) ? "your divisions" : "all divisions"}.${viewer ? " Read-only." : ""}` : "Every client enquiry, from first call to feedback."}>
        {user ? <ExportMenu query={exportQuery} generatedBy={user.name} filters={[
          ...(status ? [`Status: ${TABS.find((t) => t.key === status)?.label}`] : []),
          ...(division ? [`Division: ${divisions.find((d) => String(d.id) === division)?.name ?? division}`] : []),
          ...(organization ? [`Organization: ${organizations.find((o) => String(o.id) === organization)?.name ?? organization}`] : []),
          ...(from ? [`From ${from}`] : []),
          ...(to ? [`To ${to}`] : []),
          ...(q.trim() ? [`Search: "${q.trim()}"`] : []),
        ]} /> : null}
        {role === "MARKETING" || role === "SUPER_ADMIN" ? (
          <Link href="/orders/new" className={buttonVariants()}><Plus className="h-4 w-4" /> New enquiry</Link>
        ) : null}
      </PageHeader>

      {next}
      {owner ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-[var(--app-ink-2)]">Showing enquiries handled by</span>
          <button type="button" onClick={() => { setOwner(null); setPage(1); }} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--app-brand-tint)] px-3 py-1 text-xs font-bold text-[var(--app-brand)] hover:bg-[var(--app-brand-line)]" aria-label={`Stop filtering by ${owner.name}`}>{owner.name} <span aria-hidden>✕</span></button>
        </div>
      ) : null}

      <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--app-line-soft)] p-4">
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {TABS.map((t) => {
              const n = t.key ? counts[t.key] ?? 0 : total;
              const on = status === t.key;
              return (
                <button key={t.key} role="tab" aria-selected={on} onClick={() => { setStatus(t.key); setPage(1); }}
                  className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors", on ? "bg-[var(--app-brand)] text-white" : "bg-[var(--app-surface-sunk)] text-[var(--app-ink-2)] hover:bg-[var(--app-line-soft)]")}>
                  {t.label} <span className={on ? "text-white/80" : "text-[var(--app-ink-3)]"}>{n}</span>
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {divisions.length > 1 ? (
              <select aria-label="Division" value={division} onChange={(e) => change(setDivision)(e.target.value)} className={cn(selectClass, "w-44")}>
                <option value="">All divisions</option>
                {divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            ) : null}
            {canFilterOrg && organizations.length > 0 ? (
              <select aria-label="Organization" value={organization} onChange={(e) => change(setOrganization)(e.target.value)} className={cn(selectClass, "w-48")}>
                <option value="">All organizations</option>
                {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            ) : null}
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--app-ink-3)]">From
              <input type="date" value={from} max={to || undefined} onChange={(e) => change(setFrom)(e.target.value)} aria-label="From date" className="h-10 rounded-xl border border-[var(--app-line)] bg-white px-2.5 text-sm text-[var(--app-ink)]" />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--app-ink-3)]">To
              <input type="date" value={to} min={from || undefined} onChange={(e) => change(setTo)(e.target.value)} aria-label="To date" className="h-10 rounded-xl border border-[var(--app-line)] bg-white px-2.5 text-sm text-[var(--app-ink)]" />
            </label>
            <div className="relative min-w-[12rem] flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-3)]" aria-hidden />
              <input value={q} onChange={(e) => change(setQ)(e.target.value)} placeholder="Search client, product or enquiry no." aria-label="Search enquiries"
                className="h-10 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-sunk)] pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20" />
            </div>
            {filtered ? (
              <button onClick={() => { setStatus(""); setDivision(""); setOrganization(""); setQ(""); setFrom(""); setTo(""); setOwner(null); setPage(1); }} className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[var(--app-ink-3)] hover:bg-[var(--app-surface-sunk)] hover:text-[var(--app-ink)]"><X className="h-3.5 w-3.5" />Clear</button>
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <PanelSkeleton className="m-4 h-64" />
        ) : !data?.orders.length ? (
          <EmptyState icon={Search} title={filtered ? "No enquiries match" : "No enquiries yet"}
            description={filtered ? "Try a different filter, or clear them all." : "Enquiries logged by Marketing appear here."}
            action={!q && !status && role === "MARKETING" ? <Link href="/orders/new" className={buttonVariants({ size: "sm" })}>Log the first enquiry</Link> : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className={cn("w-full text-sm", isMd ? "min-w-[880px]" : "min-w-[760px]")}>
              <thead>
                <tr className="bg-[var(--app-surface-sunk)] text-left text-[11px] font-bold uppercase tracking-wider text-[var(--app-ink-3)]">
                  <th className="whitespace-nowrap py-3 pl-5 pr-4">Enquiry</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Requirement</th>
                  {showDivision ? <th className="px-4 py-3">Division</th> : null}
                  <th className="whitespace-nowrap px-4 py-3">Price</th>
                  <th className="px-4 py-3">Status</th>
                  {isMd ? <th className="px-4 py-3">Client feedback</th> : null}
                  {viewer ? <th className="py-3 pl-4 pr-5"><span className="sr-only">Open</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className="group border-t border-[var(--app-line-soft)] align-top transition-colors hover:bg-[var(--app-surface-sunk)]/70">
                    <td className="whitespace-nowrap py-4 pl-5 pr-4">
                      <Link href={`/orders/${o.id}`} className="font-bold text-[var(--app-brand)] hover:underline">{o.orderNumber}</Link>
                      <span className="tnum mt-1 block text-xs text-[var(--app-ink-3)]">{fmtDate(o.enquiryDate)}</span>
                      {o.isSample || o.justEnquiry ? (
                        <span className="mt-2 flex flex-wrap gap-1">
                          {o.isSample ? <span className="inline-flex items-center gap-1 rounded-md bg-[var(--app-brand-tint)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--app-brand)]"><FlaskConical className="h-3 w-3" aria-hidden />Sample</span> : null}
                          {o.justEnquiry ? <span className="inline-flex items-center rounded-md bg-[var(--app-surface-sunk)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--app-ink-3)] ring-1 ring-inset ring-[var(--app-line)]">Enquiry only</span> : null}
                        </span>
                      ) : null}
                    </td>
                    <td className="min-w-[12rem] max-w-[16rem] px-4 py-4">
                      <span className="block font-semibold leading-snug text-[var(--app-ink)] [overflow-wrap:anywhere]">{o.companyName || o.customerName}</span>
                      {o.companyName ? <span className="mt-0.5 block text-xs leading-snug text-[var(--app-ink-3)]">{o.customerName}</span> : null}
                    </td>
                    <td className="min-w-[9rem] max-w-[14rem] px-4 py-4 text-[var(--app-ink-2)]">
                      {o.productDetails ? <span className="line-clamp-3 break-words text-[13px] leading-snug" title={o.productDetails}>{o.productDetails}</span> : <span className="text-[var(--app-ink-3)]">—</span>}
                    </td>
                    {showDivision ? <td className="whitespace-nowrap px-4 py-4 text-[var(--app-ink-2)]">{o.division.name}</td> : null}
                    <td className="tnum whitespace-nowrap px-4 py-4">
                      {o.pricePerUnit ? <><span className="font-semibold text-[var(--app-ink)]">{fmtMoney(o.pricePerUnit)}</span><span className="text-xs text-[var(--app-ink-3)]"> / {o.priceUnit}</span></> : <span className="text-[var(--app-ink-3)]">Not priced</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4"><StatusPill status={o.status} size="sm" justEnquiry={o.justEnquiry} /></td>
                    {isMd ? (
                      <td className="w-[17rem] min-w-[15rem] px-4 py-3.5">
                        {o.clientResponse || o.feedback ? (
                          <div className={cn("rounded-lg border-l-[3px] bg-[var(--app-surface-sunk)] px-3 py-2", FB_EDGE[o.clientResponse as keyof typeof FB_EDGE] ?? "border-l-slate-300")}>
                            <div className="flex items-center justify-between gap-2">
                              <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", FB_STYLE[o.clientResponse as keyof typeof FB_STYLE] ?? FB_STYLE.NEGOTIATING)}>
                                <MessageSquareQuote className="h-3 w-3" aria-hidden />{FB_LABEL[o.clientResponse as keyof typeof FB_LABEL] ?? o.clientResponse ?? "Feedback"}
                              </span>
                              {o.feedback?.at ? <span className="tnum whitespace-nowrap text-[11px] text-[var(--app-ink-3)]">{fmtDate(o.feedback.at)}</span> : null}
                            </div>
                            {o.feedback?.reason ? <p className="mt-1.5 text-xs font-semibold text-rose-700">Reason: {o.feedback.reason}</p> : null}
                            {o.feedback?.text ? <p className="mt-1 line-clamp-3 break-words text-[13px] leading-snug text-[var(--app-ink)]" title={o.feedback.text}>{o.feedback.text}</p> : null}
                            {o.feedback?.by ? (
                              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--app-ink-3)]">
                                <span aria-hidden className="grid h-4 w-4 place-items-center rounded-full bg-[var(--app-brand-tint)] text-[8px] font-bold text-[var(--app-brand)]">{initials(o.feedback.by)}</span>
                                <span className="truncate">by <span className="font-semibold text-[var(--app-ink-2)]">{o.feedback.by}</span></span>
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap pt-0.5 text-xs text-[var(--app-ink-3)]"><Clock className="h-3.5 w-3.5" aria-hidden />Awaiting client reply</span>
                        )}
                      </td>
                    ) : null}
                    {viewer ? (
                      <td className="py-4 pl-4 pr-5 text-right">
                        <Link href={`/orders/${o.id}`} aria-label={`Open ${o.orderNumber}`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--app-brand)] ring-1 ring-inset ring-[var(--app-line)] transition-colors hover:bg-[var(--app-brand-tint)] group-hover:ring-[var(--app-brand-line)]">
                          Open<ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--app-line-soft)] px-5 py-3 text-sm">
            <p className="tnum text-[var(--app-ink-3)]">Showing {firstRow}–{lastRow} of {data.total}</p>
            <div className="flex items-center gap-1">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label="Previous page" className="rounded-lg border border-[var(--app-line)] p-2 text-[var(--app-ink-2)] hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
              <span className="tnum px-3 text-xs font-semibold text-[var(--app-ink-2)]">Page {page} of {pages}</span>
              <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} aria-label="Next page" className="rounded-lg border border-[var(--app-line)] p-2 text-[var(--app-ink-2)] hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        ) : null}
      </Panel>
    </>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={<PanelSkeleton className="h-64" />}><List /></Suspense>;
}
