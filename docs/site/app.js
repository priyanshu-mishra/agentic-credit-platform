(() => {
  // 0. Theme Toggle (persisted in localStorage, synchronized with no-flash head script)
  const THEME_KEY = "aegis-docs-theme";
  const themeBtn = document.getElementById("theme-toggle");

  function getTheme() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  function syncThemeButton() {
    if (!themeBtn) return;
    const isLight = getTheme() === "light";
    themeBtn.textContent = isLight ? "Dark mode" : "Light mode";
    themeBtn.setAttribute("aria-pressed", String(isLight));
  }

  let redrawCanvas = null;

  if (themeBtn) {
    syncThemeButton();
    themeBtn.addEventListener("click", () => {
      const next = getTheme() === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_e) {
        // Ignore storage errors in restricted contexts
      }
      syncThemeButton();
      if (typeof redrawCanvas === "function") redrawCanvas();
    });
  }

  // 1. Lightweight hero particle-network canvas (respects prefers-reduced-motion and theme)
  const canvas = document.getElementById("hero-canvas");
  const toggleBtn = document.getElementById("motion-toggle");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let paused = reduced;

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext("2d");
    const nodes = Array.from({ length: 44 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      vx: (((i % 7) - 3) * 0.00018) || 0.00014,
      vy: (((i % 5) - 2) * 0.00016) || -0.00012,
      kind: i % 5 === 0 ? "mint" : i % 7 === 0 ? "blue" : "dot",
    }));

    function getCanvasPalette() {
      const styles = getComputedStyle(document.documentElement);
      const isLight = getTheme() === "light";
      return {
        mint: styles.getPropertyValue("--mint").trim() || "#45e0bc",
        blue: styles.getPropertyValue("--blue").trim() || "#6c9cff",
        dot: styles.getPropertyValue("--canvas-dot").trim() || "#f0ece4",
        edgeRgb: isLight ? "13, 27, 42" : "240, 236, 228",
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame(advance) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const palette = getCanvasPalette();
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (advance) {
          n.x = (n.x + n.vx + 1) % 1;
          n.y = (n.y + n.vy + 1) % 1;
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        const ax = a.x * w;
        const ay = a.y * h;
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const bx = b.x * w;
          const by = b.y * h;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < 140) {
            ctx.strokeStyle = `rgba(${palette.edgeRgb}, ${(1 - dist / 140) * 0.14})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }
        ctx.fillStyle = a.kind === "mint" ? palette.mint : a.kind === "blue" ? palette.blue : palette.dot;
        ctx.beginPath();
        ctx.arc(ax, ay, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop() {
      drawFrame(!paused);
      if (!paused && !document.hidden) requestAnimationFrame(loop);
    }

    redrawCanvas = () => drawFrame(false);
    resize();
    window.addEventListener("resize", () => {
      resize();
      drawFrame(false);
    });
    loop();

    if (toggleBtn) {
      toggleBtn.textContent = paused ? "Play motion" : "Pause motion";
      toggleBtn.addEventListener("click", () => {
        paused = !paused;
        toggleBtn.textContent = paused ? "Play motion" : "Pause motion";
        if (!paused) requestAnimationFrame(loop);
      });
    }
  }

  // 2. Interactive 5-Step Architecture Explorer (all SVGs marked ILLUSTRATIVE EXAMPLE & theme-aware)
  const STEPS = [
    {
      title: "01 · Deterministic Filing Kernel",
      body: "Raw SEC EDGAR (10-K/10-Q/20-F) and ESEF XBRL filings are archived verbatim and filtered strictly by acceptance timestamp <= as_of. Every ratio is computed in Python Decimal with content-addressed calc_* and evd_* IDs. Missing inputs remain null (n/a) and are never coerced to zero.",
      svg: `<svg viewBox="0 0 480 220" width="100%" role="img" aria-label="Illustrative example of the deterministic filing kernel and as-of cutoff gate">
        <text x="12" y="16" fill="var(--amber)" font-family="monospace" font-size="9.5" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE</text>
        <rect x="12" y="34" width="132" height="48" fill="var(--bg)" stroke="var(--ink)" stroke-opacity=".35"/>
        <text x="24" y="55" fill="var(--ink)" font-family="monospace" font-size="11">10-K / 10-Q XBRL</text>
        <text x="24" y="71" fill="var(--mint)" font-family="monospace" font-size="10">ACCEPTED &lt;= AS-OF</text>
        <rect x="12" y="144" width="132" height="48" fill="var(--bg)" stroke="var(--vermilion)" stroke-opacity=".75"/>
        <text x="24" y="165" fill="var(--ink)" font-family="monospace" font-size="11">POST-CUTOFF</text>
        <text x="24" y="181" fill="var(--vermilion)" font-family="monospace" font-size="10">BLOCKED · FAIL CLOSED</text>
        <line x1="212" y1="26" x2="212" y2="204" stroke="var(--ink)" stroke-dasharray="4 4" stroke-opacity=".4"/>
        <text x="176" y="214" fill="var(--ink-2)" font-family="monospace" font-size="9.5">AS-OF GATE</text>
        <line x1="144" y1="58" x2="284" y2="108" stroke="var(--mint)" stroke-width="1.5"/>
        <rect x="284" y="68" width="184" height="82" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="296" y="90" fill="var(--ink-2)" font-family="monospace" font-size="10">PYTHON DECIMAL KERNEL</text>
        <text x="296" y="114" fill="var(--ink)" font-family="monospace" font-size="13">1.85x Gross Lev</text>
        <text x="296" y="134" fill="var(--mint)" font-family="monospace" font-size="10">calc_2b0fc77b -&gt; evd_*</text>
      </svg>`,
    },
    {
      title: "02 · Parallel Multi-Agent Fan-Out",
      body: "The Planner decomposes the peer comparison and LangGraph fans out isolated per-issuer specialist lanes (UPS, VOD, CMCSA) via Send. Each analyst only sees policy-gated read tools scoped to its assigned issuer (injected as_of, extra='forbid', max 4 calls/turn) before converging into structured synthesis.",
      svg: `<svg viewBox="0 0 480 220" width="100%" role="img" aria-label="Illustrative example of LangGraph parallel per-issuer analyst fan-out">
        <text x="12" y="16" fill="var(--amber)" font-family="monospace" font-size="9.5" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE</text>
        <rect x="12" y="84" width="96" height="54" fill="var(--bg)" stroke="var(--ink)"/>
        <text x="26" y="108" fill="var(--ink)" font-family="monospace" font-size="11">PLANNER</text>
        <text x="26" y="124" fill="var(--mint)" font-family="monospace" font-size="10">Send x3</text>
        <rect x="168" y="30" width="140" height="42" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="180" y="55" fill="var(--ink)" font-family="monospace" font-size="11">UPS · US-GAAP</text>
        <rect x="168" y="90" width="140" height="42" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="180" y="115" fill="var(--ink)" font-family="monospace" font-size="11">VOD · IFRS-20F</text>
        <rect x="168" y="150" width="140" height="42" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="180" y="175" fill="var(--ink)" font-family="monospace" font-size="11">CMCSA · US-GAAP</text>
        <rect x="360" y="84" width="108" height="54" fill="var(--bg)" stroke="var(--blue)"/>
        <text x="374" y="108" fill="var(--ink)" font-family="monospace" font-size="11">SYNTHESIS</text>
        <text x="374" y="124" fill="var(--blue)" font-family="monospace" font-size="10">Peer claims</text>
        <path d="M108 111 L168 51 M108 111 L168 111 M108 111 L168 171 M308 51 L360 111 M308 111 L360 111 M308 171 L360 111" stroke="var(--mint)" stroke-opacity=".7" fill="none"/>
      </svg>`,
    },
    {
      title: "03 · 9-Check Deterministic Verifier & Repair",
      body: "Pure Python independently checks every synthesized claim: calculation existence, exact Decimal recomputation at as_of, filing cutoff timestamps, issuer attribution, zero ungrounded prose numbers, and US-GAAP vs. IFRS comparability disclosures. Hard failures route through up to 2 bounded repair cycles.",
      svg: `<svg viewBox="0 0 480 220" width="100%" role="img" aria-label="Illustrative example of the 9-check deterministic verifier and bounded repair loop">
        <text x="12" y="16" fill="var(--amber)" font-family="monospace" font-size="9.5" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE</text>
        <rect x="14" y="50" width="106" height="52" fill="var(--bg)" stroke="var(--ink)" stroke-opacity=".4"/>
        <text x="24" y="80" fill="var(--ink)" font-family="monospace" font-size="11">DRAFT CLAIMS</text>
        <rect x="164" y="34" width="160" height="84" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="176" y="56" fill="var(--mint)" font-family="monospace" font-size="11">9-CHECK VERIFIER</text>
        <text x="176" y="75" fill="var(--ink)" font-family="monospace" font-size="10">[ok] recompute_matches</text>
        <text x="176" y="91" fill="var(--ink)" font-family="monospace" font-size="10">[ok] within_as_of</text>
        <text x="176" y="107" fill="var(--ink)" font-family="monospace" font-size="10">[ok] numbers_traced</text>
        <rect x="366" y="50" width="100" height="52" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="382" y="80" fill="var(--mint)" font-family="monospace" font-size="11">VERIFIED</text>
        <rect x="178" y="156" width="132" height="42" fill="var(--bg)" stroke="var(--amber)"/>
        <text x="190" y="181" fill="var(--amber)" font-family="monospace" font-size="11">REPAIR (&lt;= 2)</text>
        <path d="M120 76 L164 76 M324 76 L366 76" stroke="var(--mint)" stroke-width="1.5"/>
        <path d="M270 118 L270 156 M178 177 Q90 177 67 102" stroke="var(--amber)" stroke-dasharray="4 4" fill="none"/>
      </svg>`,
    },
    {
      title: "04 · Custom Document RAG & Portfolio Stress",
      body: "Upload credit memos or covenants in /rag (pre-seeded with 3 [SYNTHETIC SAMPLE] notes) for 3-agent retrieval, risk extraction, and chunk-cited synthesis, and stress-test a 12-bond [SYNTHETIC PORTFOLIO] book in /portfolio with exact Decimal DV01 and full-revaluation P&L.",
      svg: `<svg viewBox="0 0 480 220" width="100%" role="img" aria-label="Illustrative example of Document RAG and Portfolio Stress studios">
        <text x="12" y="16" fill="var(--amber)" font-family="monospace" font-size="9.5" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE</text>
        <rect x="14" y="32" width="452" height="74" fill="var(--bg)" stroke="var(--blue)" stroke-opacity=".7"/>
        <text x="28" y="56" fill="var(--blue)" font-family="monospace" font-size="11">CUSTOM DOCUMENT RAG (/rag · [SYNTHETIC SAMPLE])</text>
        <text x="28" y="80" fill="var(--ink)" font-family="monospace" font-size="10.5">Memos -&gt; Chunker (chk_*) -&gt; BM25 -&gt; 3-Agent Grounded Synthesis</text>
        <rect x="14" y="124" width="452" height="74" fill="var(--bg)" stroke="var(--amber)" stroke-opacity=".7"/>
        <text x="28" y="148" fill="var(--amber)" font-family="monospace" font-size="11">PORTFOLIO STRESS (/portfolio · [SYNTHETIC PORTFOLIO])</text>
        <text x="28" y="172" fill="var(--ink)" font-family="monospace" font-size="10.5">+/-bps Rate/Spread Shock -&gt; Exact Decimal DV01 &amp; Full-Reval P&amp;L</text>
      </svg>`,
    },
    {
      title: "05 · Fail-Closed Human Approval Gate",
      body: "Verified drafts pause in WAITING_APPROVAL bound to an exact SHA-256 revision_hash. Approving via POST /v1/runs/{id}/approvals requires an Idempotency-Key and matching rev_<sha256>; stale revisions fail closed with HTTP 409 Conflict.",
      svg: `<svg viewBox="0 0 480 220" width="100%" role="img" aria-label="Illustrative example of the fail-closed exact-revision SHA-256 human approval gate">
        <text x="12" y="16" fill="var(--amber)" font-family="monospace" font-size="9.5" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE</text>
        <rect x="14" y="84" width="136" height="54" fill="var(--bg)" stroke="var(--ink)" stroke-opacity=".45"/>
        <text x="24" y="107" fill="var(--ink)" font-family="monospace" font-size="11">VERIFIED DRAFT</text>
        <text x="24" y="124" fill="var(--ink-2)" font-family="monospace" font-size="10">rev_697c668b...</text>
        <rect x="188" y="72" width="112" height="78" fill="var(--bg)" stroke="var(--ink)"/>
        <text x="200" y="106" fill="var(--ink)" font-family="monospace" font-size="11">HUMAN GATE</text>
        <text x="200" y="124" fill="var(--amber)" font-family="monospace" font-size="10">hash === rev_</text>
        <rect x="342" y="38" width="124" height="50" fill="var(--bg)" stroke="var(--mint)"/>
        <text x="356" y="67" fill="var(--mint)" font-family="monospace" font-size="11">PUBLISHED</text>
        <rect x="342" y="136" width="124" height="50" fill="var(--bg)" stroke="var(--vermilion)"/>
        <text x="354" y="165" fill="var(--vermilion)" font-family="monospace" font-size="11">409 CONFLICT</text>
        <path d="M150 111 L188 111 M300 98 L342 63 M300 124 L342 161" stroke="var(--ink)" stroke-opacity=".55" fill="none"/>
      </svg>`,
    },
  ];

  const archCopy = document.getElementById("arch-copy");
  const archSvg = document.getElementById("arch-svg");
  function renderStep(idx) {
    const s = STEPS[idx] || STEPS[0];
    if (archCopy) {
      archCopy.innerHTML = `<div class="eyebrow">Stage 0${idx + 1} / 05</div><h3 style="margin:0 0 12px;font-family:var(--serif);font-weight:400;font-size:22px;line-height:1.25">${s.title}</h3><p style="margin:0;color:var(--ink-2);font-size:14.5px">${s.body}</p>`;
    }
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
    ["GET", "/v1/portfolio", "portfolio", "Base valuation, modified duration, and DV01 for the [SYNTHETIC PORTFOLIO] book."],
    ["POST", "/v1/portfolio/stress", "portfolio", "Full-revaluation rate/spread shock & per-issuer override stress P&L."],
    ["GET / POST", "/v1/rag/documents", "rag", "List or ingest custom credit memos/covenants into content-addressed chunks."],
    ["POST", "/v1/rag/query", "rag", "Execute 3-agent Retriever -> Risk Extractor -> Grounded Synthesizer workflow."],
    ["GET / POST", "/v1/evals/benchmarks", "evals", "List or run paired Single-Agent vs Multi-Agent benchmarks (PLACEHOLDER SIMULATION)."],
    ["GET", "/v1/discovery/search?q=", "evals", "Search SEC EDGAR public company_tickers.json directory by ticker/name/CIK."],
    ["POST", "/v1/discovery/ingest", "evals", "Preview SEC EDGAR submissions and companyfacts for a discovered public issuer."],
  ];
  const apiBody = document.getElementById("api-body");
  function renderApi(cat) {
    if (!apiBody) return;
    apiBody.innerHTML = APIS.filter((r) => cat === "all" || r[2] === cat)
      .map(
        ([m, p, c, d]) =>
          `<tr><td><span class="method">${m}</span></td><td class="mono">${p}</td><td class="mono" style="color:var(--ink-3)">${c}</td><td style="color:var(--ink-2)">${d}</td></tr>`
      )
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
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1400);
      });
    });
  });
})();
