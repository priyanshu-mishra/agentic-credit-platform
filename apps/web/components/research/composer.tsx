"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/textarea";
import { fetchParsed } from "@/lib/client";
import { DEFAULT_AS_OF } from "@/lib/format";
import { parseRunRecord, type Issuer } from "@/lib/types";

const DEFAULT_QUESTION =
  "Compare the credit profiles of UPS, Vodafone and Comcast as of the cutoff.";
const DEFAULT_IDS = ["UPS", "VOD", "CMCSA"];

const DEFAULT_BUDGET = {
  max_model_calls: 16,
  max_total_tokens: 150000,
  deadline_seconds: 180,
} as const;

const PROMPT_PRESETS = [
  {
    id: "peer-credit",
    label: "Peer credit comparison",
    question: DEFAULT_QUESTION,
  },
  {
    id: "leverage-fcf",
    label: "Leverage & FCF deep dive",
    question:
      "Assess gross and net leverage trajectories, interest coverage headroom, and LTM free cash flow conversion across UPS, Vodafone, and Comcast as of the cutoff.",
  },
  {
    id: "gaap-ifrs",
    label: "GAAP vs IFRS comparability",
    question:
      "Compare credit metrics for UPS, Vodafone, and Comcast as of the cutoff, highlighting US GAAP versus IFRS lease accounting and comparability adjustments.",
  },
] as const;

export function Composer({ issuers }: { issuers: Issuer[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() =>
    DEFAULT_IDS.filter((id) => issuers.some((i) => i.issuer_id === id)),
  );
  const [asOf, setAsOf] = useState(DEFAULT_AS_OF.slice(0, 16));
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [maxModelCalls, setMaxModelCalls] = useState<number>(DEFAULT_BUDGET.max_model_calls);
  const [maxTotalTokens, setMaxTotalTokens] = useState<number>(DEFAULT_BUDGET.max_total_tokens);
  const [deadlineSeconds, setDeadlineSeconds] = useState<number>(DEFAULT_BUDGET.deadline_seconds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const budgetModified =
    maxModelCalls !== DEFAULT_BUDGET.max_model_calls ||
    maxTotalTokens !== DEFAULT_BUDGET.max_total_tokens ||
    deadlineSeconds !== DEFAULT_BUDGET.deadline_seconds;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.length === 0) return setError("Select at least one issuer (max 5).");
    const when = new Date(`${asOf}:00Z`);
    if (Number.isNaN(when.getTime())) return setError("As-of must be a valid UTC date and time.");
    setBusy(true);
    setError(null);
    const payload: Record<string, unknown> = {
      question: question.trim(),
      issuer_ids: selected,
      as_of: when.toISOString(),
    };
    if (budgetModified) {
      payload.budget = {
        max_model_calls: maxModelCalls,
        max_total_tokens: maxTotalTokens,
        deadline_seconds: deadlineSeconds,
      };
    }
    const r = await fetchParsed("/api/runs", parseRunRecord, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify(payload),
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
        <legend className="text-[13px] font-medium text-[#A1A1AA]">Issuers (1 to 5)</legend>
        {issuers.length === 0 ? <p className="text-xs text-[#71717A]">No issuers available.</p> : null}
        <div className="flex flex-wrap gap-2">
          {issuers.map((i) => {
            const active = selected.includes(i.issuer_id);
            return (
              <label
                key={i.issuer_id}
                className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? "border-[#D4D4D8]/45 bg-[#16161B] text-[#F4F4F5]"
                    : "border-[#222228] bg-[#09090B] text-[#A1A1AA] hover:border-[#2E2E36] hover:text-[#F4F4F5]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggle(i.issuer_id)}
                  className="size-3.5 rounded border-[#222228] bg-[#09090B] accent-[#F4F4F5] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/60"
                />
                <span className="font-mono font-semibold text-[#F4F4F5]">{i.issuer_id}</span>
                <span className="text-[#A1A1AA]">{i.name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="as-of" className="block text-[13px] font-medium text-[#A1A1AA]">
          As-of (UTC)
        </label>
        <Input
          id="as-of"
          type="datetime-local"
          value={asOf}
          onChange={(e) => setAsOf(e.target.value)}
          required
          className="w-full max-w-xs border-[#222228] bg-[#16161B] font-mono text-xs tabular-nums text-[#F4F4F5] focus-visible:border-[#52525B] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/50"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="question" className="block text-[13px] font-medium text-[#A1A1AA]">
            Question
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Prompt presets">
            {PROMPT_PRESETS.map((preset) => {
              const isCurrent = question.trim() === preset.question;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setQuestion(preset.question)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/60 ${
                    isCurrent
                      ? "border-[#52525B] bg-[#16161B] text-[#F4F4F5]"
                      : "border-[#222228] bg-[#09090B] text-[#71717A] hover:border-[#2E2E36] hover:text-[#D4D4D8]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
        <Textarea
          id="question"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          minLength={3}
          maxLength={2000}
          required
          className="border-[#222228] bg-[#16161B] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus-visible:border-[#52525B] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/50"
        />
      </div>

      <details className="group rounded-md border border-[#222228] bg-[#09090B]/80">
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]">
          <span>
            Advanced budget controls
            {budgetModified ? (
              <span className="ml-2 font-mono text-[11px] text-[#FBBF24]">modified</span>
            ) : null}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
            {maxModelCalls} calls · {maxTotalTokens.toLocaleString("en-US")} tok · {deadlineSeconds}s
          </span>
        </summary>
        <div className="grid gap-3 border-t border-[#222228] p-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="budget-max-calls" className="block text-xs font-medium text-[#A1A1AA]">
              Max model calls
            </label>
            <Input
              id="budget-max-calls"
              type="number"
              min={1}
              max={64}
              value={maxModelCalls}
              onChange={(e) => setMaxModelCalls(Math.max(1, Number(e.target.value) || 1))}
              className="border-[#222228] bg-[#16161B] font-mono text-xs tabular-nums text-[#F4F4F5]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="budget-max-tokens" className="block text-xs font-medium text-[#A1A1AA]">
              Max total tokens
            </label>
            <Input
              id="budget-max-tokens"
              type="number"
              min={1000}
              max={1000000}
              step={1000}
              value={maxTotalTokens}
              onChange={(e) => setMaxTotalTokens(Math.max(1000, Number(e.target.value) || 1000))}
              className="border-[#222228] bg-[#16161B] font-mono text-xs tabular-nums text-[#F4F4F5]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="budget-deadline" className="block text-xs font-medium text-[#A1A1AA]">
              Deadline (seconds)
            </label>
            <Input
              id="budget-deadline"
              type="number"
              min={30}
              max={900}
              step={10}
              value={deadlineSeconds}
              onChange={(e) => setDeadlineSeconds(Math.max(30, Number(e.target.value) || 30))}
              className="border-[#222228] bg-[#16161B] font-mono text-xs tabular-nums text-[#F4F4F5]"
            />
          </div>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" variant="primary" disabled={busy || question.trim().length < 3}>
          {busy ? "Starting..." : "Start research run"}
        </Button>
        <span className="text-xs text-[#71717A]">
          Workflow: peer credit comparison. Runs only on stored, as-of data.
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded border border-[#F87171]/35 bg-[#F87171]/10 p-2.5 text-xs text-[#F87171]"
        >
          Could not start run: {error}
        </p>
      ) : null}
    </form>
  );
}
