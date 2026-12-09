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
  const [selected, setSelected] = useState<string[]>(() =>
    DEFAULT_IDS.filter((id) => issuers.some((i) => i.issuer_id === id)),
  );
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
      body: JSON.stringify({
        question: question.trim(),
        issuer_ids: selected,
        as_of: when.toISOString(),
      }),
    });
    if (r.ok) router.push(`/research/${r.data.run_id}`);
    else {
      setError(`${r.error.message} (${r.error.code})`);
      setBusy(false);
    }
  }

  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length >= 5 ? s : [...s, id],
    );

  return (
    <form onSubmit={submit} className="space-y-4 text-sm" aria-label="Research composer">
      <fieldset className="space-y-2">
        <legend className="text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]">
          Issuers (1 to 5)
        </legend>
        {issuers.length === 0 ? <p className="text-xs text-[#8B929C]">No issuers available.</p> : null}
        <div className="flex flex-wrap gap-2">
          {issuers.map((i) => {
            const active = selected.includes(i.issuer_id);
            return (
              <label
                key={i.issuer_id}
                className={`flex cursor-pointer items-center gap-2 rounded border px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? "border-[#2DD4BF]/50 bg-[#2DD4BF]/10 text-[#E6E8EB]"
                    : "border-[#23272E] bg-[#16191E] text-[#8B929C] hover:border-[#343B46] hover:text-[#E6E8EB]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggle(i.issuer_id)}
                  className="size-3.5 rounded border-[#23272E] bg-[#0A0B0D] accent-[#2DD4BF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
                />
                <span className="font-mono font-semibold text-[#E6E8EB]">{i.issuer_id}</span>
                <span className="text-[#8B929C]">{i.name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label
          htmlFor="as-of"
          className="block text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]"
        >
          As-of (UTC)
        </label>
        <Input
          id="as-of"
          type="datetime-local"
          value={asOf}
          onChange={(e) => setAsOf(e.target.value)}
          required
          className="w-full max-w-xs border-[#23272E] bg-[#16191E] font-mono text-xs tabular-nums text-[#E6E8EB] focus-visible:border-[#2DD4BF] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2DD4BF]"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="question"
          className="block text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]"
        >
          Question
        </label>
        <Textarea
          id="question"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          minLength={3}
          maxLength={2000}
          required
          className="border-[#23272E] bg-[#16191E] text-sm text-[#E6E8EB] placeholder:text-[#8B929C] focus-visible:border-[#2DD4BF] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2DD4BF]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" variant="primary" disabled={busy || question.trim().length < 3}>
          {busy ? "Starting..." : "Start research run"}
        </Button>
        <span className="text-xs text-[#8B929C]">
          Workflow: peer credit comparison. Runs only on stored, as-of data.
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded border border-[#F87171]/40 bg-[#F87171]/10 p-2.5 text-xs text-[#F87171]"
        >
          Could not start run: {error}
        </p>
      ) : null}
    </form>
  );
}
