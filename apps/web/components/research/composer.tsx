"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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

function parseCoverageMap(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const issuers = (raw as { issuers?: unknown }).issuers;
  if (!Array.isArray(issuers)) return null;
  const map: Record<string, number> = {};
  for (const item of issuers) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as { issuer_id?: unknown; periods_returned?: unknown };
    if (typeof rec.issuer_id === "string" && typeof rec.periods_returned === "number") {
      map[rec.issuer_id] = rec.periods_returned;
    }
  }
  return map;
}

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
  const [coverageByIssuer, setCoverageByIssuer] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Best-effort, non-blocking coverage lookup for issuer period hints (ignored if 404/unreachable)
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/coverage", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json: unknown = await res.json();
        const parsed = parseCoverageMap(json);
        if (parsed && !controller.signal.aborted) {
          setCoverageByIssuer(parsed);
        }
      } catch {
        // Non-blocking best-effort indicator: ignore network/abort errors
      }
    })();
    return () => controller.abort();
  }, []);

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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <legend className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#38BDF8]">
            Issuers (1 to 5)
          </legend>
          {coverageByIssuer ? (
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#45E0BC]">
              Periods loaded
            </span>
          ) : null}
        </div>
        {issuers.length === 0 ? <p className="text-xs text-[#8C8A84]">No issuers available.</p> : null}
        <div className="flex flex-wrap gap-2">
          {issuers.map((i) => {
            const active = selected.includes(i.issuer_id);
            const periods =
              coverageByIssuer !== null ? (coverageByIssuer[i.issuer_id] ?? 0) : null;
            return (
              <label
                key={i.issuer_id}
                className={`flex cursor-pointer items-center gap-2 rounded-[3px] border px-2.5 py-1.5 text-xs transition-[background-color,border-color,color] duration-150 ${
                  active
                    ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 text-[#EDEAE3]"
                    : "border-[rgba(237,234,227,0.16)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggle(i.issuer_id)}
                  className="size-3.5 rounded-[2px] border-[rgba(237,234,227,0.28)] bg-[#050608] accent-[#38BDF8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#38BDF8]/50"
                />
                <span className="font-mono font-semibold text-[#EDEAE3]">{i.issuer_id}</span>
                <span className="text-[#A8A69F]">{i.name}</span>
                {periods !== null ? (
                  <span
                    data-testid={`coverage-hint-${i.issuer_id}`}
                    title={
                      periods > 0
                        ? `${periods} filing period${periods === 1 ? "" : "s"} loaded`
                        : "No filing periods loaded yet"
                    }
                    className={`font-readout font-mono text-[10px] tabular-nums ${
                      periods > 0 ? "text-[#45E0BC]" : "text-[#8C8A84]"
                    }`}
                  >
                    {periods}p
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label
          htmlFor="as-of"
          className="block font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#A8A69F]"
        >
          As-of (UTC)
        </label>
        <Input
          id="as-of"
          type="datetime-local"
          value={asOf}
          onChange={(e) => setAsOf(e.target.value)}
          required
          className="font-readout w-full max-w-xs rounded-[3px] border-[rgba(237,234,227,0.18)] bg-[#050608] font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="question"
            className="block font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#A8A69F]"
          >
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
                  className={`rounded-[3px] border px-2.5 py-1 text-[11px] font-medium transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#38BDF8]/60 ${
                    isCurrent
                      ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 text-[#EDEAE3]"
                      : "border-[rgba(237,234,227,0.16)] bg-[#050608] text-[#8C8A84] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]"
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
          className="rounded-[3px] border-[rgba(237,234,227,0.18)] bg-[#050608] text-sm text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
        />
      </div>

      <details className="group rounded-[3px] border border-[rgba(237,234,227,0.14)] bg-[#050608]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-[#A8A69F] transition-colors hover:bg-[#0D1017] hover:text-[#EDEAE3]">
          <span>
            Advanced budget controls
            {budgetModified ? (
              <span className="ml-2 font-mono text-[11px] text-[#FFB020]">modified</span>
            ) : null}
          </span>
          <span className="font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
            {maxModelCalls} calls · {maxTotalTokens.toLocaleString("en-US")} tok · {deadlineSeconds}s
          </span>
        </summary>
        <div className="grid gap-3 border-t border-[rgba(237,234,227,0.13)] p-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="budget-max-calls" className="block text-xs font-medium text-[#A8A69F]">
              Max model calls
            </label>
            <Input
              id="budget-max-calls"
              type="number"
              min={1}
              max={64}
              value={maxModelCalls}
              onChange={(e) => setMaxModelCalls(Math.max(1, Number(e.target.value) || 1))}
              className="rounded-[3px] border-[rgba(237,234,227,0.18)] bg-[#0A0C10] font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="budget-max-tokens" className="block text-xs font-medium text-[#A8A69F]">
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
              className="rounded-[3px] border-[rgba(237,234,227,0.18)] bg-[#0A0C10] font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="budget-deadline" className="block text-xs font-medium text-[#A8A69F]">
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
              className="rounded-[3px] border-[rgba(237,234,227,0.18)] bg-[#0A0C10] font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
            />
          </div>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" variant="primary" disabled={busy || question.trim().length < 3}>
          {busy ? "Starting..." : "Start research run"}
        </Button>
        <span className="text-xs text-[#8C8A84]">
          Workflow: peer credit comparison. Runs only on stored, as-of data.
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 p-2.5 text-xs text-[#FF5A45]"
        >
          Could not start run: {error}
        </p>
      ) : null}
    </form>
  );
}
