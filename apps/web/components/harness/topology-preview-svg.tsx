"use client";

export type TopologyPreviewTask = {
  id: string;
  label: string;
  issuerIds: string[];
  asOf: string;
};

export type TopologyPreviewBudget = {
  max_model_calls: number;
  max_total_tokens: number;
  deadline_seconds: number;
};

export type TopologyPreviewSvgProps = {
  tasks: TopologyPreviewTask[];
  budget: TopologyPreviewBudget;
};

const MONO = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";

const TOPOLOGY_STYLE = `
  @media (prefers-reduced-motion: no-preference) {
    .tp-flow {
      stroke-dasharray: 4 4;
      animation: tp-dash 1.8s linear infinite;
    }
    .tp-beacon {
      animation: tp-pulse 2.6s ease-in-out infinite;
    }
  }
  @keyframes tp-dash {
    to { stroke-dashoffset: -16; }
  }
  @keyframes tp-pulse {
    0%, 100% { opacity: 0.95; }
    50% { opacity: 0.35; }
  }
`;

function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const k = tokens / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  return String(tokens);
}

function shortLaneTitle(label: string, index: number): string {
  const cleaned = label.replace(/^Run\s+[A-Z]\s+[—-]\s*/i, "").trim();
  const base = cleaned.length > 0 ? cleaned : `Task ${String.fromCharCode(65 + index)}`;
  return base.length > 18 ? `${base.slice(0, 15)}...` : base;
}

export function TopologyPreviewSvg({ tasks, budget }: TopologyPreviewSvgProps) {
  const lanes = tasks.slice(0, 4);
  const count = Math.max(1, lanes.length);

  // Vertical layout inside y=[36..186] (150px height)
  const topBound = 36;
  const bottomBound = 186;
  const bandHeight = bottomBound - topBound;
  const laneHeight = count === 4 ? 30 : count === 3 ? 38 : 44;
  const totalLanesHeight = count * laneHeight;
  const gap = count > 1 ? Math.min(12, Math.floor((bandHeight - totalLanesHeight) / (count - 1))) : 0;
  const groupHeight = totalLanesHeight + gap * (count - 1);
  const startY = topBound + Math.floor((bandHeight - groupHeight) / 2);

  const dispatcherCenterY = 111;
  const verifierCenterY = 111;

  return (
    <div
      className="w-full overflow-hidden rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#07090D]"
      data-testid="topology-preview-svg"
    >
      <svg
        viewBox="0 0 560 220"
        role="img"
        aria-label={`Swarm dispatch topology schematic with ${lanes.length} parallel ${lanes.length === 1 ? "run" : "runs"}, max ${budget.max_model_calls} model calls, ${formatTokenCount(budget.max_total_tokens)} tokens, and ${budget.deadline_seconds}s deadline`}
        className="block h-auto w-full select-none"
      >
        <style>{TOPOLOGY_STYLE}</style>
        <defs>
          <pattern id="tp-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="#EDEAE3"
              strokeOpacity="0.045"
              strokeWidth="0.75"
            />
          </pattern>
          <marker
            id="tp-arrow-mint"
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#45E0BC" />
          </marker>
          <marker
            id="tp-arrow-blue"
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 6.5 4 L 1 6.5 Z" fill="#6C9CFF" />
          </marker>
        </defs>

        {/* Backdrop */}
        <rect width="560" height="220" fill="#07090D" />
        <rect width="560" height="220" fill="url(#tp-grid)" />

        {/* Top technical header bar */}
        <line x1="0" y1="26" x2="560" y2="26" stroke="#EDEAE3" strokeOpacity="0.12" strokeWidth="1" />
        <text x="14" y="16.5" fill="#A8A69F" fontSize="8.5" fontFamily={MONO} letterSpacing="0.12em">
          SWARM TOPOLOGY // LIVE PREVIEW
        </text>
        <circle cx="448" cy="13.5" r="2.75" fill="#45E0BC" className="tp-beacon" />
        <text x="456" y="16.5" fill="#45E0BC" fontSize="8" fontFamily={MONO} letterSpacing="0.1em">
          {lanes.length} PARALLEL {lanes.length === 1 ? "LANE" : "LANES"}
        </text>

        {/* Corner registration marks */}
        <g stroke="#EDEAE3" strokeOpacity="0.26" strokeWidth="1" fill="none">
          <path d="M 6 35 L 6 31 L 10 31" />
          <path d="M 554 35 L 554 31 L 550 31" />
          <path d="M 6 187 L 6 191 L 10 191" />
          <path d="M 554 187 L 554 191 L 550 191" />
        </g>

        {/* Left: Harness Dispatcher */}
        <g>
          <rect
            x="14"
            y="67"
            width="116"
            height="88"
            rx="2"
            fill="#0C1017"
            stroke="#EDEAE3"
            strokeOpacity="0.34"
            strokeWidth="1.15"
          />
          <rect x="14" y="67" width="116" height="2.5" fill="#EDEAE3" />
          <text
            x="72"
            y="88"
            textAnchor="middle"
            fill="#EDEAE3"
            fontSize="8.5"
            fontFamily={MONO}
            fontWeight="600"
          >
            HARNESS
          </text>
          <text
            x="72"
            y="100"
            textAnchor="middle"
            fill="#EDEAE3"
            fontSize="8.5"
            fontFamily={MONO}
            fontWeight="600"
          >
            DISPATCHER
          </text>
          <line x1="24" y1="108" x2="120" y2="108" stroke="#EDEAE3" strokeOpacity="0.13" />
          <text x="72" y="123" textAnchor="middle" fill="#45E0BC" fontSize="8.5" fontFamily={MONO}>
            {lanes.length} parallel {lanes.length === 1 ? "run" : "runs"}
          </text>
          <text x="72" y="139" textAnchor="middle" fill="#8C8A84" fontSize="7.5" fontFamily={MONO}>
            Idempotency-Key × {lanes.length}
          </text>
        </g>

        {/* Dynamic Center Lanes + Connecting Curves */}
        {lanes.map((task, idx) => {
          const y = startY + idx * (laneHeight + gap);
          const cy = y + laneHeight / 2;
          const cohortText =
            task.issuerIds.length > 0 ? task.issuerIds.join(" · ") : "NO ISSUERS";
          const cutoff = task.asOf.trim().slice(0, 10) || "YYYY-MM-DD";
          const compact = count === 4;
          const letter = String.fromCharCode(65 + idx);
          const title = shortLaneTitle(task.label, idx);

          return (
            <g key={task.id}>
              {/* Left branch: Dispatcher -> Lane */}
              <path
                d={`M 130 ${dispatcherCenterY} C 148 ${dispatcherCenterY}, 148 ${cy}, 163 ${cy}`}
                fill="none"
                stroke="#6C9CFF"
                strokeOpacity="0.85"
                strokeWidth="1.25"
                className="tp-flow"
                markerEnd="url(#tp-arrow-blue)"
              />

              {/* Right branch: Lane -> Verifier */}
              <path
                d={`M 396 ${cy} C 414 ${cy}, 414 ${verifierCenterY}, 429 ${verifierCenterY}`}
                fill="none"
                stroke="#45E0BC"
                strokeOpacity="0.85"
                strokeWidth="1.25"
                className="tp-flow"
                markerEnd="url(#tp-arrow-mint)"
              />

              {/* Lane Card */}
              <rect
                x="166"
                y={y}
                width="230"
                height={laneHeight}
                rx="2"
                fill="#0E1117"
                stroke="#EDEAE3"
                strokeOpacity="0.22"
                strokeWidth="1"
              />
              <rect x="166" y={y} width="2.5" height={laneHeight} fill="#6C9CFF" />

              {compact ? (
                <>
                  <text
                    x="175"
                    y={y + 12}
                    fill="#EDEAE3"
                    fontSize="7.5"
                    fontFamily={MONO}
                    fontWeight="600"
                  >
                    {letter} · {title}
                  </text>
                  <text
                    x="388"
                    y={y + 12}
                    textAnchor="end"
                    fill="#8C8A84"
                    fontSize="7"
                    fontFamily={MONO}
                  >
                    {cutoff}
                  </text>
                  <text x="175" y={y + 23.5} fill="#45E0BC" fontSize="7.5" fontFamily={MONO}>
                    {cohortText}
                  </text>
                </>
              ) : (
                <>
                  <text
                    x="175"
                    y={y + 14.5}
                    fill="#EDEAE3"
                    fontSize="8"
                    fontFamily={MONO}
                    fontWeight="600"
                  >
                    RUN {letter} · {title}
                  </text>
                  <text
                    x="388"
                    y={y + 14.5}
                    textAnchor="end"
                    fill="#8C8A84"
                    fontSize="7.5"
                    fontFamily={MONO}
                  >
                    {cutoff}
                  </text>
                  <text
                    x="175"
                    y={y + laneHeight - 9}
                    fill={task.issuerIds.length > 0 ? "#45E0BC" : "#FF5A45"}
                    fontSize="8"
                    fontFamily={MONO}
                  >
                    {cohortText}
                  </text>
                  <text
                    x="388"
                    y={y + laneHeight - 9}
                    textAnchor="end"
                    fill="#A8A69F"
                    fontSize="7"
                    fontFamily={MONO}
                  >
                    {task.issuerIds.length} {task.issuerIds.length === 1 ? "issuer" : "issuers"}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* Right: Verifier + Eval Matrix */}
        <g>
          <rect
            x="432"
            y="67"
            width="114"
            height="88"
            rx="2"
            fill="#091513"
            stroke="#45E0BC"
            strokeOpacity="0.55"
            strokeWidth="1.15"
          />
          <rect x="432" y="67" width="114" height="2.5" fill="#45E0BC" />
          <text
            x="489"
            y="88"
            textAnchor="middle"
            fill="#45E0BC"
            fontSize="8.5"
            fontFamily={MONO}
            fontWeight="600"
          >
            VERIFIER +
          </text>
          <text
            x="489"
            y="100"
            textAnchor="middle"
            fill="#45E0BC"
            fontSize="8.5"
            fontFamily={MONO}
            fontWeight="600"
          >
            EVAL MATRIX
          </text>
          <line x1="442" y1="108" x2="536" y2="108" stroke="#45E0BC" strokeOpacity="0.22" />
          <text x="489" y="123" textAnchor="middle" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
            9-check gate
          </text>
          <text x="489" y="139" textAnchor="middle" fill="#A8A69F" fontSize="7.5" fontFamily={MONO}>
            SHA-256 rev seal
          </text>
        </g>

        {/* Bottom Hairline Guardrails Footer */}
        <line x1="0" y1="194" x2="560" y2="194" stroke="#EDEAE3" strokeOpacity="0.12" strokeWidth="1" />
        <text x="14" y="210" fill="#8C8A84" fontSize="8" fontFamily={MONO}>
          GUARDRAILS / RUN:
        </text>
        <text x="132" y="210" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          CALLS ≤ {budget.max_model_calls}
        </text>
        <text x="236" y="210" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          TOKENS ≤ {formatTokenCount(budget.max_total_tokens)}
        </text>
        <text x="380" y="210" fill="#EDEAE3" fontSize="8" fontFamily={MONO}>
          DEADLINE {budget.deadline_seconds}S
        </text>
        <text x="546" y="210" textAnchor="end" fill="#45E0BC" fontSize="8" fontFamily={MONO}>
          FAIL-CLOSED
        </text>
      </svg>
    </div>
  );
}
