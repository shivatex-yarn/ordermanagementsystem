"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Download, Loader2 } from "lucide-react";
import { api } from "@/lib/format";
import { EmptyState, PageHeader, Panel, PanelSkeleton } from "@/components/ui/panel";

type Row = { id: number; name: string; email: string; active: boolean; inactivity: number; followup: number; total: number };
type Data = { people: Row[]; totals: { people: number; inactivity: number; followup: number } };

export default function RemindersPage() {
  const { data, isLoading } = useQuery({ queryKey: ["reminders"], queryFn: () => api<Data>("/api/reminders"), staleTime: 10_000 });
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setExporting(true);
    setError("");
    try {
      const res = await fetch("/api/reminders/export");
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
  return (
    <>
      <PageHeader title="Reminder emails" description="How many reminder emails each person has received. Download the full log for the details.">
        <div className="flex flex-col items-end gap-1">
          <button onClick={download} disabled={exporting || !t?.people}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--app-line)] bg-white px-4 text-sm font-semibold text-[var(--app-ink)] shadow-sm transition-colors hover:bg-[var(--app-surface-sunk)] focus:outline-none focus:ring-2 focus:ring-[var(--app-brand)]/20 disabled:cursor-not-allowed disabled:opacity-50">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4 text-[var(--app-brand)]" aria-hidden />}
            {exporting ? "Preparing…" : "Download logs"}
          </button>
          {error ? <p role="alert" className="text-xs font-semibold text-red-600">{error}</p> : null}
        </div>
      </PageHeader>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[["People reminded", t?.people], ["No-enquiry reminders sent", t?.inactivity], ["Incomplete-enquiry follow-ups sent", t?.followup]].map(([label, n]) => (
          <Panel key={label as string} className="p-5">
            <p className="text-xs font-semibold text-[var(--app-ink-3)]">{label}</p>
            <p className="tnum mt-1 text-3xl font-extrabold tracking-tight text-[var(--app-ink)]">{n ?? "—"}</p>
          </Panel>
        ))}
      </div>

      <Panel>
        {isLoading && !data ? <PanelSkeleton className="m-4 h-64" /> : !data?.people.length ? (
          <EmptyState icon={BellRing} title="No reminder emails sent yet" description="People who receive a reminder will be listed here with how many they have received." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="bg-[var(--app-surface-sunk)] text-left text-[11px] font-bold uppercase tracking-wide text-[var(--app-ink-3)]">
                <th className="px-5 py-3">Person</th><th className="px-3 py-3 text-right align-top">No-enquiry reminders<span className="mt-1 block text-[11px] font-medium normal-case tracking-normal text-[var(--app-ink-3)]">Sent when a person has created no new enquiry for 25+ days</span></th><th className="px-3 py-3 text-right align-top">Incomplete-enquiry follow-ups<span className="mt-1 block text-[11px] font-medium normal-case tracking-normal text-[var(--app-ink-3)]">Sent when an enquiry still has no price or sample details after 30 days</span></th><th className="px-5 py-3 text-right">Total</th>
              </tr></thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--app-line-soft)] hover:bg-[var(--app-surface-sunk)]">
                    <td className="px-5 py-3.5"><span className="font-semibold text-[var(--app-ink)]">{p.name}</span>{!p.active ? <span className="ml-2 text-[11px] text-[var(--app-ink-3)]">inactive</span> : null}<span className="block text-xs text-[var(--app-ink-3)]">{p.email}</span></td>
                    <td className="tnum px-3 py-3.5 text-right text-[var(--app-ink-2)]">{p.inactivity}</td>
                    <td className="tnum px-3 py-3.5 text-right text-[var(--app-ink-2)]">{p.followup}</td>
                    <td className="tnum px-5 py-3.5 text-right font-bold text-[var(--app-ink)]">{p.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
