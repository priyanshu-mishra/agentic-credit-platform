(() => {
  // 1. Lightweight hero particle-network canvas (respects prefers-reduced-motion)
  const canvas = document.getElementById("hero-canvas");
  const toggleBtn = document.getElementById("motion-toggle");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let paused = reduced;

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext("2d");
    const nodes = Array.from({ length: 46 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      vx: (((i % 7) - 3) * 0.00018) || 0.00014,
      vy: (((i % 5) - 2) * 0.00016) || -0.00012,
      color: i % 5 === 0 ? "#45e0bc" : i % 7 === 0 ? "#6c9cff" : "#edeae3",
    }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (!paused) {
          n.x = (n.x + n.vx + 1) % 1;
          n.y = (n.y + n.vy + 1) % 1;
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        const ax = a.x * w, ay = a.y * h;
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const bx = b.x * w, by = b.y * h;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < 140) {
            ctx.strokeStyle = `rgba(237, 234, 227, ${(1 - dist / 140) * 0.14})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
          }
        }
        ctx.fillStyle = a.color;
        ctx.beginPath(); ctx.arc(ax, ay, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      if (!paused && !document.hidden) requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener("resize", resize);
    draw();
    if (toggleBtn) {
      toggleBtn.textContent = paused ? "Play motion" : "Pause motion";
      toggleBtn.addEventListener("click", () => {
        paused = !paused;
        toggleBtn.textContent = paused ? "Play motion" : "Pause motion";
        if (!paused) requestAnimationFrame(draw);
      });
    }
  }

  // 2. Interactive 5-Step Architecture Explorer
  const STEPS = [
    {
      title: "01 · Deterministic Filing Kernel",
      body: "SEC EDGAR (10-K/10-Q/20-F) and ESEF XBRL filings are normalized into immutable facts filtered strictly by acceptance timestamp ≤ as_of. Every ratio is computed in Python Decimal with content-addressed calc_* and evd_* IDs.",
      svg: `<svg viewBox="0 0 480 210" width="100%"><rect x="12" y="24" width="128" height="44" fill="#050608" stroke="#edeae3" stroke-opacity=".3"/><text x="24" y="44" fill="#edeae3" font-family="monospace" font-size="11">10-K / 10-Q XBRL</text><text x="24" y="59" fill="#45e0bc" font-family="monospace" font-size="10">ACCEPTED ≤ AS-OF</text><rect x="12" y="136" width="128" height="44" fill="#050608" stroke="#ff5a45" stroke-opacity=".6"/><text x="24" y="156" fill="#edeae3" font-family="monospace" font-size="11">POST-CUTOFF</text><text x="24" y="171" fill="#ff5a45" font-family="monospace" font-size="10">BLOCKED · FAIL CLOSED</text><line x1="210" y1="14" x2="210" y2="196" stroke="#edeae3" stroke-dasharray="4 4" stroke-opacity=".4"/><text x="172" y="12" fill="#a8a69f" font-family="monospace" font-size="10">AS-OF GATE</text><line x1="140" y1="46" x2="288" y2="96" stroke="#45e0bc" stroke-width="1.5"/><rect x="288" y="60" width="178" height="80" fill="#050608" stroke="#45e0bc"/><text x="300" y="80" fill="#ffb020" font-family="monospace" font-size="9">ILLUSTRATIVE EXAMPLE</text><text x="300" y="96" fill="#a8a69f" font-family="monospace" font-size="10">PYTHON DECIMAL KERNEL</text><text x="300" y="114" fill="#edeae3" font-family="monospace" font-size="13">1.85x Gross Lev</text><text x="300" y="130" fill="#45e0bc" font-family="monospace" font-size="10">calc_2b0fc77b → evd_*</text></svg>`,
    },
    {
      title: "02 · Parallel Multi-Agent Fan-Out",
      body: "LangGraph dispatches isolated issuer specialist agents concurrently (UPS, VOD, CMCSA). Each analyst can only call policy-gated kernel tools for its assigned issuer before converging into structured peer synthesis.",
      svg: `<svg viewBox="0 0 480 210" width="100%"><rect x="12" y="76" width="96" height="54" fill="#050608" stroke="#edeae3"/><text x="26" y="100" fill="#edeae3" font-family="monospace" font-size="11">PLANNER</text><text x="26" y="116" fill="#45e0bc" font-family="monospace" font-size="10">fan-out ×3</text><rect x="168" y="20" width="136" height="42" fill="#050608" stroke="#45e0bc"/><text x="180" y="45" fill="#edeae3" font-family="monospace" font-size="11">UPS · US-GAAP</text><rect x="168" y="82" width="136" height="42" fill="#050608" stroke="#45e0bc"/><text x="180" y="107" fill="#edeae3" font-family="monospace" font-size="11">VOD · IFRS-20F</text><rect x="168" y="144" width="136" height="42" fill="#050608" stroke="#45e0bc"/><text x="180" y="169" fill="#edeae3" font-family="monospace" font-size="11">CMCSA · US-GAAP</text><rect x="360" y="76" width="108" height="54" fill="#050608" stroke="#6c9cff"/><text x="374" y="100" fill="#edeae3" font-family="monospace" font-size="11">SYNTHESIS</text><text x="374" y="116" fill="#6c9cff" font-family="monospace" font-size="10">Peer claims</text><path d="M108 103 L168 41 M108 103 L168 103 M108 103 L168 165 M304 41 L360 103 M304 103 L360 103 M304 165 L360 103" stroke="#45e0bc" stroke-opacity=".6" fill="none"/></svg>`,
    },
    {
      title: "03 · 9-Check Deterministic Verifier & Repair",
      body: "Every synthesized claim is checked independently in Python: calculation existence, Decimal recomputation at as_of, citation grounding, and IFRS/GAAP comparability. Hard failures route through bounded repair cycles (≤ 2).",
      svg: `<svg viewBox="0 0 480 210" width="100%"><rect x="14" y="42" width="106" height="52" fill="#050608" stroke="#edeae3" stroke-opacity=".35"/><text x="26" y="72" fill="#edeae3" font-family="monospace" font-size="11">DRAFT CLAIMS</text><rect x="166" y="26" width="154" height="84" fill="#050608" stroke="#45e0bc"/><text x="178" y="48" fill="#45e0bc" font-family="monospace" font-size="11">9-CHECK VERIFIER</text><text x="178" y="68" fill="#edeae3" font-family="monospace" font-size="10">✓ recompute_matches</text><text x="178" y="84" fill="#edeae3" font-family="monospace" font-size="10">✓ within_as_of</text><text x="178" y="100" fill="#edeae3" font-family="monospace" font-size="10">✓ numbers_traced</text><rect x="366" y="42" width="100" height="52" fill="#050608" stroke="#45e0bc"/><text x="382" y="72" fill="#45e0bc" font-family="monospace" font-size="11">VERIFIED</text><rect x="184" y="148" width="118" height="40" fill="#050608" stroke="#ffb020"/><text x="198" y="172" fill="#ffb020" font-family="monospace" font-size="11">REPAIR AGENT</text><path d="M120 68 L166 68 M320 68 L366 68" stroke="#45e0bc" stroke-width="1.5"/><path d="M270 110 L270 148 M184 168 Q90 168 67 94" stroke="#ffb020" stroke-dasharray="4 4" fill="none"/></svg>`,
    },
    {
      title: "04 · Custom Document RAG & Portfolio Stress",
      body: "Index custom credit memos or covenants in /rag for 3-agent retrieval, risk extraction, and chunk-cited synthesis, and stress-test a 12-bond credit book in /portfolio with exact Decimal DV01 and full-revaluation P&L.",
      svg: `<svg viewBox="0 0 480 210" width="100%"><rect x="14" y="22" width="452" height="72" fill="#050608" stroke="#6c9cff" stroke-opacity=".5"/><text x="28" y="46" fill="#6c9cff" font-family="monospace" font-size="11">CUSTOM DOCUMENT RAG (/rag)</text><text x="28" y="68" fill="#edeae3" font-family="monospace" font-size="11">Memos → Chunker (chk_*) → Okapi BM25 → 3-Agent Grounded Synthesis</text><rect x="14" y="114" width="452" height="72" fill="#050608" stroke="#ffb020" stroke-opacity=".5"/><text x="28" y="138" fill="#ffb020" font-family="monospace" font-size="11">PORTFOLIO STRESS ENGINE (/portfolio)</text><text x="28" y="160" fill="#edeae3" font-family="monospace" font-size="11">±bps Rate/Spread Shock → Exact Decimal DV01 &amp; Full-Revaluation P&amp;L</text></svg>`,
    },
    {
      title: "05 · Fail-Closed Human Approval Gate",
      body: "Verified reports pause in WAITING_APPROVAL bound to an exact SHA-256 revision_hash. Stale approvals fail closed with HTTP 409 Conflict; exact sign-off seals an immutable PUBLISHED publication record.",
      svg: `<svg viewBox="0 0 480 210" width="100%"><rect x="14" y="76" width="136" height="54" fill="#050608" stroke="#edeae3" stroke-opacity=".4"/><text x="24" y="99" fill="#edeae3" font-family="monospace" font-size="11">VERIFIED DRAFT</text><text x="24" y="116" fill="#a8a69f" font-family="monospace" font-size="10">rev_697c668b...</text><rect x="188" y="64" width="112" height="78" fill="#050608" stroke="#edeae3"/><text x="200" y="98" fill="#edeae3" font-family="monospace" font-size="11">HUMAN GATE</text><text x="200" y="116" fill="#ffb020" font-family="monospace" font-size="10">hash === rev_</text><rect x="342" y="28" width="124" height="50" fill="#050608" stroke="#45e0bc"/><text x="356" y="57" fill="#45e0bc" font-family="monospace" font-size="11">PUBLISHED ✓</text><rect x="342" y="128" width="124" height="50" fill="#050608" stroke="#ff5a45"/><text x="354" y="157" fill="#ff5a45" font-family="monospace" font-size="11">409 CONFLICT</text><path d="M150 103 L188 103 M300 90 L342 53 M300 116 L342 153" stroke="#edeae3" stroke-opacity=".55" fill="none"/></svg>`,
    },
  ];

  const archCopy = document.getElementById("arch-copy");
  const archSvg = document.getElementById("arch-svg");
  function renderStep(idx) {
    const s = STEPS[idx] || STEPS[0];
    if (archCopy) archCopy.innerHTML = `<div class="eyebrow">Stage 0${idx + 1} / 05</div><h3 style="margin:0 0 10px;font-size:20px">${s.title}</h3><p style="margin:0;color:var(--bone-2);font-size:14.5px">${s.body}</p>`;
    if (archSvg) archSvg.innerHTML = s.svg;
  }
  renderStep(0);
  document.querySelectorAll("#arch-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#arch-tabs .tab-btn").forEach((b) => b.setAttribute("aria-selected", "false"));
      btn.setAttribute("aria-selected", "true");
      renderStep(Number(btn.dataset.step));
    });
  });

  // 3. Screenshot Gallery Tabs
  const tourImg = document.getElementById("tour-img");
  const tourCap = document.getElementById("tour-cap");
  document.querySelectorAll("#tour-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#tour-tabs .tab-btn").forEach((b) => b.setAttribute("aria-selected", "false"));
      btn.setAttribute("aria-selected", "true");
      if (tourImg) tourImg.src = "./" + btn.dataset.img;
      if (tourCap) tourCap.textContent = btn.dataset.cap || "";
    });
  });

  // 4. Filterable API Reference Table
  const APIS = [
    ["GET", "/healthz", "kernel", "Liveness probe reporting runtime mode (live/fixture) and synthetic status."],
    ["GET", "/readyz", "kernel", "Readiness probe verifying PostgreSQL reachability and Alembic migration head."],
    ["GET", "/v1/issuers", "kernel", "List tracked credit issuers, accounting standards, and currencies."],
    ["GET", "/v1/issuers/{id}/metrics?as_of=", "kernel", "8-period deterministic credit metrics with calculation_id links."],
    ["GET", "/v1/calculations/{id}", "kernel", "Full calculation formula, inputs, warnings, and evidence pointers."],
    ["GET", "/v1/evidence/{id}", "kernel", "Filing accession, XBRL concept, acceptance time, and SEC source URL."],
    ["GET", "/v1/coverage?as_of=", "kernel", "Universe coverage, period completeness, and comparability notes."],
    ["POST", "/v1/runs", "runs", "Enqueue a durable multi-agent peer credit run (requires Idempotency-Key)."],
    ["GET", "/v1/runs/{id}/events", "runs", "Append-only SSE event stream honoring Last-Event-ID reconnect."],
    ["POST", "/v1/runs/{id}/approvals", "runs", "Approve or reject exact SHA-256 revision_hash (409 on stale revision)."],
    ["POST", "/v1/runs/{id}/cancel", "runs", "Request cooperative cancellation of an active multi-agent run."],
    ["GET", "/v1/portfolio", "portfolio", "Base valuation, modified duration, and DV01 for the synthetic credit book."],
    ["POST", "/v1/portfolio/stress", "portfolio", "Full-revaluation rate/spread shock & per-issuer override stress P&L."],
    ["GET / POST", "/v1/rag/documents", "rag", "List or ingest custom credit memos/covenants into content-addressed chunks."],
    ["POST", "/v1/rag/query", "rag", "Execute 3-agent Retriever → Risk Extractor → Grounded Synthesizer workflow."],
    ["GET / POST", "/v1/evals/benchmarks", "evals", "List or run paired Single-Agent vs Multi-Agent architecture benchmarks."],
    ["GET", "/v1/discovery/search?q=", "evals", "Search SEC EDGAR public company_tickers.json directory by ticker/name/CIK."],
    ["POST", "/v1/discovery/ingest", "evals", "Opt-in SEC EDGAR raw filing ingest for a newly discovered public issuer."],
  ];
  const apiBody = document.getElementById("api-body");
  function renderApi(cat) {
    if (!apiBody) return;
    apiBody.innerHTML = APIS.filter((r) => cat === "all" || r[2] === cat)
      .map(([m, p, c, d]) => `<tr><td><span class="method">${m}</span></td><td class="mono">${p}</td><td class="mono" style="color:var(--bone-3)">${c}</td><td style="color:var(--bone-2)">${d}</td></tr>`)
      .join("");
  }
  renderApi("all");
  document.querySelectorAll("#api-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#api-tabs .tab-btn").forEach((b) => b.setAttribute("aria-selected", "false"));
      btn.setAttribute("aria-selected", "true");
      renderApi(btn.dataset.cat);
    });
  });

  // 5. Copy buttons
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.copy);
      if (!target) return;
      navigator.clipboard.writeText(target.textContent || "").then(() => {
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = "Copy"; }, 1400);
      });
    });
  });
})();
