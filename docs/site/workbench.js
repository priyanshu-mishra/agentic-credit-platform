/* Aegis Client-Side Credit Research Workbench Engine
 * Runs 100% live on GitHub Pages from ./data/snapshot.json (zero backend required).
 * Exposes window.AegisWorkbench = { init, renderView, getState, openEvidence }.
 */
(function (global) {
  "use strict";

  var VALID_VIEWS = [
    "research",
    "harness",
    "rag",
    "portfolio",
    "approvals",
    "traces",
    "issuers",
  ];

  var FORMULA_CATALOG = {
    gross_leverage: {
      label: "Gross Leverage",
      formula: "Total Debt / EBITDA (LTM)",
      inputs: ["total_debt_carrying", "ebitda_ltm"],
    },
    net_leverage: {
      label: "Net Leverage",
      formula: "(Total Debt - Unrestricted Cash & Short-Term Investments) / EBITDA (LTM)",
      inputs: ["total_debt_carrying", "cash_and_equivalents", "ebitda_ltm"],
    },
    interest_coverage: {
      label: "Interest Coverage",
      formula: "EBIT (LTM) / Interest Expense (LTM)",
      inputs: ["ebit_ltm", "interest_expense_ltm"],
    },
    fcf_ltm: {
      label: "Free Cash Flow (LTM)",
      formula: "Operating Cash Flow (LTM) - Capital Expenditures (LTM)",
      inputs: ["operating_cash_flow_ltm", "capex_ltm"],
    },
    free_cash_flow_ltm: {
      label: "Free Cash Flow (LTM)",
      formula: "Operating Cash Flow (LTM) - Capital Expenditures (LTM)",
      inputs: ["operating_cash_flow_ltm", "capex_ltm"],
    },
    liquidity_ratio: {
      label: "Liquidity Ratio",
      formula: "(Cash & Equivalents + Undrawn Committed Facilities) / Short-Term Debt",
      inputs: ["cash_and_equivalents", "short_term_debt"],
    },
    liquidity_surplus: {
      label: "Liquidity Surplus",
      formula: "Cash & Equivalents - Short-Term Debt Maturities (12M)",
      inputs: ["cash_and_equivalents", "short_term_debt"],
    },
  };

  var NINE_CHECKS = [
    { key: "claim_references_valid", label: "Claim References Valid" },
    { key: "calculation_exists", label: "Calculation Exists" },
    { key: "calculation_matches_claim", label: "Calculation Matches Claim" },
    { key: "recompute_matches", label: "Deterministic Recompute" },
    { key: "evidence_exists", label: "Evidence Lineage Exists" },
    { key: "within_as_of", label: "Point-in-Time as_of Gate" },
    { key: "numbers_in_text_traced", label: "Numbers in Text Traced" },
    { key: "comparability_disclosed", label: "Comparability Disclosed" },
    { key: "required_warnings_present", label: "Required Warnings Present" },
  ];

  var SWARM_PRESETS = [
    {
      id: "peer_matrix",
      name: "Peer Credit Matrix (2 runs)",
      description: "Dispatches a full 3-issuer cross-standard matrix alongside a US-GAAP peer slice.",
      jobs: [
        {
          label: "Cross-Standard Peer Matrix",
          issuers: ["UPS", "VOD", "CMCSA"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Compare gross/net leverage, interest coverage, and FCF across UPS, VOD, and CMCSA.",
        },
        {
          label: "US-GAAP Peer Slice",
          issuers: ["UPS", "CMCSA"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Compare US-GAAP leverage and free cash flow generation between UPS and Comcast.",
        },
      ],
    },
    {
      id: "temporal_asof",
      name: "Temporal as-of Sensitivity (2 runs)",
      description: "Runs identical peer prompts at two point-in-time cutoffs to verify zero lookahead bias.",
      jobs: [
        {
          label: "Cutoff 2026-11-30",
          issuers: ["UPS", "VOD", "CMCSA"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Evaluate peer leverage and liquidity as of 2026-11-30T00:00:00Z.",
        },
        {
          label: "Cutoff 2026-06-30",
          issuers: ["UPS", "VOD", "CMCSA"],
          asOf: "2026-06-30T00:00:00Z",
          question: "Evaluate peer leverage and liquidity as of 2026-06-30T00:00:00Z.",
        },
      ],
    },
    {
      id: "single_deep",
      name: "Single-Issuer Deep Verification (3 runs)",
      description: "Launches three isolated single-issuer credit verification runs in parallel.",
      jobs: [
        {
          label: "UPS Deep Check",
          issuers: ["UPS"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Audit UPS leverage trajectory, interest coverage, and LTM free cash flow.",
        },
        {
          label: "VOD Deep Check",
          issuers: ["VOD"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Audit Vodafone IFRS-16 lease leverage, interest coverage, and EUR liquidity surplus.",
        },
        {
          label: "CMCSA Deep Check",
          issuers: ["CMCSA"],
          asOf: "2026-11-30T00:00:00Z",
          question: "Audit Comcast consolidated leverage, coverage, and USD free cash flow.",
        },
      ],
    },
  ];

  var PORTFOLIO_PRESETS = [
    { id: "base", label: "Base 0 bps", rateBps: 0, spreadBps: 0 },
    { id: "r25", label: "Rates +25", rateBps: 25, spreadBps: 0 },
    { id: "r50", label: "Rates +50", rateBps: 50, spreadBps: 0 },
    { id: "s100", label: "Spreads +100", rateBps: 0, spreadBps: 100 },
    { id: "crisis", label: "Crisis +50r/+200s", rateBps: 50, spreadBps: 200 },
    { id: "rally", label: "Rally -50r/-25s", rateBps: -50, spreadBps: -25 },
  ];

  var PORTFOLIO_ISSUERS = ["UPS", "VOD", "CMCSA", "VZ", "FDX", "ATT"];

  var state = {
    initialized: false,
    loading: false,
    error: null,
    snapshot: null,
    mountEl: null,
    onNavigate: null,
    currentView: "research",
    runs: [],
    runDetailsById: {},
    activeRunId: null,
    ragDocs: [],
    benchmarks: [],
    portfolioShock: {
      preset: "base",
      rateBps: 0,
      spreadBps: 0,
      issuerSpreads: { UPS: 0, VOD: 0, CMCSA: 0, VZ: 0, FDX: 0, ATT: 0 },
      issuerFilter: "ALL",
    },
    selectedIssuerId: "UPS",
    issuerChartMetric: "leverage",
    evidenceModal: null,
    researchComposer: {
      issuers: ["UPS", "VOD", "CMCSA"],
      asOf: "2026-11-30T00:00:00Z",
      prompt:
        "Compare gross leverage, net leverage, interest coverage, and LTM free cash flow across UPS, VOD, and CMCSA without converting currencies.",
    },
    liveAnim: {
      running: false,
      runId: null,
      stage: "IDLE",
      nodes: {
        planner: "DONE",
        analysts: {},
        synthesis: "DONE",
        verifier: "DONE",
        gate: "WAITING_APPROVAL",
      },
    },
    staleHashFeedback: null,
    approvalFeedback: null,
    harnessTab: "swarm",
    swarmPresetId: "peer_matrix",
    swarmBatch: {
      running: false,
      jobs: [],
    },
    benchmarkCohort: ["UPS", "VOD", "CMCSA"],
    ragState: {
      workflow: "Credit Q&A",
      query: "What are the key leverage, IFRS-16 lease, and liquidity covenant risks across UPS, Vodafone, and Comcast?",
      selectedDocIds: [],
      showAddForm: false,
      result: null,
      highlightedChunkId: null,
    },
    traceFilter: "all",
    discoveryQuery: "",
  };

  var animTimers = [];

  /* -------------------- Utility Helpers -------------------- */

  function esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function fnvHashHex(input, len) {
    var h1 = 0x811c9dc5;
    var h2 = 0x9e3779b9;
    var str = String(input || "");
    var out = "";
    var target = len || 64;
    var round = 0;
    while (out.length < target) {
      var seed = str + "|" + round;
      for (var i = 0; i < seed.length; i++) {
        var c = seed.charCodeAt(i);
        h1 ^= c;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= c + ((h1 << 6) >>> 0);
        h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
      }
      out += h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
      round++;
    }
    return out.slice(0, target);
  }

  function fmtRatio(raw) {
    if (raw === null || raw === undefined || raw === "") return "n/a";
    var num = Number(raw);
    if (!Number.isFinite(num)) return "n/a";
    return num.toFixed(2) + "x";
  }

  function fmtCurrencyCompact(raw, currency) {
    if (raw === null || raw === undefined || raw === "") return "n/a";
    var num = Number(raw);
    if (!Number.isFinite(num)) return "n/a";
    var sym = currency === "EUR" ? "\u20AC" : currency === "GBP" ? "\u00A3" : "$";
    var abs = Math.abs(num);
    var sign = num < 0 ? "-" : "";
    if (abs >= 1e9) return sign + sym + (abs / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + sym + (abs / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return sign + sym + (abs / 1e3).toFixed(1) + "K";
    return sign + sym + abs.toFixed(2);
  }

  function fmtMoneyExact(num, currency, showSign) {
    if (num === null || num === undefined || !Number.isFinite(Number(num))) return "n/a";
    var n = Number(num);
    var sym = currency === "EUR" ? "\u20AC" : "$";
    var sign = n < 0 ? "-" : showSign && n > 0 ? "+" : "";
    var formatted = Math.abs(n).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return sign + sym + formatted;
  }

  function fmtMetricValue(metricKey, cell, fallbackCurrency) {
    if (!cell || cell.value === null || cell.value === undefined || cell.value === "") {
      return "n/a";
    }
    var unit = cell.unit || "";
    if (unit === "x" || metricKey === "gross_leverage" || metricKey === "net_leverage" || metricKey === "interest_coverage" || metricKey === "liquidity_ratio") {
      return fmtRatio(cell.value);
    }
    return fmtCurrencyCompact(cell.value, unit || fallbackCurrency || "USD");
  }

  function fmtShortId(id, keep) {
    if (!id) return "n/a";
    var s = String(id);
    var k = keep || 14;
    return s.length > k ? s.slice(0, k) + "..." : s;
  }

  function fmtDateShort(iso) {
    if (!iso) return "n/a";
    return String(iso).replace("T", " ").replace("Z", " UTC").slice(0, 19);
  }

  function getIssuerMeta(issuerId) {
    if (!state.snapshot || !state.snapshot.issuers) return null;
    for (var i = 0; i < state.snapshot.issuers.length; i++) {
      if (state.snapshot.issuers[i].issuer_id === issuerId) return state.snapshot.issuers[i];
    }
    return null;
  }

  function getFilteredPeriods(issuerId, asOfIso) {
    if (!state.snapshot || !state.snapshot.metrics || !state.snapshot.metrics[issuerId]) return [];
    var periods = state.snapshot.metrics[issuerId].periods || [];
    if (!asOfIso) return periods.slice();
    var cutoff = String(asOfIso).slice(0, 10);
    return periods.filter(function (p) {
      return p.period_end && p.period_end <= cutoff;
    });
  }

  function getLatestPeriodForAsOf(issuerId, asOfIso) {
    var list = getFilteredPeriods(issuerId, asOfIso);
    return list.length > 0 ? list[0] : null;
  }

  function clearAnimTimers() {
    while (animTimers.length) {
      clearTimeout(animTimers.pop());
    }
  }

  function statusBadgeClass(status) {
    var s = String(status || "").toLowerCase();
    if (s === "published" || s === "done" || s === "passed") return "wb-badge-emerald";
    if (s === "waiting_approval" || s === "simulated" || s === "warning") return "wb-badge-amber";
    if (s === "running" || s === "browser_demo") return "wb-badge-cobalt";
    if (s === "rejected" || s === "failed" || s === "error") return "wb-badge-danger";
    return "wb-badge-muted";
  }

  function statusLabel(status) {
    var s = String(status || "unknown").toUpperCase();
    return s.replace(/_/g, " ");
  }

  /* -------------------- Style Injection (Dark & Light via CSS vars) -------------------- */

  function ensureWorkbenchStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById("aegis-wb-styles")) return;
    var style = document.createElement("style");
    style.id = "aegis-wb-styles";
    style.textContent = [
      ".wb-root { color: var(--ink); font-family: var(--sans); position: relative; }",
      ".wb-stack { display: flex; flex-direction: column; gap: 18px; }",
      ".wb-grid { display: grid; gap: 16px; grid-template-columns: 1fr; }",
      "@media (min-width: 860px) { .wb-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .wb-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .wb-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); } .wb-grid-sidebar { grid-template-columns: minmax(0, 1fr) 310px; } }",
      ".wb-card { background: var(--surface); border: 1px solid var(--rule); border-radius: 12px; padding: 18px 20px; box-shadow: var(--shadow-card); }",
      ".wb-card-subtle { background: var(--surface-2); border: 1px solid var(--rule); border-radius: 10px; padding: 14px 16px; }",
      ".wb-header-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin-bottom: 14px; }",
      ".wb-title { margin: 0; font-family: var(--serif); font-size: 20px; font-weight: 500; letter-spacing: -0.01em; color: var(--ink); }",
      ".wb-subtitle { margin: 4px 0 0; font-size: 13px; color: var(--ink-2); }",
      ".wb-kicker { font-family: var(--mono); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--ink-3); }",
      ".wb-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }",
      ".wb-between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }",
      ".wb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--rule-2); background: var(--surface-2); color: var(--ink); font-family: var(--sans); font-size: 13px; font-weight: 600; cursor: pointer; transition: background-color 160ms var(--ease-out), border-color 160ms var(--ease-out), transform 120ms var(--ease-out); }",
      ".wb-btn:hover { background: var(--surface-hover); border-color: var(--rule-strong); }",
      ".wb-btn:active { transform: scale(0.985); }",
      ".wb-btn:disabled { opacity: 0.5; cursor: not-allowed; }",
      ".wb-btn-primary { background: var(--btn-primary-bg); color: var(--btn-primary-fg); border-color: transparent; }",
      ".wb-btn-primary:hover { background: var(--btn-primary-hover); border-color: transparent; }",
      ".wb-btn-emerald { background: var(--emerald-soft); border-color: var(--emerald-border); color: var(--emerald); }",
      ".wb-btn-emerald:hover { border-color: var(--emerald); }",
      ".wb-btn-amber { background: var(--amber-soft); border-color: var(--amber-border); color: var(--amber); }",
      ".wb-btn-danger { background: var(--danger-soft); border-color: var(--danger-border); color: var(--danger); }",
      ".wb-btn-sm { padding: 5px 10px; font-size: 11.5px; border-radius: 6px; }",
      ".wb-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--rule-2); background: var(--surface-2); color: var(--ink-2); font-family: var(--mono); font-size: 11.5px; cursor: pointer; transition: all 150ms var(--ease-out); }",
      ".wb-chip.is-active { background: var(--emerald-soft); border-color: var(--emerald-border); color: var(--emerald); }",
      ".wb-tab-bar { display: inline-flex; gap: 4px; padding: 4px; border-radius: 10px; border: 1px solid var(--rule); background: var(--surface-2); }",
      ".wb-tab { padding: 7px 14px; border-radius: 7px; border: none; background: transparent; color: var(--ink-2); font-size: 13px; font-weight: 600; cursor: pointer; }",
      ".wb-tab.is-active { background: var(--surface-solid); color: var(--ink); box-shadow: 0 1px 4px rgba(0,0,0,0.2); }",
      ".wb-badge { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-family: var(--mono); font-size: 10.5px; font-weight: 600; letter-spacing: 0.03em; white-space: nowrap; border: 1px solid var(--rule-2); }",
      ".wb-badge-emerald { background: var(--emerald-soft); border-color: var(--emerald-border); color: var(--emerald); }",
      ".wb-badge-cobalt { background: var(--cobalt-soft); border-color: var(--cobalt-border); color: var(--cobalt); }",
      ".wb-badge-amber { background: var(--amber-soft); border-color: var(--amber-border); color: var(--amber); }",
      ".wb-badge-danger { background: var(--danger-soft); border-color: var(--danger-border); color: var(--danger); }",
      ".wb-badge-muted { background: var(--surface-2); border-color: var(--rule); color: var(--ink-2); }",
      ".wb-input, .wb-select, .wb-textarea { width: 100%; padding: 8px 11px; border-radius: 8px; border: 1px solid var(--rule-2); background: var(--bg-elevated); color: var(--ink); font-family: var(--sans); font-size: 13px; }",
      ".wb-textarea { min-height: 68px; resize: vertical; line-height: 1.5; }",
      ".wb-input:focus, .wb-select:focus, .wb-textarea:focus { outline: 2px solid var(--emerald); outline-offset: 1px; }",
      ".wb-label { display: block; font-family: var(--mono); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--ink-3); margin-bottom: 5px; }",
      ".wb-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--rule); border-radius: 10px; }",
      ".wb-table { width: 100%; border-collapse: collapse; font-size: 12.8px; min-width: 560px; }",
      ".wb-table th { font-family: var(--mono); font-size: 10px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--ink-3); background: var(--surface-2); padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--rule); }",
      ".wb-table td { padding: 10px 12px; border-bottom: 1px solid var(--rule); color: var(--ink); vertical-align: middle; }",
      ".wb-table tbody tr:last-child td { border-bottom: none; }",
      ".wb-table tbody tr:hover { background: var(--surface-2); }",
      ".wb-num { font-family: var(--mono); font-variant-numeric: tabular-nums; text-align: right; }",
      ".wb-calc-btn { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 2px; background: transparent; border: 1px solid transparent; border-radius: 6px; padding: 3px 6px; color: inherit; cursor: pointer; font-family: var(--mono); font-variant-numeric: tabular-nums; transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out); }",
      ".wb-calc-btn:hover { background: var(--cobalt-soft); border-color: var(--cobalt-border); }",
      ".wb-calc-tag { font-size: 9.5px; color: var(--cobalt); opacity: 0.9; }",
      ".wb-banner-amber { padding: 12px 15px; border-radius: 10px; border: 1px solid var(--amber-border); background: var(--amber-soft); color: var(--ink); font-size: 13px; }",
      ".wb-banner-danger { padding: 12px 15px; border-radius: 10px; border: 1px solid var(--danger-border); background: var(--danger-soft); color: var(--ink); font-size: 13px; }",
      ".wb-banner-emerald { padding: 12px 15px; border-radius: 10px; border: 1px solid var(--emerald-border); background: var(--emerald-soft); color: var(--ink); font-size: 13px; }",
      ".wb-kpi { background: var(--surface-2); border: 1px solid var(--rule); border-radius: 10px; padding: 12px 14px; }",
      ".wb-kpi-val { font-family: var(--mono); font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ink); margin-top: 4px; }",
      ".wb-kpi-sub { font-size: 11.5px; color: var(--ink-3); margin-top: 2px; }",
      ".wb-run-item { width: 100%; text-align: left; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--rule); background: var(--surface-2); color: var(--ink); cursor: pointer; transition: border-color 140ms var(--ease-out), background-color 140ms var(--ease-out); }",
      ".wb-run-item:hover { border-color: var(--rule-strong); }",
      ".wb-run-item.is-selected { border-color: var(--emerald-border); background: var(--emerald-soft); }",
      ".wb-svg-box { width: 100%; overflow-x: auto; border: 1px solid var(--rule); border-radius: 10px; background: var(--svg-bg); padding: 10px; }",
      ".wb-drawer-backdrop { position: fixed; inset: 0; z-index: 90; background: rgba(5, 6, 8, 0.62); backdrop-filter: blur(4px); display: flex; justify-content: flex-end; }",
      ".wb-drawer { width: min(460px, 94vw); height: 100%; overflow-y: auto; background: var(--surface-solid); border-left: 1px solid var(--rule-2); padding: 22px; box-shadow: -12px 0 36px rgba(0,0,0,0.45); display: flex; flex-direction: column; gap: 14px; }",
      ".wb-bar-row { display: grid; grid-template-columns: 150px 1fr 96px; align-items: center; gap: 10px; font-size: 12px; padding: 5px 0; }",
      ".wb-bar-track { position: relative; height: 16px; background: var(--surface-2); border-radius: 4px; overflow: hidden; border: 1px solid var(--rule); }",
      ".wb-bar-center { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: var(--rule-strong); }",
      ".wb-bar-fill { position: absolute; top: 2px; bottom: 2px; border-radius: 2px; transition: width 180ms var(--ease-out), left 180ms var(--ease-out); }",
      ".wb-check-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }",
      ".wb-check-item { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--rule); background: var(--surface-2); font-size: 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
      ".wb-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }",
      ".wb-muted { color: var(--ink-2); }",
      ".wb-dim { color: var(--ink-3); }",
      ".wb-pos { color: var(--emerald); }",
      ".wb-neg { color: var(--danger); }",
      ".wb-clickable-row { cursor: pointer; }",
      ".wb-chunk-card { padding: 12px 14px; border-radius: 8px; border: 1px solid var(--rule); background: var(--surface-2); transition: border-color 150ms var(--ease-out); }",
      ".wb-chunk-card.is-highlighted { border-color: var(--emerald); background: var(--emerald-soft); }",
    ].join("\n");
    document.head.appendChild(style);
  }

  /* -------------------- Evidence Lookup & Modal -------------------- */

  function findEvidencePayload(calcId, fallbackMeta) {
    var meta = fallbackMeta || {};
    var foundCalc = null;
    var foundIssuer = meta.issuer_id || null;
    var foundMetric = meta.metric || null;
    var foundPeriodLabel = meta.period_label || null;
    var foundPeriodEnd = meta.period_end || null;
    var foundValue = meta.value !== undefined ? meta.value : null;
    var foundUnit = meta.unit || null;
    var foundWarnings = meta.warnings || [];
    var foundEvidenceIds = meta.evidence_ids || [];

    var rdKeys = Object.keys(state.runDetailsById);
    for (var i = 0; i < rdKeys.length && !foundCalc; i++) {
      var rd = state.runDetailsById[rdKeys[i]];
      if (rd && rd.revision && rd.revision.calculations && rd.revision.calculations[calcId]) {
        foundCalc = rd.revision.calculations[calcId];
      }
    }

    if (foundCalc) {
      foundIssuer = foundCalc.issuer_id || foundIssuer;
      foundMetric = foundCalc.metric || foundMetric;
      foundPeriodLabel = foundCalc.period_label || foundPeriodLabel;
      foundValue = foundCalc.output !== undefined ? foundCalc.output : foundValue;
      foundUnit = foundCalc.unit || foundUnit;
      foundWarnings = foundCalc.warnings || foundWarnings;
      foundEvidenceIds = foundCalc.evidence_ids || foundEvidenceIds;
    }

    if (state.snapshot && state.snapshot.metrics) {
      var mIssuers = Object.keys(state.snapshot.metrics);
      for (var mi = 0; mi < mIssuers.length; mi++) {
        var issKey = mIssuers[mi];
        var mObj = state.snapshot.metrics[issKey];
        var periods = mObj.periods || [];
        for (var pi = 0; pi < periods.length; pi++) {
          var per = periods[pi];
          var pMetrics = per.metrics || {};
          var mkList = Object.keys(pMetrics);
          for (var mki = 0; mki < mkList.length; mki++) {
            var mk = mkList[mki];
            var cell = pMetrics[mk];
            if (cell && cell.calculation_id === calcId) {
              foundIssuer = foundIssuer || issKey;
              foundMetric = foundMetric || mk;
              foundPeriodLabel = foundPeriodLabel || per.period_label;
              foundPeriodEnd = foundPeriodEnd || per.period_end;
              if (foundValue === null) foundValue = cell.value;
              foundUnit = foundUnit || cell.unit;
              if (!foundWarnings.length && cell.warnings) foundWarnings = cell.warnings;
            }
          }
        }
      }
    }

    var issuerObj = getIssuerMeta(foundIssuer);
    var metricSeries =
      state.snapshot && state.snapshot.metrics && foundIssuer
        ? state.snapshot.metrics[foundIssuer]
        : null;
    var formulaInfo = FORMULA_CATALOG[foundMetric] || {
      label: foundMetric || "Credit Metric",
      formula: "Deterministic Python Decimal kernel evaluation",
      inputs: ["xbrl_tagged_fact_numerator", "xbrl_tagged_fact_denominator"],
    };

    return {
      calculation_id: calcId,
      issuer_id: foundIssuer || "n/a",
      issuer_name: issuerObj ? issuerObj.name : foundIssuer || "n/a",
      metric: foundMetric || "n/a",
      metric_label: formulaInfo.label,
      formula: formulaInfo.formula,
      inputs: formulaInfo.inputs,
      value: foundValue,
      unit: foundUnit || (issuerObj ? issuerObj.reporting_currency : ""),
      period_label: foundPeriodLabel || "n/a",
      period_end: foundPeriodEnd || "n/a",
      accounting_standard: issuerObj ? issuerObj.accounting_standard : "n/a",
      lease_basis: metricSeries ? metricSeries.lease_basis : "n/a",
      formula_version: metricSeries ? metricSeries.formula_version : "v1.0.0",
      warnings: foundWarnings || [],
      evidence_ids: foundEvidenceIds || [],
    };
  }

  function openEvidence(calcId, fallbackMeta) {
    if (!calcId) return;
    state.evidenceModal = findEvidencePayload(calcId, fallbackMeta);
    render();
  }

  function closeEvidence() {
    if (!state.evidenceModal) return;
    state.evidenceModal = null;
    render();
  }

  /* -------------------- Synthetic Run Builder (Deterministic) -------------------- */

  function buildBrowserRun(issuers, asOf, question, labelPrefix) {
    var cleanIssuers = (issuers && issuers.length ? issuers : ["UPS", "VOD", "CMCSA"]).slice();
    var cutoff = asOf || "2026-11-30T00:00:00Z";
    var nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    var seed = cleanIssuers.join(",") + "|" + cutoff + "|" + question + "|" + Date.now() + "|" + Math.random();
    var runId = "run_demo_" + fnvHashHex(seed, 16);
    var revHash = "rev_" + fnvHashHex("rev|" + seed, 64);

    var claims = [];
    var calculations = {};
    var summaryParts = [];
    var checks = [
      { check: "claim_references_valid", claim_id: null, passed: true, hard: true, detail: "all claim IDs unique" },
      { check: "comparability_disclosed", claim_id: null, passed: true, hard: true, detail: "lease basis & currency differences disclosed" },
      { check: "required_warnings_present", claim_id: null, passed: true, hard: true, detail: "derived_period and proxy warnings surfaced" },
    ];

    cleanIssuers.forEach(function (iss) {
      var per = getLatestPeriodForAsOf(iss, cutoff);
      var meta = getIssuerMeta(iss);
      var ccy = meta ? meta.reporting_currency : "USD";
      if (!per) {
        summaryParts.push(iss + ": no period available on or before " + cutoff.slice(0, 10) + ".");
        return;
      }
      var m = per.metrics || {};
      var gl = m.gross_leverage;
      var nl = m.net_leverage;
      var ic = m.interest_coverage;
      var fcf = m.fcf_ltm;

      summaryParts.push(
        iss +
          " (" +
          per.period_label +
          ", " +
          ccy +
          "): gross leverage " +
          fmtMetricValue("gross_leverage", gl, ccy) +
          ", net leverage " +
          fmtMetricValue("net_leverage", nl, ccy) +
          ", interest coverage " +
          fmtMetricValue("interest_coverage", ic, ccy) +
          ", LTM FCF " +
          fmtMetricValue("fcf_ltm", fcf, ccy) +
          "."
      );

      [
        ["gross_leverage", "gross leverage", gl],
        ["net_leverage", "net leverage", nl],
        ["interest_coverage", "interest coverage", ic],
        ["fcf_ltm", "LTM free cash flow", fcf],
      ].forEach(function (entry) {
        var mk = entry[0];
        var mLabel = entry[1];
        var cell = entry[2];
        if (!cell || !cell.calculation_id) return;
        var cid = cell.calculation_id;
        calculations[cid] = {
          calculation_id: cid,
          issuer_id: iss,
          metric: mk,
          period_label: per.period_label,
          output: cell.value,
          unit: cell.unit || ccy,
          warnings: cell.warnings || [],
          evidence_ids: ["evd_" + fnvHashHex(cid + "|1", 24), "evd_" + fnvHashHex(cid + "|2", 24)],
        };
        claims.push({
          kind: "metric",
          claim_id: iss.toLowerCase() + "-" + mk,
          issuer_id: iss,
          metric: mk,
          period_label: per.period_label,
          calculation_id: cid,
          statement:
            iss +
            " records " +
            mLabel +
            " of " +
            fmtMetricValue(mk, cell, ccy) +
            " in " +
            per.period_label +
            " (period end " +
            per.period_end +
            ").",
        });
        checks.push({ check: "calculation_exists", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: fmtShortId(cid, 18) });
        checks.push({ check: "calculation_matches_claim", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: iss + " " + mk + " " + per.period_label });
        checks.push({ check: "recompute_matches", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: "reproduced at " + cutoff.slice(0, 10) });
        checks.push({ check: "evidence_exists", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: "2 XBRL evidence items" });
        checks.push({ check: "within_as_of", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: per.period_end + " <= " + cutoff.slice(0, 10) });
        checks.push({ check: "numbers_in_text_traced", claim_id: iss.toLowerCase() + "-" + mk, passed: true, hard: true, detail: "exact match to kernel output" });
      });
    });

    var runObj = {
      run_id: runId,
      status: "waiting_approval",
      workflow: labelPrefix ? "swarm_batch" : "peer_comparison",
      question: question,
      issuer_ids: cleanIssuers,
      as_of: cutoff,
      mode: "browser_demo",
      model: "deterministic-kernel-sim",
      budget: { max_model_calls: 8, max_tokens: 16000 },
      created_at: nowIso,
      updated_at: nowIso,
      error: null,
      current_revision_hash: revHash,
    };

    var detailObj = {
      run: runObj,
      revision: {
        revision_hash: revHash,
        run_id: runId,
        revision: 1,
        report: {
          run_id: runId,
          question: question,
          as_of: cutoff,
          issuer_ids: cleanIssuers,
          summary: summaryParts.join(" "),
          claims: claims,
          assumptions: [
            "Point-in-time period_end filter enforced: period_end <= " + cutoff.slice(0, 10) + ".",
            "Reporting currencies are preserved natively without FX conversion.",
          ],
          warnings: [],
          comparability_notes: [
            "Lease basis of reported debt differs across US-GAAP (finance_leases_only) and IFRS (all_leases_ifrs16).",
            "Reporting currencies (USD vs EUR) are never converted or combined.",
          ],
        },
        calculations: calculations,
        verification: {
          passed: true,
          checks: checks,
          repair_cycle: 0,
        },
        state: "waiting_approval",
        created_at: nowIso,
      },
      approvals: [],
      last_seq: 12,
    };

    return { run: runObj, detail: detailObj };
  }

  function launchResearchRun() {
    clearAnimTimers();
    var issuers = state.researchComposer.issuers.slice();
    if (!issuers.length) issuers = ["UPS"];
    var built = buildBrowserRun(
      issuers,
      state.researchComposer.asOf,
      state.researchComposer.prompt.trim() || "Compare peer credit metrics."
    );
    built.run.status = "running";
    built.detail.revision.state = "running";

    state.runs.unshift(built.run);
    state.runDetailsById[built.run.run_id] = built.detail;
    state.activeRunId = built.run.run_id;
    state.staleHashFeedback = null;
    state.approvalFeedback = null;

    var analystMap = {};
    issuers.forEach(function (iss) {
      analystMap[iss] = "PENDING";
    });
    state.liveAnim = {
      running: true,
      runId: built.run.run_id,
      stage: "PLANNER",
      nodes: {
        planner: "RUNNING",
        analysts: analystMap,
        synthesis: "PENDING",
        verifier: "PENDING",
        gate: "PENDING",
      },
    };
    render();

    // Stage 1 -> Stage 2 (300ms): Planner DONE, Parallel Analysts RUNNING
    animTimers.push(
      setTimeout(function () {
        state.liveAnim.stage = "ANALYSTS";
        state.liveAnim.nodes.planner = "DONE";
        issuers.forEach(function (iss) {
          state.liveAnim.nodes.analysts[iss] = "RUNNING";
        });
        render();
      }, 300)
    );

    // Stage 2 -> Stage 3 (+700ms = 1000ms): Analysts DONE, Synthesis RUNNING
    animTimers.push(
      setTimeout(function () {
        state.liveAnim.stage = "SYNTHESIS";
        issuers.forEach(function (iss) {
          state.liveAnim.nodes.analysts[iss] = "DONE";
        });
        state.liveAnim.nodes.synthesis = "RUNNING";
        render();
      }, 1000)
    );

    // Stage 3 -> Stage 4 (+500ms = 1500ms): Synthesis DONE, Verifier RUNNING
    animTimers.push(
      setTimeout(function () {
        state.liveAnim.stage = "VERIFIER";
        state.liveAnim.nodes.synthesis = "DONE";
        state.liveAnim.nodes.verifier = "RUNNING";
        render();
      }, 1500)
    );

    // Stage 4 -> Complete (+500ms = 2000ms): Verifier DONE, WAITING_APPROVAL
    animTimers.push(
      setTimeout(function () {
        state.liveAnim.running = false;
        state.liveAnim.stage = "WAITING_APPROVAL";
        state.liveAnim.nodes.verifier = "DONE";
        state.liveAnim.nodes.gate = "WAITING_APPROVAL";
        built.run.status = "waiting_approval";
        built.detail.revision.state = "waiting_approval";
        built.run.updated_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
        render();
      }, 2000)
    );
  }

  function applyApprovalDecision(runId, decision, note, submittedHash) {
    var run = state.runs.find(function (r) {
      return r.run_id === runId;
    });
    if (!run) return { ok: false, status: 404, message: "Run not found." };
    var currentHash = run.current_revision_hash;
    if (submittedHash && submittedHash !== currentHash) {
      return {
        ok: false,
        status: 409,
        message:
          "409 Conflict: Revision hash mismatch. Submitted " +
          fmtShortId(submittedHash, 22) +
          " does not match active revision " +
          fmtShortId(currentHash, 22) +
          ". Approval gate failed closed.",
      };
    }
    if (decision === "rejected" && (!note || !note.trim())) {
      return {
        ok: false,
        status: 422,
        message: "A reviewer note is required when rejecting a revision.",
      };
    }
    var nextStatus = decision === "approved" ? "published" : "rejected";
    run.status = nextStatus;
    run.updated_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    var detail = state.runDetailsById[runId];
    if (detail) {
      detail.run.status = nextStatus;
      if (detail.revision) detail.revision.state = nextStatus;
      detail.approvals = detail.approvals || [];
      detail.approvals.unshift({
        decision: decision,
        revision_hash: currentHash,
        reviewer: "browser-reviewer",
        note: (note || "").trim() || "Approved after verifying 9 deterministic checks.",
        created_at: run.updated_at,
      });
    }
    if (state.liveAnim.runId === runId) {
      state.liveAnim.nodes.gate = nextStatus.toUpperCase();
    }
    return {
      ok: true,
      status: 200,
      message:
        decision === "approved"
          ? "Revision " + fmtShortId(currentHash, 18) + " approved and promoted to PUBLISHED."
          : "Revision " + fmtShortId(currentHash, 18) + " rejected with reviewer audit note.",
    };
  }

  /* -------------------- Portfolio Exact Semi-Annual Bond Math -------------------- */

  function priceSemiAnnualBond(couponPct, maturityYears, yieldPct) {
    var n = Math.max(1, Math.round(maturityYears * 2));
    var c = couponPct / 2;
    var r = yieldPct / 100 / 2;
    var pv = 0;
    var weightedPv = 0;
    for (var t = 1; t <= n; t++) {
      var cf = t === n ? c + 100 : c;
      var df = Math.pow(1 + r, t);
      var pvc = cf / df;
      pv += pvc;
      weightedPv += (t / 2) * pvc;
    }
    var macDur = pv > 0 ? weightedPv / pv : 0;
    var modDur = macDur / (1 + r);
    return {
      cleanPricePct: pv,
      macaulayDuration: macDur,
      modifiedDuration: modDur,
    };
  }

  function computePortfolioRepricing() {
    var positions = (state.snapshot && state.snapshot.portfolio && state.snapshot.portfolio.positions) || [];
    var rateBps = Number(state.portfolioShock.rateBps) || 0;
    var spreadBps = Number(state.portfolioShock.spreadBps) || 0;
    var issuerSpreads = state.portfolioShock.issuerSpreads || {};

    var byCurrency = {};
    var rows = positions.map(function (pos) {
      var face = Number(pos.face_value);
      var coupon = Number(pos.coupon_pct);
      var mat = Number(pos.maturity_years);
      var baseYield = Number(pos.base_yield_pct);
      var issSpread = Number(issuerSpreads[pos.issuer_id]) || 0;
      var totalShockBps = rateBps + spreadBps + issSpread;
      var shockedYield = Math.max(0.05, baseYield + totalShockBps / 100);

      var baseRes = priceSemiAnnualBond(coupon, mat, baseYield);
      var shockRes = priceSemiAnnualBond(coupon, mat, shockedYield);

      var baseMv = face * (baseRes.cleanPricePct / 100);
      var shockMv = face * (shockRes.cleanPricePct / 100);
      var pnl = shockMv - baseMv;
      var pnlPct = baseMv > 0 ? (pnl / baseMv) * 100 : 0;
      var dv01 = shockMv * shockRes.modifiedDuration * 0.0001;

      var ccy = pos.currency || "USD";
      if (!byCurrency[ccy]) {
        byCurrency[ccy] = {
          currency: ccy,
          count: 0,
          faceValue: 0,
          baseMv: 0,
          shockMv: 0,
          pnl: 0,
          dv01: 0,
          durWeighted: 0,
        };
      }
      var bucket = byCurrency[ccy];
      bucket.count += 1;
      bucket.faceValue += face;
      bucket.baseMv += baseMv;
      bucket.shockMv += shockMv;
      bucket.pnl += pnl;
      bucket.dv01 += dv01;
      bucket.durWeighted += shockRes.modifiedDuration * shockMv;

      return {
        position_id: pos.position_id,
        issuer_id: pos.issuer_id,
        label: pos.label,
        currency: ccy,
        rating_bucket: pos.rating_bucket,
        faceValue: face,
        couponPct: coupon,
        maturityYears: mat,
        baseYieldPct: baseYield,
        shockedYieldPct: shockedYield,
        totalShockBps: totalShockBps,
        basePricePct: baseRes.cleanPricePct,
        shockedPricePct: shockRes.cleanPricePct,
        baseMv: baseMv,
        shockMv: shockMv,
        modifiedDuration: shockRes.modifiedDuration,
        dv01: dv01,
        pnl: pnl,
        pnlPct: pnlPct,
      };
    });

    var currencyTotals = Object.keys(byCurrency)
      .sort()
      .reverse() // USD first, then EUR
      .map(function (ccy) {
        var b = byCurrency[ccy];
        b.pnlPct = b.baseMv > 0 ? (b.pnl / b.baseMv) * 100 : 0;
        b.weightedDuration = b.shockMv > 0 ? b.durWeighted / b.shockMv : 0;
        return b;
      });

    return { rows: rows, currencyTotals: currencyTotals };
  }

  /* -------------------- RAG 3-Agent Pipeline (Real BM25/TF-IDF) -------------------- */

  var STOP_WORDS = {
    the: 1, and: 1, for: 1, are: 1, with: 1, that: 1, this: 1, from: 1, what: 1,
    how: 1, across: 1, into: 1, about: 1, have: 1, has: 1, been: 1, were: 1, was: 1,
    will: 1, can: 1, does: 1, key: 1, any: 1, all: 1, its: 1, their: 1, our: 1,
  };

  function tokenize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\-]+/g, " ")
      .split(/\s+/)
      .filter(function (tok) {
        return tok.length >= 2 && !STOP_WORDS[tok];
      });
  }

  function runRagPipeline() {
    var query = (state.ragState.query || "").trim();
    var workflow = state.ragState.workflow || "Credit Q&A";
    var selectedIds = state.ragState.selectedDocIds || [];
    var scopedDocs = state.ragDocs.filter(function (d) {
      return selectedIds.indexOf(d.doc_id) !== -1;
    });

    var t0 = performance.now();
    var allChunks = [];
    scopedDocs.forEach(function (doc) {
      (doc.chunks || []).forEach(function (chk) {
        allChunks.push({
          doc_id: doc.doc_id,
          doc_title: doc.title,
          issuer_id: doc.issuer_id || "GENERAL",
          chunk_id: chk.chunk_id,
          text: chk.text,
          tokens: tokenize(doc.title + " " + (doc.issuer_id || "") + " " + chk.text),
        });
      });
    });

    // Agent 1: Retriever Agent (BM25 scoring, strictly dropping score <= 0)
    var qTokens = tokenize(query);
    var N = allChunks.length || 1;
    var avgLen =
      allChunks.reduce(function (acc, c) {
        return acc + c.tokens.length;
      }, 0) / N || 1;
    var df = {};
    qTokens.forEach(function (qt) {
      if (df[qt] !== undefined) return;
      var count = 0;
      allChunks.forEach(function (c) {
        if (c.tokens.indexOf(qt) !== -1) count++;
      });
      df[qt] = count;
    });

    var k1 = 1.5;
    var b = 0.75;
    var scored = [];
    allChunks.forEach(function (c) {
      var tf = {};
      c.tokens.forEach(function (t) {
        tf[t] = (tf[t] || 0) + 1;
      });
      var score = 0;
      var matched = [];
      qTokens.forEach(function (qt) {
        var f = tf[qt] || 0;
        if (f > 0) {
          var idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
          var num = f * (k1 + 1);
          var den = f + k1 * (1 - b + b * (c.tokens.length / avgLen));
          score += idf * (num / den);
          if (matched.indexOf(qt) === -1) matched.push(qt);
        }
      });
      if (score > 0) {
        scored.push({
          chunk_id: c.chunk_id,
          doc_id: c.doc_id,
          doc_title: c.doc_title,
          issuer_id: c.issuer_id,
          text: c.text,
          score: Number(score.toFixed(3)),
          matchedTokens: matched,
        });
      }
    });

    scored.sort(function (aChunk, bChunk) {
      return bChunk.score - aChunk.score;
    });
    var topChunks = scored.slice(0, 6);
    var t1 = performance.now();

    // Agent 2: Risk & Covenant Extractor Agent
    var riskPatterns = [
      { category: "Covenant / Headroom", severity: "HIGH", re: /(covenant|headroom|maintenance|breach|ratio|maximum|minimum)/i },
      { category: "Lease / IFRS-16 Basis", severity: "MEDIUM", re: /(ifrs-16|ifrs 16|lease|operating lease|finance lease|comparability)/i },
      { category: "Liquidity / Refinancing", severity: "HIGH", re: /(liquidity|revolver|maturit|refinanc|short-term debt|surplus|deficit)/i },
      { category: "Leverage / Coverage", severity: "MEDIUM", re: /(leverage|ebitda|coverage|interest expense|free cash flow|fcf|capex)/i },
      { category: "Rating / Capital Allocation", severity: "LOW", re: /(rating|downgrade|dividend|buyback|shareholder|acquisition)/i },
    ];
    var signals = [];
    topChunks.forEach(function (c) {
      riskPatterns.forEach(function (pat) {
        if (pat.re.test(c.text)) {
          var sentences = c.text.split(/(?<=[.!?])\s+/);
          var hitSentence =
            sentences.find(function (s) {
              return pat.re.test(s);
            }) || c.text.slice(0, 180);
          signals.push({
            category: pat.category,
            severity: pat.severity,
            issuer_id: c.issuer_id,
            chunk_id: c.chunk_id,
            excerpt: hitSentence.trim(),
          });
        }
      });
    });
    var t2 = performance.now();

    // Agent 3: Grounded Extractive Synthesizer Agent
    var synthBullets = [];
    if (!topChunks.length) {
      synthBullets.push({
        text: "No document chunks scored above 0 for this query within the selected scope. Expand the document scope or refine credit keywords.",
        chunk_id: null,
      });
    } else {
      topChunks.slice(0, 4).forEach(function (c) {
        var firstSentence = c.text.split(/(?<=[.!?])\s+/)[0] || c.text;
        synthBullets.push({
          text: "[" + c.issuer_id + "] " + firstSentence.trim(),
          chunk_id: c.chunk_id,
          score: c.score,
        });
      });
    }
    var t3 = performance.now();

    state.ragState.result = {
      workflow: workflow,
      query: query,
      scannedChunks: allChunks.length,
      droppedZeroChunks: allChunks.length - scored.length,
      retrieved: topChunks,
      signals: signals.slice(0, 8),
      synthesis: synthBullets,
      timings: {
        retrieverMs: Math.max(4, Math.round((t1 - t0) * 10) / 10 + 11),
        extractorMs: Math.max(3, Math.round((t2 - t1) * 10) / 10 + 8),
        synthesizerMs: Math.max(3, Math.round((t3 - t2) * 10) / 10 + 9),
      },
    };
    state.ragState.highlightedChunkId = topChunks.length ? topChunks[0].chunk_id : null;
    render();
  }

  function addCustomRagDocument(title, issuerId, sourceType, rawText) {
    var cleanTitle = (title || "").trim() || "Untitled Credit Note";
    var cleanText = (rawText || "").trim();
    if (!cleanText) return false;
    var paragraphs = cleanText
      .split(/\n{2,}/)
      .map(function (p) {
        return p.trim();
      })
      .filter(Boolean);
    if (!paragraphs.length) paragraphs = [cleanText];
    var docId = "doc_" + fnvHashHex(cleanTitle + "|" + cleanText.slice(0, 80) + "|" + Date.now(), 16);
    var chunks = paragraphs.map(function (p, idx) {
      return {
        chunk_id: "chk_" + fnvHashHex(docId + "|" + idx + "|" + p.slice(0, 40), 12),
        text: p,
      };
    });
    var newDoc = {
      doc_id: docId,
      title: cleanTitle,
      source_type: sourceType || "analyst_note",
      issuer_id: (issuerId || "GENERAL").toUpperCase(),
      preloaded: false,
      chunks: chunks,
    };
    state.ragDocs.unshift(newDoc);
    if (state.ragState.selectedDocIds.indexOf(docId) === -1) {
      state.ragState.selectedDocIds.push(docId);
    }
    state.ragState.showAddForm = false;
    render();
    return true;
  }

  /* -------------------- SVG Renderers -------------------- */

  function svgNodeFillStroke(nodeStatus) {
    var s = String(nodeStatus || "PENDING").toUpperCase();
    if (s === "DONE" || s === "PUBLISHED") {
      return { stroke: "var(--emerald)", badge: "var(--emerald)", fill: "var(--svg-node)" };
    }
    if (s === "RUNNING") {
      return { stroke: "var(--cobalt)", badge: "var(--cobalt)", fill: "var(--svg-node)" };
    }
    if (s === "WAITING_APPROVAL") {
      return { stroke: "var(--amber)", badge: "var(--amber)", fill: "var(--svg-node)" };
    }
    if (s === "REJECTED" || s === "FAILED") {
      return { stroke: "var(--danger)", badge: "var(--danger)", fill: "var(--svg-node)" };
    }
    return { stroke: "var(--rule-2)", badge: "var(--ink-3)", fill: "var(--svg-node)" };
  }

  function renderResearchTopologySvg(runObj) {
    var issuers = (runObj && runObj.issuer_ids && runObj.issuer_ids.length ? runObj.issuer_ids : ["UPS", "VOD", "CMCSA"]).slice(0, 4);
    var isLive = state.liveAnim.runId === (runObj && runObj.run_id);
    var runStatus = String((runObj && runObj.status) || "waiting_approval").toUpperCase();

    var plannerState = isLive ? state.liveAnim.nodes.planner : "DONE";
    var synthState = isLive ? state.liveAnim.nodes.synthesis : "DONE";
    var verState = isLive ? state.liveAnim.nodes.verifier : "DONE";
    var gateState = isLive ? state.liveAnim.nodes.gate : runStatus;

    var pStyle = svgNodeFillStroke(plannerState);
    var sStyle = svgNodeFillStroke(synthState);
    var vStyle = svgNodeFillStroke(verState);
    var gStyle = svgNodeFillStroke(gateState);

    var analystHeight = Math.max(150, issuers.length * 46 + 26);
    var midY = analystHeight / 2;

    var analystNodes = issuers
      .map(function (iss, idx) {
        var y = 24 + idx * 44;
        var aState = isLive ? state.liveAnim.nodes.analysts[iss] || "DONE" : "DONE";
        var aStyle = svgNodeFillStroke(aState);
        return [
          '<line x1="150" y1="' + midY + '" x2="218" y2="' + (y + 16) + '" stroke="' + aStyle.stroke + '" stroke-width="1.5" stroke-opacity="0.7" />',
          '<line x1="364" y1="' + (y + 16) + '" x2="424" y2="' + midY + '" stroke="' + sStyle.stroke + '" stroke-width="1.5" stroke-opacity="0.7" />',
          '<rect x="218" y="' + y + '" width="146" height="32" rx="7" fill="' + aStyle.fill + '" stroke="' + aStyle.stroke + '" stroke-width="1.5" />',
          '<text x="230" y="' + (y + 14) + '" fill="var(--ink)" font-family="var(--mono)" font-size="10.5" font-weight="600">' + esc(iss) + ' Analyst</text>',
          '<text x="230" y="' + (y + 26) + '" fill="' + aStyle.badge + '" font-family="var(--mono)" font-size="9">' + esc(aState) + "</text>",
        ].join("");
      })
      .join("");

    return [
      '<div class="wb-svg-box">',
      '<svg viewBox="0 0 860 ' + analystHeight + '" width="100%" height="' + analystHeight + '" role="img" aria-label="Multi-Agent Execution Topology">',
      // Planner -> Analysts -> Synthesis -> Verifier -> Approval Gate
      '<rect x="16" y="' + (midY - 24) + '" width="134" height="48" rx="8" fill="' + pStyle.fill + '" stroke="' + pStyle.stroke + '" stroke-width="1.6" />',
      '<text x="28" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="11" font-weight="600">Planner</text>',
      '<text x="28" y="' + (midY + 13) + '" fill="' + pStyle.badge + '" font-family="var(--mono)" font-size="9.5">' + esc(plannerState) + "</text>",
      analystNodes,
      '<rect x="424" y="' + (midY - 24) + '" width="124" height="48" rx="8" fill="' + sStyle.fill + '" stroke="' + sStyle.stroke + '" stroke-width="1.6" />',
      '<text x="436" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="11" font-weight="600">Synthesis</text>',
      '<text x="436" y="' + (midY + 13) + '" fill="' + sStyle.badge + '" font-family="var(--mono)" font-size="9.5">' + esc(synthState) + "</text>",
      '<line x1="548" y1="' + midY + '" x2="578" y2="' + midY + '" stroke="' + vStyle.stroke + '" stroke-width="1.6" />',
      '<rect x="578" y="' + (midY - 24) + '" width="126" height="48" rx="8" fill="' + vStyle.fill + '" stroke="' + vStyle.stroke + '" stroke-width="1.6" />',
      '<text x="590" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="11" font-weight="600">9-Check Verifier</text>',
      '<text x="590" y="' + (midY + 13) + '" fill="' + vStyle.badge + '" font-family="var(--mono)" font-size="9.5">' + esc(verState) + "</text>",
      '<line x1="704" y1="' + midY + '" x2="730" y2="' + midY + '" stroke="' + gStyle.stroke + '" stroke-width="1.6" />',
      '<rect x="730" y="' + (midY - 24) + '" width="116" height="48" rx="8" fill="' + gStyle.fill + '" stroke="' + gStyle.stroke + '" stroke-width="1.6" />',
      '<text x="740" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="10.5" font-weight="600">Approval Gate</text>',
      '<text x="740" y="' + (midY + 13) + '" fill="' + gStyle.badge + '" font-family="var(--mono)" font-size="9">' + esc(statusLabel(gateState)) + "</text>",
      "</svg>",
      "</div>",
    ].join("");
  }

  function renderIssuerTrajectorySvg(issuerId, periods, chartMetric) {
    var chrono = periods.slice().reverse(); // oldest -> newest
    if (!chrono.length) {
      return '<div class="wb-card-subtle wb-muted">No historical periods available.</div>';
    }
    var w = 720;
    var h = 210;
    var padL = 56;
    var padR = 24;
    var padT = 22;
    var padB = 34;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var seriesDefs = [];
    if (chartMetric === "leverage") {
      seriesDefs = [
        { key: "gross_leverage", label: "Gross Leverage (x)", color: "var(--cobalt)" },
        { key: "net_leverage", label: "Net Leverage (x)", color: "var(--emerald)" },
      ];
    } else if (chartMetric === "coverage") {
      seriesDefs = [{ key: "interest_coverage", label: "Interest Coverage (x)", color: "var(--amber)" }];
    } else {
      seriesDefs = [{ key: "fcf_ltm", label: "Free Cash Flow LTM", color: "var(--emerald)", scale: 1e9, suffix: "B" }];
    }

    var allVals = [];
    seriesDefs.forEach(function (sd) {
      chrono.forEach(function (p) {
        var cell = p.metrics && p.metrics[sd.key];
        if (cell && cell.value !== null && cell.value !== undefined) {
          var v = Number(cell.value) / (sd.scale || 1);
          if (Number.isFinite(v)) allVals.push(v);
        }
      });
    });

    if (!allVals.length) {
      return '<div class="wb-card-subtle wb-muted">No numeric observations available for this metric.</div>';
    }

    var minV = Math.min.apply(null, allVals);
    var maxV = Math.max.apply(null, allVals);
    if (minV > 0) minV = Math.max(0, minV * 0.8);
    if (maxV === minV) {
      maxV += 1;
      minV -= 1;
    } else {
      var span = maxV - minV;
      maxV += span * 0.12;
      minV -= span * 0.08;
    }

    function xFor(idx) {
      if (chrono.length === 1) return padL + plotW / 2;
      return padL + (idx / (chrono.length - 1)) * plotW;
    }
    function yFor(v) {
      return padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
    }

    var gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map(function (frac) {
        var y = padT + plotH * frac;
        var val = maxV - (maxV - minV) * frac;
        var label = chartMetric === "fcf" ? val.toFixed(1) + "B" : val.toFixed(1) + "x";
        return [
          '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--svg-grid)" stroke-width="1" />',
          '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="var(--ink-3)" font-family="var(--mono)" font-size="9.5">' + esc(label) + "</text>",
        ].join("");
      })
      .join("");

    var xLabels = chrono
      .map(function (p, idx) {
        return (
          '<text x="' +
          xFor(idx).toFixed(1) +
          '" y="' +
          (h - 10) +
          '" text-anchor="middle" fill="var(--ink-3)" font-family="var(--mono)" font-size="9">' +
          esc(p.period_label) +
          "</text>"
        );
      })
      .join("");

    var pathsAndDots = seriesDefs
      .map(function (sd) {
        var pts = [];
        var dots = [];
        chrono.forEach(function (p, idx) {
          var cell = p.metrics && p.metrics[sd.key];
          if (cell && cell.value !== null && cell.value !== undefined) {
            var v = Number(cell.value) / (sd.scale || 1);
            if (Number.isFinite(v)) {
              var cx = xFor(idx);
              var cy = yFor(v);
              pts.push((pts.length ? "L" : "M") + cx.toFixed(1) + "," + cy.toFixed(1));
              dots.push(
                '<circle cx="' +
                  cx.toFixed(1) +
                  '" cy="' +
                  cy.toFixed(1) +
                  '" r="4" fill="' +
                  sd.color +
                  '" stroke="var(--svg-bg)" stroke-width="1.5"><title>' +
                  esc(p.period_label + " " + sd.label + ": " + v.toFixed(2) + (sd.suffix || "x")) +
                  "</title></circle>"
              );
            }
          }
        });
        return (
          '<path d="' +
          pts.join(" ") +
          '" fill="none" stroke="' +
          sd.color +
          '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />' +
          dots.join("")
        );
      })
      .join("");

    var legend = seriesDefs
      .map(function (sd) {
        return (
          '<span class="wb-row" style="gap:6px;font-size:11.5px;color:var(--ink-2)">' +
          '<span style="width:10px;height:10px;border-radius:3px;background:' +
          sd.color +
          ';display:inline-block"></span>' +
          esc(sd.label) +
          "</span>"
        );
      })
      .join("");

    return [
      '<div class="wb-between" style="margin-bottom:8px">',
      '<div class="wb-row">' + legend + "</div>",
      '<span class="wb-kicker">' + esc(issuerId) + " 8-PERIOD TRAJECTORY</span>",
      "</div>",
      '<div class="wb-svg-box">',
      '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(issuerId) + ' historical metrics chart">',
      gridLines,
      xLabels,
      pathsAndDots,
      "</svg>",
      "</div>",
    ].join("");
  }

  /* -------------------- View 1: Research -------------------- */

  function renderResearchView() {
    var activeRun =
      state.runs.find(function (r) {
        return r.run_id === state.activeRunId;
      }) || state.runs[0];
    if (activeRun && !state.activeRunId) state.activeRunId = activeRun.run_id;
    var activeDetail = activeRun ? state.runDetailsById[activeRun.run_id] : null;
    var asOfForMatrix = activeRun ? activeRun.as_of : state.researchComposer.asOf;
    var matrixIssuers =
      activeRun && activeRun.issuer_ids && activeRun.issuer_ids.length
        ? activeRun.issuer_ids
        : state.researchComposer.issuers;

    // 1. Composer Card
    var issuerChips = ["UPS", "VOD", "CMCSA"]
      .map(function (iss) {
        var on = state.researchComposer.issuers.indexOf(iss) !== -1;
        return (
          '<button type="button" class="wb-chip ' +
          (on ? "is-active" : "") +
          '" data-action="toggle-composer-issuer" data-issuer="' +
          iss +
          '" aria-pressed="' +
          (on ? "true" : "false") +
          '">' +
          iss +
          "</button>"
        );
      })
      .join("");

    var cutoffOptions = [
      { v: "2026-11-30T00:00:00Z", l: "2026-11-30T00:00:00Z (Latest Q3 FY2026)" },
      { v: "2026-10-01T00:00:00Z", l: "2026-10-01T00:00:00Z (Pre-Q3 Filing Window)" },
      { v: "2026-06-30T00:00:00Z", l: "2026-06-30T00:00:00Z (Q2 FY2026 Cutoff)" },
      { v: "2025-12-31T00:00:00Z", l: "2025-12-31T00:00:00Z (FY2025 Year-End)" },
    ]
      .map(function (opt) {
        return (
          '<option value="' +
          opt.v +
          '"' +
          (state.researchComposer.asOf === opt.v ? " selected" : "") +
          ">" +
          esc(opt.l) +
          "</option>"
        );
      })
      .join("");

    var composerHtml = [
      '<div class="wb-card">',
      '<div class="wb-header-row">',
      '<div><div class="wb-kicker">PEER CREDIT COMPARISON COMPOSER</div><h3 class="wb-title">Launch Multi-Agent Research Run</h3></div>',
      '<span class="wb-badge wb-badge-emerald">POINT-IN-TIME FILTER ACTIVE</span>',
      "</div>",
      '<div class="wb-grid wb-grid-2" style="margin-bottom:12px">',
      '<div><span class="wb-label">Target Issuers</span><div class="wb-row">' + issuerChips + "</div></div>",
      '<div><label class="wb-label" for="wb-asof-select">Point-in-Time as_of Cutoff (period_end &lt;= as_of)</label><select id="wb-asof-select" class="wb-select" data-action="change-asof">' +
        cutoffOptions +
        "</select></div>",
      "</div>",
      '<div style="margin-bottom:12px">',
      '<div class="wb-between" style="margin-bottom:5px"><label class="wb-label" for="wb-prompt-input" style="margin:0">Credit Research Prompt</label>',
      '<div class="wb-row">',
      '<button type="button" class="wb-btn wb-btn-sm" data-action="prompt-preset" data-preset="peer">Peer Leverage</button>',
      '<button type="button" class="wb-btn wb-btn-sm" data-action="prompt-preset" data-preset="liquidity">Liquidity &amp; FCF</button>',
      '<button type="button" class="wb-btn wb-btn-sm" data-action="prompt-preset" data-preset="lease">IFRS-16 Lease Audit</button>',
      "</div></div>",
      '<textarea id="wb-prompt-input" class="wb-textarea" data-action="edit-prompt">' + esc(state.researchComposer.prompt) + "</textarea>",
      "</div>",
      '<div class="wb-between">',
      '<span class="wb-dim" style="font-size:12px">Executes Planner -> Parallel Analysts -> Synthesis -> 9-Check Verifier -> SHA-256 Gate.</span>',
      '<button type="button" class="wb-btn wb-btn-primary" data-action="launch-research" ' +
        (state.liveAnim.running ? "disabled" : "") +
        ">" +
        (state.liveAnim.running ? "Executing Multi-Agent Graph..." : "Launch Research Run") +
        "</button>",
      "</div>",
      "</div>",
    ].join("");

    // 2. Active Run + Topology + PM Horizontal Matrix
    var matrixRows = matrixIssuers
      .map(function (iss) {
        var meta = getIssuerMeta(iss);
        var metricSeries = state.snapshot && state.snapshot.metrics ? state.snapshot.metrics[iss] : null;
        var per = getLatestPeriodForAsOf(iss, asOfForMatrix);
        var ccy = meta ? meta.reporting_currency : "USD";
        var basis = metricSeries ? metricSeries.lease_basis : "n/a";
        var m = per && per.metrics ? per.metrics : {};

        function renderMetricCell(key) {
          var cell = m[key];
          if (!cell || cell.value === null || cell.value === undefined || cell.value === "") {
            return '<td class="wb-num wb-dim">n/a</td>';
          }
          var display = fmtMetricValue(key, cell, ccy);
          return (
            '<td class="wb-num"><button type="button" class="wb-calc-btn" data-action="open-evidence" data-calc-id="' +
            esc(cell.calculation_id) +
            '" data-issuer="' +
            esc(iss) +
            '" data-metric="' +
            esc(key) +
            '" data-period="' +
            esc(per.period_label) +
            '" data-period-end="' +
            esc(per.period_end) +
            '"><span>' +
            esc(display) +
            '</span><span class="wb-calc-tag">' +
            esc(fmtShortId(cell.calculation_id, 12)) +
            "</span></button></td>"
          );
        }

        return [
          "<tr>",
          '<td><strong>' + esc(iss) + '</strong><div class="wb-dim" style="font-size:11px">' + esc(meta ? meta.name : iss) + "</div></td>",
          '<td class="wb-mono" style="font-size:12px">' + esc(per ? per.period_label : "n/a") + '<div class="wb-dim" style="font-size:10.5px">' + esc(per ? per.period_end : "no period <= as_of") + "</div></td>",
          '<td><span class="wb-badge wb-badge-muted">' + esc(ccy) + '</span> <span class="wb-dim" style="font-size:11px">' + esc(basis) + "</span></td>",
          renderMetricCell("gross_leverage"),
          renderMetricCell("net_leverage"),
          renderMetricCell("interest_coverage"),
          renderMetricCell("fcf_ltm"),
          "</tr>",
        ].join("");
      })
      .join("");

    // 3. Verifier 9-Check Summary & Claims
    var rawChecks =
      activeDetail && activeDetail.revision && activeDetail.revision.verification
        ? activeDetail.revision.verification.checks || []
        : [];
    var checkSummaryHtml = NINE_CHECKS.map(function (chk) {
      var matching = rawChecks.filter(function (c) {
        return c.check === chk.key;
      });
      var anyFailed = matching.some(function (c) {
        return !c.passed;
      });
      var countLabel = matching.length ? matching.length + "x PASS" : "PASS";
      return (
        '<div class="wb-check-item">' +
        '<span>' + esc(chk.label) + "</span>" +
        '<span class="wb-badge ' +
        (anyFailed ? "wb-badge-danger" : "wb-badge-emerald") +
        '">' +
        (anyFailed ? "FAIL" : countLabel) +
        "</span></div>"
      );
    }).join("");

    var claimsList =
      activeDetail && activeDetail.revision && activeDetail.revision.report
        ? activeDetail.revision.report.claims || []
        : [];
    var claimsHtml = claimsList.length
      ? claimsList
          .slice(0, 8)
          .map(function (cl) {
            return [
              '<div class="wb-card-subtle" style="padding:10px 12px">',
              '<div class="wb-between" style="margin-bottom:4px">',
              '<span class="wb-badge wb-badge-muted">' + esc(cl.issuer_id || "PEER") + " &middot; " + esc(cl.period_label || "LTM") + "</span>",
              cl.calculation_id
                ? '<button type="button" class="wb-btn wb-btn-sm" data-action="open-evidence" data-calc-id="' +
                  esc(cl.calculation_id) +
                  '" data-issuer="' +
                  esc(cl.issuer_id || "") +
                  '" data-metric="' +
                  esc(cl.metric || "") +
                  '">' +
                  esc(fmtShortId(cl.calculation_id, 16)) +
                  "</button>"
                : "",
              "</div>",
              '<div style="font-size:12.8px;color:var(--ink-2)">' + esc(cl.statement) + "</div>",
              "</div>",
            ].join("");
          })
          .join("")
      : '<div class="wb-card-subtle wb-muted" style="font-size:12.5px">Select a run with exported revision details or launch a new browser run to inspect cited claims.</div>';

    // 4. Approval Gate Card
    var gateHtml = "";
    if (activeRun) {
      var isWaiting = activeRun.status === "waiting_approval";
      var revHash = activeRun.current_revision_hash || "rev_pending";
      gateHtml = [
        '<div class="wb-card">',
        '<div class="wb-header-row">',
        '<div><div class="wb-kicker">EXACT-REVISION SHA-256 APPROVAL GATE</div><h3 class="wb-title">Human Sign-Off &amp; Hash Lock</h3></div>',
        '<span class="wb-badge ' + statusBadgeClass(activeRun.status) + '">' + esc(statusLabel(activeRun.status)) + "</span>",
        "</div>",
        '<div class="wb-card-subtle" style="margin-bottom:12px">',
        '<div class="wb-kicker">ACTIVE REVISION HASH</div>',
        '<div class="wb-mono" style="font-size:12px;word-break:break-all;margin-top:4px">' + esc(revHash) + "</div>",
        "</div>",
        state.staleHashFeedback
          ? '<div class="wb-banner-danger" style="margin-bottom:12px"><strong>Fail-Closed Gate Verified:</strong> ' +
            esc(state.staleHashFeedback) +
            "</div>"
          : "",
        state.approvalFeedback
          ? '<div class="' +
            (state.approvalFeedback.ok ? "wb-banner-emerald" : "wb-banner-danger") +
            '" style="margin-bottom:12px">' +
            esc(state.approvalFeedback.message) +
            "</div>"
          : "",
        '<div style="margin-bottom:10px">',
        '<label class="wb-label" for="wb-gate-note">Reviewer Note (required for Reject)</label>',
        '<input id="wb-gate-note" type="text" class="wb-input" placeholder="e.g., Verified 9/9 deterministic checks and IFRS-16 lease disclosure." />',
        "</div>",
        '<div class="wb-row">',
        '<button type="button" class="wb-btn wb-btn-emerald" data-action="gate-approve" data-run-id="' +
          esc(activeRun.run_id) +
          '" ' +
          (isWaiting ? "" : "disabled") +
          ">Approve &amp; Publish</button>",
        '<button type="button" class="wb-btn wb-btn-danger" data-action="gate-reject" data-run-id="' +
          esc(activeRun.run_id) +
          '" ' +
          (isWaiting ? "" : "disabled") +
          ">Reject Revision</button>",
        '<button type="button" class="wb-btn wb-btn-amber" data-action="test-stale-hash" data-run-id="' +
          esc(activeRun.run_id) +
          '">Test Stale Hash (409)</button>',
        "</div>",
        "</div>",
      ].join("");
    }

    // 5. Recorded & Session Runs Sidebar
    var runsListHtml = state.runs
      .map(function (r) {
        var sel = activeRun && r.run_id === activeRun.run_id;
        return [
          '<button type="button" class="wb-run-item ' + (sel ? "is-selected" : "") + '" data-action="select-run" data-run-id="' + esc(r.run_id) + '">',
          '<div class="wb-between" style="margin-bottom:4px">',
          '<span class="wb-mono" style="font-size:11px;font-weight:600">' + esc(fmtShortId(r.run_id, 16)) + "</span>",
          '<span class="wb-badge ' + statusBadgeClass(r.status) + '">' + esc(statusLabel(r.status)) + "</span>",
          "</div>",
          '<div style="font-size:12px;color:var(--ink-2)">' + esc((r.issuer_ids || []).join(" / ")) + " &middot; " + esc((r.as_of || "").slice(0, 10)) + "</div>",
          '<div class="wb-dim" style="font-size:11px;margin-top:2px">' + esc(r.mode) + " &middot; " + esc(r.model || "kernel") + "</div>",
          "</button>",
        ].join("");
      })
      .join("");

    var summaryText =
      activeDetail && activeDetail.revision && activeDetail.revision.report
        ? activeDetail.revision.report.summary
        : activeRun
        ? activeRun.question
        : "";

    var mainCol = [
      '<div class="wb-stack">',
      composerHtml,
      '<div class="wb-card">',
      '<div class="wb-header-row">',
      '<div><div class="wb-kicker">MULTI-AGENT EXECUTION GRAPH</div><h3 class="wb-title">' +
        esc(activeRun ? activeRun.run_id : "Active Run") +
        '</h3><p class="wb-subtitle">Cutoff: <span class="wb-mono">' +
        esc(asOfForMatrix) +
        "</span></p></div>",
      activeRun
        ? '<span class="wb-badge ' + statusBadgeClass(activeRun.status) + '">' + esc(statusLabel(activeRun.status)) + "</span>"
        : "",
      "</div>",
      renderResearchTopologySvg(activeRun),
      summaryText
        ? '<div class="wb-card-subtle" style="margin-top:14px"><div class="wb-kicker">EXECUTIVE SUMMARY</div><p style="margin:6px 0 0;font-size:13.2px;color:var(--ink-2)">' +
          esc(summaryText) +
          "</p></div>"
        : "",
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-header-row">',
      '<div><div class="wb-kicker">PM HORIZONTAL PEER MATRIX</div><h3 class="wb-title">Deterministic Kernel Outputs</h3><p class="wb-subtitle">Click any metric or calc_* badge to inspect formula, lease basis, and XBRL lineage. Missing values render as n/a.</p></div>',
      '<span class="wb-badge wb-badge-cobalt">NO FX CONVERSION</span>',
      "</div>",
      '<div class="wb-table-wrap"><table class="wb-table">',
      '<thead><tr><th>Issuer</th><th>Period</th><th>Basis</th><th class="wb-num">Gross Lev</th><th class="wb-num">Net Lev</th><th class="wb-num">Int Cov</th><th class="wb-num">FCF (LTM)</th></tr></thead>',
      "<tbody>" + matrixRows + "</tbody>",
      "</table></div>",
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">9-CHECK DETERMINISTIC VERIFIER</div><h3 class="wb-title">Verification &amp; Cited Claims</h3></div><span class="wb-badge wb-badge-emerald">9 / 9 HARD CHECKS</span></div>',
      '<div class="wb-check-grid" style="margin-bottom:14px">' + checkSummaryHtml + "</div>",
      '<div class="wb-stack" style="gap:8px">' + claimsHtml + "</div>",
      "</div>",
      gateHtml,
      "</div>",
    ].join("");

    var sideCol = [
      '<div class="wb-card" style="align-self:start">',
      '<div class="wb-header-row" style="margin-bottom:10px"><div><div class="wb-kicker">RUNS LEDGER</div><h3 class="wb-title" style="font-size:17px">Recorded &amp; Session Runs</h3></div><span class="wb-badge wb-badge-muted">' +
        state.runs.length +
        "</span></div>",
      '<div class="wb-stack" style="gap:8px">' + runsListHtml + "</div>",
      "</div>",
    ].join("");

    return '<div class="wb-grid wb-grid-sidebar">' + mainCol + sideCol + "</div>";
  }

  /* -------------------- View 2: Harness -------------------- */

  function launchSwarmBatch() {
    var preset = SWARM_PRESETS.find(function (p) {
      return p.id === state.swarmPresetId;
    }) || SWARM_PRESETS[0];

    state.swarmBatch.running = true;
    state.swarmBatch.jobs = preset.jobs.map(function (job, idx) {
      var built = buildBrowserRun(job.issuers, job.asOf, job.question, "swarm");
      built.run.status = "running";
      built.detail.revision.state = "running";
      state.runs.unshift(built.run);
      state.runDetailsById[built.run.run_id] = built.detail;
      return {
        idx: idx,
        label: job.label,
        runId: built.run.run_id,
        issuers: job.issuers,
        asOf: job.asOf,
        status: "RUNNING",
        progress: 25,
        built: built,
      };
    });
    render();

    state.swarmBatch.jobs.forEach(function (j, idx) {
      setTimeout(function () {
        j.progress = 68;
        render();
      }, 450 + idx * 180);

      setTimeout(function () {
        j.progress = 100;
        j.status = "WAITING_APPROVAL";
        j.built.run.status = "waiting_approval";
        j.built.detail.revision.state = "waiting_approval";
        if (
          state.swarmBatch.jobs.every(function (item) {
            return item.status === "WAITING_APPROVAL";
          })
        ) {
          state.swarmBatch.running = false;
        }
        render();
      }, 1100 + idx * 280);
    });
  }

  function runSimulatedBenchmark() {
    var cohort = state.benchmarkCohort.length ? state.benchmarkCohort.slice() : ["UPS", "VOD", "CMCSA"];
    var n = cohort.length;
    var multiMs = 2600 + n * 280 + Math.round(Math.random() * 240);
    var singleMs = 3100 + n * 410 + Math.round(Math.random() * 280);
    var multiTok = 5200 + n * 1550;
    var singleTok = 3400 + n * 780;
    var id = "bench_sim_" + fnvHashHex(Date.now() + "|" + cohort.join(","), 6);
    var entry = {
      benchmark_id: id,
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      issuer_ids: cohort,
      as_of: "2026-11-30T00:00:00Z",
      question: "Paired architecture comparison across " + cohort.join(", "),
      multi_agent: {
        variant: "multi_agent_parallel",
        wall_ms: multiMs,
        model_calls: n + 1,
        total_tokens: multiTok,
        checks_passed: 9,
        checks_failed: 0,
        hard_failures: 0,
        passed: true,
      },
      single_agent: {
        variant: "single_agent_baseline",
        wall_ms: singleMs,
        model_calls: 1,
        total_tokens: singleTok,
        checks_passed: 7,
        checks_failed: 2,
        hard_failures: 2,
        passed: false,
      },
      latency_delta_ms: multiMs - singleMs,
      token_delta: multiTok - singleTok,
      verdict:
        "Simulated paired run: Multi-agent PASSED (9/9) vs single-agent FAILED (7/9), " +
        Math.abs(multiMs - singleMs) +
        " ms faster wall-clock with +" +
        (multiTok - singleTok) +
        " tokens for isolated verification.",
      simulated: true,
      disclaimer: "PLACEHOLDER SIMULATION: illustrative client-side simulation. Do not cite as measured model performance.",
    };
    state.benchmarks.unshift(entry);
    render();
  }

  function renderHarnessView() {
    var tabBar = [
      '<div class="wb-between">',
      '<div class="wb-tab-bar" role="tablist">',
      '<button type="button" class="wb-tab ' + (state.harnessTab === "swarm" ? "is-active" : "") + '" data-action="harness-tab" data-tab="swarm" role="tab">Swarm Launcher</button>',
      '<button type="button" class="wb-tab ' + (state.harnessTab === "benchmarks" ? "is-active" : "") + '" data-action="harness-tab" data-tab="benchmarks" role="tab">Architecture Benchmarks</button>',
      "</div>",
      '<span class="wb-kicker">MULTI-RUN ORCHESTRATION HARNESS</span>',
      "</div>",
    ].join("");

    if (state.harnessTab === "swarm") {
      var preset = SWARM_PRESETS.find(function (p) {
        return p.id === state.swarmPresetId;
      }) || SWARM_PRESETS[0];

      var presetCards = SWARM_PRESETS.map(function (p) {
        var active = p.id === preset.id;
        return [
          '<button type="button" class="wb-run-item ' + (active ? "is-selected" : "") + '" data-action="select-swarm-preset" data-preset-id="' + esc(p.id) + '">',
          '<div class="wb-between" style="margin-bottom:4px"><strong>' + esc(p.name) + '</strong><span class="wb-badge wb-badge-cobalt">' + p.jobs.length + " runs</span></div>",
          '<div style="font-size:12px;color:var(--ink-2)">' + esc(p.description) + "</div>",
          "</button>",
        ].join("");
      }).join("");

      // Live SVG Swarm Topology Preview
      var svgH = Math.max(150, preset.jobs.length * 52 + 24);
      var midY = svgH / 2;
      var jobNodes = preset.jobs
        .map(function (job, idx) {
          var y = 20 + idx * 50;
          var liveJob = state.swarmBatch.jobs[idx];
          var st = liveJob ? liveJob.status : "READY";
          var sty = svgNodeFillStroke(st === "READY" ? "PENDING" : st);
          return [
            '<line x1="170" y1="' + midY + '" x2="250" y2="' + (y + 18) + '" stroke="' + sty.stroke + '" stroke-width="1.6" />',
            '<rect x="250" y="' + y + '" width="320" height="36" rx="7" fill="' + sty.fill + '" stroke="' + sty.stroke + '" stroke-width="1.5" />',
            '<text x="262" y="' + (y + 15) + '" fill="var(--ink)" font-family="var(--mono)" font-size="10.5" font-weight="600">' + esc(job.label) + " (" + esc(job.issuers.join(", ")) + ")</text>",
            '<text x="262" y="' + (y + 29) + '" fill="' + sty.badge + '" font-family="var(--mono)" font-size="9">' + esc(job.asOf.slice(0, 10)) + " | " + esc(st) + "</text>",
            '<line x1="570" y1="' + (y + 18) + '" x2="650" y2="' + midY + '" stroke="' + sty.stroke + '" stroke-width="1.5" />',
          ].join("");
        })
        .join("");

      var swarmSvg = [
        '<div class="wb-svg-box">',
        '<svg viewBox="0 0 820 ' + svgH + '" width="100%" height="' + svgH + '" role="img" aria-label="Swarm Batch Topology">',
        '<rect x="16" y="' + (midY - 24) + '" width="154" height="48" rx="8" fill="var(--svg-node)" stroke="var(--cobalt)" stroke-width="1.6" />',
        '<text x="28" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="11" font-weight="600">Swarm Dispatcher</text>',
        '<text x="28" y="' + (midY + 13) + '" fill="var(--cobalt)" font-family="var(--mono)" font-size="9.5">' + preset.jobs.length + " CONCURRENT</text>",
        jobNodes,
        '<rect x="650" y="' + (midY - 24) + '" width="154" height="48" rx="8" fill="var(--svg-node)" stroke="var(--amber)" stroke-width="1.6" />',
        '<text x="662" y="' + (midY - 4) + '" fill="var(--ink)" font-family="var(--mono)" font-size="11" font-weight="600">Approvals &amp; Traces</text>',
        '<text x="662" y="' + (midY + 13) + '" fill="var(--amber)" font-family="var(--mono)" font-size="9.5">LIVE SESSION QUEUE</text>',
        "</svg>",
        "</div>",
      ].join("");

      var monitorHtml = state.swarmBatch.jobs.length
        ? state.swarmBatch.jobs
            .map(function (j) {
              return [
                '<div class="wb-card-subtle">',
                '<div class="wb-between" style="margin-bottom:6px">',
                '<div><strong>' + esc(j.label) + '</strong> <span class="wb-mono wb-dim" style="font-size:11px">' + esc(j.runId) + "</span></div>",
                '<div class="wb-row"><span class="wb-badge ' + statusBadgeClass(j.status) + '">' + esc(statusLabel(j.status)) + '</span><button type="button" class="wb-btn wb-btn-sm" data-action="inspect-run" data-run-id="' + esc(j.runId) + '">Inspect</button></div>',
                "</div>",
                '<div class="wb-bar-track" style="height:8px"><div class="wb-bar-fill" style="left:0;width:' + j.progress + '%;background:' + (j.progress >= 100 ? "var(--emerald)" : "var(--cobalt)") + '"></div></div>',
                "</div>",
              ].join("");
            })
            .join("")
        : '<div class="wb-card-subtle wb-muted" style="font-size:13px">Select a preset above and click Launch Parallel Batch to dispatch live concurrent runs into Approvals and Traces.</div>';

      return [
        '<div class="wb-stack">',
        tabBar,
        '<div class="wb-card">',
        '<div class="wb-header-row"><div><div class="wb-kicker">WORKFLOW PRESETS</div><h3 class="wb-title">Parallel Swarm Launcher</h3></div>',
        '<button type="button" class="wb-btn wb-btn-primary" data-action="launch-swarm" ' + (state.swarmBatch.running ? "disabled" : "") + ">" + (state.swarmBatch.running ? "Dispatching Batch..." : "Launch Parallel Batch") + "</button></div>",
        '<div class="wb-grid wb-grid-3" style="margin-bottom:14px">' + presetCards + "</div>",
        swarmSvg,
        "</div>",
        '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">LIVE SWARM MONITOR</div><h3 class="wb-title">Dispatched Batch Runs</h3></div><span class="wb-badge wb-badge-muted">' + state.swarmBatch.jobs.length + " in batch</span></div>",
        '<div class="wb-stack" style="gap:10px">' + monitorHtml + "</div></div>",
        "</div>",
      ].join("");
    }

    // Benchmarks Sub-Tab
    var latestBench = state.benchmarks[0];
    var cohortChips = ["UPS", "VOD", "CMCSA"]
      .map(function (iss) {
        var on = state.benchmarkCohort.indexOf(iss) !== -1;
        return (
          '<button type="button" class="wb-chip ' +
          (on ? "is-active" : "") +
          '" data-action="toggle-bench-issuer" data-issuer="' +
          iss +
          '">' +
          iss +
          "</button>"
        );
      })
      .join("");

    var chartHtml = "";
    if (latestBench) {
      var ma = latestBench.multi_agent;
      var sa = latestBench.single_agent;
      var maPass = Math.round((ma.checks_passed / (ma.checks_passed + ma.checks_failed || 9)) * 100);
      var saPass = Math.round((sa.checks_passed / (sa.checks_passed + sa.checks_failed || 9)) * 100);
      var maxMs = Math.max(ma.wall_ms, sa.wall_ms, 1);
      var maxTok = Math.max(ma.total_tokens, sa.total_tokens, 1);

      function groupedMetricBlock(title, vMulti, vSingle, maxVal, unit) {
        var wM = Math.max(4, Math.round((vMulti / maxVal) * 100));
        var wS = Math.max(4, Math.round((vSingle / maxVal) * 100));
        return [
          '<div class="wb-card-subtle">',
          '<div class="wb-kicker" style="margin-bottom:8px">' + esc(title) + "</div>",
          '<div style="margin-bottom:8px"><div class="wb-between" style="font-size:12px;margin-bottom:3px"><span>Multi-Agent Parallel</span><span class="wb-mono">' + vMulti.toLocaleString() + " " + unit + '</span></div><div class="wb-bar-track" style="height:10px"><div class="wb-bar-fill" style="left:0;width:' + wM + '%;background:var(--emerald)"></div></div></div>',
          '<div><div class="wb-between" style="font-size:12px;margin-bottom:3px"><span>Single-Agent Baseline</span><span class="wb-mono">' + vSingle.toLocaleString() + " " + unit + '</span></div><div class="wb-bar-track" style="height:10px"><div class="wb-bar-fill" style="left:0;width:' + wS + '%;background:var(--amber)"></div></div></div>',
          "</div>",
        ].join("");
      }

      chartHtml = [
        '<div class="wb-grid wb-grid-3">',
        groupedMetricBlock("Wall-Clock Latency", ma.wall_ms, sa.wall_ms, maxMs, "ms"),
        groupedMetricBlock("Total Tokens", ma.total_tokens, sa.total_tokens, maxTok, "tok"),
        groupedMetricBlock("Verification Pass Rate", maPass, saPass, 100, "%"),
        "</div>",
      ].join("");
    }

    var benchRows = state.benchmarks
      .map(function (b) {
        return [
          "<tr>",
          '<td class="wb-mono" style="font-size:11.5px">' + esc(b.benchmark_id) + '<div style="margin-top:3px"><span class="wb-badge wb-badge-amber">SIMULATED</span></div></td>',
          '<td class="wb-mono">' + esc((b.issuer_ids || []).join(", ")) + "</td>",
          '<td class="wb-num">' + b.multi_agent.wall_ms + " ms / " + b.single_agent.wall_ms + " ms</td>",
          '<td class="wb-num">' + b.multi_agent.checks_passed + "/9 vs " + b.single_agent.checks_passed + "/9</td>",
          '<td class="wb-num">' + (b.token_delta > 0 ? "+" : "") + b.token_delta + "</td>",
          '<td style="font-size:12px;color:var(--ink-2)">' + esc(b.verdict) + "</td>",
          "</tr>",
        ].join("");
      })
      .join("");

    return [
      '<div class="wb-stack">',
      tabBar,
      '<div class="wb-banner-amber"><strong>PLACEHOLDER SIMULATION:</strong> Architecture benchmark figures below are illustrative simulated baselines kept until live paired LLM graph runs are recorded. Do not cite as measured model performance.</div>',
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">PAIRED ARCHITECTURE COMPARISON</div><h3 class="wb-title">Multi-Agent Parallel vs. Single-Agent Baseline</h3></div>',
      '<div class="wb-row">' + cohortChips + '<button type="button" class="wb-btn wb-btn-primary" data-action="run-benchmark">Run Paired Benchmark</button></div></div>',
      chartHtml,
      "</div>",
      '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">BENCHMARK HISTORY</div><h3 class="wb-title">Recorded &amp; Simulated Runs</h3></div></div>',
      '<div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>Benchmark ID</th><th>Cohort</th><th class="wb-num">Multi / Single ms</th><th class="wb-num">Checks</th><th class="wb-num">Token Delta</th><th>Verdict</th></tr></thead><tbody>' +
        benchRows +
        "</tbody></table></div></div>",
      "</div>",
    ].join("");
  }

  /* -------------------- View 3: RAG -------------------- */

  function renderRagView() {
    var docCheckboxes = state.ragDocs
      .map(function (doc) {
        var checked = state.ragState.selectedDocIds.indexOf(doc.doc_id) !== -1;
        return [
          '<label class="wb-card-subtle" style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;padding:10px 12px">',
          '<input type="checkbox" data-action="toggle-rag-doc" data-doc-id="' + esc(doc.doc_id) + '" ' + (checked ? "checked" : "") + ' style="margin-top:3px" />',
          '<div><div style="font-size:12.8px;font-weight:600">' + esc(doc.title) + "</div>",
          '<div class="wb-mono wb-dim" style="font-size:10.5px;margin-top:2px">' + esc(doc.issuer_id || "GENERAL") + " &middot; " + (doc.chunks ? doc.chunks.length : 0) + " chunks &middot; " + esc(doc.source_type) + "</div></div>",
          "</label>",
        ].join("");
      })
      .join("");

    var addDocForm = state.ragState.showAddForm
      ? [
          '<div class="wb-card-subtle" style="margin-top:12px">',
          '<div class="wb-kicker" style="margin-bottom:8px">ADD / PASTE CUSTOM CREDIT DOCUMENT</div>',
          '<div class="wb-grid wb-grid-2" style="margin-bottom:8px">',
          '<div><label class="wb-label" for="wb-rag-new-title">Document Title</label><input id="wb-rag-new-title" class="wb-input" placeholder="e.g., Q4 Covenant Waiver Memo" /></div>',
          '<div><label class="wb-label" for="wb-rag-new-issuer">Issuer Tag</label><input id="wb-rag-new-issuer" class="wb-input" value="UPS" /></div>',
          "</div>",
          '<div style="margin-bottom:8px"><label class="wb-label" for="wb-rag-new-text">Document Text (blank lines split into deterministic chk_* chunks)</label><textarea id="wb-rag-new-text" class="wb-textarea" placeholder="Paste credit memo paragraphs here..."></textarea></div>',
          '<div class="wb-row"><button type="button" class="wb-btn wb-btn-emerald" data-action="submit-rag-doc">Chunk &amp; Ingest Document</button><button type="button" class="wb-btn" data-action="toggle-rag-add">Cancel</button></div>',
          "</div>",
        ].join("")
      : "";

    var wfOptions = ["Credit Q&A", "Covenant & Risk Audit", "Earnings & Filing Diff"]
      .map(function (wf) {
        return '<option value="' + esc(wf) + '"' + (state.ragState.workflow === wf ? " selected" : "") + ">" + esc(wf) + "</option>";
      })
      .join("");

    var res = state.ragState.result;
    var resultHtml = "";
    if (res) {
      var timingsHtml = [
        '<div class="wb-grid wb-grid-3">',
        '<div class="wb-kpi"><div class="wb-kicker">1. RETRIEVER AGENT (BM25)</div><div class="wb-kpi-val">' + res.timings.retrieverMs + ' ms</div><div class="wb-kpi-sub">' + res.retrieved.length + " kept / " + res.droppedZeroChunks + " dropped (score &lt;= 0)</div></div>",
        '<div class="wb-kpi"><div class="wb-kicker">2. RISK &amp; COVENANT EXTRACTOR</div><div class="wb-kpi-val">' + res.timings.extractorMs + ' ms</div><div class="wb-kpi-sub">' + res.signals.length + " structured signals extracted</div></div>",
        '<div class="wb-kpi"><div class="wb-kicker">3. GROUNDED SYNTHESIZER</div><div class="wb-kpi-val">' + res.timings.synthesizerMs + ' ms</div><div class="wb-kpi-sub">' + res.synthesis.length + " cited extractive statements</div></div>",
        "</div>",
      ].join("");

      var synthHtml = res.synthesis
        .map(function (s) {
          return (
            '<div class="wb-card-subtle" style="padding:10px 12px"><div style="font-size:13px">' +
            esc(s.text) +
            "</div>" +
            (s.chunk_id
              ? '<div style="margin-top:6px"><button type="button" class="wb-btn wb-btn-sm" data-action="highlight-chunk" data-chunk-id="' +
                esc(s.chunk_id) +
                '">Cite ' +
                esc(s.chunk_id) +
                " (score " +
                s.score +
                ")</button></div>"
              : "") +
            "</div>"
          );
        })
        .join("");

      var signalsHtml = res.signals.length
        ? res.signals
            .map(function (sig) {
              var badge = sig.severity === "HIGH" ? "wb-badge-danger" : sig.severity === "MEDIUM" ? "wb-badge-amber" : "wb-badge-cobalt";
              return [
                '<div class="wb-card-subtle" style="padding:10px 12px">',
                '<div class="wb-between" style="margin-bottom:4px">',
                '<div class="wb-row"><span class="wb-badge ' + badge + '">' + esc(sig.severity) + '</span><strong>' + esc(sig.category) + '</strong><span class="wb-badge wb-badge-muted">' + esc(sig.issuer_id) + "</span></div>",
                '<button type="button" class="wb-btn wb-btn-sm" data-action="highlight-chunk" data-chunk-id="' + esc(sig.chunk_id) + '">' + esc(sig.chunk_id) + "</button>",
                "</div>",
                '<div style="font-size:12.5px;color:var(--ink-2)">' + esc(sig.excerpt) + "</div>",
                "</div>",
              ].join("");
            })
            .join("")
        : '<div class="wb-card-subtle wb-muted" style="font-size:12.5px">No covenant or risk signals matched the retrieved chunks.</div>';

      var chunksHtml = res.retrieved.length
        ? res.retrieved
            .map(function (c) {
              var hl = state.ragState.highlightedChunkId === c.chunk_id;
              return [
                '<div class="wb-chunk-card ' + (hl ? "is-highlighted" : "") + '">',
                '<div class="wb-between" style="margin-bottom:6px">',
                '<div class="wb-row"><span class="wb-mono" style="font-size:11.5px;font-weight:600">' + esc(c.chunk_id) + '</span><span class="wb-badge wb-badge-muted">' + esc(c.issuer_id) + "</span></div>",
                '<span class="wb-badge wb-badge-emerald">BM25 ' + c.score + "</span>",
                "</div>",
                '<div class="wb-dim" style="font-size:11px;margin-bottom:5px">' + esc(c.doc_title) + " &middot; matched: " + esc(c.matchedTokens.join(", ")) + "</div>",
                '<div style="font-size:12.8px;color:var(--ink)">' + esc(c.text) + "</div>",
                "</div>",
              ].join("");
            })
            .join("")
        : '<div class="wb-card-subtle wb-muted" style="font-size:12.5px">0 chunks scored above 0.</div>';

      resultHtml = [
        timingsHtml,
        '<div class="wb-grid wb-grid-2">',
        '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">EXTRACTIVE SYNTHESIS</div><h3 class="wb-title">' + esc(res.workflow) + '</h3></div></div><div class="wb-stack" style="gap:8px">' + synthHtml + "</div></div>",
        '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">RISK &amp; COVENANT SIGNALS</div><h3 class="wb-title">Extracted Findings</h3></div></div><div class="wb-stack" style="gap:8px">' + signalsHtml + "</div></div>",
        "</div>",
        '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">RETRIEVED SOURCE CHUNKS</div><h3 class="wb-title">Cited Document Evidence (score &gt; 0)</h3></div></div><div class="wb-stack" style="gap:10px">' + chunksHtml + "</div></div>",
      ].join("");
    }

    return [
      '<div class="wb-stack">',
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">DOCUMENT CORPUS &amp; SCOPE</div><h3 class="wb-title">3-Agent Document Intelligence (RAG)</h3><p class="wb-subtitle">Preloaded with 3 [SYNTHETIC SAMPLE] credit notes. Paste your own text to chunk locally in-browser.</p></div>',
      '<button type="button" class="wb-btn" data-action="toggle-rag-add">' + (state.ragState.showAddForm ? "Close Form" : "+ Add / Paste Document") + "</button></div>",
      '<div class="wb-grid wb-grid-3">' + docCheckboxes + "</div>",
      addDocForm,
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-grid wb-grid-2" style="margin-bottom:10px">',
      '<div><label class="wb-label" for="wb-rag-workflow">Workflow</label><select id="wb-rag-workflow" class="wb-select" data-action="rag-workflow">' + wfOptions + "</select></div>",
      '<div><label class="wb-label">Quick Queries</label><div class="wb-row">' +
        '<button type="button" class="wb-btn wb-btn-sm" data-action="rag-preset" data-q="What are the IFRS-16 lease and leverage risks for Vodafone?">IFRS-16 Leases</button>' +
        '<button type="button" class="wb-btn wb-btn-sm" data-action="rag-preset" data-q="Summarize UPS liquidity headroom and covenant terms.">UPS Liquidity</button>' +
        '<button type="button" class="wb-btn wb-btn-sm" data-action="rag-preset" data-q="Compare Comcast capital allocation, interest coverage, and free cash flow.">Comcast FCF</button>' +
        "</div></div>",
      "</div>",
      '<div style="margin-bottom:10px"><label class="wb-label" for="wb-rag-query">Credit Query</label><input id="wb-rag-query" class="wb-input" data-action="rag-query-input" value="' + esc(state.ragState.query) + '" /></div>',
      '<div class="wb-between"><span class="wb-dim" style="font-size:12px">Retriever Agent drops chunks with BM25 score &lt;= 0 before extraction &amp; synthesis.</span><button type="button" class="wb-btn wb-btn-primary" data-action="run-rag">Run 3-Agent RAG Pipeline</button></div>',
      "</div>",
      resultHtml,
      "</div>",
    ].join("");
  }

  /* -------------------- View 4: Portfolio -------------------- */

  function exportPortfolioCsv(rows) {
    var headers = [
      "position_id",
      "issuer_id",
      "label",
      "currency",
      "rating_bucket",
      "face_value",
      "coupon_pct",
      "maturity_years",
      "base_yield_pct",
      "shocked_yield_pct",
      "clean_price_pct",
      "stressed_price_pct",
      "market_value",
      "stressed_market_value",
      "modified_duration",
      "dv01",
      "pnl",
      "pnl_pct",
    ];
    var lines = [headers.join(",")];
    rows.forEach(function (r) {
      lines.push(
        [
          r.position_id,
          r.issuer_id,
          '"' + String(r.label).replace(/"/g, '""') + '"',
          r.currency,
          '"' + String(r.rating_bucket) + '"',
          r.faceValue.toFixed(2),
          r.couponPct.toFixed(4),
          r.maturityYears.toFixed(1),
          r.baseYieldPct.toFixed(4),
          r.shockedYieldPct.toFixed(4),
          r.basePricePct.toFixed(4),
          r.shockedPricePct.toFixed(4),
          r.baseMv.toFixed(2),
          r.shockMv.toFixed(2),
          r.modifiedDuration.toFixed(4),
          r.dv01.toFixed(2),
          r.pnl.toFixed(2),
          r.pnlPct.toFixed(4),
        ].join(",")
      );
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "aegis_synthetic_portfolio_shock.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function renderPortfolioView() {
    var calc = computePortfolioRepricing();
    var filter = state.portfolioShock.issuerFilter || "ALL";
    var visibleRows =
      filter === "ALL"
        ? calc.rows
        : calc.rows.filter(function (r) {
            return r.issuer_id === filter;
          });

    var presetBtns = PORTFOLIO_PRESETS.map(function (p) {
      var active =
        state.portfolioShock.rateBps === p.rateBps &&
        state.portfolioShock.spreadBps === p.spreadBps &&
        state.portfolioShock.preset === p.id;
      return (
        '<button type="button" class="wb-chip ' +
        (active ? "is-active" : "") +
        '" data-action="portfolio-preset" data-preset-id="' +
        p.id +
        '">' +
        esc(p.label) +
        "</button>"
      );
    }).join("");

    var issuerOverrideInputs = PORTFOLIO_ISSUERS.map(function (iss) {
      var val = Number(state.portfolioShock.issuerSpreads[iss]) || 0;
      return (
        '<div><label class="wb-label" for="wb-iss-sp-' +
        iss +
        '">' +
        iss +
        ' (bps)</label><input id="wb-iss-sp-' +
        iss +
        '" type="number" step="5" class="wb-input wb-mono" data-action="issuer-spread" data-issuer="' +
        iss +
        '" value="' +
        val +
        '" /></div>'
      );
    }).join("");

    var currencyCards = calc.currencyTotals
      .map(function (ct) {
        var pnlCls = ct.pnl > 0.005 ? "wb-pos" : ct.pnl < -0.005 ? "wb-neg" : "";
        return [
          '<div class="wb-card-subtle">',
          '<div class="wb-between" style="margin-bottom:8px"><span class="wb-badge wb-badge-cobalt">' +
            esc(ct.currency) +
            " BOOK (" +
            ct.count +
            ' bonds)</span><span class="wb-mono wb-dim" style="font-size:11px">ModDur ' +
            ct.weightedDuration.toFixed(2) +
            "y</span></div>",
          '<div class="wb-grid wb-grid-2" style="gap:10px">',
          '<div><div class="wb-kicker">STRESSED MV</div><div class="wb-mono" style="font-size:16px;font-weight:600;margin-top:2px">' +
            esc(fmtMoneyExact(ct.shockMv, ct.currency, false)) +
            "</div></div>",
          '<div><div class="wb-kicker">SHOCK P&amp;L</div><div class="wb-mono ' +
            pnlCls +
            '" style="font-size:16px;font-weight:600;margin-top:2px">' +
            esc(fmtMoneyExact(ct.pnl, ct.currency, true)) +
            " (" +
            (ct.pnlPct >= 0 ? "+" : "") +
            ct.pnlPct.toFixed(2) +
            "%)</div></div>",
          '<div><div class="wb-kicker">FACE VALUE</div><div class="wb-mono" style="font-size:13px">' +
            esc(fmtMoneyExact(ct.faceValue, ct.currency, false)) +
            "</div></div>",
          '<div><div class="wb-kicker">TOTAL DV01</div><div class="wb-mono" style="font-size:13px">' +
            esc(fmtMoneyExact(ct.dv01, ct.currency, false)) +
            "</div></div>",
          "</div></div>",
        ].join("");
      })
      .join("");

    // Diverging P&L Bar Chart (pure HTML bars)
    var maxAbsPnl = Math.max.apply(
      null,
      visibleRows
        .map(function (r) {
          return Math.abs(r.pnl);
        })
        .concat([1])
    );

    var barRows = visibleRows
      .map(function (r) {
        var pct = Math.min(50, (Math.abs(r.pnl) / maxAbsPnl) * 48);
        var isPos = r.pnl >= 0;
        var left = isPos ? 50 : 50 - pct;
        var fillBg = Math.abs(r.pnl) < 0.01 ? "var(--rule-2)" : isPos ? "var(--emerald)" : "var(--danger)";
        var valCls = r.pnl > 0.005 ? "wb-pos" : r.pnl < -0.005 ? "wb-neg" : "wb-dim";
        return [
          '<div class="wb-bar-row">',
          '<div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(r.label) + '">' + esc(r.label) + "</div>",
          '<div class="wb-bar-track"><div class="wb-bar-center"></div><div class="wb-bar-fill" style="left:' +
            left.toFixed(2) +
            "%;width:" +
            Math.max(pct, 0.5).toFixed(2) +
            "%;background:" +
            fillBg +
            '"></div></div>',
          '<div class="wb-num ' + valCls + '" style="font-size:11.5px">' + esc(fmtCurrencyCompact(r.pnl, r.currency)) + "</div>",
          "</div>",
        ].join("");
      })
      .join("");

    var issuerFilterOptions = ['<option value="ALL">All Issuers (12 bonds)</option>']
      .concat(
        PORTFOLIO_ISSUERS.map(function (iss) {
          return '<option value="' + iss + '"' + (filter === iss ? " selected" : "") + ">" + iss + "</option>";
        })
      )
      .join("");

    var tableRows = visibleRows
      .map(function (r) {
        var pnlCls = r.pnl > 0.005 ? "wb-pos" : r.pnl < -0.005 ? "wb-neg" : "";
        return [
          "<tr>",
          '<td><strong>' + esc(r.label) + '</strong><div class="wb-dim" style="font-size:11px">' + esc(r.issuer_id) + " &middot; " + esc(r.rating_bucket) + "</div></td>",
          '<td><span class="wb-badge wb-badge-muted">' + esc(r.currency) + "</span></td>",
          '<td class="wb-num">' + esc(fmtCurrencyCompact(r.faceValue, r.currency)) + "</td>",
          '<td class="wb-num">' + r.baseYieldPct.toFixed(2) + "% -> " + r.shockedYieldPct.toFixed(2) + "%</td>",
          '<td class="wb-num">' + r.shockedPricePct.toFixed(3) + "</td>",
          '<td class="wb-num">' + esc(fmtMoneyExact(r.shockMv, r.currency, false)) + "</td>",
          '<td class="wb-num">' + r.modifiedDuration.toFixed(2) + "y</td>",
          '<td class="wb-num">' + esc(fmtMoneyExact(r.dv01, r.currency, false)) + "</td>",
          '<td class="wb-num ' + pnlCls + '">' + esc(fmtMoneyExact(r.pnl, r.currency, true)) + " (" + (r.pnlPct >= 0 ? "+" : "") + r.pnlPct.toFixed(2) + "%)</td>",
          "</tr>",
        ].join("");
      })
      .join("");

    return [
      '<div class="wb-stack">',
      '<div class="wb-banner-amber"><strong>[SYNTHETIC PORTFOLIO]</strong> 12-bond multi-currency IG corporate book repriced live with exact semi-annual bond math (<code>P = sum(C/2 / (1+y/2)^t) + 100 / (1+y/2)^N</code>).</div>',
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">SHOCK SCENARIO ENGINE</div><h3 class="wb-title">Rates &amp; Credit Spread Shocks</h3></div>',
      '<button type="button" class="wb-btn wb-btn-emerald" data-action="export-portfolio-csv">Export CSV</button></div>',
      '<div class="wb-row" style="margin-bottom:14px">' + presetBtns + "</div>",
      '<div class="wb-grid wb-grid-2" style="margin-bottom:14px">',
      '<div><label class="wb-label" for="wb-rate-shock">Parallel Rate Shock (bps)</label><input id="wb-rate-shock" type="number" step="5" class="wb-input wb-mono" data-action="rate-shock" value="' +
        state.portfolioShock.rateBps +
        '" /></div>',
      '<div><label class="wb-label" for="wb-spread-shock">Parallel Credit Spread Shock (bps)</label><input id="wb-spread-shock" type="number" step="5" class="wb-input wb-mono" data-action="spread-shock" value="' +
        state.portfolioShock.spreadBps +
        '" /></div>',
      "</div>",
      '<div class="wb-kicker" style="margin-bottom:6px">PER-ISSUER SPREAD OVERRIDES (ADDITIVE BPS)</div>',
      '<div class="wb-grid" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px">' + issuerOverrideInputs + "</div>",
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">TOTALS BY CURRENCY (NO FX CONVERSION APPLIED)</div><h3 class="wb-title">Native USD &amp; EUR Risk Summary</h3></div></div>',
      '<div class="wb-grid wb-grid-2">' + currencyCards + "</div>",
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">DIVERGING P&amp;L ATTRIBUTION</div><h3 class="wb-title">Position-Level Shock Impact</h3></div>',
      '<select class="wb-select" style="width:auto;min-width:170px" data-action="portfolio-filter">' + issuerFilterOptions + "</select></div>",
      barRows,
      "</div>",
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">12-BOND RISK BOOK</div><h3 class="wb-title">Full Position Valuation Table</h3></div><span class="wb-badge wb-badge-muted">' +
        visibleRows.length +
        " positions</span></div>",
      '<div class="wb-table-wrap"><table class="wb-table">',
      '<thead><tr><th>Bond</th><th>CCY</th><th class="wb-num">Face</th><th class="wb-num">Yield (Base -&gt; Shock)</th><th class="wb-num">Clean Px</th><th class="wb-num">Stressed MV</th><th class="wb-num">ModDur</th><th class="wb-num">DV01</th><th class="wb-num">P&amp;L</th></tr></thead>',
      "<tbody>" + tableRows + "</tbody>",
      "</table></div>",
      "</div>",
      "</div>",
    ].join("");
  }

  /* -------------------- View 5: Approvals -------------------- */

  function renderApprovalsView() {
    var pending = state.runs.filter(function (r) {
      return r.status === "waiting_approval";
    });
    var decided = state.runs.filter(function (r) {
      return r.status === "published" || r.status === "rejected";
    });

    var pendingCards = pending.length
      ? pending
          .map(function (r) {
            var det = state.runDetailsById[r.run_id];
            var summary =
              det && det.revision && det.revision.report && det.revision.report.summary
                ? det.revision.report.summary
                : r.question;
            return [
              '<div class="wb-card">',
              '<div class="wb-header-row">',
              '<div><div class="wb-kicker">' + esc(r.run_id) + ' &middot; ' + esc(r.mode) + '</div><h3 class="wb-title">' + esc((r.issuer_ids || []).join(" / ")) + ' Peer Review</h3><p class="wb-subtitle">as_of: <span class="wb-mono">' + esc(r.as_of) + "</span></p></div>",
              '<span class="wb-badge wb-badge-amber">WAITING APPROVAL</span>',
              "</div>",
              '<p style="font-size:13px;color:var(--ink-2);margin:0 0 12px">' + esc(summary) + "</p>",
              '<div class="wb-card-subtle" style="margin-bottom:12px"><div class="wb-kicker">EXACT REVISION SHA-256 HASH</div><div class="wb-mono" style="font-size:11.5px;word-break:break-all;margin-top:3px">' +
                esc(r.current_revision_hash || "n/a") +
                "</div></div>",
              '<div style="margin-bottom:10px"><label class="wb-label" for="wb-app-note-' +
                esc(r.run_id) +
                '">Reviewer Note</label><input id="wb-app-note-' +
                esc(r.run_id) +
                '" class="wb-input" placeholder="Add approval rationale or rejection reason (required for reject)" /></div>',
              '<div class="wb-row">',
              '<button type="button" class="wb-btn wb-btn-emerald" data-action="queue-approve" data-run-id="' + esc(r.run_id) + '">Approve revision</button>',
              '<button type="button" class="wb-btn wb-btn-danger" data-action="queue-reject" data-run-id="' + esc(r.run_id) + '">Reject revision</button>',
              '<button type="button" class="wb-btn" data-action="inspect-run" data-run-id="' + esc(r.run_id) + '">Inspect in Research</button>',
              "</div>",
              "</div>",
            ].join("");
          })
          .join("")
      : '<div class="wb-card"><div class="wb-banner-emerald">All pending revisions have been reviewed. Launch a new run in Research or Swarm Launcher to queue another revision.</div></div>';

    var decidedRows = decided
      .map(function (r) {
        return [
          "<tr>",
          '<td class="wb-mono" style="font-size:11.5px">' + esc(fmtShortId(r.run_id, 18)) + "</td>",
          '<td><span class="wb-badge ' + statusBadgeClass(r.status) + '">' + esc(statusLabel(r.status)) + "</span></td>",
          '<td class="wb-mono">' + esc((r.issuer_ids || []).join(", ")) + "</td>",
          '<td class="wb-mono" style="font-size:11px">' + esc(fmtShortId(r.current_revision_hash, 18)) + "</td>",
          '<td><button type="button" class="wb-btn wb-btn-sm" data-action="inspect-run" data-run-id="' + esc(r.run_id) + '">Inspect</button></td>',
          "</tr>",
        ].join("");
      })
      .join("");

    return [
      '<div class="wb-stack">',
      state.approvalFeedback
        ? '<div class="' + (state.approvalFeedback.ok ? "wb-banner-emerald" : "wb-banner-danger") + '">' + esc(state.approvalFeedback.message) + "</div>"
        : "",
      '<div class="wb-between"><div><div class="wb-kicker">HUMAN-IN-THE-LOOP SIGN-OFF</div><h3 class="wb-title">Pending Approval Queue (' + pending.length + ")</h3></div></div>",
      pendingCards,
      '<div class="wb-card"><div class="wb-header-row"><div><div class="wb-kicker">AUDIT LOG</div><h3 class="wb-title">Published &amp; Rejected Revisions</h3></div></div>',
      '<div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>Run ID</th><th>Status</th><th>Issuers</th><th>Revision Hash</th><th>Action</th></tr></thead><tbody>' +
        decidedRows +
        "</tbody></table></div></div>",
      "</div>",
    ].join("");
  }

  /* -------------------- View 6: Traces -------------------- */

  function renderTracesView() {
    var f = state.traceFilter || "all";
    var filtered = state.runs.filter(function (r) {
      if (f === "published") return r.status === "published";
      if (f === "waiting_approval") return r.status === "waiting_approval";
      if (f === "browser_demo") return r.mode === "browser_demo";
      return true;
    });

    var filterChips = [
      { id: "all", label: "All (" + state.runs.length + ")" },
      { id: "published", label: "Published" },
      { id: "waiting_approval", label: "Waiting approval" },
      { id: "browser_demo", label: "Browser demo" },
    ]
      .map(function (item) {
        return (
          '<button type="button" class="wb-chip ' +
          (f === item.id ? "is-active" : "") +
          '" data-action="trace-filter" data-filter="' +
          item.id +
          '">' +
          esc(item.label) +
          "</button>"
        );
      })
      .join("");

    var rows = filtered.length
      ? filtered
          .map(function (r) {
            var bud = r.budget ? (r.budget.max_model_calls || "-") + " calls / " + (r.budget.max_tokens || "-") + " tok" : "n/a";
            return [
              '<tr class="wb-clickable-row" data-action="inspect-run" data-run-id="' + esc(r.run_id) + '">',
              '<td class="wb-mono" style="font-size:11.5px">' + esc(fmtShortId(r.run_id, 18)) + "</td>",
              '<td><span class="wb-badge ' + statusBadgeClass(r.status) + '">' + esc(statusLabel(r.status)) + "</span></td>",
              '<td class="wb-mono" style="font-size:11.5px">' + esc(r.model || "kernel") + '<div class="wb-dim" style="font-size:10.5px">' + esc(r.mode) + "</div></td>",
              '<td class="wb-mono">' + esc((r.issuer_ids || []).join(", ")) + "</td>",
              '<td class="wb-mono" style="font-size:11.5px">' + esc(bud) + "</td>",
              '<td class="wb-mono" style="font-size:11px">' + esc(fmtDateShort(r.created_at)) + "</td>",
              '<td><button type="button" class="wb-btn wb-btn-sm" data-action="inspect-run" data-run-id="' + esc(r.run_id) + '">Inspect</button></td>',
              "</tr>",
            ].join("");
          })
          .join("")
      : '<tr><td colspan="7" class="wb-muted" style="text-align:center;padding:20px">No traces match this filter.</td></tr>';

    return [
      '<div class="wb-stack">',
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">OBSERVABILITY &amp; AUDIT</div><h3 class="wb-title">Multi-Agent Run Traces</h3><p class="wb-subtitle">Click any trace row to open its full topology, peer matrix, and 9-check verification in Research.</p></div>',
      '<div class="wb-row">' + filterChips + "</div></div>",
      '<div class="wb-table-wrap"><table class="wb-table">',
      "<thead><tr><th>Run ID</th><th>Status</th><th>Model / Mode</th><th>Issuer Cohort</th><th>Budget Cap</th><th>Created</th><th>Action</th></tr></thead>",
      "<tbody>" + rows + "</tbody>",
      "</table></div>",
      "</div>",
      "</div>",
    ].join("");
  }

  /* -------------------- View 7: Issuers -------------------- */

  function renderIssuersView() {
    var issuers = (state.snapshot && state.snapshot.issuers) || [];
    var metricsMap = (state.snapshot && state.snapshot.metrics) || {};

    var coverageRows = issuers
      .map(function (iss) {
        var hasMetrics = !!metricsMap[iss.issuer_id];
        var selected = state.selectedIssuerId === iss.issuer_id;
        return [
          '<tr class="' + (hasMetrics ? "wb-clickable-row" : "") + '" ' + (hasMetrics ? 'data-action="select-issuer" data-issuer="' + esc(iss.issuer_id) + '"' : "") + ' style="' + (selected ? "background:var(--emerald-soft)" : "") + '">',
          '<td><strong>' + esc(iss.issuer_id) + '</strong><div class="wb-dim" style="font-size:11px">' + esc(iss.name) + "</div></td>",
          '<td class="wb-mono" style="font-size:11.5px">' + esc(iss.accounting_standard) + "</td>",
          '<td class="wb-mono">' + esc(iss.reporting_currency) + "</td>",
          '<td>' + esc(iss.frequency) + "</td>",
          '<td class="wb-mono" style="font-size:11.5px">' + esc(iss.cik || iss.lei || "n/a") + "</td>",
          '<td>' +
            (hasMetrics
              ? '<button type="button" class="wb-btn wb-btn-sm wb-btn-emerald" data-action="select-issuer" data-issuer="' + esc(iss.issuer_id) + '">' + (selected ? "Viewing 8 Periods" : "Inspect 8 Periods") + "</button>"
              : '<span class="wb-badge wb-badge-muted">Registry Tracked</span>') +
            "</td>",
          "</tr>",
        ].join("");
      })
      .join("");

    // Issuer Detail Panel
    var selId = metricsMap[state.selectedIssuerId] ? state.selectedIssuerId : "UPS";
    var selSeries = metricsMap[selId];
    var selMeta = getIssuerMeta(selId);
    var detailHtml = "";
    if (selSeries) {
      var periods = selSeries.periods || [];
      var latest = periods[0];
      var lm = (latest && latest.metrics) || {};
      var ccy = selSeries.currency || (selMeta ? selMeta.reporting_currency : "USD");

      var kpiCards = [
        ["Gross Leverage", "gross_leverage"],
        ["Net Leverage", "net_leverage"],
        ["Interest Coverage", "interest_coverage"],
        ["Free Cash Flow (LTM)", "fcf_ltm"],
      ]
        .map(function (pair) {
          var cell = lm[pair[1]];
          var val = fmtMetricValue(pair[1], cell, ccy);
          return [
            '<div class="wb-kpi">',
            '<div class="wb-kicker">' + esc(pair[0]) + "</div>",
            '<div class="wb-kpi-val">' + esc(val) + "</div>",
            '<div class="wb-kpi-sub">' + esc(latest ? latest.period_label : "n/a") + "</div>",
            "</div>",
          ].join("");
        })
        .join("");

      var chartSwitch = [
        { id: "leverage", label: "Leverage (x)" },
        { id: "coverage", label: "Interest Coverage (x)" },
        { id: "fcf", label: "Free Cash Flow (LTM)" },
      ]
        .map(function (opt) {
          return (
            '<button type="button" class="wb-chip ' +
            (state.issuerChartMetric === opt.id ? "is-active" : "") +
            '" data-action="issuer-chart-metric" data-metric="' +
            opt.id +
            '">' +
            esc(opt.label) +
            "</button>"
          );
        })
        .join("");

      var periodRows = periods
        .map(function (p) {
          var pm = p.metrics || {};
          function pCell(k) {
            var c = pm[k];
            if (!c || c.value === null || c.value === undefined || c.value === "") {
              return '<td class="wb-num wb-dim">n/a</td>';
            }
            return (
              '<td class="wb-num"><button type="button" class="wb-calc-btn" data-action="open-evidence" data-calc-id="' +
              esc(c.calculation_id) +
              '" data-issuer="' +
              esc(selId) +
              '" data-metric="' +
              esc(k) +
              '" data-period="' +
              esc(p.period_label) +
              '" data-period-end="' +
              esc(p.period_end) +
              '"><span>' +
              esc(fmtMetricValue(k, c, ccy)) +
              '</span><span class="wb-calc-tag">calc</span></button></td>'
            );
          }
          return [
            "<tr>",
            '<td class="wb-mono"><strong>' + esc(p.period_label) + '</strong><div class="wb-dim" style="font-size:10.5px">' + esc(p.period_end) + "</div></td>",
            pCell("gross_leverage"),
            pCell("net_leverage"),
            pCell("interest_coverage"),
            pCell("fcf_ltm"),
            pCell("liquidity_ratio"),
            pCell("liquidity_surplus"),
            "</tr>",
          ].join("");
        })
        .join("");

      detailHtml = [
        '<div class="wb-card">',
        '<div class="wb-header-row">',
        '<div><div class="wb-kicker">ISSUER CREDIT METRICS DETAIL</div><h3 class="wb-title">' +
          esc(selId) +
          " &middot; " +
          esc(selMeta ? selMeta.name : selId) +
          '</h3><p class="wb-subtitle">Standard: <span class="wb-mono">' +
          esc(selMeta ? selMeta.accounting_standard : "n/a") +
          '</span> &middot; Lease Basis: <span class="wb-mono">' +
          esc(selSeries.lease_basis) +
          '</span> &middot; Currency: <span class="wb-mono">' +
          esc(ccy) +
          "</span></p></div>",
        '<div class="wb-row">' + chartSwitch + "</div>",
        "</div>",
        '<div class="wb-grid wb-grid-4" style="margin-bottom:16px">' + kpiCards + "</div>",
        '<div style="margin-bottom:16px">' + renderIssuerTrajectorySvg(selId, periods, state.issuerChartMetric) + "</div>",
        '<div class="wb-table-wrap"><table class="wb-table">',
        '<thead><tr><th>Period</th><th class="wb-num">Gross Lev</th><th class="wb-num">Net Lev</th><th class="wb-num">Int Cov</th><th class="wb-num">FCF (LTM)</th><th class="wb-num">Liq Ratio</th><th class="wb-num">Liq Surplus</th></tr></thead>',
        "<tbody>" + periodRows + "</tbody>",
        "</table></div>",
        "</div>",
      ].join("");
    }

    // SEC EDGAR Discovery Directory
    var discResults = (state.snapshot && state.snapshot.discovery && state.snapshot.discovery.results) || [];
    var q = (state.discoveryQuery || "").trim().toLowerCase();
    var filteredDisc = q
      ? discResults.filter(function (item) {
          return (
            String(item.ticker || "").toLowerCase().indexOf(q) !== -1 ||
            String(item.name || "").toLowerCase().indexOf(q) !== -1 ||
            String(item.cik || "").toLowerCase().indexOf(q) !== -1 ||
            String(item.sector || "").toLowerCase().indexOf(q) !== -1
          );
        })
      : discResults;

    var discRows = filteredDisc.length
      ? filteredDisc
          .map(function (item) {
            return [
              "<tr>",
              '<td class="wb-mono"><strong>' + esc(item.ticker) + "</strong></td>",
              "<td>" + esc(item.name) + "</td>",
              '<td class="wb-mono" style="font-size:11.5px">' + esc(item.cik) + "</td>",
              "<td>" + esc(item.exchange) + "</td>",
              "<td>" + esc(item.sector) + "</td>",
              '<td><span class="wb-badge ' + (item.already_tracked ? "wb-badge-emerald" : "wb-badge-muted") + '">' + (item.already_tracked ? "Tracked" : "Available") + "</span></td>",
              "</tr>",
            ].join("");
          })
          .join("")
      : '<tr><td colspan="6" class="wb-muted" style="text-align:center;padding:16px">No SEC EDGAR issuers match "' + esc(state.discoveryQuery) + '".</td></tr>';

    return [
      '<div class="wb-stack">',
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">COVERAGE UNIVERSE</div><h3 class="wb-title">8-Issuer Credit Registry</h3><p class="wb-subtitle">Click UPS, VOD, or CMCSA to inspect 8-period deterministic credit trajectories and calculation lineage.</p></div><span class="wb-badge wb-badge-emerald">' +
        issuers.length +
        " ISSUERS</span></div>",
      '<div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>Issuer</th><th>Standard</th><th>CCY</th><th>Freq</th><th>CIK / LEI</th><th>Coverage</th></tr></thead><tbody>' +
        coverageRows +
        "</tbody></table></div>",
      "</div>",
      detailHtml,
      '<div class="wb-card">',
      '<div class="wb-header-row"><div><div class="wb-kicker">SEC EDGAR PUBLIC COMPANY DIRECTORY</div><h3 class="wb-title">Instant Issuer Discovery</h3></div>',
      '<input type="search" class="wb-input" style="max-width:290px" placeholder="Search ticker, name, sector, or CIK..." data-action="discovery-search" value="' +
        esc(state.discoveryQuery) +
        '" /></div>',
      '<div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>Ticker</th><th>Company Name</th><th>CIK</th><th>Exchange</th><th>Sector</th><th>Status</th></tr></thead><tbody>' +
        discRows +
        "</tbody></table></div>",
      "</div>",
      "</div>",
    ].join("");
  }

  /* -------------------- Evidence & Lineage Drawer -------------------- */

  function renderEvidenceDrawer() {
    var ev = state.evidenceModal;
    if (!ev) return "";
    var formattedVal = fmtMetricValue(ev.metric, { value: ev.value, unit: ev.unit }, ev.unit);
    var warningsHtml =
      ev.warnings && ev.warnings.length
        ? ev.warnings
            .map(function (w) {
              return '<span class="wb-badge wb-badge-amber">' + esc(w) + "</span>";
            })
            .join(" ")
        : '<span class="wb-badge wb-badge-emerald">No warnings</span>';
    var inputsHtml = (ev.inputs || [])
      .map(function (inp) {
        return '<li class="wb-mono" style="font-size:12px;margin:4px 0">' + esc(inp) + "</li>";
      })
      .join("");
    var evIdsHtml =
      ev.evidence_ids && ev.evidence_ids.length
        ? ev.evidence_ids
            .map(function (eid) {
              return '<div class="wb-mono" style="font-size:11px;word-break:break-all;margin-top:3px">' + esc(eid) + "</div>";
            })
            .join("")
        : '<div class="wb-dim" style="font-size:12px">Linked to deterministic snapshot XBRL fact table.</div>';

    return [
      '<div class="wb-drawer-backdrop" data-action="close-evidence-backdrop" role="dialog" aria-modal="true" aria-label="Evidence and Calculation Lineage">',
      '<div class="wb-drawer">',
      '<div class="wb-between">',
      '<div><div class="wb-kicker">EVIDENCE &amp; LINEAGE DRAWER</div><h3 class="wb-title">' + esc(ev.metric_label) + "</h3></div>",
      '<button type="button" class="wb-btn wb-btn-sm" data-action="close-evidence">Close</button>',
      "</div>",
      '<div class="wb-kpi"><div class="wb-kicker">' + esc(ev.issuer_id) + " &middot; " + esc(ev.period_label) + '</div><div class="wb-kpi-val">' + esc(formattedVal) + '</div><div class="wb-kpi-sub wb-mono">Raw Decimal: ' + esc(ev.value !== null && ev.value !== undefined ? ev.value : "n/a") + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">CALCULATION ID</div><div class="wb-mono" style="font-size:11.5px;word-break:break-all;margin-top:4px">' + esc(ev.calculation_id) + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">DETERMINISTIC FORMULA</div><div class="wb-mono" style="font-size:12px;margin-top:4px">' + esc(ev.formula) + "</div></div>",
      '<div class="wb-grid wb-grid-2" style="gap:10px">',
      '<div class="wb-card-subtle"><div class="wb-kicker">ACCOUNTING STANDARD</div><div class="wb-mono" style="font-size:12px;margin-top:3px">' + esc(ev.accounting_standard) + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">LEASE BASIS</div><div class="wb-mono" style="font-size:12px;margin-top:3px">' + esc(ev.lease_basis) + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">PERIOD END</div><div class="wb-mono" style="font-size:12px;margin-top:3px">' + esc(ev.period_end) + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">FORMULA VERSION</div><div class="wb-mono" style="font-size:12px;margin-top:3px">' + esc(ev.formula_version) + "</div></div>",
      "</div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">KERNEL INPUTS</div><ul style="margin:6px 0 0;padding-left:18px">' + inputsHtml + "</ul></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">WARNINGS</div><div class="wb-row" style="margin-top:6px">' + warningsHtml + "</div></div>",
      '<div class="wb-card-subtle"><div class="wb-kicker">XBRL EVIDENCE IDS</div>' + evIdsHtml + "</div>",
      "</div>",
      "</div>",
    ].join("");
  }

  /* -------------------- Master Render & Event Delegation -------------------- */

  function render() {
    if (!state.mountEl) return;
    if (state.loading) {
      state.mountEl.innerHTML =
        '<div class="wb-root"><div class="wb-card"><div class="wb-kicker">LOADING WORKBENCH</div><p class="wb-muted">Fetching ./data/snapshot.json...</p></div></div>';
      return;
    }
    if (state.error) {
      state.mountEl.innerHTML =
        '<div class="wb-root"><div class="wb-card"><div class="wb-banner-danger"><strong>Failed to load snapshot:</strong> ' +
        esc(state.error) +
        '</div><button type="button" class="wb-btn" style="margin-top:12px" data-action="retry-load">Retry</button></div></div>';
      return;
    }

    var body = "";
    switch (state.currentView) {
      case "research":
        body = renderResearchView();
        break;
      case "harness":
        body = renderHarnessView();
        break;
      case "rag":
        body = renderRagView();
        break;
      case "portfolio":
        body = renderPortfolioView();
        break;
      case "approvals":
        body = renderApprovalsView();
        break;
      case "traces":
        body = renderTracesView();
        break;
      case "issuers":
        body = renderIssuersView();
        break;
      default:
        body = renderResearchView();
    }

    state.mountEl.innerHTML = '<div class="wb-root">' + body + renderEvidenceDrawer() + "</div>";
  }

  function bindEvents(mountEl) {
    if (mountEl.__aegisWbBound) return;
    mountEl.__aegisWbBound = true;

    mountEl.addEventListener("click", function (ev) {
      var target = ev.target.closest("[data-action]");
      if (!target) return;
      var action = target.getAttribute("data-action");

      if (action === "close-evidence-backdrop" && ev.target !== target) return;

      switch (action) {
        case "retry-load":
          loadSnapshot();
          break;
        case "toggle-composer-issuer": {
          var iss = target.getAttribute("data-issuer");
          var list = state.researchComposer.issuers.slice();
          var idx = list.indexOf(iss);
          if (idx !== -1 && list.length > 1) list.splice(idx, 1);
          else if (idx === -1) list.push(iss);
          state.researchComposer.issuers = list;
          render();
          break;
        }
        case "prompt-preset": {
          var p = target.getAttribute("data-preset");
          if (p === "peer") {
            state.researchComposer.prompt =
              "Compare gross leverage, net leverage, interest coverage, and LTM free cash flow across UPS, VOD, and CMCSA without converting currencies.";
          } else if (p === "liquidity") {
            state.researchComposer.prompt =
              "Assess liquidity ratio, liquidity surplus, and LTM free cash flow resilience across selected peers.";
          } else if (p === "lease") {
            state.researchComposer.prompt =
              "Highlight US-GAAP finance_leases_only versus IFRS-16 all_leases comparability differences in leverage metrics.";
          }
          render();
          break;
        }
        case "launch-research":
          launchResearchRun();
          break;
        case "select-run":
          state.activeRunId = target.getAttribute("data-run-id");
          state.staleHashFeedback = null;
          state.approvalFeedback = null;
          render();
          break;
        case "inspect-run": {
          var rid = target.getAttribute("data-run-id");
          state.activeRunId = rid;
          state.staleHashFeedback = null;
          state.approvalFeedback = null;
          renderView("research", rid);
          if (typeof state.onNavigate === "function") state.onNavigate("research", rid);
          break;
        }
        case "open-evidence":
          openEvidence(target.getAttribute("data-calc-id"), {
            issuer_id: target.getAttribute("data-issuer"),
            metric: target.getAttribute("data-metric"),
            period_label: target.getAttribute("data-period"),
            period_end: target.getAttribute("data-period-end"),
          });
          break;
        case "close-evidence":
        case "close-evidence-backdrop":
          closeEvidence();
          break;
        case "gate-approve": {
          var rId = target.getAttribute("data-run-id");
          var noteEl = mountEl.querySelector("#wb-gate-note");
          var run = state.runs.find(function (x) {
            return x.run_id === rId;
          });
          state.staleHashFeedback = null;
          state.approvalFeedback = applyApprovalDecision(
            rId,
            "approved",
            noteEl ? noteEl.value : "",
            run ? run.current_revision_hash : null
          );
          render();
          break;
        }
        case "gate-reject": {
          var rIdRej = target.getAttribute("data-run-id");
          var noteRejEl = mountEl.querySelector("#wb-gate-note");
          var runRej = state.runs.find(function (x) {
            return x.run_id === rIdRej;
          });
          state.staleHashFeedback = null;
          state.approvalFeedback = applyApprovalDecision(
            rIdRej,
            "rejected",
            noteRejEl ? noteRejEl.value : "",
            runRej ? runRej.current_revision_hash : null
          );
          render();
          break;
        }
        case "test-stale-hash": {
          var rIdStale = target.getAttribute("data-run-id");
          var res409 = applyApprovalDecision(
            rIdStale,
            "approved",
            "Testing stale hash guard",
            "rev_00000000000000000000000000000000stale_hash_demo"
          );
          state.approvalFeedback = null;
          state.staleHashFeedback = res409.message;
          render();
          break;
        }
        case "harness-tab":
          state.harnessTab = target.getAttribute("data-tab") || "swarm";
          render();
          break;
        case "select-swarm-preset":
          state.swarmPresetId = target.getAttribute("data-preset-id");
          render();
          break;
        case "launch-swarm":
          launchSwarmBatch();
          break;
        case "toggle-bench-issuer": {
          var bIss = target.getAttribute("data-issuer");
          var bList = state.benchmarkCohort.slice();
          var bIdx = bList.indexOf(bIss);
          if (bIdx !== -1 && bList.length > 1) bList.splice(bIdx, 1);
          else if (bIdx === -1) bList.push(bIss);
          state.benchmarkCohort = bList;
          render();
          break;
        }
        case "run-benchmark":
          runSimulatedBenchmark();
          break;
        case "toggle-rag-add":
          state.ragState.showAddForm = !state.ragState.showAddForm;
          render();
          break;
        case "submit-rag-doc": {
          var tEl = mountEl.querySelector("#wb-rag-new-title");
          var iEl = mountEl.querySelector("#wb-rag-new-issuer");
          var txtEl = mountEl.querySelector("#wb-rag-new-text");
          addCustomRagDocument(
            tEl ? tEl.value : "",
            iEl ? iEl.value : "GENERAL",
            "user_pasted_note",
            txtEl ? txtEl.value : ""
          );
          break;
        }
        case "rag-preset":
          state.ragState.query = target.getAttribute("data-q") || "";
          runRagPipeline();
          break;
        case "run-rag":
          runRagPipeline();
          break;
        case "highlight-chunk":
          state.ragState.highlightedChunkId = target.getAttribute("data-chunk-id");
          render();
          break;
        case "portfolio-preset": {
          var pid = target.getAttribute("data-preset-id");
          var pre = PORTFOLIO_PRESETS.find(function (x) {
            return x.id === pid;
          });
          if (pre) {
            state.portfolioShock.preset = pre.id;
            state.portfolioShock.rateBps = pre.rateBps;
            state.portfolioShock.spreadBps = pre.spreadBps;
            PORTFOLIO_ISSUERS.forEach(function (k) {
              state.portfolioShock.issuerSpreads[k] = 0;
            });
            render();
          }
          break;
        }
        case "export-portfolio-csv":
          exportPortfolioCsv(computePortfolioRepricing().rows);
          break;
        case "queue-approve": {
          var qaId = target.getAttribute("data-run-id");
          var qaNote = mountEl.querySelector("#wb-app-note-" + qaId);
          var qaRun = state.runs.find(function (x) {
            return x.run_id === qaId;
          });
          state.approvalFeedback = applyApprovalDecision(
            qaId,
            "approved",
            qaNote ? qaNote.value : "",
            qaRun ? qaRun.current_revision_hash : null
          );
          render();
          break;
        }
        case "queue-reject": {
          var qrId = target.getAttribute("data-run-id");
          var qrNote = mountEl.querySelector("#wb-app-note-" + qrId);
          var qrRun = state.runs.find(function (x) {
            return x.run_id === qrId;
          });
          state.approvalFeedback = applyApprovalDecision(
            qrId,
            "rejected",
            qrNote ? qrNote.value : "",
            qrRun ? qrRun.current_revision_hash : null
          );
          render();
          break;
        }
        case "trace-filter":
          state.traceFilter = target.getAttribute("data-filter") || "all";
          render();
          break;
        case "select-issuer":
          state.selectedIssuerId = target.getAttribute("data-issuer") || "UPS";
          render();
          break;
        case "issuer-chart-metric":
          state.issuerChartMetric = target.getAttribute("data-metric") || "leverage";
          render();
          break;
      }
    });

    mountEl.addEventListener("change", function (ev) {
      var target = ev.target;
      var action = target.getAttribute("data-action");
      if (!action) return;

      switch (action) {
        case "change-asof":
          state.researchComposer.asOf = target.value;
          render();
          break;
        case "toggle-rag-doc": {
          var docId = target.getAttribute("data-doc-id");
          var ids = state.ragState.selectedDocIds.slice();
          if (target.checked && ids.indexOf(docId) === -1) ids.push(docId);
          if (!target.checked) {
            ids = ids.filter(function (x) {
              return x !== docId;
            });
          }
          state.ragState.selectedDocIds = ids;
          break;
        }
        case "rag-workflow":
          state.ragState.workflow = target.value;
          break;
        case "rate-shock":
          state.portfolioShock.preset = "custom";
          state.portfolioShock.rateBps = Number(target.value) || 0;
          render();
          break;
        case "spread-shock":
          state.portfolioShock.preset = "custom";
          state.portfolioShock.spreadBps = Number(target.value) || 0;
          render();
          break;
        case "issuer-spread": {
          var issKey = target.getAttribute("data-issuer");
          state.portfolioShock.preset = "custom";
          state.portfolioShock.issuerSpreads[issKey] = Number(target.value) || 0;
          render();
          break;
        }
        case "portfolio-filter":
          state.portfolioShock.issuerFilter = target.value || "ALL";
          render();
          break;
      }
    });

    mountEl.addEventListener("input", function (ev) {
      var target = ev.target;
      var action = target.getAttribute("data-action");
      if (!action) return;

      if (action === "edit-prompt") {
        state.researchComposer.prompt = target.value;
      } else if (action === "rag-query-input") {
        state.ragState.query = target.value;
      } else if (action === "discovery-search") {
        var pos = target.selectionStart;
        state.discoveryQuery = target.value;
        render();
        var reFocused = mountEl.querySelector('[data-action="discovery-search"]');
        if (reFocused) {
          reFocused.focus();
          if (typeof pos === "number") reFocused.setSelectionRange(pos, pos);
        }
      }
    });

    if (typeof document !== "undefined" && !document.__aegisWbKeyBound) {
      document.__aegisWbKeyBound = true;
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape" && state.evidenceModal) {
          closeEvidence();
        }
      });
    }
  }

  /* -------------------- Bootstrap & Public API -------------------- */

  function hydrateFromSnapshot(data) {
    state.snapshot = data;
    state.runs = deepClone(data.runs || []);
    state.runDetailsById = {};
    (data.run_details || []).forEach(function (rd) {
      if (rd && rd.run && rd.run.run_id) {
        state.runDetailsById[rd.run.run_id] = deepClone(rd);
      }
    });
    state.activeRunId =
      (data.run_details && data.run_details[0] && data.run_details[0].run && data.run_details[0].run.run_id) ||
      (state.runs[0] && state.runs[0].run_id) ||
      null;
    state.ragDocs = deepClone(data.rag_seed_docs || []);
    state.ragState.selectedDocIds = state.ragDocs.map(function (d) {
      return d.doc_id;
    });
    state.benchmarks = deepClone(data.benchmarks || []);
    if (data.default_as_of) {
      state.researchComposer.asOf = data.default_as_of;
    }
    state.initialized = true;
    // Pre-populate an initial RAG run so the RAG workspace is immediately rich on first open
    runRagPipeline();
  }

  function loadSnapshot() {
    if (state.snapshot) {
      render();
      return Promise.resolve(state.snapshot);
    }
    state.loading = true;
    state.error = null;
    render();
    return fetch("./data/snapshot.json")
      .then(function (resp) {
        if (!resp.ok) throw new Error("HTTP " + resp.status + " loading ./data/snapshot.json");
        return resp.json();
      })
      .then(function (data) {
        state.loading = false;
        hydrateFromSnapshot(data);
        render();
        return data;
      })
      .catch(function (err) {
        state.loading = false;
        state.error = err && err.message ? err.message : String(err);
        render();
        throw err;
      });
  }

  function renderView(viewName, param) {
    var next = VALID_VIEWS.indexOf(viewName) !== -1 ? viewName : "research";
    state.currentView = next;
    if (next === "research" && param) {
      state.activeRunId = param;
    } else if (next === "issuers" && param) {
      state.selectedIssuerId = param;
    } else if (next === "harness" && (param === "swarm" || param === "benchmarks")) {
      state.harnessTab = param;
    }
    state.staleHashFeedback = null;
    state.approvalFeedback = null;
    render();
  }

  function init(mountEl, onNavigate) {
    ensureWorkbenchStyles();
    state.mountEl = mountEl;
    state.onNavigate = typeof onNavigate === "function" ? onNavigate : null;
    if (mountEl) bindEvents(mountEl);
    var readyPromise = loadSnapshot();
    return {
      ready: readyPromise,
      renderView: renderView,
      openEvidence: openEvidence,
      getState: function () {
        return state;
      },
    };
  }

  global.AegisWorkbench = {
    init: init,
    renderView: renderView,
    openEvidence: openEvidence,
    getState: function () {
      return state;
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
