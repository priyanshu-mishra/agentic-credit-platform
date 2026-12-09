"use client";

export type BlueprintChapter = 0 | 1 | 2 | 3 | 4;

const BLUEPRINT_STYLE = `
  @media (prefers-reduced-motion: no-preference) {
    .bp-flow {
      stroke-dasharray: 5 5;
      animation: bp-dash 1.8s linear infinite;
    }
    .bp-flow-slow {
      stroke-dasharray: 6 6;
      animation: bp-dash 3.2s linear infinite;
    }
    .bp-flow-rev {
      stroke-dasharray: 5 5;
      animation: bp-dash-rev 2.2s linear infinite;
    }
    .bp-beacon {
      animation: bp-pulse 2.6s ease-in-out infinite;
    }
  }
  @keyframes bp-dash {
    to { stroke-dashoffset: -20; }
  }
  @keyframes bp-dash-rev {
    to { stroke-dashoffset: 20; }
  }
  @keyframes bp-pulse {
    0%, 100% { opacity: 0.95; }
    50% { opacity: 0.35; }
  }
`;

const MONO = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";

function BlueprintBackdrop({ idPrefix, figLabel, statusText, statusColor }: {
  idPrefix: string;
  figLabel: string;
  statusText: string;
  statusColor: string;
}) {
  return (
    <>
      <defs>
        <pattern id={`${idPrefix}-grid`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="#EDEAE3"
            strokeOpacity="0.045"
            strokeWidth="0.75"
          />
        </pattern>
        <marker
          id={`${idPrefix}-arrow-mint`}
          viewBox="0 0 8 8"
          refX="6.5"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#45E0BC" />
        </marker>
        <marker
          id={`${idPrefix}-arrow-blue`}
          viewBox="0 0 8 8"
          refX="6.5"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#6C9CFF" />
        </marker>
        <marker
          id={`${idPrefix}-arrow-amber`}
          viewBox="0 0 8 8"
          refX="6.5"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#FFB020" />
        </marker>
        <marker
          id={`${idPrefix}-arrow-red`}
          viewBox="0 0 8 8"
          refX="6.5"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#FF5A45" />
        </marker>
        <marker
          id={`${idPrefix}-arrow-bone`}
          viewBox="0 0 8 8"
          refX="6.5"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#EDEAE3" />
        </marker>
      </defs>

      {/* Deep Ink frame & subtle engineering grid */}
      <rect width="560" height="340" fill="#07090D" />
      <rect width="560" height="340" fill={`url(#${idPrefix}-grid)`} />

      {/* Top technical header bar */}
      <line x1="0" y1="32" x2="560" y2="32" stroke="#EDEAE3" strokeOpacity="0.12" strokeWidth="1" />
      <text
        x="16"
        y="20"
        fill="#A8A69F"
        fontSize="9"
        fontFamily={MONO}
        letterSpacing="0.12em"
      >
        {figLabel}
      </text>
      <circle cx="448" cy="17" r="3" fill={statusColor} className="bp-beacon" />
      <text
        x="457"
        y="20"
        fill={statusColor}
        fontSize="8.5"
        fontFamily={MONO}
        letterSpacing="0.1em"
      >
        {statusText}
      </text>

      {/* Corner registration marks */}
      <g stroke="#EDEAE3" strokeOpacity="0.28" strokeWidth="1" fill="none">
        <path d="M 8 42 L 8 38 L 12 38" />
        <path d="M 552 42 L 552 38 L 548 38" />
        <path d="M 8 302 L 8 306 L 12 306" />
        <path d="M 552 302 L 552 306 L 548 306" />
      </g>

      {/* Bottom telemetry rule */}
      <line x1="0" y1="312" x2="560" y2="312" stroke="#EDEAE3" strokeOpacity="0.12" strokeWidth="1" />
    </>
  );
}

/** Chapter 0: Deterministic Filing Kernel Blueprint */
function FilingKernelBlueprint() {
  return (
    <svg
      viewBox="0 0 560 340"
      role="img"
      aria-label="Deterministic Filing Kernel architecture diagram showing US-GAAP, XBRL, and IFRS filings passing through an as-of cutoff gate into a Python Decimal kernel"
      className="block h-auto w-full select-none"
    >
      <style>{BLUEPRINT_STYLE}</style>
      <BlueprintBackdrop
        idPrefix="bp0"
        figLabel="FIG 01 // TEMPORAL LINEAGE & DECIMAL KERNEL"
        statusText="AS-OF ENFORCED"
        statusColor="#45E0BC"
      />

      {/* Left: 3 stacked filing documents */}
      <g>
        {/* 10-K US-GAAP */}
        <rect x="20" y="58" width="166" height="58" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.28" strokeWidth="1" />
        <rect x="20" y="58" width="3" height="58" fill="#45E0BC" />
        <text x="32" y="75" fill="#EDEAE3" fontSize="10" fontFamily={MONO} fontWeight="600">
          10-K · US-GAAP
        </text>
        <text x="32" y="90" fill="#8C8A84" fontSize="8.5" fontFamily={MONO}>
          0001090727-26-000014
        </text>
        <text x="32" y="105" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
          FILED 2026-02-19Z · PASS
        </text>

        {/* 10-Q XBRL */}
        <rect x="20" y="132" width="166" height="58" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.28" strokeWidth="1" />
        <rect x="20" y="132" width="3" height="58" fill="#45E0BC" />
        <text x="32" y="149" fill="#EDEAE3" fontSize="10" fontFamily={MONO} fontWeight="600">
          10-Q · XBRL
        </text>
        <text x="32" y="164" fill="#8C8A84" fontSize="8.5" fontFamily={MONO}>
          0001090727-26-000041
        </text>
        <text x="32" y="179" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
          FILED 2026-10-28Z · PASS
        </text>

        {/* 20-F IFRS-FULL (post-cutoff blocked) */}
        <rect x="20" y="210" width="166" height="62" rx="2" fill="#140D0E" stroke="#FF5A45" strokeOpacity="0.5" strokeWidth="1" />
        <rect x="20" y="210" width="3" height="62" fill="#FF5A45" />
        <text x="32" y="227" fill="#EDEAE3" fontSize="10" fontFamily={MONO} fontWeight="600">
          20-F · IFRS-FULL
        </text>
        <text x="32" y="242" fill="#A8A69F" fontSize="8.5" fontFamily={MONO}>
          0000839923-26-000089
        </text>
        <text x="32" y="259" fill="#FF5A45" fontSize="8" fontFamily={MONO}>
          2026-12-14Z · POST-CUTOFF
        </text>
      </g>

      {/* Center: AS-OF CUTOFF GATE vertical hairline barrier */}
      <g>
        <rect x="205" y="42" width="106" height="20" rx="2" fill="#0A0C10" stroke="#EDEAE3" strokeOpacity="0.24" strokeWidth="1" />
        <text x="258" y="55" textAnchor="middle" fill="#EDEAE3" fontSize="8.5" fontFamily={MONO}>
          ≤ 2026-11-30Z
        </text>
        <line
          x1="258"
          y1="62"
          x2="258"
          y2="294"
          stroke="#EDEAE3"
          strokeOpacity="0.42"
          strokeWidth="1.25"
          strokeDasharray="4 4"
        />
        <text x="258" y="304" textAnchor="middle" fill="#8C8A84" fontSize="7.5" fontFamily={MONO} letterSpacing="0.1em">
          AS-OF CUTOFF GATE
        </text>
      </g>

      {/* Signal connectors through gate */}
      <g fill="none" strokeWidth="1.4">
        {/* Top pass-through */}
        <path
          d="M 186 87 L 258 87 C 284 87, 290 124, 326 124"
          stroke="#45E0BC"
          strokeOpacity="0.85"
          className="bp-flow"
          markerEnd="url(#bp0-arrow-mint)"
        />
        {/* Middle pass-through */}
        <path
          d="M 186 161 L 258 161 C 284 161, 290 144, 326 144"
          stroke="#45E0BC"
          strokeOpacity="0.85"
          className="bp-flow"
          markerEnd="url(#bp0-arrow-mint)"
        />
        {/* Bottom blocked post-cutoff */}
        <line x1="186" y1="241" x2="246" y2="241" stroke="#FF5A45" strokeOpacity="0.8" />
      </g>

      {/* Gate check / block nodes */}
      <g>
        {/* Mint check 1 */}
        <circle cx="258" cy="87" r="9" fill="#07090D" stroke="#45E0BC" strokeWidth="1.4" />
        <path d="M 254 87 L 257 90 L 262.5 84" fill="none" stroke="#45E0BC" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Mint check 2 */}
        <circle cx="258" cy="161" r="9" fill="#07090D" stroke="#45E0BC" strokeWidth="1.4" />
        <path d="M 254 161 L 257 164 L 262.5 158" fill="none" stroke="#45E0BC" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Vermilion block X */}
        <circle cx="258" cy="241" r="9" fill="#160B0C" stroke="#FF5A45" strokeWidth="1.4" />
        <path d="M 254.5 237.5 L 261.5 244.5 M 261.5 237.5 L 254.5 244.5" stroke="#FF5A45" strokeWidth="1.5" strokeLinecap="round" />

        {/* Excluded pill */}
        <rect x="275" y="230" width="136" height="22" rx="2" fill="#160B0C" stroke="#FF5A45" strokeOpacity="0.45" strokeWidth="1" />
        <text x="343" y="244" textAnchor="middle" fill="#FF5A45" fontSize="8" fontFamily={MONO}>
          excluded · fail closed
        </text>
      </g>

      {/* Right: Python Decimal Kernel Box */}
      <g>
        <rect x="330" y="64" width="210" height="150" rx="2" fill="#0C1017" stroke="#EDEAE3" strokeOpacity="0.34" strokeWidth="1.2" />
        <rect x="334" y="68" width="202" height="142" rx="1" fill="none" stroke="#EDEAE3" strokeOpacity="0.1" strokeWidth="0.75" />

        <text x="344" y="86" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          PYTHON DECIMAL KERNEL
        </text>
        <text x="344" y="100" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
          EXACT FIXED-POINT · ZERO LLM MATH
        </text>

        {/* Formula box */}
        <rect x="344" y="110" width="182" height="26" rx="2" fill="#07090D" stroke="#EDEAE3" strokeOpacity="0.14" />
        <text x="353" y="126" fill="#A8A69F" fontSize="8.5" fontFamily={MONO}>
          gross_debt / ebitda_ttm
        </text>

        {/* Emitted calc readout */}
        <rect x="344" y="144" width="182" height="44" rx="2" fill="#091513" stroke="#45E0BC" strokeOpacity="0.5" />
        <rect x="344" y="144" width="3" height="44" fill="#45E0BC" />
        <text x="355" y="160" fill="#45E0BC" fontSize="9" fontFamily={MONO} fontWeight="600">
          EXAMPLE · calc_2b0fc77b
        </text>
        <text x="355" y="177" fill="#EDEAE3" fontSize="11" fontFamily={MONO} fontWeight="600">
          1.85x Gross Leverage
        </text>

        {/* Evidence lineage pointer */}
        <text x="344" y="203" fill="#6C9CFF" fontSize="8.5" fontFamily={MONO}>
          ↳ evd_94a1c0 · illustrative example
        </text>
      </g>

      {/* Bottom telemetry footer */}
      <text x="16" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        ILLUSTRATIVE EXAMPLE
      </text>
      <text x="184" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        KERNEL ARITHMETIC: DECIMAL(28)
      </text>
      <text x="412" y="329" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
        CUTOFF: FAIL CLOSED
      </text>
    </svg>
  );
}

/** Chapter 1: Parallel Multi-Agent Fan-Out Blueprint */
function ParallelFanoutBlueprint() {
  const tracks = [
    { ticker: "UPS · SEC", sub: "US-GAAP", y: 66 },
    { ticker: "VOD · IFRS", sub: "ESEF / 20-F", y: 146 },
    { ticker: "CMCSA · SEC", sub: "US-GAAP", y: 226 },
  ] as const;

  return (
    <svg
      viewBox="0 0 560 340"
      role="img"
      aria-label="Parallel Multi-Agent Fan-Out architecture diagram showing a Planner node fanning out to UPS, VOD, and CMCSA analyst tracks with isolated typed tools and policy gates converging into a Synthesis Agent"
      className="block h-auto w-full select-none"
    >
      <style>{BLUEPRINT_STYLE}</style>
      <BlueprintBackdrop
        idPrefix="bp1"
        figLabel="FIG 02 // PARALLEL MULTI-AGENT FAN-OUT"
        statusText="POLICY GATED"
        statusColor="#45E0BC"
      />

      {/* Left: Planner Node */}
      <g>
        <rect x="18" y="132" width="90" height="84" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.34" strokeWidth="1.2" />
        <rect x="18" y="132" width="90" height="3" fill="#EDEAE3" />
        <text x="63" y="158" textAnchor="middle" fill="#EDEAE3" fontSize="10" fontFamily={MONO} fontWeight="600">
          PLANNER
        </text>
        <text x="63" y="175" textAnchor="middle" fill="#A8A69F" fontSize="8" fontFamily={MONO}>
          LangGraph DAG
        </text>
        <text x="63" y="191" textAnchor="middle" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
          3 parallel
        </text>
        <text x="63" y="203" textAnchor="middle" fill="#8C8A84" fontSize="7.5" fontFamily={MONO}>
          fan-out
        </text>
      </g>

      {/* Fan-out & convergence curves */}
      <g fill="none" strokeWidth="1.3">
        {tracks.map((tr) => {
          const midY = tr.y + 28;
          return (
            <g key={tr.ticker}>
              <path
                d={`M 108 174 C 130 174, 130 ${midY}, 152 ${midY}`}
                stroke="#45E0BC"
                strokeOpacity="0.8"
                className="bp-flow"
                markerEnd="url(#bp1-arrow-mint)"
              />
              <path
                d={`M 412 ${midY} C 430 ${midY}, 430 174, 448 174`}
                stroke="#6C9CFF"
                strokeOpacity="0.8"
                className="bp-flow"
                markerEnd="url(#bp1-arrow-blue)"
              />
            </g>
          );
        })}
      </g>

      {/* 3 Parallel Horizontal Analyst Tracks */}
      {tracks.map((tr) => (
        <g key={tr.ticker}>
          <rect
            x="156"
            y={tr.y}
            width="256"
            height="56"
            rx="2"
            fill="#0C1017"
            stroke="#EDEAE3"
            strokeOpacity="0.24"
            strokeWidth="1"
          />
          <rect x="156" y={tr.y} width="3" height="56" fill="#45E0BC" />

          {/* Issuer label */}
          <text x="168" y={tr.y + 18} fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
            {tr.ticker}
          </text>
          <text x="250" y={tr.y + 18} fill="#8C8A84" fontSize="8" fontFamily={MONO}>
            {tr.sub}
          </text>

          {/* Typed tool badges */}
          <rect x="168" y={tr.y + 27} width="102" height="19" rx="2" fill="#07090D" stroke="#6C9CFF" strokeOpacity="0.4" />
          <text x="219" y={tr.y + 39.5} textAnchor="middle" fill="#6C9CFF" fontSize="7.5" fontFamily={MONO}>
            get_issuer_profile
          </text>

          <rect x="275" y={tr.y + 27} width="96" height="19" rx="2" fill="#07090D" stroke="#45E0BC" strokeOpacity="0.4" />
          <text x="323" y={tr.y + 39.5} textAnchor="middle" fill="#45E0BC" fontSize="7.5" fontFamily={MONO}>
            get_credit_metrics
          </text>

          {/* Policy Gate Shield */}
          <g transform={`translate(390, ${tr.y + 28})`}>
            <path
              d="M 0 -13 L 11 -9 L 11 2 C 11 8, 5 12, 0 14 C -5 12, -11 8, -11 2 L -11 -9 Z"
              fill="#091513"
              stroke="#45E0BC"
              strokeWidth="1.1"
            />
            <path
              d="M -3.5 0.5 L -1 3 L 4 -2.5"
              fill="none"
              stroke="#45E0BC"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      ))}

      {/* Right: Synthesis Agent */}
      <g>
        <rect x="452" y="122" width="90" height="104" rx="2" fill="#0E1117" stroke="#6C9CFF" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x="452" y="122" width="90" height="3" fill="#6C9CFF" />
        <text x="497" y="150" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          SYNTHESIS
        </text>
        <text x="497" y="164" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          AGENT
        </text>
        <line x1="464" y1="175" x2="530" y2="175" stroke="#EDEAE3" strokeOpacity="0.16" />
        <text x="497" y="191" textAnchor="middle" fill="#A8A69F" fontSize="8" fontFamily={MONO}>
          Peer matrix
        </text>
        <text x="497" y="205" textAnchor="middle" fill="#6C9CFF" fontSize="8" fontFamily={MONO}>
          Draft claims
        </text>
      </g>

      {/* Bottom telemetry footer */}
      <text x="16" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        ISOLATION: PER-ISSUER STATE
      </text>
      <text x="218" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        TOOL POLICY: ALLOWLISTED
      </text>
      <text x="410" y="329" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
        PROXY SUBS: BLOCKED
      </text>
    </svg>
  );
}

/** Chapter 2: 9-Check Deterministic Verifier & Repair Loop Blueprint */
function VerifierRepairBlueprint() {
  const checks = [
    { label: "calc_exists", col: 0, row: 0 },
    { label: "recompute_match", col: 1, row: 0 },
    { label: "as_of_bound", col: 0, row: 1 },
    { label: "citation_traced", col: 1, row: 1 },
    { label: "comparability", col: 0, row: 2 },
    { label: "+4 advisory", col: 1, row: 2 },
  ] as const;

  return (
    <svg
      viewBox="0 0 560 340"
      role="img"
      aria-label="9-Check Deterministic Verifier and bounded Repair Loop architecture diagram showing Draft Claims verified against 9 checks with an amber feedback cycle through a Repair Agent to Verified"
      className="block h-auto w-full select-none"
    >
      <style>{BLUEPRINT_STYLE}</style>
      <BlueprintBackdrop
        idPrefix="bp2"
        figLabel="FIG 03 // 9-CHECK VERIFIER & REPAIR LOOP"
        statusText="0 HARD FAILURES"
        statusColor="#FFB020"
      />

      {/* Top Row: Draft Claims -> 9-Check Verifier -> Verified */}
      {/* Draft Claims */}
      <g>
        <rect x="20" y="88" width="102" height="74" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.3" strokeWidth="1.1" />
        <text x="71" y="112" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          DRAFT
        </text>
        <text x="71" y="126" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          CLAIMS
        </text>
        <text x="71" y="146" textAnchor="middle" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
          14 numeric
        </text>
      </g>

      {/* Arrow Draft -> Verifier */}
      <line
        x1="122"
        y1="125"
        x2="152"
        y2="125"
        stroke="#EDEAE3"
        strokeOpacity="0.8"
        strokeWidth="1.4"
        markerEnd="url(#bp2-arrow-bone)"
      />

      {/* Center: 9-Check Verifier */}
      <g>
        <rect x="156" y="56" width="248" height="138" rx="2" fill="#0C1017" stroke="#EDEAE3" strokeOpacity="0.36" strokeWidth="1.2" />
        <rect x="156" y="56" width="248" height="3" fill="#45E0BC" />
        <text x="168" y="77" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          9-CHECK DETERMINISTIC VERIFIER
        </text>
        <line x1="168" y1="85" x2="392" y2="85" stroke="#EDEAE3" strokeOpacity="0.14" />

        {/* Mini checklist grid */}
        {checks.map((chk) => {
          const cx = 168 + chk.col * 116;
          const cy = 104 + chk.row * 30;
          const isAdvisory = chk.label.startsWith("+");
          return (
            <g key={chk.label}>
              <rect
                x={cx}
                y={cy - 11}
                width="108"
                height="22"
                rx="2"
                fill="#07090D"
                stroke={isAdvisory ? "#EDEAE3" : "#45E0BC"}
                strokeOpacity={isAdvisory ? "0.18" : "0.38"}
              />
              {!isAdvisory ? (
                <path
                  d={`M ${cx + 7} ${cy} L ${cx + 9.5} ${cy + 2.5} L ${cx + 14} ${cy - 3}`}
                  fill="none"
                  stroke="#45E0BC"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <circle cx={cx + 10} cy={cy} r="2.2" fill="#A8A69F" />
              )}
              <text
                x={cx + 20}
                y={cy + 3}
                fill={isAdvisory ? "#A8A69F" : "#EDEAE3"}
                fontSize="8"
                fontFamily={MONO}
              >
                {chk.label}
              </text>
            </g>
          );
        })}
      </g>

      {/* Arrow Verifier -> Verified */}
      <line
        x1="404"
        y1="125"
        x2="434"
        y2="125"
        stroke="#45E0BC"
        strokeWidth="1.5"
        className="bp-flow"
        markerEnd="url(#bp2-arrow-mint)"
      />

      {/* Right: Verified */}
      <g>
        <rect x="438" y="88" width="102" height="74" rx="2" fill="#091513" stroke="#45E0BC" strokeOpacity="0.65" strokeWidth="1.2" />
        <text x="489" y="114" textAnchor="middle" fill="#45E0BC" fontSize="10" fontFamily={MONO} fontWeight="600">
          VERIFIED
        </text>
        <text x="489" y="132" textAnchor="middle" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          rev_697c66
        </text>
        <text x="489" y="147" textAnchor="middle" fill="#45E0BC" fontSize="7.5" fontFamily={MONO}>
          Cycle 1 pass
        </text>
      </g>

      {/* Bottom Feedback Loop (Amber dashed arc): Cycle 0 fail -> Repair Agent -> Cycle 1 pass */}
      <g fill="none" strokeWidth="1.5">
        {/* Out of verifier into Repair Agent */}
        <path
          d="M 328 194 C 328 228, 366 254, 344 258"
          stroke="#FFB020"
          className="bp-flow-slow"
          markerEnd="url(#bp2-arrow-amber)"
        />
        {/* Out of Repair Agent back into Draft/Verifier */}
        <path
          d="M 214 258 C 148 258, 71 236, 71 166"
          stroke="#FFB020"
          className="bp-flow-slow"
          markerEnd="url(#bp2-arrow-amber)"
        />
      </g>

      {/* Repair Agent Box */}
      <g>
        <rect x="216" y="232" width="128" height="52" rx="2" fill="#171208" stroke="#FFB020" strokeOpacity="0.65" strokeWidth="1.2" />
        <text x="280" y="253" textAnchor="middle" fill="#FFB020" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          REPAIR AGENT
        </text>
        <text x="280" y="270" textAnchor="middle" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          Re-ground failing claim
        </text>
      </g>

      {/* Loop annotations */}
      <text x="356" y="224" fill="#FFB020" fontSize="8" fontFamily={MONO}>
        Cycle 0 fail (hard)
      </text>
      <text x="56" y="296" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
        Cycle 1 pass (0 hard failures)
      </text>

      {/* Bottom telemetry footer */}
      <text x="16" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        ILLUSTRATIVE EXAMPLE
      </text>
      <text x="184" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        TOLERANCE: 0.0001 · MAX 2 CYCLES
      </text>
      <text x="412" y="329" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
        SEAL: SHA-256 REV_
      </text>
    </svg>
  );
}

/** Chapter 3: Custom Document RAG & Swarm Harness Blueprint */
function RagSwarmBlueprint() {
  const ragStages = [
    { x: 16, w: 92, title: "Memos /", title2: "Covenants", sub: "PDF · TXT" },
    { x: 124, w: 86, title: "Chunker", title2: "(chk_*)", sub: "sliding win" },
    { x: 226, w: 94, title: "BM25", title2: "Retriever", sub: "top-k rank" },
    { x: 336, w: 92, title: "Risk", title2: "Extractor", sub: "clauses" },
    { x: 444, w: 100, title: "Grounded", title2: "Synthesizer", sub: "cited span" },
  ] as const;

  const swarmRuns = [
    { label: "Run A · UPS / FDX", y: 204, color: "#45E0BC", barW: 122 },
    { label: "Run B · VOD / BT", y: 235, color: "#45E0BC", barW: 106 },
    { label: "Run C · CMCSA / CHTR", y: 266, color: "#6C9CFF", barW: 84 },
  ] as const;

  return (
    <svg
      viewBox="0 0 560 340"
      role="img"
      aria-label="Custom Document RAG and Swarm Harness architecture diagram showing a 5-stage BM25 RAG pipeline on top and concurrent Swarm Harness runs under shared budget guardrails below"
      className="block h-auto w-full select-none"
    >
      <style>{BLUEPRINT_STYLE}</style>
      <BlueprintBackdrop
        idPrefix="bp3"
        figLabel="FIG 04 // DOCUMENT RAG & SWARM HARNESS"
        statusText="GUARDRAILS ON"
        statusColor="#6C9CFF"
      />

      {/* TOP HALF: Custom Document RAG */}
      <text x="16" y="54" fill="#6C9CFF" fontSize="8.5" fontFamily={MONO} letterSpacing="0.1em">
        CUSTOM DOCUMENT RAG PIPELINE
      </text>

      {ragStages.map((st, idx) => (
        <g key={st.title}>
          <rect
            x={st.x}
            y="66"
            width={st.w}
            height="76"
            rx="2"
            fill="#0C1017"
            stroke={idx === 4 ? "#45E0BC" : "#6C9CFF"}
            strokeOpacity={idx === 4 ? "0.55" : "0.35"}
            strokeWidth="1"
          />
          <text x={st.x + st.w / 2} y="90" textAnchor="middle" fill="#EDEAE3" fontSize="9" fontFamily={MONO} fontWeight="600">
            {st.title}
          </text>
          <text x={st.x + st.w / 2} y="104" textAnchor="middle" fill="#EDEAE3" fontSize="9" fontFamily={MONO} fontWeight="600">
            {st.title2}
          </text>
          <text x={st.x + st.w / 2} y="128" textAnchor="middle" fill="#8C8A84" fontSize="7.5" fontFamily={MONO}>
            {st.sub}
          </text>

          {idx < ragStages.length - 1 ? (
            <line
              x1={st.x + st.w}
              y1="104"
              x2={ragStages[idx + 1].x - 3}
              y2="104"
              stroke="#6C9CFF"
              strokeWidth="1.3"
              className="bp-flow"
              markerEnd="url(#bp3-arrow-blue)"
            />
          ) : null}
        </g>
      ))}

      {/* Horizontal divider */}
      <line x1="16" y1="164" x2="544" y2="164" stroke="#EDEAE3" strokeOpacity="0.14" strokeDasharray="3 4" />

      {/* BOTTOM HALF: Swarm Harness + Budget Guardrails */}
      <text x="16" y="184" fill="#A8A69F" fontSize="8.5" fontFamily={MONO} letterSpacing="0.1em">
        CONCURRENT SWARM HARNESS
      </text>

      {/* Left: Swarm Harness Dispatcher */}
      <g>
        <rect x="16" y="206" width="112" height="78" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.32" strokeWidth="1.1" />
        <text x="72" y="232" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          SWARM
        </text>
        <text x="72" y="246" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          HARNESS
        </text>
        <text x="72" y="268" textAnchor="middle" fill="#6C9CFF" fontSize="8" fontFamily={MONO}>
          3 concurrent
        </text>
      </g>

      {/* Fan-out lines to Run A, B, C */}
      {swarmRuns.map((run) => {
        const midY = run.y + 12;
        return (
          <g key={run.label}>
            <path
              d={`M 128 245 C 148 245, 148 ${midY}, 168 ${midY}`}
              fill="none"
              stroke={run.color}
              strokeOpacity="0.75"
              strokeWidth="1.2"
              className="bp-flow"
              markerEnd={run.color === "#45E0BC" ? "url(#bp3-arrow-mint)" : "url(#bp3-arrow-blue)"}
            />
            <rect x="172" y={run.y} width="186" height="24" rx="2" fill="#0C1017" stroke="#EDEAE3" strokeOpacity="0.2" />
            <rect x="172" y={run.y} width="3" height="24" fill={run.color} />
            <text x="182" y={run.y + 15} fill="#EDEAE3" fontSize="8.2" fontFamily={MONO}>
              {run.label}
            </text>
            {/* Subtle mini progress bar */}
            <rect x="312" y={run.y + 9} width="38" height="5" rx="1" fill="#141A24" />
            <rect x="312" y={run.y + 9} width={Math.round((run.barW / 140) * 38)} height="5" rx="1" fill={run.color} />

            {/* Connector into Budget Guardrails */}
            <line x1="358" y1={midY} x2="386" y2={midY} stroke="#FFB020" strokeOpacity="0.55" strokeWidth="1.1" strokeDasharray="3 3" />
          </g>
        );
      })}

      {/* Right: Budget Guardrails */}
      <g>
        <rect x="388" y="198" width="156" height="94" rx="2" fill="#14110A" stroke="#FFB020" strokeOpacity="0.55" strokeWidth="1.1" />
        <rect x="388" y="198" width="156" height="3" fill="#FFB020" />
        <text x="400" y="218" fill="#FFB020" fontSize="9" fontFamily={MONO} fontWeight="600">
          BUDGET GUARDRAILS
        </text>
        <line x1="400" y1="226" x2="532" y2="226" stroke="#FFB020" strokeOpacity="0.22" />
        <text x="400" y="244" fill="#EDEAE3" fontSize="8.5" fontFamily={MONO}>
          • 24 tool calls / run
        </text>
        <text x="400" y="261" fill="#EDEAE3" fontSize="8.5" fontFamily={MONO}>
          • 150k token ceiling
        </text>
        <text x="400" y="278" fill="#A8A69F" fontSize="8" fontFamily={MONO}>
          • Hard-stop on breach
        </text>
      </g>

      {/* Bottom telemetry footer */}
      <text x="16" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        INDEX: IN-MEMORY BM25
      </text>
      <text x="206" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        DEV TRACE: CMD+SHIFT+D
      </text>
      <text x="406" y="329" fill="#6C9CFF" fontSize="8" fontFamily={MONO}>
        ZERO CLOUD LEAKAGE
      </text>
    </svg>
  );
}

/** Chapter 4: Fail-Closed Human Approval Gate Blueprint */
function ApprovalGateBlueprint() {
  return (
    <svg
      viewBox="0 0 560 340"
      role="img"
      aria-label="Fail-Closed Human Approval Gate architecture diagram showing a verified revision hash checked at a lock gate: exact hash match publishes, stale hash blocks with 409 Conflict"
      className="block h-auto w-full select-none"
    >
      <style>{BLUEPRINT_STYLE}</style>
      <BlueprintBackdrop
        idPrefix="bp4"
        figLabel="FIG 05 // FAIL-CLOSED HUMAN APPROVAL GATE"
        statusText="SHA-256 LOCKED"
        statusColor="#45E0BC"
      />

      {/* Left: Verified Revision Card */}
      <g>
        <rect x="20" y="114" width="154" height="114" rx="2" fill="#0E1117" stroke="#EDEAE3" strokeOpacity="0.34" strokeWidth="1.1" />
        <rect x="20" y="114" width="3" height="114" fill="#FFB020" />
        <text x="32" y="136" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          VERIFIED REVISION
        </text>
        <rect x="32" y="148" width="130" height="24" rx="2" fill="#07090D" stroke="#EDEAE3" strokeOpacity="0.18" />
        <text x="40" y="163" fill="#45E0BC" fontSize="8.5" fontFamily={MONO}>
          rev_697c668b...
        </text>
        <text x="32" y="191" fill="#A8A69F" fontSize="8" fontFamily={MONO}>
          9/9 checks passed
        </text>
        <text x="32" y="210" fill="#FFB020" fontSize="8" fontFamily={MONO}>
          WAITING_APPROVAL
        </text>
      </g>

      {/* Arrow Revision -> Lock Gate */}
      <line
        x1="174"
        y1="171"
        x2="204"
        y2="171"
        stroke="#EDEAE3"
        strokeWidth="1.5"
        markerEnd="url(#bp4-arrow-bone)"
      />

      {/* Center: Warm Bone Lock / Gate Frame */}
      <g>
        <rect x="208" y="82" width="134" height="178" rx="2" fill="#0C1017" stroke="#EDEAE3" strokeOpacity="0.65" strokeWidth="1.4" />
        <rect x="213" y="87" width="124" height="168" rx="1" fill="none" stroke="#EDEAE3" strokeOpacity="0.16" strokeWidth="0.75" />

        {/* Geometric Padlock Icon */}
        <g transform="translate(275, 122)">
          <path
            d="M -11 -4 L -11 -11 C -11 -18, 11 -18, 11 -11 L 11 -4"
            fill="none"
            stroke="#EDEAE3"
            strokeWidth="2"
          />
          <rect x="-15" y="-4" width="30" height="22" rx="2" fill="#141A24" stroke="#EDEAE3" strokeWidth="1.5" />
          <circle cx="0" cy="5" r="2.6" fill="#45E0BC" />
          <line x1="0" y1="7.5" x2="0" y2="12" stroke="#45E0BC" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        <text x="275" y="166" textAnchor="middle" fill="#EDEAE3" fontSize="9.5" fontFamily={MONO} fontWeight="600">
          APPROVAL GATE
        </text>
        <text x="275" y="183" textAnchor="middle" fill="#A8A69F" fontSize="8" fontFamily={MONO}>
          Human sign-off
        </text>

        <rect x="224" y="198" width="102" height="24" rx="2" fill="#07090D" stroke="#EDEAE3" strokeOpacity="0.2" />
        <text x="275" y="213" textAnchor="middle" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          hash === rev_
        </text>
        <text x="275" y="241" textAnchor="middle" fill="#8C8A84" fontSize="7.5" fontFamily={MONO}>
          OPTIMISTIC LOCK
        </text>
      </g>

      {/* Branching Exits */}
      <g fill="none" strokeWidth="1.5">
        {/* Top Exit: Mint Exact Hash Match */}
        <path
          d="M 342 146 C 362 146, 362 114, 384 114"
          stroke="#45E0BC"
          className="bp-flow"
          markerEnd="url(#bp4-arrow-mint)"
        />
        {/* Bottom Exit: Vermilion Stale Hash */}
        <path
          d="M 342 196 C 362 196, 362 228, 384 228"
          stroke="#FF5A45"
          className="bp-flow-rev"
          markerEnd="url(#bp4-arrow-red)"
        />
      </g>

      {/* Top Exit Card: PUBLISHED */}
      <g>
        <rect x="388" y="76" width="152" height="76" rx="2" fill="#091513" stroke="#45E0BC" strokeOpacity="0.6" strokeWidth="1.2" />
        <rect x="388" y="76" width="3" height="76" fill="#45E0BC" />
        <text x="400" y="96" fill="#A8A69F" fontSize="7.8" fontFamily={MONO}>
          Exact hash match →
        </text>
        <text x="400" y="117" fill="#45E0BC" fontSize="11.5" fontFamily={MONO} fontWeight="600">
          PUBLISHED
        </text>
        <text x="400" y="137" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          200 OK · Audit sealed
        </text>
      </g>

      {/* Bottom Exit Card: 409 CONFLICT */}
      <g>
        <rect x="388" y="190" width="152" height="76" rx="2" fill="#160B0C" stroke="#FF5A45" strokeOpacity="0.6" strokeWidth="1.2" />
        <rect x="388" y="190" width="3" height="76" fill="#FF5A45" />
        <text x="400" y="210" fill="#A8A69F" fontSize="7.8" fontFamily={MONO}>
          Stale hash →
        </text>
        <text x="400" y="231" fill="#FF5A45" fontSize="11" fontFamily={MONO} fontWeight="600">
          409 CONFLICT
        </text>
        <text x="400" y="251" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          Blocked · Fail closed
        </text>
      </g>

      {/* Bottom telemetry footer */}
      <text x="16" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        ILLUSTRATIVE EXAMPLE
      </text>
      <text x="184" y="329" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
        APPROVER: SIGNED AUDIT
      </text>
      <text x="412" y="329" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
        CONFLICT: FAIL CLOSED
      </text>
    </svg>
  );
}

export function ChapterBlueprint({ chapter }: { chapter: BlueprintChapter }) {
  switch (chapter) {
    case 0:
      return <FilingKernelBlueprint />;
    case 1:
      return <ParallelFanoutBlueprint />;
    case 2:
      return <VerifierRepairBlueprint />;
    case 3:
      return <RagSwarmBlueprint />;
    case 4:
      return <ApprovalGateBlueprint />;
  }
}
