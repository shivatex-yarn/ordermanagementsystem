"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, FlaskConical, Pencil } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, CLIENT_RESPONSES, fmtDate, fmtDateTime, fmtMoney, PRICE_UNITS, todayInput } from "@/lib/format";
import { Panel, PanelHeader, PageHeader, PanelSkeleton } from "@/components/ui/panel";
import { Callout, NextStep } from "@/components/ui/guidance";
import { StatusPill } from "@/components/ui/status-pill";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, FormError, selectClass, textareaClass } from "@/components/ui/field";
import { RequestTypeCards, type RequestKind } from "@/components/ui/request-type-cards";
import { canCreateEnquiry, canPrice } from "@/lib/roles";
import { CANT_PROCEED_REASONS } from "@/lib/feedback-options";
import { feedbackHistory } from "@/lib/feedback-history";
import { EnquiryStepper } from "@/components/enquiry-stepper";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Order = {
  id: number; divisionId: number; orderNumber: string; status: string; enquiryDate: string; /** Super admin only. */ createdAt?: string;
  customerName: string; companyName: string | null; customerPhone: string | null; customerEmail: string | null;
  customerAddress: string | null; gstNumber: string | null; gstCopyUrl: string | null;
  productDetails: string | null; isSample: boolean; justEnquiry: boolean;
  sampleSentAt: string | null; sampleCourierName: string | null; sampleTrackingId: string | null; sampleRemarks: string | null;
  pricePerUnit: string | null; priceUnit: string | null; quantity: string | null; paymentTerms: string | null;
  deliveryTime: string | null; pricingNotes: string | null; pricedAt: string | null; pricedBy: { name: string } | null;
  clientFeedback: string | null; clientResponse: string | null; clientFeedbackAt: string | null;
  cancellationReason: string | null;
  division: { id: number; name: string }; createdBy: { name: string };
  timelineEvents: { id: number; type?: string; metadata?: unknown; title: string; detail: string | null; createdAt: string; actor: { name: string } | null }[];
};

function Row({ k, v }: { k: string; v?: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-[var(--app-ink-3)]">{k}</dt>
      <dd className="text-right font-semibold text-[var(--app-ink)]">{v || <span className="font-normal text-[var(--app-ink-3)]">Not given</span>}</dd>
    </div>
  );
}

function useAction(orderId: number) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(path: string, json: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/orders/${orderId}/${path}`, { method: "POST", json });
      await Promise.all([qc.invalidateQueries({ queryKey: ["order", orderId] }), qc.invalidateQueries({ queryKey: ["orders"] })]);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, error, busy };
}

function PricingForm({ o }: { o: Order }) {
  const { run, error, busy } = useAction(o.id);
  const [f, setF] = useState({
    pricePerUnit: o.pricePerUnit ?? "", priceUnit: o.priceUnit ?? PRICE_UNITS[0], quantity: o.quantity ?? "",
    paymentTerms: o.paymentTerms ?? "", deliveryTime: o.deliveryTime ?? "", pricingNotes: o.pricingNotes ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  return (
    <form id="pricing" onSubmit={(e) => { e.preventDefault(); void run("pricing", f); }} className="space-y-5 p-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (INR)" optional={o.justEnquiry} htmlFor="pp"><Input id="pp" type="number" min="0" step="0.01" required={!o.justEnquiry} value={f.pricePerUnit} onChange={set("pricePerUnit")} placeholder="285.00" /></Field>
        <Field label="Per" htmlFor="pu">
          <select id="pu" className={selectClass} value={f.priceUnit} onChange={set("priceUnit")}>{PRICE_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
        </Field>
        <Field label="Quantity" optional htmlFor="q"><Input id="q" value={f.quantity} onChange={set("quantity")} placeholder="5,000 metres" /></Field>
        <Field label="Payment terms" optional htmlFor="pt"><Input id="pt" value={f.paymentTerms} onChange={set("paymentTerms")} placeholder="30 days" /></Field>
        <Field label="Delivery time" optional htmlFor="dt"><Input id="dt" value={f.deliveryTime} onChange={set("deliveryTime")} placeholder="2 weeks" /></Field>
        </div>
      <Field label="Pricing remarks" optional htmlFor="pn"><textarea id="pn" className={textareaClass} value={f.pricingNotes} onChange={set("pricingNotes")} placeholder="Anything the client or team should know about this price" /></Field>
      <FormError message={error} />
      <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? "Saving…" : o.pricedAt ? "Update pricing" : "Save pricing"}</Button></div>
    </form>
  );
}

function RemarksForm({ o }: { o: Order }) {
  const { run, error, busy } = useAction(o.id);
  const [text, setText] = useState(o.sampleRemarks ?? "");
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run("sample", { sampleRemarks: text }); }} className="space-y-4 p-5">
      <Field label="Remarks" required htmlFor="sr">
        <textarea id="sr" required className={textareaClass} value={text} onChange={(e) => setText(e.target.value)} placeholder={o.isSample ? "e.g. Sample sent by courier on Monday, client to confirm shade" : o.justEnquiry ? "e.g. Client only wanted a price, will decide next week" : "e.g. Full order, client wants delivery before month end"} />
      </Field>
      <FormError message={error} />
      <div className="flex justify-end"><Button type="submit" disabled={busy || !text.trim()}>{busy ? "Saving…" : o.sampleRemarks ? "Update remarks" : "Save remarks"}</Button></div>
    </form>
  );
}

function FeedbackForm({ o }: { o: Order }) {
  const { run, error, busy } = useAction(o.id);
  const [resp, setResp] = useState<string>(o.clientResponse ?? "");
  // Every save is a new entry, so start blank. Earlier entries stay in the history below.
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const cant = resp === "CANT_PROCEED";
  const options = o.justEnquiry ? [...CLIENT_RESPONSES.slice(0, 2), { value: "CANT_PROCEED", label: "Accepted, can't proceed", hint: "Client agreed, but we can't do it. Closes the enquiry." }, CLIENT_RESPONSES[2]] : CLIENT_RESPONSES;
  return (
    <form onSubmit={(e) => {
      e.preventDefault(); if (!resp) return;
      if (cant && !reason) { setLocalError("Choose why we can't proceed"); return; }
      if (cant && text.trim().length < 10) { setLocalError("Explain in a few words why we can't proceed"); return; }
      setLocalError(null);
      void run("feedback", { clientResponse: resp, clientFeedback: text, ...(cant ? { cantProceedReason: reason } : {}) });
    }} className="space-y-5 p-5">
      <Field label="How did the client respond?">
        <div className={cn("grid gap-2", options.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3")}>
          {options.map((r) => (
            <button type="button" key={r.value} aria-pressed={resp === r.value} onClick={() => setResp(r.value)}
              className={cn("rounded-xl border p-3 text-left transition-colors", resp === r.value ? "border-[var(--app-brand)] bg-[var(--app-brand-tint)]" : "border-[var(--app-line)] bg-white hover:border-[var(--app-brand-line)]")}>
              <span className="block text-sm font-bold text-[var(--app-ink)]">{r.label}</span>
              <span className="block text-[11px] text-[var(--app-ink-3)]">{r.hint}</span>
            </button>
          ))}
        </div>
      </Field>
      {cant ? (
        <Field label="Why can't we proceed?">
          <div className="flex flex-wrap gap-2">
            {CANT_PROCEED_REASONS.map((r) => (
              <button type="button" key={r} aria-pressed={reason === r} onClick={() => setReason(r)}
                className={cn("rounded-full border px-3 py-1.5 text-xs font-bold transition-colors", reason === r ? "border-[var(--app-brand)] bg-[var(--app-brand-tint)] text-[var(--app-brand)]" : "border-[var(--app-line)] bg-white text-[var(--app-ink-2)] hover:border-[var(--app-brand-line)]")}>{r}</button>
            ))}
          </div>
        </Field>
      ) : null}
      <Field label={cant ? "Details for the team" : "Client feedback"} htmlFor="cf"><textarea id="cf" required className={textareaClass} value={text} onChange={(e) => setText(e.target.value)} placeholder={cant ? "Explain why we can't proceed, so the team and the client record are clear" : "What did the client say about the price, sample or timing?"} /></Field>
      <FormError message={localError ?? error} />
      <div className="flex justify-end"><Button type="submit" disabled={busy || !resp}>{busy ? "Saving…" : "Save feedback"}</Button></div>
    </form>
  );
}

const RESP_STYLE: Record<string, string> = {
  ACCEPTED: "bg-[var(--app-done-bg)] text-[var(--app-done-ink)]",
  NEGOTIATING: "bg-[var(--app-act-bg)] text-[var(--app-act-ink)]",
  DECLINED: "bg-[var(--app-late-bg)] text-[var(--app-late-ink)]",
  CANT_PROCEED: "bg-[var(--app-surface-sunk)] text-[var(--app-ink-2)]",
};

/** All client feedback entries, newest first, each with its date and who recorded it. */
function FeedbackHistory({ o }: { o: Order }) {
  const entries = feedbackHistory(o.timelineEvents);
  if (!entries.length) return null;
  return (
    <ul className="divide-y divide-[var(--app-line-soft)] border-t border-[var(--app-line-soft)] px-5">
      {entries.map((e, i) => (
        <li key={i} className="space-y-1 py-3.5">
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--app-ink-3)]">
            <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide", RESP_STYLE[e.response])}>{e.response === "NEGOTIATING" ? "Negotiating" : e.response === "ACCEPTED" ? "Accepted" : e.response === "CANT_PROCEED" ? "Accepted, can't proceed" : "Declined"}</span>
            {fmtDateTime(e.at)} · {e.by}
          </p>
          <p className="whitespace-pre-wrap text-sm text-[var(--app-ink)]">{e.text || "No note."}</p>
        </li>
      ))}
    </ul>
  );
}

/** Declined enquiries can be reopened when the client comes back. */
function ReopenBar({ o }: { o: Order }) {
  const { run, error, busy } = useAction(o.id);
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-2 border-t border-[var(--app-line-soft)] p-5">
      <p className="text-sm text-[var(--app-ink-2)]">The client declined. If they come back, reopen it to record more feedback.</p>
      {sure ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => void run("reopen", {})}>{busy ? "Reopening…" : "Yes, reopen"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep closed</Button>
        </div>
      ) : <Button size="sm" variant="outline" onClick={() => setSure(true)}>Reopen enquiry</Button>}
      <FormError message={error} />
    </div>
  );
}

function DownloadMenu({ o, name, isAdmin }: { o: Order; name: string; isAdmin: boolean }) {
  const [busy, setBusy] = useState<"pdf" | "excel" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function go(kind: "pdf" | "excel") {
    setBusy(kind); setErr(null);
    try {
      const m = await import("@/lib/export-enquiry-detail");
      const detail = { ...o, createdAt: isAdmin ? o.createdAt : undefined } as unknown as import("@/lib/export-enquiry-detail").EnquiryDetail;
      if (kind === "pdf") await m.exportEnquiryPdf(detail, name); else await m.exportEnquiryExcel(detail, name);
    } catch (e) { setErr((e as Error).message || "Couldn't prepare the download"); } finally { setBusy(null); }
  }
  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={!!busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{busy ? "Preparing…" : "Download"}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => void go("pdf")}><FileText className="h-4 w-4 text-[var(--app-late-ink)]" />PDF</DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => void go("excel")}><FileSpreadsheet className="h-4 w-4 text-[var(--app-done-ink)]" />Excel (.xlsx)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {err ? <p role="alert" className="absolute right-0 top-11 z-10 w-60 rounded-xl border border-[var(--app-late-line)] bg-[var(--app-late-bg)] px-3 py-2 text-xs text-[var(--app-late-ink)]">{err}</p> : null}
    </div>
  );
}

function DeleteBox({ o }: { o: Order }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function del() {
    setError(null);
    try {
      await api(`/api/orders/${o.id}`, { method: "DELETE" });
      await Promise.all([qc.invalidateQueries({ queryKey: ["orders"] }), qc.invalidateQueries({ queryKey: ["dashboard"] }), qc.invalidateQueries({ queryKey: ["overview"] })]);
      router.push("/orders");
    } catch (e) { setError((e as Error).message); }
  }
  if (!confirm) return <button onClick={() => setConfirm(true)} className="text-xs font-semibold text-[var(--app-late-ink)] underline">Delete this enquiry</button>;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--app-late-line)] bg-[var(--app-late-bg)] p-4">
      <p className="text-sm text-[var(--app-late-ink)]">Delete <b>{o.orderNumber}</b> and its history for good? This can&apos;t be undone.</p>
      <FormError message={error} />
      <div className="flex gap-2"><Button variant="destructive" size="sm" onClick={() => void del()}>Yes, delete</Button><Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>Keep it</Button></div>
    </div>
  );
}

function CancelBox({ o }: { o: Order }) {
  const { run, error, busy } = useAction(o.id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) return <button onClick={() => setOpen(true)} className="text-xs font-semibold text-[var(--app-ink-3)] underline hover:text-[var(--app-late-ink)]">Cancel this enquiry</button>;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--app-late-line)] bg-[var(--app-late-bg)] p-4">
      <Field label="Why is this enquiry being cancelled?"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button variant="destructive" size="sm" disabled={busy} onClick={() => void run("cancel", { reason })}>Cancel enquiry</Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </div>
  );
}

function EditForm({ o, onDone }: { o: Order; onDone: () => void }) {
  const { user } = useAuth();
  const { run, error, busy } = useEdit(o.id, onDone);
  const [f, setF] = useState({
    enquiryDate: o.enquiryDate.slice(0, 10), customerName: o.customerName, companyName: o.companyName ?? "",
    customerPhone: o.customerPhone ?? "", customerEmail: o.customerEmail ?? "", customerAddress: o.customerAddress ?? "",
    gstNumber: o.gstNumber ?? "", productDetails: o.productDetails ?? "",
  });
  const [divisionId, setDivisionId] = useState<number>(o.division.id);
  const [kind, setKind] = useState<RequestKind>(o.isSample ? "SAMPLE" : o.justEnquiry ? "ENQUIRY" : "ORDER");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const divisions = user?.divisions ?? [];
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run({ ...f, divisionId, isSample: kind === "SAMPLE", justEnquiry: kind === "ENQUIRY" }); }} className="space-y-4 p-5">
      <Field label="Enquiry date" htmlFor="ed"><Input id="ed" type="date" required value={f.enquiryDate} onChange={set("enquiryDate")} /></Field>
      <Field label="Contact person" htmlFor="ec"><Input id="ec" required value={f.customerName} onChange={set("customerName")} /></Field>
      <Field label="Company" optional htmlFor="eco"><Input id="eco" value={f.companyName} onChange={set("companyName")} /></Field>
      <Field label="Phone" optional htmlFor="eph"><Input id="eph" inputMode="tel" value={f.customerPhone} onChange={set("customerPhone")} /></Field>
      <Field label="Email" optional htmlFor="eem"><Input id="eem" type="email" value={f.customerEmail} onChange={set("customerEmail")} /></Field>
      <Field label="GST number" optional htmlFor="egs"><Input id="egs" value={f.gstNumber} onChange={set("gstNumber")} /></Field>
      <Field label="Address" optional htmlFor="ead"><textarea id="ead" className={textareaClass} style={{ minHeight: 60 }} value={f.customerAddress} onChange={set("customerAddress")} /></Field>
      <Field label="Division" htmlFor="edv">
        <select id="edv" className={selectClass} value={divisionId} onChange={(e) => setDivisionId(Number(e.target.value))}>
          {!divisions.some((d) => d.id === o.division.id) ? <option value={o.division.id}>{o.division.name}</option> : null}
          {divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>
      <Field label="Product / requirement details" htmlFor="epd"><textarea id="epd" required className={textareaClass} value={f.productDetails} onChange={set("productDetails")} /></Field>
      <Field label="What does the customer or client want?"><RequestTypeCards value={kind} onChange={setKind} /></Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button></div>
    </form>
  );
}

function useEdit(orderId: number, onDone: () => void) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(json: unknown) {
    setBusy(true); setError(null);
    try {
      await api(`/api/orders/${orderId}`, { method: "PATCH", json });
      await Promise.all([qc.invalidateQueries({ queryKey: ["order", orderId] }), qc.invalidateQueries({ queryKey: ["orders"] }), qc.invalidateQueries({ queryKey: ["dashboard"] })]);
      onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return { run, error, busy };
}

export default function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["order", id], queryFn: () => api<{ order: Order }>(`/api/orders/${id}`) });

  if (isLoading) return <PanelSkeleton className="h-96" />;
  if (error || !data) return <Callout tone="late" title="Enquiry not found">It may belong to a division you don&apos;t have access to. <Link href="/divisions" className="font-semibold underline">Request access</Link></Callout>;
  const o = data.order;
  const sales = canPrice(user?.role);
  const finished = o.status === "CLOSED" || o.status === "CANCELLED";
  const canEdit = canCreateEnquiry(user?.role);
  // Marketing can still correct pricing, remarks and feedback after an enquiry closes. Cancelled stays read-only.
  const canUpdate = sales && o.status !== "CANCELLED";

  let next: React.ReactNode = null;
  if (o.status === "CANCELLED") next = <NextStep tone="info" eyebrow="Cancelled" title="This enquiry was cancelled" description={o.cancellationReason ?? undefined} />;
  else if (o.status === "CLOSED") next = <NextStep tone="done" eyebrow="Closed" title={o.clientResponse === "CANT_PROCEED" ? "Client accepted, but we can't proceed" : `Client ${o.clientResponse === "ACCEPTED" ? "accepted" : "declined"}`} description={sales ? "Nothing more to do. You can still correct pricing, remarks or feedback below." : "Nothing more to do on this enquiry."} />;
  else if (o.status === "PLACED" && o.justEnquiry) next = sales
    ? <NextStep tone="wait" eyebrow="Waiting for the client" title="Record the client's feedback when you hear back" description="This is an enquiry only, so there is no pricing step. Accepting or declining closes it." />
    : <NextStep tone="wait" eyebrow="Waiting" title="Waiting on the client" description="Feedback will appear here." />;
  else if (o.status === "PLACED") next = sales
    ? <NextStep title="Add your pricing" description="Fill in the price below, then quote the client." actionLabel="Go to pricing" onAction={() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" })} />
    : <NextStep tone="wait" eyebrow="Waiting" title="Pricing is yet to be added" description="You'll see the price here as soon as it's added." />;
  else next = sales
    ? <NextStep tone="wait" eyebrow="Waiting for the client" title="Record the client's feedback when you hear back" description="Accepting or declining closes the enquiry. Negotiating keeps it open." />
    : <NextStep tone="wait" eyebrow="Waiting" title="Waiting on the client" description="Feedback will appear here." />;

  return (
    <>
      <Link href="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--app-ink-3)] hover:text-[var(--app-ink)]"><ArrowLeft className="h-4 w-4" /> Enquiries</Link>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{o.orderNumber}<StatusPill status={o.status} justEnquiry={o.justEnquiry} /></span>} description={`${o.companyName || o.customerName} · ${o.division.name} · Enquiry date ${fmtDate(o.enquiryDate)}${user?.role === "SUPER_ADMIN" && o.createdAt ? ` · Submitted ${fmtDateTime(o.createdAt)}` : ""}${user && !canPrice(user.role) && !canCreateEnquiry(user.role) ? " · View only" : ""}`}>
        {user ? <DownloadMenu o={o} name={user.name} isAdmin={user.role === "SUPER_ADMIN"} /> : null}
      </PageHeader>
      {next}

      <Panel className="px-4 py-5 sm:px-8">
        <EnquiryStepper noPricing={o.justEnquiry && !o.pricedAt} isSample={o.isSample} priced={!!o.pricedAt} sampleSent={!!o.sampleSentAt} replied={!!o.clientResponse} closed={o.status === "CLOSED"} cancelled={o.status === "CANCELLED"} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {o.justEnquiry && !o.pricedAt ? null : canUpdate ? (
            <Panel><PanelHeader title="Pricing" caption={o.pricedAt ? `Added by ${o.pricedBy?.name ?? "Marketing"} on ${fmtDate(o.pricedAt)}` : o.justEnquiry ? "Enquiry only: every detail here is optional." : "Your price for this enquiry."} /><PricingForm o={o} /></Panel>
          ) : (
            <Panel>
              <PanelHeader title="Pricing" />
              {o.pricedAt ? (
                <dl className="divide-y divide-[var(--app-line-soft)] px-5 py-2">
                  <Row k="Price" v={o.pricePerUnit ? `${fmtMoney(o.pricePerUnit)} per ${o.priceUnit}` : null} /><Row k="Quantity" v={o.quantity} />
                  <Row k="Payment terms" v={o.paymentTerms} /><Row k="Delivery time" v={o.deliveryTime} /><Row k="Pricing remarks" v={o.pricingNotes ? <span className="whitespace-pre-wrap font-semibold">{o.pricingNotes}</span> : null} />
                </dl>
              ) : <p className="p-5 text-sm text-[var(--app-ink-3)]">No pricing yet.</p>}
            </Panel>
          )}

          {o.justEnquiry && o.clientResponse !== "ACCEPTED" && !o.sampleRemarks ? null : <Panel>
            <PanelHeader title={<span className="flex items-center gap-2">{o.isSample ? <FlaskConical className="h-4 w-4 text-[var(--app-brand)]" aria-hidden /> : null}Remarks</span>} caption={o.isSample ? "Sample enquiry" : o.justEnquiry ? "Accepted enquiry" : "Full order"} />
            {canUpdate ? <RemarksForm o={o} /> : o.sampleRemarks ? (
              <p className="whitespace-pre-wrap p-5 text-sm text-[var(--app-ink)]">{o.sampleRemarks}</p>
            ) : <p className="p-5 text-sm text-[var(--app-ink-3)]">No remarks yet.</p>}
          </Panel>}

          <Panel>
            <PanelHeader title="Client feedback" caption={o.clientFeedbackAt ? `Last recorded ${fmtDate(o.clientFeedbackAt)}` : undefined} />
            {canUpdate && (o.pricedAt || o.justEnquiry) ? <FeedbackForm o={o} /> : !o.clientFeedback ? (
              <p className="p-5 text-sm text-[var(--app-ink-3)]">{sales && !o.pricedAt ? "Add pricing first, then record what the client says." : "No feedback yet."}</p>
            ) : null}
            <FeedbackHistory o={o} />
            {sales && o.status === "CLOSED" && o.clientResponse === "DECLINED" ? <ReopenBar o={o} /> : null}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel id="enquiry-details">
            <PanelHeader title="Enquiry" />
            {editing ? <EditForm o={o} onDone={() => setEditing(false)} /> : <>
            <dl className="divide-y divide-[var(--app-line-soft)] px-5 py-2">
              <Row k="Contact" v={o.customerName} /><Row k="Company" v={o.companyName} /><Row k="Phone" v={o.customerPhone} />
              <Row k="Email" v={o.customerEmail} /><Row k="GST" v={o.gstNumber} />
              <Row k="GST copy" v={o.gstCopyUrl ? <a href={o.gstCopyUrl} download={`gst-${o.orderNumber}`} className="text-[var(--app-brand)] underline">Download</a> : null} />
              <Row k="Client wants" v={o.isSample ? "A sample" : o.justEnquiry ? "Enquiry only" : "A full order"} /><Row k="Logged by" v={o.createdBy.name} />
            </dl>
            <div className="border-t border-[var(--app-line-soft)] px-5 py-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--app-ink-3)]">Requirement</p>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-[var(--app-ink)]">{o.productDetails}</p>
            </div>
            </>}
          </Panel>

          <Panel>
            <PanelHeader title="History" />
            <ol className="space-y-4 p-5">
              {o.timelineEvents.map((ev) => (
                <li key={ev.id} className="flex gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--app-brand-tint)] text-[var(--app-brand)]"><Check className="h-3 w-3" aria-hidden /></span>
                  <div className="min-w-0"><p className="text-sm font-semibold text-[var(--app-ink)]">{ev.title}</p>
                    {ev.detail ? <p className="text-xs text-[var(--app-ink-2)]">{ev.detail}</p> : null}
                    <p className="text-[11px] text-[var(--app-ink-3)]">{ev.actor?.name ?? "System"} · {fmtDateTime(ev.createdAt)}</p></div>
                </li>
              ))}
            </ol>
          </Panel>
          {canEdit && !editing ? (
            <Button className="w-full bg-[var(--app-brand)] text-white shadow-[0_0_0_4px_rgba(79,70,229,0.15),0_6px_20px_rgba(79,70,229,0.45)] transition-shadow hover:bg-[var(--app-brand-strong)] hover:shadow-[0_0_0_6px_rgba(79,70,229,0.2),0_8px_28px_rgba(79,70,229,0.6)]" onClick={() => { setEditing(true); document.getElementById("enquiry-details")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
              <Pencil className="h-4 w-4" aria-hidden />Edit enquiry
            </Button>
          ) : null}
          {user?.role === "SUPER_ADMIN" ? <DeleteBox o={o} /> : null}
          {!finished && user && user.role !== "MANAGING_DIRECTOR" && user.role !== "ACCOUNTS" && user.role !== "HEAD" ? <CancelBox o={o} /> : null}
        </div>
      </div>
    </>
  );
}
