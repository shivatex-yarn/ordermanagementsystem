/** "Accepted, can't proceed" is saved as: `Can't proceed (<reason>). <details>`. This splits it back apart. */
export function parseCantProceed(feedback: string | null | undefined): { reason: string; details: string } {
  const m = /^Can't proceed \((.+?)\)\.\s*([\s\S]*)$/.exec(feedback ?? "");
  return m ? { reason: m[1], details: m[2].trim() } : { reason: "Other", details: (feedback ?? "").trim() };
}
