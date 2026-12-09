"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EvalCharts } from "@/components/harness/eval-charts";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn, StatusPulse } from "@/components/ui/motion-primitives";
import { fetchParsed } from "@/lib/client";
import { DEFAULT_AS_OF, fmtTime } from "@/lib/format";
import {
  parseRunDetail,
  parseRunList,
  parseRunRecord,
  TERMINAL,
  type Budget,
  type Issuer,
  type RunDetail,
  type RunRecord,
  type RunStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type BatchTask = {
  id: string;
  label: string;
  issuerIds: string[];
  asOf: string;
  question: string;
};

type PresetId = "peer_matrix" | "temporal_sensitivity" | "single_issuer_deep";

type Preset = {
  id: PresetId;
  name: string;
  description: string;
  runCountLabel: string;
  buildTasks: (availableIssuers: string[]) => BatchTask[];
};

function pickIssuers(available: string[], preferred: string[]): string[] {
  const present = preferred.filter((id) => available.includes(id));
  if (present.length > 0) return present;
  return available.slice(0, Math.min(preferred.length, available.length));
}

const PRESETS: readonly Preset[] = [
  {
    id: "peer_matrix",
    name: "Peer credit matrix",
    description: "Run cross-border leverage & coverage alongside US-GAAP FCF and liquidity deep dive.",
    runCountLabel: "2 parallel runs",
    buildTasks: (avail) => [
      {
        id: "task-peer-a",
        label: "Run A — Cross-border leverage & coverage",
        issuerIds: pickIssuers(avail, ["UPS", "VOD", "CMCSA"]),
        asOf: DEFAULT_AS_OF,
        question:
          "Compare gross leverage, net leverage, and interest coverage across UPS, VOD, and CMCSA, highlighting IFRS vs. US-GAAP lease comparability.",
      },
      {
        id: "task-peer-b",
        label: "Run B — US-GAAP FCF & liquidity deep dive",
        issuerIds: pickIssuers(avail, ["UPS", "CMCSA"]),
        asOf: DEFAULT_AS_OF,
        question:
          "Evaluate US-GAAP free cash flow (LTM), liquidity ratio, and liquidity surplus for UPS and CMCSA.",
      },
    ],
  },
  {
    id: "temporal_sensitivity",
    name: "Temporal as-of sensitivity",
    description: "Evaluate the same peer cohort across two point-in-time cutoffs to verify filing discipline.",
    runCountLabel: "2 parallel runs",
    buildTasks: (avail) => {
      const cohort = pickIssuers(avail, ["UPS", "VOD", "CMCSA"]);
      return [
        {
          id: "task-asof-early",
          label: "Run A — Earlier cutoff (2026-10-01)",
          issuerIds: cohort,
          asOf: "2026-10-01T00:00:00Z",
          question:
            "Compare gross leverage, net leverage, and interest coverage across the peer group as of 2026-10-01 using only filings available by that cutoff.",
        },
        {
          id: "task-asof-late",
          label: "Run B — Latest cutoff (2026-11-30)",
          issuerIds: cohort,
          asOf: "2026-11-30T00:00:00Z",
          question:
            "Compare gross leverage, net leverage, and interest coverage across the peer group as of 2026-11-30 and note any newly accepted filings.",
        },
      ];
    },
  },
  {
    id: "single_issuer_deep",
    name: "Single-issuer deep verification",
    description: "Dispatch three concurrent single-name credit reviews for independent claim verification.",
    runCountLabel: "3 parallel runs",
    buildTasks: (avail) => {
      const targets = pickIssuers(avail, ["UPS", "VOD", "CMCSA"]);
      return targets.map((issuerId, idx) => ({
        id: `task-single-${issuerId}-${idx}`,
        label: `Run ${String.fromCharCode(65 + idx)} — ${issuerId} standalone review`,
        issuerIds: [issuerId],
        asOf: DEFAULT_AS_OF,
        question: `Assess leverage trajectory, interest coverage, free cash flow (LTM), and liquidity headroom for ${issuerId} with full calculation provenance.`,
      }));
    },
  },
];

const STATUS_DISPLAY: Record<RunStatus, { label: string; dot: "teal" | "amber" | "red" | "muted"; tone: string }> = {
  queued: { label: "Queued", dot: "muted", tone: "border-[#222228] bg-[#16161B] text-[#A1A1AA]" },
  running: { label: "Running", dot: "teal", tone: "border-[#60A5FA]/35 bg-[#60A5FA]/10 text-[#93C5FD]" },
  waiting_approval: { label: "Waiting approval", dot: "amber", tone: "border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]" },
  cancel_requested: { label: "Cancel requested", dot: "amber", tone: "border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]" },
  cancelled: { label: "Cancelled", dot: "muted", tone: "border-[#222228] bg-[#16161B] text-[#71717A]" },
  failed: { label: "Failed", dot: "red", tone: "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]" },
  rejected: { label: "Rejected", dot: "red", tone: "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]" },
  published: { label: "Published", dot: "teal", tone: "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]" },
};

function formatElapsed(createdAt: string, updatedAt: string, status: RunStatus, nowMs: number): string {
  const start = Date.parse(createdAt);
  if (Number.isNaN(start)) return "n/a";
  const end = TERMINAL.includes(status) ? Date.parse(updatedAt) : nowMs;
  if (Number.isNaN(end)) return "n/a";
  const sec = Math.max(0, Math.floor((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${m}m ${rem.toString().padStart(2, "0")}s`;
}

export function HarnessStudio({
  issuers,
  initialRuns,
  issuersError,
  runsError,
}: {
  issuers: Issuer[];
  initialRuns: RunRecord[];
  issuersError: string | null;
  runsError: string | null;
}) {
  const availableIssuerIds = useMemo(
    () => (issuers.length > 0 ? issuers.map((i) => i.issuer_id) : ["UPS", "VOD", "CMCSA"]),
    [issuers],
  );

  const [selectedPreset, setSelectedPreset] = useState<PresetId>("peer_matrix");
  const [tasks, setTasks] = useState<BatchTask[]>(() => PRESETS[0].buildTasks(availableIssuerIds));
  const [budget, setBudget] = useState<Budget>({
    max_model_calls: 24,
    max_total_tokens: 150_000,
    deadline_seconds: 300,
  });

  const [runs, setRuns] = useState<RunRecord[]>(initialRuns);
  const [launchedIds, setLaunchedIds] = useState<string[]>([]);
  const [launching, setLaunching] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [cancellingIds, setCancellingIds] = useState<Record<string, boolean>>({});
  const [detailsByRunId, setDetailsByRunId] = useState<Record<string, RunDetail>>({});
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const fetchedRevisionKeysRef = useRef<Record<string, string>>({});

  const hasActiveRuns = useMemo(
    () => runs.some((r) => !TERMINAL.includes(r.status)),
    [runs],
  );

  const activeOrRecentBatchRuns = useMemo(() => {
    const launchedSet = new Set(launchedIds);
    const active = runs.filter((r) => !TERMINAL.includes(r.status) || launchedSet.has(r.run_id));
    if (active.length > 0) return active.slice(0, 12);
    return runs.slice(0, 6);
  }, [runs, launchedIds]);

  const refreshRuns = useCallback(async () => {
    const res = await fetchParsed("/api/runs", parseRunList);
    if (res.ok) {
      setRuns(res.data);
      setPollError(null);
    } else {
      setPollError(`${res.error.message} (${res.error.code})`);
    }
  }, []);

  // Poll GET /api/runs every 2.5s while any run is non-terminal
  useEffect(() => {
    if (!hasActiveRuns) return;
    const pollTimer = setInterval(() => {
      void refreshRuns();
    }, 2500);
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearInterval(pollTimer);
      clearInterval(clockTimer);
    };
  }, [hasActiveRuns, refreshRuns]);

  // Fetch RunDetail for the latest runs that have a revision (or up to 12 most recent runs)
  useEffect(() => {
    const candidates = runs
      .filter((r) => r.current_revision_hash !== null || r.status === "published" || r.status === "waiting_approval")
      .slice(0, 12);

    const toFetch = candidates.filter((r) => {
      const cacheKey = `${r.status}:${r.current_revision_hash ?? "none"}:${r.updated_at}`;
      return fetchedRevisionKeysRef.current[r.run_id] !== cacheKey;
    });

    if (toFetch.length === 0) return;

    let cancelled = false;
    setLoadingDetails(true);
    (async () => {
      const results = await Promise.all(
        toFetch.map(async (r) => {
          const detail = await fetchParsed(`/api/runs/${r.run_id}`, parseRunDetail);
          return { run: r, detail };
        }),
      );
      if (cancelled) return;
      setDetailsByRunId((prev) => {
        const next = { ...prev };
        for (const { run, detail } of results) {
          if (detail.ok) {
            next[run.run_id] = detail.data;
            fetchedRevisionKeysRef.current[run.run_id] =
              `${run.status}:${run.current_revision_hash ?? "none"}:${run.updated_at}`;
          }
        }
        return next;
      });
      setLoadingDetails(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [runs]);

  function applyPreset(preset: Preset) {
    setSelectedPreset(preset.id);
    setTasks(preset.buildTasks(availableIssuerIds));
    setLaunchFeedback(null);
  }

  function addTask() {
    if (tasks.length >= 4) return;
    const nextLetter = String.fromCharCode(65 + tasks.length);
    setTasks((prev) => [
      ...prev,
      {
        id: `task-custom-${Date.now()}`,
        label: `Run ${nextLetter} — Custom parallel task`,
        issuerIds: availableIssuerIds.slice(0, Math.min(2, availableIssuerIds.length)),
        asOf: DEFAULT_AS_OF,
        question: "Compare gross leverage, net leverage, and free cash flow across the selected issuers.",
      },
    ]);
  }

  function removeTask(id: string) {
    if (tasks.length <= 1) return;
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }

  function updateTask(id: string, patch: Partial<BatchTask>) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }

  function toggleTaskIssuer(taskId: string, issuerId: string) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const exists = t.issuerIds.includes(issuerId);
        if (exists) {
          return { ...t, issuerIds: t.issuerIds.filter((x) => x !== issuerId) };
        }
        if (t.issuerIds.length >= 5) return t;
        return { ...t, issuerIds: [...t.issuerIds, issuerId] };
      }),
    );
  }

  function validateTasks(): string | null {
    if (tasks.length === 0) return "Add at least one run task to launch.";
    for (let i = 0; i < tasks.length; i += 1) {
      const t = tasks[i];
      if (t.issuerIds.length < 1 || t.issuerIds.length > 5) {
        return `Task ${i + 1} must select between 1 and 5 issuers.`;
      }
      if (t.question.trim().length < 3) {
        return `Task ${i + 1} requires a research question (at least 3 characters).`;
      }
      if (!/^[0-9T:.+\-Z]{10,40}$/.test(t.asOf.trim())) {
        return `Task ${i + 1} requires a valid timezone-aware ISO-8601 as-of timestamp.`;
      }
    }
    if (budget.max_model_calls < 1 || budget.max_model_calls > 64) {
      return "Max model calls must be between 1 and 64.";
    }
    if (budget.max_total_tokens < 1_000 || budget.max_total_tokens > 2_000_000) {
      return "Max total tokens must be between 1,000 and 2,000,000.";
    }
    if (budget.deadline_seconds < 10 || budget.deadline_seconds > 3_600) {
      return "Deadline must be between 10 and 3,600 seconds.";
    }
    return null;
  }

  async function launchParallelBatch() {
    const err = validateTasks();
    if (err) {
      setLaunchFeedback({ kind: "error", text: err });
      return;
    }

    setLaunching(true);
    setLaunchFeedback(null);

    const results = await Promise.all(
      tasks.map(async (task) => {
        const res = await fetchParsed("/api/runs", parseRunRecord, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            question: task.question.trim(),
            issuer_ids: task.issuerIds,
            as_of: task.asOf.trim(),
            budget,
          }),
        });
        return { task, res };
      }),
    );

    const created: RunRecord[] = [];
    const failures: string[] = [];

    for (const item of results) {
      if (item.res.ok) {
        created.push(item.res.data);
      } else {
        failures.push(`${item.task.label}: ${item.res.error.message} (${item.res.status})`);
      }
    }

    if (created.length > 0) {
      setLaunchedIds((prev) => [...created.map((r) => r.run_id), ...prev]);
      setRuns((prev) => {
        const map = new Map<string, RunRecord>();
        for (const r of created) map.set(r.run_id, r);
        for (const r of prev) {
          if (!map.has(r.run_id)) map.set(r.run_id, r);
        }
        return Array.from(map.values());
      });
    }

    if (failures.length === 0) {
      setLaunchFeedback({
        kind: "ok",
        text: `Dispatched ${created.length} parallel run${created.length === 1 ? "" : "s"} with independent Idempotency-Keys. Swarm monitor is polling every 2.5s.`,
      });
    } else if (created.length > 0) {
      setLaunchFeedback({
        kind: "error",
        text: `Dispatched ${created.length} of ${tasks.length} runs. Failures: ${failures.join(" · ")}`,
      });
    } else {
      setLaunchFeedback({
        kind: "error",
        text: `Batch dispatch failed: ${failures.join(" · ")}`,
      });
    }

    setLaunching(false);
    void refreshRuns();
  }

  async function cancelRun(runId: string) {
    setCancellingIds((prev) => ({ ...prev, [runId]: true }));
    const res = await fetchParsed(`/api/runs/${runId}/cancel`, parseRunRecord, {
      method: "POST",
    });
    if (res.ok) {
      setRuns((prev) => prev.map((r) => (r.run_id === runId ? res.data : r)));
    }
    setCancellingIds((prev) => ({ ...prev, [runId]: false }));
    void refreshRuns();
  }

  const auditRows = useMemo(() => {
    return runs
      .filter((r) => detailsByRunId[r.run_id]?.revision != null)
      .slice(0, 12)
      .map((r) => {
        const rev = detailsByRunId[r.run_id].revision!;
        const checks = rev.verification.checks;
        const passed = checks.filter((c) => c.passed).length;
        const failed = checks.filter((c) => !c.passed).length;
        const hardFailures = checks.filter((c) => !c.passed && c.hard).length;
        const advisoryFailures = checks.filter((c) => !c.passed && !c.hard).length;
        return {
          run: r,
          claimsCount: rev.report.claims.length,
          passed,
          failed,
          hardFailures,
          advisoryFailures,
          repairCycle: rev.verification.repair_cycle,
          verificationPassed: rev.verification.passed,
        };
      });
  }, [runs, detailsByRunId]);

  const summaryStats = useMemo(() => {
    const activeCount = runs.filter((r) => !TERMINAL.includes(r.status)).length;
    const waitingCount = runs.filter((r) => r.status === "waiting_approval").length;
    const publishedCount = runs.filter((r) => r.status === "published").length;
    const failedCount = runs.filter((r) => r.status === "failed").length;
    return { activeCount, waitingCount, publishedCount, failedCount };
  }, [runs]);

  return (
    <div className="space-y-6">
      {/* Top KPI strip */}
      <FadeIn>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#222228] bg-[#101013] px-4 py-3">
            <p className="text-xs text-[#71717A]">Active swarm</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F4F4F5]">
              {summaryStats.activeCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#222228] bg-[#101013] px-4 py-3">
            <p className="text-xs text-[#71717A]">Waiting approval</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#FBBF24]">
              {summaryStats.waitingCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#222228] bg-[#101013] px-4 py-3">
            <p className="text-xs text-[#71717A]">Published</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#34D399]">
              {summaryStats.publishedCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#222228] bg-[#101013] px-4 py-3">
            <p className="text-xs text-[#71717A]">Failed</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F87171]">
              {summaryStats.failedCount}
            </p>
          </div>
        </div>
      </FadeIn>

      {issuersError ? (
        <p
          role="alert"
          className="rounded-md border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
        >
          Issuer catalog unreachable: {issuersError}. Using default issuer identifiers for batch templates.
        </p>
      ) : null}

      {runsError || pollError ? (
        <p
          role="alert"
          className="rounded-md border border-[#FBBF24]/35 bg-[#FBBF24]/10 px-3.5 py-2.5 text-xs text-[#FBBF24]"
        >
          Run telemetry warning: {pollError ?? runsError}
        </p>
      ) : null}

      {/* Parallel Multi-Agent Batch Launcher */}
      <FadeIn delay={0.04}>
        <section
          aria-label="Parallel multi-agent batch launcher"
          className="rounded-lg border border-[#222228] bg-[#101013]"
          data-testid="parallel-batch-launcher"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222228] px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-[#F4F4F5]">Parallel multi-agent batch launcher</h2>
              <p className="text-xs text-[#71717A]">
                Dispatch 1 to 4 concurrent runs simultaneously via independent Idempotency-Keys and shared budget guardrails.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={addTask}
                disabled={tasks.length >= 4 || launching}
                className="border-[#222228] bg-[#16161B] text-[#F4F4F5] hover:bg-[#1E1E24]"
              >
                Add run ({tasks.length}/4)
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void launchParallelBatch()}
                disabled={launching}
                data-testid="launch-batch-button"
              >
                {launching
                  ? `Dispatching ${tasks.length} runs…`
                  : `Launch ${tasks.length} parallel run${tasks.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>

          <div className="space-y-5 p-4">
            {/* Presets */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A1A1AA]">Institutional workflow presets</p>
              <div className="grid gap-3 md:grid-cols-3">
                {PRESETS.map((preset) => {
                  const active = selectedPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={cn(
                        "flex flex-col items-start rounded-md border p-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F5]",
                        active
                          ? "border-[#F4F4F5]/40 bg-[#16161B]"
                          : "border-[#222228] bg-[#09090B] hover:border-[#34343D] hover:bg-[#16161B]/60",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#F4F4F5]">{preset.name}</span>
                        <span className="rounded border border-[#222228] bg-[#101013] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                          {preset.runCountLabel}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#71717A]">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shared Harness Budget Controls */}
            <div className="rounded-md border border-[#222228] bg-[#09090B] p-3.5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-medium text-[#F4F4F5]">Harness budget controls</h3>
                <span className="font-mono text-[11px] text-[#71717A]">
                  Applied per dispatched run in POST /v1/runs
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#A1A1AA]">Max model calls (1–64)</span>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={budget.max_model_calls}
                    onChange={(e) =>
                      setBudget((b) => ({
                        ...b,
                        max_model_calls: Math.max(1, Math.min(64, Number(e.target.value) || 1)),
                      }))
                    }
                    className="w-full rounded-md border border-[#222228] bg-[#16161B] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F5] focus:border-[#F4F4F5]/50 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#A1A1AA]">Max total tokens (1k–2M)</span>
                  <input
                    type="number"
                    min={1000}
                    max={2000000}
                    step={10000}
                    value={budget.max_total_tokens}
                    onChange={(e) =>
                      setBudget((b) => ({
                        ...b,
                        max_total_tokens: Math.max(
                          1000,
                          Math.min(2000000, Number(e.target.value) || 1000),
                        ),
                      }))
                    }
                    className="w-full rounded-md border border-[#222228] bg-[#16161B] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F5] focus:border-[#F4F4F5]/50 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#A1A1AA]">Deadline seconds (10–3600)</span>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    step={30}
                    value={budget.deadline_seconds}
                    onChange={(e) =>
                      setBudget((b) => ({
                        ...b,
                        deadline_seconds: Math.max(10, Math.min(3600, Number(e.target.value) || 10)),
                      }))
                    }
                    className="w-full rounded-md border border-[#222228] bg-[#16161B] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F5] focus:border-[#F4F4F5]/50 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Editable per-run task list */}
            <div className="space-y-3">
              {tasks.map((task, index) => (
                <div
                  key={task.id}
                  className="rounded-md border border-[#222228] bg-[#09090B] p-3.5"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-[#222228] bg-[#16161B] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                        #{index + 1}
                      </span>
                      <span className="text-xs font-medium text-[#F4F4F5]">{task.label}</span>
                    </div>
                    {tasks.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeTask(task.id)}
                        className="text-xs text-[#71717A] transition-colors hover:text-[#F87171]"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>

                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                    <div className="space-y-1.5">
                      <span className="block text-xs text-[#A1A1AA]">Issuer cohort</span>
                      <div className="flex flex-wrap gap-1.5">
                        {availableIssuerIds.map((issuerId) => {
                          const selected = task.issuerIds.includes(issuerId);
                          return (
                            <button
                              key={issuerId}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleTaskIssuer(task.id, issuerId)}
                              className={cn(
                                "rounded border px-2.5 py-1 font-mono text-xs transition-colors",
                                selected
                                  ? "border-[#F4F4F5]/50 bg-[#F4F4F5] text-[#09090B] font-medium"
                                  : "border-[#222228] bg-[#16161B] text-[#A1A1AA] hover:border-[#3A3A44] hover:text-[#F4F4F5]",
                              )}
                            >
                              {issuerId}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="block text-xs text-[#A1A1AA]">As-of cutoff (UTC)</span>
                      <input
                        type="text"
                        value={task.asOf}
                        onChange={(e) => updateTask(task.id, { asOf: e.target.value })}
                        className="w-full rounded-md border border-[#222228] bg-[#16161B] px-2.5 py-1 font-mono text-xs tabular-nums text-[#F4F4F5] focus:border-[#F4F4F5]/50 focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="mt-3 block space-y-1.5">
                    <span className="block text-xs text-[#A1A1AA]">Research prompt</span>
                    <textarea
                      rows={2}
                      value={task.question}
                      onChange={(e) => updateTask(task.id, { question: e.target.value })}
                      className="w-full rounded-md border border-[#222228] bg-[#16161B] px-3 py-2 text-xs leading-relaxed text-[#F4F4F5] placeholder:text-[#71717A] focus:border-[#F4F4F5]/50 focus:outline-none"
                    />
                  </label>
                </div>
              ))}
            </div>

            {launchFeedback ? (
              <p
                role={launchFeedback.kind === "error" ? "alert" : "status"}
                data-testid="batch-launch-feedback"
                className={cn(
                  "rounded-md border px-3.5 py-2.5 text-xs",
                  launchFeedback.kind === "error"
                    ? "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]"
                    : "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]",
                )}
              >
                {launchFeedback.text}
              </p>
            ) : null}
          </div>
        </section>
      </FadeIn>

      {/* Live Parallel Swarm Monitor */}
      <FadeIn delay={0.08}>
        <section
          aria-label="Parallel swarm monitor"
          className="rounded-lg border border-[#222228] bg-[#101013]"
          data-testid="swarm-monitor"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222228] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <StatusPulse color={hasActiveRuns ? "teal" : "muted"} active={hasActiveRuns} />
              <div>
                <h2 className="text-sm font-medium text-[#F4F4F5]">Parallel swarm monitor</h2>
                <p className="text-xs text-[#71717A]">
                  {hasActiveRuns
                    ? "Polling active runs every 2.5s until all runs reach a terminal state."
                    : "All runs are currently idle or terminal."}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refreshRuns()}
              className="border-[#222228] bg-[#16161B] text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              Refresh now
            </Button>
          </div>

          {activeOrRecentBatchRuns.length === 0 ? (
            <p className="px-4 py-6 text-xs text-[#71717A]">
              No runs recorded yet. Launch a parallel batch above to observe multi-agent execution.
            </p>
          ) : (
            <div className="divide-y divide-[#222228]">
              {activeOrRecentBatchRuns.map((run) => {
                const statusMeta = STATUS_DISPLAY[run.status];
                const nonTerminal = !TERMINAL.includes(run.status);
                const isCancelling = Boolean(cancellingIds[run.run_id]);
                return (
                  <div
                    key={run.run_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#16161B]/60"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPulse
                          color={statusMeta.dot}
                          active={run.status === "running" || run.status === "queued"}
                        />
                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px]",
                            statusMeta.tone,
                          )}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="font-mono text-xs text-[#F4F4F5]">
                          {run.run_id.slice(0, 14)}
                        </span>
                        <CopyButton value={run.run_id} label="Copy ID" />
                        <span className="font-mono text-xs text-[#A1A1AA]">
                          {run.issuer_ids.join(", ")}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A]">
                          {run.mode === "fixture" ? "Fixture" : run.model ?? "Live model"}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[#A1A1AA]">{run.question}</p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-xs tabular-nums text-[#F4F4F5]">
                          {formatElapsed(run.created_at, run.updated_at, run.status, nowMs)}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[#71717A]">
                          as-of {run.as_of.slice(0, 10)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/research/${run.run_id}`}
                          className="inline-flex items-center rounded-md border border-[#222228] bg-[#16161B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#3A3A44] hover:bg-[#1E1E24]"
                        >
                          Inspect run
                        </Link>
                        {nonTerminal ? (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={isCancelling || run.status === "cancel_requested"}
                            onClick={() => void cancelRun(run.run_id)}
                          >
                            {isCancelling ? "Cancelling…" : "Cancel"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </FadeIn>

      {/* ECharts Analytics */}
      <FadeIn delay={0.12}>
        <EvalCharts runs={runs} detailsByRunId={detailsByRunId} />
      </FadeIn>

      {/* Eval & Verification Audit Matrix */}
      <FadeIn delay={0.16}>
        <section
          aria-label="Evaluation and verification audit matrix"
          className="rounded-lg border border-[#222228] bg-[#101013]"
          data-testid="eval-audit-matrix"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222228] px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-[#F4F4F5]">
                Verification &amp; evaluation audit matrix
              </h2>
              <p className="text-xs text-[#71717A]">
                Claim grounding, deterministic verification outcomes, repair cycles, and hard vs. advisory failures across recent revisions.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#71717A]">
              {loadingDetails ? "Syncing revisions…" : `${auditRows.length} verified revision${auditRows.length === 1 ? "" : "s"}`}
            </span>
          </div>

          {auditRows.length === 0 ? (
            <p className="px-4 py-6 text-xs text-[#71717A]">
              {loadingDetails
                ? "Loading revision details for recent runs…"
                : "No runs with verified revisions yet. Complete a run to inspect verification metrics."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs text-[#F4F4F5]">
                <thead>
                  <tr className="border-b border-[#222228] bg-[#16161B] text-[#A1A1AA]">
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Run ID</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Model</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Issuers</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Claims</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Checks (Pass / Fail)</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Repair cycles</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Hard / Advisory</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Status</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Updated</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222228]">
                  {auditRows.map((row) => {
                    const st = STATUS_DISPLAY[row.run.status];
                    return (
                      <tr key={row.run.run_id} className="transition-colors hover:bg-[#16161B]/60">
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#F4F4F5]">
                          {row.run.run_id.slice(0, 12)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#A1A1AA]">
                          {row.run.mode === "fixture" ? "Fixture" : row.run.model ?? "Live"}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#F4F4F5]">
                          {row.run.issuer_ids.join(", ")}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono tabular-nums text-[#F4F4F5]">
                          {row.claimsCount}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono tabular-nums">
                          <span className="text-[#34D399]">{row.passed}</span>
                          <span className="text-[#71717A]"> / </span>
                          <span className={row.failed > 0 ? "text-[#F87171]" : "text-[#71717A]"}>
                            {row.failed}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono tabular-nums text-[#A1A1AA]">
                          {row.repairCycle}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono tabular-nums">
                          <span className={row.hardFailures > 0 ? "text-[#F87171]" : "text-[#71717A]"}>
                            {row.hardFailures} hard
                          </span>
                          <span className="text-[#71717A]"> · </span>
                          <span className={row.advisoryFailures > 0 ? "text-[#FBBF24]" : "text-[#71717A]"}>
                            {row.advisoryFailures} adv
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5">
                          <span
                            className={cn(
                              "inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px]",
                              st.tone,
                            )}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-[#71717A]">
                          {fmtTime(row.run.updated_at)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5">
                          <Link
                            href={`/research/${row.run.run_id}`}
                            className="text-xs font-medium text-[#F4F4F5] underline decoration-[#71717A] underline-offset-4 transition-colors hover:decoration-[#F4F4F5]"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </FadeIn>
    </div>
  );
}
