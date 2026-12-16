"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Loader2, ScrollText, Search, Users, X } from "lucide-react";
import { api, fmtDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/roles";
import { EmptyState, PageHeader, Panel, PanelSkeleton } from "@/components/ui/panel";
import { selectClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type Log = { id: number; userId: number | null; userName: string; userRole: string | null; category: string; action: string; entityType: string | null; entityId: number | null; entityLabel: string | null; detail: string | null; ipAddress: string | null; createdAt: string };
type Data = { logs: Log[]; total: number; page: number; pageSize: number; people: { id: number; name: string; count: number }[] };

const CATEGORIES = [
  { key: "", label: "All activity" }, { key: "AUTH", label: "Sign-ins" }, { key: "ENQUIRY", label: "Enquiries" },
  { key: "TEAM", label: "Team" }, { key: "DIVISION", label: "Divisions" }, { key: "ORGANIZATION", label: "Organizations" }, { key: "ACCESS", label: "Access requests" },
  { key: "USERS", label: "Active users" },
];
const TONE: Record<string, string> = {
  AUTH: "bg-[var(--app-surface-sunk)] text-[var(--app-ink-2)] border-[var(--app-line)]",
  ENQUIRY: "bg-[var(--app-brand-tint)] text-[var(--app-brand)] border-[var(--app-brand-line)]",
  TEAM: "bg-[var(--app-wait-bg)] text-[var(--app-wait-ink)] border-[var(--app-wait-line)]",
  DIVISION: "bg-[var(--app-done-bg)] text-[var(--app-done-ink)] border-[var(--app-done-line)]",
  ACCESS: "bg-[var(--app-act-bg)] text-[var(--app-act-ink)] border-[var(--app-act-line)]",
};
const pretty = (a: string) => a.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

type ActiveUser = {
  id: number; name: string; email: string; employeeCode: string | null; role: string; divisions: string[];
  lastLogin: { at: string; ip: string | null; device: string | null } | null;
  lastAction: { at: string; action: string; on: string | null } | null;
};

const useActiveUsers = () => useQuery({ queryKey: ["audit-users"], queryFn: () => api<{ users: ActiveUser[] }>("/api/audit/users"), staleTime: 30_000 });
/** Same matching as the server-side Excel export, so the download is exactly what's on screen. */
const matchUser = (u: ActiveUser, q: string) => {
  const term = q.trim().toLowerCase();
  return !term || [u.name, u.email, u.employeeCode ?? "", roleLabel(u.role as never), ...u.divisions].some((v) => v.toLowerCase().includes(term));
};

/** Only Active accounts (Closed / deactivated people are left out), most recently active first. */
function ActiveUsers({ q, setQ, onShowActivity }: { q: string; setQ: (v: string) => void; onShowActivity: (id: number) => void }) {
  const { data, isLoading } = useActiveUsers();
  const term = q.trim();
  const all = data?.users ?? [];
  const users = all.filter((u) => matchUser(u, q));
  const never = all.filter((u) => !u.lastLogin).length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--app-line-soft)] px-4 pb-4">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-3)]" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, role or division" aria-label="Search active users"
            className="h-10 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-sunk)] pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20" />
        </div>
        {data ? (
          <p className="text-xs text-[var(--app-ink-3)]">
            <span className="tnum font-bold text-[var(--app-ink)]">{all.length}</span> active users. Closed people aren&apos;t listed.
            {never ? <> <span className="font-semibold text-[var(--app-act-ink)]">{never} never signed in.</span></> : null}
          </p>
        ) : null}
      </div>
      {isLoading ? <PanelSkeleton className="m-4 h-64" /> : !users.length ? (
        <EmptyState icon={Users} title={term ? "No one matches" : "No active users"} description={term ? "Try a different name, role or division." : "Add people on the Team page."} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead><tr className="bg-[var(--app-surface-sunk)] text-left text-[11px] font-bold uppercase tracking-wide text-[var(--app-ink-3)]"><th className="px-5 py-3">Person</th><th className="px-3 py-3">Divisions</th><th className="px-3 py-3">Last sign-in</th><th className="px-3 py-3">Latest action</th><th className="px-5 py-3"><span className="sr-only">Activity</span></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-[var(--app-line-soft)] align-top hover:bg-[var(--app-surface-sunk)]">
                  <td className="px-5 py-3.5">
                    <span className="font-semibold text-[var(--app-ink)]">{u.name}</span>
                    <span className="block text-[11px] text-[var(--app-ink-3)]">{roleLabel(u.role as never)}{u.employeeCode ? ` · ${u.employeeCode}` : ""}</span>
                    <span className="block text-[11px] text-[var(--app-ink-3)]">{u.email}</span>
                  </td>
                  <td className="px-3 py-3.5">
                    {u.divisions.length ? <div className="flex max-w-[14rem] flex-wrap gap-1">{u.divisions.map((d) => <span key={d} className="rounded-full bg-[var(--app-brand-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--app-brand)]">{d}</span>)}</div>
                      : <span className="text-xs text-[var(--app-ink-3)]">{u.role === "MARKETING" || u.role === "SALES" || u.role === "HEAD" ? "No division yet" : "All divisions"}</span>}
                  </td>
                  <td className="px-3 py-3.5">
                    {u.lastLogin ? (
                      <>
                        <span className="tnum whitespace-nowrap text-[var(--app-ink-2)]">{fmtDateTime(u.lastLogin.at)}</span>
                        <span className="block text-[11px] text-[var(--app-ink-3)]">{[u.lastLogin.device, u.lastLogin.ip].filter(Boolean).join(" · ") || "—"}</span>
                      </>
                    ) : <span className="inline-block rounded-full border border-[var(--app-act-line)] bg-[var(--app-act-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--app-act-ink)]">Never signed in</span>}
                  </td>
                  <td className="px-3 py-3.5">
                    {u.lastAction ? (
                      <>
                        <span className="text-[var(--app-ink-2)]">{pretty(u.lastAction.action)}{u.lastAction.on ? <span className="text-[var(--app-ink-3)]"> · {u.lastAction.on}</span> : null}</span>
                        <span className="tnum block text-[11px] text-[var(--app-ink-3)]">{fmtDateTime(u.lastAction.at)}</span>
                      </>
                    ) : <span className="text-xs text-[var(--app-ink-3)]">Nothing recorded yet</span>}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right">
                    {u.lastAction ? <button onClick={() => onShowActivity(u.id)} className="text-xs font-semibold text-[var(--app-brand)] hover:underline">See activity</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function AuditPage() {
  const [q, setQ] = useState("");
  const [userId, setUserId] = useState("");
  const [category, setCategory] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const qs = new URLSearchParams({ page: String(page) });
  if (q.trim()) qs.set("q", q.trim());
  if (userId) qs.set("userId", userId);
  if (category) qs.set("category", category);
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const showUsers = category === "USERS";
  const [usersQ, setUsersQ] = useState("");
  const { data: usersData } = useActiveUsers();
  const { data, isLoading } = useQuery({ queryKey: ["audit", q, userId, category, from, to, page], queryFn: () => api<Data>(`/api/audit?${qs}`), placeholderData: keepPreviousData, staleTime: 10_000, enabled: !showUsers });
  const usersShown = showUsers ? (usersData?.users ?? []).filter((u) => matchUser(u, usersQ)).length : 0;
  const downloadCount = showUsers ? usersShown : data?.total ?? 0;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const exp = new URLSearchParams(qs);
      exp.delete("page");
      const usersExp = new URLSearchParams(usersQ.trim() ? { q: usersQ.trim() } : {});
      const res = await fetch(showUsers ? `/api/audit/users/export?${usersExp}` : `/api/audit/export?${exp}`);
      if (!res.ok) throw new Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `${showUsers ? "active-users" : "audit-log"}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      setExportError("Couldn't prepare the download. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  const filtered = !!(q.trim() || userId || category || from || to);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data && data.total ? (page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.total, page * data.pageSize) : 0;

  return (
    <>
      <PageHeader title="Audit log" description="Everything each person did, and when. Only you can see this.">
        <div className="flex flex-col items-end gap-1">
          <button onClick={download} disabled={exporting || !downloadCount}
            title={showUsers ? (usersQ.trim() ? "Downloads only the active users matching your search" : "Downloads every active user (closed people are left out)") : filtered ? "Downloads only the entries matching your filters" : "Downloads every entry"}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--app-line)] bg-white px-4 text-sm font-semibold text-[var(--app-ink)] shadow-sm transition-colors hover:bg-[var(--app-surface-sunk)] focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20 disabled:cursor-not-allowed disabled:opacity-50">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4 text-[var(--app-brand)]" aria-hidden />}
            {exporting ? "Preparing…" : "Download Excel"}
            {!exporting && downloadCount ? <span className="tnum rounded-md bg-[var(--app-surface-sunk)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--app-ink-3)]">{downloadCount}</span> : null}
          </button>
          {exportError ? <p role="alert" className="text-xs font-semibold text-red-600">{exportError}</p> : null}
        </div>
      </PageHeader>
      <Panel>
        <div className={cn("space-y-3 p-4", !showUsers && "border-b border-[var(--app-line-soft)]")}>
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button key={c.key} role="tab" aria-selected={category === c.key} onClick={() => reset(setCategory)(c.key)}
                className={cn("rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors", category === c.key ? "bg-[var(--app-brand)] text-white" : "bg-[var(--app-surface-sunk)] text-[var(--app-ink-2)] hover:bg-[var(--app-line-soft)]")}>{c.label}</button>
            ))}
          </div>
          {showUsers ? null : <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-3)]" aria-hidden />
              <input value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Search person, action, enquiry or detail" aria-label="Search audit log"
                className="h-10 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-sunk)] pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20" />
            </div>
            <select aria-label="Person" value={userId} onChange={(e) => reset(setUserId)(e.target.value)} className={cn(selectClass, "w-48")}>
              <option value="">Everyone</option>
              {data?.people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.count})</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--app-ink-3)]">From <input type="date" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} className="h-10 rounded-xl border border-[var(--app-line)] bg-white px-2.5 text-sm text-[var(--app-ink)]" /></label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--app-ink-3)]">To <input type="date" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} className="h-10 rounded-xl border border-[var(--app-line)] bg-white px-2.5 text-sm text-[var(--app-ink)]" /></label>
            {filtered ? <button onClick={() => { setQ(""); setUserId(""); setCategory(""); setFrom(""); setTo(""); setPage(1); }} className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[var(--app-ink-3)] hover:bg-[var(--app-surface-sunk)]"><X className="h-3.5 w-3.5" />Clear</button> : null}
          </div>}
        </div>

        {showUsers ? <ActiveUsers q={usersQ} setQ={setUsersQ} onShowActivity={(id) => { setCategory(""); setUserId(String(id)); setQ(""); setFrom(""); setTo(""); setPage(1); }} /> : <>

        {isLoading && !data ? <PanelSkeleton className="m-4 h-64" /> : !data?.logs.length ? (
          <EmptyState icon={ScrollText} title={filtered ? "No activity matches" : "No activity recorded yet"} description={filtered ? "Try a different person, date range or search." : "Sign-ins and changes will be recorded here from now on."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead><tr className="bg-[var(--app-surface-sunk)] text-left text-[11px] font-bold uppercase tracking-wide text-[var(--app-ink-3)]"><th className="px-5 py-3">When</th><th className="px-3 py-3">Person</th><th className="px-3 py-3">Action</th><th className="px-3 py-3">On</th><th className="px-3 py-3">Detail</th><th className="px-5 py-3">IP</th></tr></thead>
              <tbody>
                {data.logs.map((l) => (
                  <tr key={l.id} className="border-t border-[var(--app-line-soft)] align-top hover:bg-[var(--app-surface-sunk)]">
                    <td className="tnum whitespace-nowrap px-5 py-3.5 text-[var(--app-ink-2)]">{fmtDateTime(l.createdAt)}</td>
                    <td className="px-3 py-3.5"><span className="font-semibold text-[var(--app-ink)]">{l.userName}</span>{l.userRole ? <span className="block text-[11px] text-[var(--app-ink-3)]">{roleLabel(l.userRole as never)}</span> : null}</td>
                    <td className="px-3 py-3.5"><span className={cn("inline-block whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold", TONE[l.category] ?? TONE.AUTH)}>{pretty(l.action)}</span></td>
                    <td className="whitespace-nowrap px-3 py-3.5">{l.entityType === "Order" && l.entityId ? <Link href={`/orders/${l.entityId}`} className="font-bold text-[var(--app-brand)] hover:underline">{l.entityLabel}</Link> : <span className="text-[var(--app-ink-2)]">{l.entityLabel ?? "—"}</span>}</td>
                    <td className="max-w-xs px-3 py-3.5 text-[var(--app-ink-2)]"><span className="line-clamp-2">{l.detail ?? "—"}</span></td>
                    <td className="tnum whitespace-nowrap px-5 py-3.5 text-xs text-[var(--app-ink-3)]">{l.ipAddress ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--app-line-soft)] px-5 py-3 text-sm">
            <p className="tnum text-[var(--app-ink-3)]">Showing {first}–{last} of {data.total}</p>
            <div className="flex items-center gap-1">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label="Previous page" className="rounded-lg border border-[var(--app-line)] p-2 hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
              <span className="tnum px-3 text-xs font-semibold text-[var(--app-ink-2)]">Page {page} of {pages}</span>
              <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} aria-label="Next page" className="rounded-lg border border-[var(--app-line)] p-2 hover:bg-[var(--app-surface-sunk)] disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        ) : null}
        </>}
      </Panel>
    </>
  );
}
