"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/textarea";
import { fetchParsed } from "@/lib/client";
import { DEFAULT_AS_OF } from "@/lib/format";
import { parseRunRecord, type Issuer } from "@/lib/types";

const DEFAULT_QUESTION = "Compare the credit profiles of UPS, Vodafone and Comcast as of the cutoff.";
const DEFAULT_IDS = ["UPS", "VOD", "CMCSA"];

export function Composer({ issuers }: { issuers: Issuer[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => DEFAULT_IDS.filter((id) => issuers.some((i) => i.issuer_id === id)));
  const [asOf, setAsOf] = useState(DEFAULT_AS_OF.slice(0, 16));
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.length === 0) return setError("Select at least one issuer (max 5).");
    const when = new Date(`${asOf}:00Z`);
    if (Number.isNaN(when.getTime())) return setError("As-of must be a valid UTC date and time.");
    setBusy(true);
    setError(null);
    const r = await fetchParsed("/api/runs", parseRunRecord, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ question: question.trim(), issuer_ids: selected, as_of: when.toISOString() }),
    });
    if (r.ok) router.push(`/research/${r.data.run_id}`);
    else { setError(`${r.error.message} (${r.error.code})`); setBusy(false); }
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 5 ? s : [...s, id]));
  return (
    <form onSubmit={submit} className="space-y-3 text-sm" aria-label="Research composer">
      <fieldset className="space-y-1">
        <legend className="text-xs font-semibold uppercase text-slate-700">Issuers (1 to 5)</legend>
        {issuers.length === 0 ? <p className="text-slate-600">No issuers available.</p> : null}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {issuers.map((i) => (
            <label key={i.issuer_id} className="flex items-center gap-1">
              <input type="checkbox" checked={selected.includes(i.issuer_id)} onChange={() => toggle(i.issuer_id)} />
              <span className="font-mono">{i.issuer_id}</span> <span className="text-slate-600">{i.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="as-of" className="block text-xs font-semibold uppercase text-slate-700">As-of (UTC)</label>
        <Input id="as-of" type="datetime-local" value={asOf} onChange={(e) => setAsOf(e.target.value)} required />
      </div>
      <div>
        <label htmlFor="question" className="block text-xs font-semibold uppercase text-slate-700">Question</label>
        <Textarea id="question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} minLength={3} maxLength={2000} required />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy || question.trim().length < 3}>{busy ? "Starting..." : "Start research run"}</Button>
        <span className="text-xs text-slate-600">Workflow: peer credit comparison. Runs only on stored, as-of data.</span>
      </div>
      {error ? <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-xs text-red-900">Could not start run: {error}</p> : null}
    </form>
  );
}
