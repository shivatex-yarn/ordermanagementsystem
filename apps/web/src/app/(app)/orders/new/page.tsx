"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Paperclip } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { api, todayInput } from "@/lib/format";
import { Panel, PanelHeader, PageHeader } from "@/components/ui/panel";
import { Callout } from "@/components/ui/guidance";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, FormError, textareaClass } from "@/components/ui/field";
import { RequestTypeCards, type RequestKind } from "@/components/ui/request-type-cards";
import { canCreateEnquiry } from "@/lib/roles";
import { cn } from "@/lib/utils";

type Customer = { companyName: string | null; customerName: string; customerPhone: string | null; customerEmail: string | null; customerAddress: string | null; gstNumber: string | null };

export default function NewEnquiryPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();

  const [f, setF] = useState({
    enquiryDate: todayInput(), customerName: "", companyName: "", customerPhone: "", customerEmail: "",
    customerAddress: "", gstNumber: "", productDetails: "",
  });
  const [kind, setKind] = useState<RequestKind>("ORDER");
  // Only asked when the person works in more than one division; the head of that division alone sees the enquiry.
  const [divisionId, setDivisionId] = useState<number | null>(null);
  const [gst, setGst] = useState<{ url: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  // Auto-fill from earlier enquiries: typing a known company name (or a full GST number) fills the blank contact fields.
  const [known, setKnown] = useState<Customer[]>([]);
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
  const q = f.companyName.trim();
  const gstTyped = f.gstNumber.trim().toUpperCase();
  useEffect(() => {
    const byGst = gstTyped.length >= 15;
    if (!byGst && q.length < 2) { setKnown([]); return; }
    const t = setTimeout(() => {
      api<{ customers: Customer[] }>(`/api/orders/customers?${byGst ? `gst=${encodeURIComponent(gstTyped)}` : `q=${encodeURIComponent(q)}`}`)
        .then((r) => {
          setKnown(r.customers);
          const hit = byGst ? r.customers[0] : r.customers.find((c) => (c.companyName ?? "").toLowerCase() === q.toLowerCase());
          if (hit) fill(hit);
        })
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, gstTyped]);
  function fill(c: Customer) {
    setF((p) => ({
      ...p,
      companyName: p.companyName.trim() ? p.companyName : c.companyName ?? "",
      customerName: p.customerName.trim() ? p.customerName : c.customerName ?? "",
      customerPhone: p.customerPhone.trim() ? p.customerPhone : c.customerPhone ?? "",
      customerEmail: p.customerEmail.trim() ? p.customerEmail : c.customerEmail ?? "",
      customerAddress: p.customerAddress.trim() ? p.customerAddress : c.customerAddress ?? "",
      gstNumber: p.gstNumber.trim() ? p.gstNumber : c.gstNumber ?? "",
    }));
    setFilledFrom(c.companyName);
  }

  if (user && !canCreateEnquiry(user.role)) {
    return <Callout tone="info" title="Only Marketing logs enquiries">Open an enquiry from the list to add pricing or feedback.</Callout>;
  }
  const divisions = user?.divisions ?? [];

  async function upload(file: File) {
    setError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      setGst(await api<{ url: string; name: string }>("/api/uploads/gst", { method: "POST", body }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // One mapped division: use it. Several: the person must pick which one this enquiry is for.
    const chosen = divisions.length === 1 ? divisions[0].id : divisionId;
    if (divisions.length === 0) return setError("You aren't mapped to a division yet. Ask the admin.");
    if (!chosen) {
      document.getElementById("division-picker")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setError("Choose which division this enquiry is for.");
    }
    setBusy(true);
    try {
      const order = await api<{ id: number }>("/api/orders", {
        method: "POST",
        json: { ...f, divisionId: chosen, isSample: kind === "SAMPLE", justEnquiry: kind === "ENQUIRY", gstCopyUrl: gst?.url },
      });
      void qc.invalidateQueries({ queryKey: ["orders"] }); // don't block navigation on a list refetch
      router.push(`/orders/${order.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--app-ink-3)] hover:text-[var(--app-ink)]"><ArrowLeft className="h-4 w-4" /> Enquiries</Link>
      <PageHeader title="New enquiry" description="Fill in what you know. You can add pricing on the enquiry afterwards." />

      {user && user.role === "MARKETING" && divisions.length === 0 ? (
        <Callout tone="wait" title="You aren't mapped to a division">
          Ask the admin to map you, or <Link href="/divisions" className="font-semibold underline">request access</Link>.
        </Callout>
      ) : null}

      <form onSubmit={submit} className="space-y-6">
        <Panel>
          <PanelHeader title="Client" caption="Who is asking?" />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <Field label="Enquiry date" required htmlFor="d" hint="The day the client asked. Can be an earlier date. The date you enter it is saved automatically."><Input id="d" type="date" required value={f.enquiryDate} onChange={set("enquiryDate")} /></Field>
            <Field label="Contact person" required htmlFor="cn"><Input id="cn" required value={f.customerName} onChange={set("customerName")} placeholder="Lakshmi Narayan" /></Field>
            <Field label="Company" required htmlFor="co" hint={filledFrom ? `Contact details filled from your earlier enquiry for ${filledFrom}. Edit anything that changed.` : "Type a client you have logged before and their details fill in automatically."}>
              <Input id="co" required list="known-companies" autoComplete="off" value={f.companyName} onChange={set("companyName")} placeholder="Lakshmi Textiles" />
              <datalist id="known-companies">{known.map((c) => <option key={c.companyName} value={c.companyName ?? ""} />)}</datalist>
            </Field>
            <Field label="Phone" optional htmlFor="ph"><Input id="ph" inputMode="tel" value={f.customerPhone} onChange={set("customerPhone")} placeholder="98450 11223" /></Field>
            <Field label="Email" optional htmlFor="em"><Input id="em" type="email" value={f.customerEmail} onChange={set("customerEmail")} placeholder="buyer@company.in" /></Field>
            <Field label="GST number" optional htmlFor="gs"><Input id="gs" value={f.gstNumber} onChange={set("gstNumber")} placeholder="29ABCDE1234F1Z5" /></Field>
            <Field label="GST certificate" optional hint="PDF, JPG or PNG, up to 5 MB." className="sm:col-span-2">
              <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--app-line)] bg-[var(--app-surface-sunk)] px-3.5 text-sm text-[var(--app-ink-2)] hover:border-[var(--app-brand-line)]">
                <Paperclip className="h-4 w-4 text-[var(--app-ink-3)]" aria-hidden />
                <span className="truncate">{gst ? gst.name : "Choose a file"}</span>
                <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
              </label>
            </Field>
            <Field label="Address" optional className="sm:col-span-2" htmlFor="ad"><textarea id="ad" className={textareaClass} style={{ minHeight: 64 }} value={f.customerAddress} onChange={set("customerAddress")} /></Field>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="What they need" caption={divisions.length > 1 ? "Pick the division first. Only that division's head will see this enquiry." : "Works for every division."} />
          <div className="space-y-5 p-5">
            {divisions.length > 1 ? (
              <Field label="Which division is this enquiry for?" required hint={user?.role === "SUPER_ADMIN" ? "As Super Admin you can log an enquiry for any division. Only the head of the division you pick sees it." : "These are the divisions you are assigned to. Only the head of the division you pick sees this enquiry."}>
                <div id="division-picker" role="radiogroup" aria-label="Which division is this enquiry for?" className="flex flex-wrap gap-2">
                  {divisions.map((d) => {
                    const on = divisionId === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => { setDivisionId(d.id); setError(null); }}
                        className={cn(
                          "h-10 rounded-xl border px-4 text-sm font-semibold transition-colors",
                          on
                            ? "border-[var(--app-brand)] bg-[var(--app-brand-tint)] text-[var(--app-brand)] ring-1 ring-[var(--app-brand)]"
                            : "border-[var(--app-line)] bg-white text-[var(--app-ink-2)] hover:border-[var(--app-ink-3)]"
                        )}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </Field>
            ) : null}
            <Field label="Product / requirement details" required htmlFor="pd" hint="Describe the product, specification and quantity the client wants.">
              <textarea id="pd" required className={textareaClass} value={f.productDetails} onChange={set("productDetails")} placeholder="e.g. Laminated fabric, 120 gsm, 5,000 metres, navy blue" />
            </Field>
            <Field label="What does the customer or client want?">
              <RequestTypeCards value={kind} onChange={setKind} />
            </Field>
          </div>
        </Panel>

        <FormError message={error} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.push("/orders")}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Create enquiry"}</Button>
        </div>
      </form>
    </>
  );
}
