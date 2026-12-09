(() => {
  const THEME_KEY = "aegis-docs-theme";
  const themeBtn = document.getElementById("theme-toggle");
  const formationLabelEl = document.getElementById("nebula-formation-label");

  function getTheme() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  function syncThemeButton() {
    if (!themeBtn) return;
    const isLight = getTheme() === "light";
    themeBtn.textContent = isLight ? "Dark mode" : "Light mode";
    themeBtn.setAttribute("aria-pressed", String(isLight));
  }

  let onThemeChange = null;

  if (themeBtn) {
    syncThemeButton();
    themeBtn.addEventListener("click", () => {
      const next = getTheme() === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_err) {
        // Ignore storage errors in private browsing contexts
      }
      syncThemeButton();
      if (typeof onThemeChange === "function") onThemeChange();
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Dynamic 3D-Projected Point-Cloud Nebula & Constellation Canvas
  // ---------------------------------------------------------------------------
  const FORMATION_NAMES = [
    "01 Stratified Filing Lattice",
    "02 3-Stream Parallel Analyst River",
    "03 Orbital Verification Prism",
    "04 Document RAG Vector Cloud",
    "05 Approval Monolith",
  ];

  const canvas = document.getElementById("nebula-canvas");
  const motionBtn = document.getElementById("motion-toggle");
  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let setFormationOverride = null;

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext("2d", { alpha: true });
    const PARTICLE_COUNT = 960;
    const HUB_COUNT = 18;
    const FOCAL = 520;

    // Deterministic pseudo-random generator for reproducible formations
    function mulberry32(seed) {
      let a = seed >>> 0;
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    const rand = mulberry32(42019);

    // Assign each particle a color bucket (0..3), base size, and phase
    const pColorIdx = new Uint8Array(PARTICLE_COUNT);
    const pSize = new Float32Array(PARTICLE_COUNT);
    const pPhase = new Float32Array(PARTICLE_COUNT);
    const pIsStar = new Uint8Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const r = rand();
      pColorIdx[i] = r < 0.34 ? 0 : r < 0.64 ? 1 : r < 0.86 ? 2 : 3;
      pSize[i] = 1.0 + rand() * 1.9;
      pPhase[i] = rand() * Math.PI * 2;
      pIsStar[i] = i % 19 === 0 ? 1 : 0;
    }

    // Build the 5 3D target formations (x, y, z in world units roughly [-280, 280])
    function buildFormations() {
      const f0 = new Float32Array(PARTICLE_COUNT * 3);
      const f1 = new Float32Array(PARTICLE_COUNT * 3);
      const f2 = new Float32Array(PARTICLE_COUNT * 3);
      const f3 = new Float32Array(PARTICLE_COUNT * 3);
      const f4 = new Float32Array(PARTICLE_COUNT * 3);

      const h0 = new Float32Array(HUB_COUNT * 3);
      const h1 = new Float32Array(HUB_COUNT * 3);
      const h2 = new Float32Array(HUB_COUNT * 3);
      const h3 = new Float32Array(HUB_COUNT * 3);
      const h4 = new Float32Array(HUB_COUNT * 3);

      const r0 = mulberry32(101);
      const r1 = mulberry32(202);
      const r2 = mulberry32(303);
      const r3 = mulberry32(404);
      const r4 = mulberry32(505);

      // Formation 0: Stratified Filing Lattice (5 horizontal strata + vertical cutoff plane)
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        if (i < PARTICLE_COUNT * 0.82) {
          const layer = i % 5;
          const col = Math.floor(i / 5) % 16;
          const row = Math.floor(i / 80) % 10;
          const x = (col - 7.5) * 34 + (r0() - 0.5) * 14;
          const y = (layer - 2) * 58 + (r0() - 0.5) * 10;
          const z = (row - 4.5) * 34 + (r0() - 0.5) * 14;
          f0[i3] = x;
          f0[i3 + 1] = y;
          f0[i3 + 2] = z;
        } else {
          // Vertical as_of cutoff wall
          f0[i3] = 48 + (r0() - 0.5) * 10;
          f0[i3 + 1] = (r0() - 0.5) * 280;
          f0[i3 + 2] = (r0() - 0.5) * 240;
        }
      }
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        const layer = (h % 3) - 1;
        const angle = (h / HUB_COUNT) * Math.PI * 2;
        h0[h3] = Math.cos(angle) * 190;
        h0[h3 + 1] = layer * 95;
        h0[h3 + 2] = Math.sin(angle) * 140;
      }

      // Formation 1: 3-Stream Parallel Analyst River (Planner -> 3 lanes -> Synthesis)
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const lane = i % 3;
        const t = r1(); // 0..1 along x-axis
        const x = (t - 0.5) * 540;
        const envelope = Math.sin(t * Math.PI); // pinches at Planner and Synthesis
        const laneOffset = (lane - 1) * 115 * envelope;
        const spiralAngle = t * Math.PI * 5 + lane * 2.1 + r1() * 0.9;
        const tubeR = (10 + r1() * 20) * (0.35 + 0.65 * envelope);
        f1[i3] = x;
        f1[i3 + 1] = laneOffset + Math.sin(spiralAngle) * tubeR;
        f1[i3 + 2] = Math.cos(spiralAngle) * tubeR + (lane - 1) * 35 * envelope;
      }
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        const lane = h % 3;
        const seg = Math.floor(h / 3) / 5; // 0..1
        const env = Math.sin(seg * Math.PI);
        h1[h3] = (seg - 0.5) * 480;
        h1[h3 + 1] = (lane - 1) * 115 * env;
        h1[h3 + 2] = (lane - 1) * 35 * env;
      }

      // Formation 2: Orbital Verification Prism (octahedron core + 3 tilted rings)
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        if (i < PARTICLE_COUNT * 0.45) {
          // Octahedral prism surface
          const u = r2() * 2 - 1;
          const v = r2() * 2 - 1;
          const w = r2() * 2 - 1;
          const l1 = Math.abs(u) + Math.abs(v) + Math.abs(w) + 0.001;
          const scale = 125 + (r2() - 0.5) * 16;
          f2[i3] = (u / l1) * scale;
          f2[i3 + 1] = (v / l1) * scale * 1.15;
          f2[i3 + 2] = (w / l1) * scale;
        } else {
          // 3 concentric orbital verification rings
          const ring = i % 3;
          const ang = r2() * Math.PI * 2;
          const rad = 165 + ring * 38 + (r2() - 0.5) * 12;
          const rx = Math.cos(ang) * rad;
          const rz = Math.sin(ang) * rad;
          const tilt = ring === 0 ? 0.45 : ring === 1 ? -0.55 : 1.15;
          f2[i3] = rx;
          f2[i3 + 1] = rz * Math.sin(tilt) + (r2() - 0.5) * 8;
          f2[i3 + 2] = rz * Math.cos(tilt);
        }
      }
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        if (h < 6) {
          const dirs = [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1.15, 0],
            [0, -1.15, 0],
            [0, 0, 1],
            [0, 0, -1],
          ];
          h2[h3] = dirs[h][0] * 130;
          h2[h3 + 1] = dirs[h][1] * 130;
          h2[h3 + 2] = dirs[h][2] * 130;
        } else {
          const ang = ((h - 6) / 12) * Math.PI * 2;
          const rad = 205;
          h2[h3] = Math.cos(ang) * rad;
          h2[h3 + 1] = Math.sin(ang) * rad * 0.48;
          h2[h3 + 2] = Math.sin(ang) * rad * 0.85;
        }
      }

      // Formation 3: Document RAG Vector Cloud (5 semantic clusters)
      const centers = [
        [-165, -75, -55],
        [155, -80, 60],
        [-125, 95, 75],
        [140, 85, -70],
        [0, -5, 10],
      ];
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const c = centers[i % centers.length];
        const theta = r3() * Math.PI * 2;
        const phi = Math.acos(2 * r3() - 1);
        const rad = Math.pow(r3(), 0.55) * 86;
        f3[i3] = c[0] + rad * Math.sin(phi) * Math.cos(theta);
        f3[i3 + 1] = c[1] + rad * Math.sin(phi) * Math.sin(theta);
        f3[i3 + 2] = c[2] + rad * Math.cos(phi);
      }
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        const c = centers[h % centers.length];
        const ang = (h / HUB_COUNT) * Math.PI * 2;
        h3[h3] = c[0] + Math.cos(ang) * 42;
        h3[h3 + 1] = c[1] + Math.sin(ang) * 42;
        h3[h3 + 2] = c[2] + Math.sin(ang * 2) * 32;
      }

      // Formation 4: Approval Monolith (tall crystalline slab + SHA-256 halo)
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        if (i < PARTICLE_COUNT * 0.68) {
          // Monolith slab
          const side = i % 4;
          const y = (r4() - 0.5) * 300;
          const u = (r4() - 0.5) * 120;
          const d = 56;
          if (side === 0) {
            f4[i3] = u;
            f4[i3 + 1] = y;
            f4[i3 + 2] = d;
          } else if (side === 1) {
            f4[i3] = u;
            f4[i3 + 1] = y;
            f4[i3 + 2] = -d;
          } else if (side === 2) {
            f4[i3] = 60;
            f4[i3 + 1] = y;
            f4[i3 + 2] = (r4() - 0.5) * 112;
          } else {
            f4[i3] = -60;
            f4[i3 + 1] = y;
            f4[i3 + 2] = (r4() - 0.5) * 112;
          }
        } else {
          // Orbiting signature halo ring
          const ang = r4() * Math.PI * 2;
          const rad = 165 + (r4() - 0.5) * 26;
          f4[i3] = Math.cos(ang) * rad;
          f4[i3 + 1] = (r4() - 0.5) * 22 + Math.sin(ang * 2) * 16;
          f4[i3 + 2] = Math.sin(ang) * rad;
        }
      }
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        if (h < 8) {
          const sx = h % 2 === 0 ? -62 : 62;
          const sy = h < 4 ? -145 : 145;
          const sz = Math.floor(h / 2) % 2 === 0 ? -56 : 56;
          h4[h3] = sx;
          h4[h3 + 1] = sy;
          h4[h3 + 2] = sz;
        } else {
          const ang = ((h - 8) / 10) * Math.PI * 2;
          h4[h3] = Math.cos(ang) * 170;
          h4[h3 + 1] = Math.sin(ang * 2) * 16;
          h4[h3 + 2] = Math.sin(ang) * 170;
        }
      }

      return {
        particles: [f0, f1, f2, f3, f4],
        hubs: [h0, h1, h2, h3, h4],
      };
    }

    const formations = buildFormations();
    const curPos = new Float32Array(formations.particles[0]);
    const curHub = new Float32Array(formations.hubs[0]);

    // Theme-aware palettes + pre-rendered radial glow sprites
    function getPalette() {
      if (getTheme() === "light") {
        return {
          bg: "#F7F5F0",
          colors: ["#0D1B2A", "#1D4ED8", "#0D9488", "#D97706"],
          edgeRgb: "13, 27, 42",
          accentRgb: "13, 148, 136",
          alphaScale: 0.72,
          edgeOpacity: 0.14,
        };
      }
      return {
        bg: "#050608",
        colors: ["#38BDF8", "#34D399", "#F0ECE4", "#F59E0B"],
        edgeRgb: "56, 189, 248",
        accentRgb: "52, 211, 153",
        alphaScale: 0.92,
        edgeOpacity: 0.19,
      };
    }

    function createGlowSprite(hex, isStar) {
      const size = isStar ? 36 : 16;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");
      const half = size / 2;
      const grad = octx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, hex);
      grad.addColorStop(isStar ? 0.22 : 0.35, hex);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
      return off;
    }

    let palette = getPalette();
    let dotSprites = [];
    let starSprites = [];

    function rebuildSprites() {
      palette = getPalette();
      dotSprites = palette.colors.map((c) => createGlowSprite(c, false));
      starSprites = palette.colors.map((c) => createGlowSprite(c, true));
    }
    rebuildSprites();

    // Camera & motion state
    let width = 0;
    let height = 0;
    let paused = prefersReduced;
    let rafId = 0;
    let time = 0;
    let lastTs = 0;

    let targetStage = 0;
    let manualStageUntil = 0;
    let activeStageIdx = 0;

    let mouseTargetX = 0;
    let mouseTargetY = 0;
    let mouseX = 0;
    let mouseY = 0;

    function updateFormationBadge(idx) {
      const clamped = Math.max(0, Math.min(4, Math.round(idx)));
      if (clamped !== activeStageIdx) {
        activeStageIdx = clamped;
        if (formationLabelEl) {
          formationLabelEl.textContent = "Nebula: " + FORMATION_NAMES[clamped];
        }
      }
    }

    function computeScrollStage() {
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / docHeight));
      return progress * 4;
    }

    setFormationOverride = (idx) => {
      targetStage = Math.max(0, Math.min(4, idx));
      manualStageUntil = performance.now() + 9000;
      updateFormationBadge(targetStage);
      if (paused) {
        // Snap immediately when motion is paused so user still sees the chosen formation
        curPos.set(formations.particles[targetStage]);
        curHub.set(formations.hubs[targetStage]);
        renderFrame(0);
      }
    };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", () => {
      resize();
      if (paused) renderFrame(0);
    });

    window.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType !== "mouse") return;
        mouseTargetX = (e.clientX / Math.max(1, width) - 0.5) * 2;
        mouseTargetY = (e.clientY / Math.max(1, height) - 0.5) * 2;
      },
      { passive: true }
    );

    window.addEventListener("pointerleave", () => {
      mouseTargetX = 0;
      mouseTargetY = 0;
    });

    const projHubX = new Float32Array(HUB_COUNT);
    const projHubY = new Float32Array(HUB_COUNT);
    const projHubS = new Float32Array(HUB_COUNT);

    function renderFrame(dt) {
      time += dt;

      // Sync target formation with page scroll unless user explicitly clicked a stage recently
      if (performance.now() > manualStageUntil) {
        targetStage = computeScrollStage();
      }
      updateFormationBadge(targetStage);

      // Smoothly damp mouse parallax
      const damp = dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1;
      mouseX += (mouseTargetX - mouseX) * damp;
      mouseY += (mouseTargetY - mouseY) * damp;

      // Blend between adjacent formations based on continuous targetStage (0..4)
      const lo = Math.floor(targetStage);
      const hi = Math.min(4, lo + 1);
      const frac = targetStage - lo;
      const pLo = formations.particles[lo];
      const pHi = formations.particles[hi];
      const hLo = formations.hubs[lo];
      const hHi = formations.hubs[hi];

      const morphSpeed = dt > 0 ? 1 - Math.exp(-dt * 4.2) : 1;
      for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
        const goal = pLo[i] + (pHi[i] - pLo[i]) * frac;
        curPos[i] += (goal - curPos[i]) * morphSpeed;
      }
      for (let i = 0; i < HUB_COUNT * 3; i++) {
        const goal = hLo[i] + (hHi[i] - hLo[i]) * frac;
        curHub[i] += (goal - curHub[i]) * morphSpeed;
      }

      // Clear canvas
      ctx.clearRect(0, 0, width, height);

      // Camera rotation: gentle continuous drift + damped mouse parallax
      const yaw = time * 0.14 + mouseX * 0.42;
      const pitch = Math.sin(time * 0.11) * 0.12 - mouseY * 0.28;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      const cx = width * 0.54;
      const cy = height * 0.48;
      const camZ = width < 640 ? 640 : 540;

      // Project constellation hub nodes
      for (let h = 0; h < HUB_COUNT; h++) {
        const h3 = h * 3;
        const x0 = curHub[h3];
        const y0 = curHub[h3 + 1];
        const z0 = curHub[h3 + 2];

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosP - z1 * sinP;
        const z2 = y0 * sinP + z1 * cosP + camZ;

        const scale = FOCAL / Math.max(90, z2);
        projHubX[h] = cx + x1 * scale;
        projHubY[h] = cy + y2 * scale;
        projHubS[h] = scale;
      }

      // Draw breathing constellation filament edges between nearby hubs
      const breath = 0.72 + 0.28 * Math.sin(time * 1.15);
      const maxEdgeDist = width < 640 ? 185 : 265;
      ctx.lineWidth = 1;
      for (let i = 0; i < HUB_COUNT; i++) {
        for (let j = i + 1; j < HUB_COUNT; j++) {
          const dx = projHubX[i] - projHubX[j];
          const dy = projHubY[i] - projHubY[j];
          const dist = Math.hypot(dx, dy);
          if (dist < maxEdgeDist) {
            const fade = (1 - dist / maxEdgeDist) * palette.edgeOpacity * breath;
            const rgb = (i + j) % 3 === 0 ? palette.accentRgb : palette.edgeRgb;
            ctx.strokeStyle = `rgba(${rgb}, ${fade.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(projHubX[i], projHubY[i]);
            ctx.lineTo(projHubX[j], projHubY[j]);
            ctx.stroke();
          }
        }
      }

      // Project and draw 960 particles with radial-glow sprites
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const drift = Math.sin(time * 0.8 + pPhase[i]) * 2.4;
        const x0 = curPos[i3];
        const y0 = curPos[i3 + 1] + drift;
        const z0 = curPos[i3 + 2];

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosP - z1 * sinP;
        const z2 = y0 * sinP + z1 * cosP + camZ;

        if (z2 < 60) continue;

        const scale = FOCAL / z2;
        const sx = cx + x1 * scale;
        const sy = cy + y2 * scale;
        if (sx < -32 || sx > width + 32 || sy < -32 || sy > height + 32) continue;

        const depthAlpha = Math.max(0.12, Math.min(1, 1.25 - z2 / 920));
        const twinkle = pIsStar[i] ? 0.7 + 0.3 * Math.sin(time * 1.9 + pPhase[i]) : 1;
        ctx.globalAlpha = depthAlpha * palette.alphaScale * twinkle;

        const cIdx = pColorIdx[i];
        if (pIsStar[i]) {
          const radius = (7.5 + pSize[i] * 2.2) * scale;
          ctx.drawImage(starSprites[cIdx], sx - radius, sy - radius, radius * 2, radius * 2);
        } else {
          const radius = (2.1 + pSize[i] * 1.1) * scale;
          ctx.drawImage(dotSprites[cIdx], sx - radius, sy - radius, radius * 2, radius * 2);
        }
      }

      ctx.globalAlpha = 1;
    }

    function tick(ts) {
      if (paused || document.hidden) {
        rafId = 0;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      renderFrame(dt);
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (rafId || paused || document.hidden) return;
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }

    onThemeChange = () => {
      rebuildSprites();
      if (paused) renderFrame(0);
    };

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !paused) startLoop();
    });

    if (motionBtn) {
      motionBtn.textContent = paused ? "Play motion" : "Pause motion";
      motionBtn.setAttribute("aria-pressed", String(paused));
      motionBtn.addEventListener("click", () => {
        paused = !paused;
        motionBtn.textContent = paused ? "Play motion" : "Pause motion";
        motionBtn.setAttribute("aria-pressed", String(paused));
        if (!paused) {
          startLoop();
        }
      });
    }

    // Initial render
    renderFrame(0);
    if (!paused) startLoop();
  }

  // ---------------------------------------------------------------------------
  // 2. Interactive 5-Stage Orchestration Explorer
  // ---------------------------------------------------------------------------
  const STEPS = [
    {
      stage: "Stage 01 / 05",
      formation: "Stratified Filing Lattice",
      title: "01. Official Filings & Deterministic Kernel",
      body: "Raw SEC EDGAR (10-K, 10-Q, 20-F) and ESEF XBRL filings are archived verbatim and filtered strictly by acceptance timestamp <= as_of. Pure Python Decimal code computes every leverage and coverage ratio and stamps each output with content-addressed calc_* and evd_* IDs. Missing inputs remain null (n/a) and are never coerced to zero.",
      example:
        "For UPS as of 2025-12-31, Python Decimal computes 1.85x Gross Leverage from official 10-K XBRL facts, issuing calc_2b0fc77b linked directly to evd_* filing accessions. Any filing accepted after the as_of cutoff is blocked fail-closed.",
      svg: `<svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Illustrative example of Stage 01 deterministic filing kernel and as-of cutoff gate">
        <rect x="0" y="0" width="520" height="260" rx="10" fill="var(--svg-bg)" />
        <text x="16" y="24" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE &middot; STAGE 01</text>

        <rect x="18" y="46" width="150" height="62" rx="8" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.3" />
        <text x="30" y="70" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">10-K / 10-Q / 20-F</text>
        <text x="30" y="90" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="10">accepted &lt;= as_of</text>

        <rect x="18" y="164" width="150" height="62" rx="8" fill="var(--svg-node)" stroke="var(--danger)" stroke-width="1.3" />
        <text x="30" y="188" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">POST-CUTOFF FILING</text>
        <text x="30" y="208" fill="var(--danger)" font-family="Martian Mono, monospace" font-size="10">BLOCKED &middot; FAIL CLOSED</text>

        <line x1="226" y1="36" x2="226" y2="236" stroke="var(--ink-3)" stroke-dasharray="5 5" stroke-width="1.2" />
        <text x="186" y="250" fill="var(--ink-3)" font-family="Martian Mono, monospace" font-size="9.5">AS-OF CUTOFF GATE</text>

        <path d="M168 77 C210 77 235 128 286 128" fill="none" stroke="var(--emerald)" stroke-width="1.8" />
        <path d="M168 195 L220 195" fill="none" stroke="var(--danger)" stroke-dasharray="4 4" stroke-width="1.5" />
        <circle cx="226" cy="195" r="4.5" fill="var(--danger)" />

        <rect x="286" y="76" width="214" height="106" rx="10" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.5" />
        <text x="302" y="100" fill="var(--ink-3)" font-family="Martian Mono, monospace" font-size="10">PYTHON DECIMAL KERNEL</text>
        <text x="302" y="128" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="15" font-weight="600">1.85x Gross Leverage</text>
        <text x="302" y="150" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="10.5">calc_2b0fc77b -&gt; evd_*</text>
        <text x="302" y="168" fill="var(--ink-2)" font-family="Martian Mono, monospace" font-size="9.5">SHA-256 content-addressed</text>
      </svg>`,
    },
    {
      stage: "Stage 02 / 05",
      formation: "3-Stream Parallel Analyst River",
      title: "02. Parallel Multi-Agent Fan-Out",
      body: "The Planner decomposes a peer credit question and LangGraph fans out isolated per-issuer specialist lanes via Send. Each Gemini analyst can only invoke policy-gated read tools scoped strictly to its assigned issuer (injected as_of, extra='forbid', max 4 calls per turn) before converging into structured peer synthesis.",
      example:
        "Comparing UPS, Vodafone, and Comcast launches three concurrent specialist lanes. The Vodafone analyst can inspect IFRS 20-F calculations for VOD only and cannot leak or mix Comcast US-GAAP figures across lanes.",
      svg: `<svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Illustrative example of Stage 02 LangGraph parallel per-issuer analyst fan-out">
        <rect x="0" y="0" width="520" height="260" rx="10" fill="var(--svg-bg)" />
        <text x="16" y="24" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE &middot; STAGE 02</text>

        <rect x="18" y="96" width="104" height="70" rx="8" fill="var(--svg-node)" stroke="var(--cobalt)" stroke-width="1.5" />
        <text x="32" y="124" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">PLANNER</text>
        <text x="32" y="144" fill="var(--cobalt)" font-family="Martian Mono, monospace" font-size="10">Send x3</text>

        <rect x="178" y="42" width="154" height="48" rx="8" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.3" />
        <text x="192" y="63" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">UPS &middot; US-GAAP</text>
        <text x="192" y="80" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="9.5">Scoped tools &le; 4 calls</text>

        <rect x="178" y="106" width="154" height="48" rx="8" fill="var(--svg-node)" stroke="var(--cobalt)" stroke-width="1.3" />
        <text x="192" y="127" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">VOD &middot; IFRS-20F</text>
        <text x="192" y="144" fill="var(--cobalt)" font-family="Martian Mono, monospace" font-size="9.5">Scoped tools &le; 4 calls</text>

        <rect x="178" y="170" width="154" height="48" rx="8" fill="var(--svg-node)" stroke="var(--amber)" stroke-width="1.3" />
        <text x="192" y="191" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">CMCSA &middot; US-GAAP</text>
        <text x="192" y="208" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="9.5">Scoped tools &le; 4 calls</text>

        <rect x="386" y="96" width="116" height="70" rx="8" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.5" />
        <text x="400" y="124" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">SYNTHESIS</text>
        <text x="400" y="144" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="10">Cited claims</text>

        <path d="M122 131 L178 66 M122 131 L178 130 M122 131 L178 194" stroke="var(--cobalt)" stroke-width="1.5" fill="none" />
        <path d="M332 66 L386 131 M332 130 L386 131 M332 194 L386 131" stroke="var(--emerald)" stroke-width="1.5" fill="none" />
      </svg>`,
    },
    {
      stage: "Stage 03 / 05",
      formation: "Orbital Verification Prism",
      title: "03. 9-Check Deterministic Verifier & Repair",
      body: "Pure Python independently audits every synthesized claim: calculation existence, exact Decimal recomputation at as_of, filing cutoff timestamps, issuer attribution, zero ungrounded prose numbers, and US-GAAP vs. IFRS comparability disclosures. Hard failures route through up to 2 bounded repair cycles.",
      example:
        "If a draft sentence mentions '3.4x net leverage' without a matching calc_* citation, the verifier rejects the claim and sends a targeted diagnostic back to repair (capped at 2 retries before failing closed).",
      svg: `<svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Illustrative example of Stage 03 9-check deterministic verifier and bounded repair loop">
        <rect x="0" y="0" width="520" height="260" rx="10" fill="var(--svg-bg)" />
        <text x="16" y="24" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE &middot; STAGE 03</text>

        <rect x="18" y="62" width="112" height="58" rx="8" fill="var(--svg-node)" stroke="var(--rule-strong)" stroke-width="1.3" />
        <text x="30" y="95" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">DRAFT CLAIMS</text>

        <rect x="172" y="42" width="180" height="100" rx="9" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.5" />
        <text x="186" y="66" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">9-CHECK VERIFIER</text>
        <text x="186" y="88" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="10">[ok] recompute_matches</text>
        <text x="186" y="106" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="10">[ok] within_as_of_cutoff</text>
        <text x="186" y="124" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="10">[ok] prose_numbers_cited</text>

        <rect x="394" y="62" width="108" height="58" rx="8" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.5" />
        <text x="412" y="95" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">VERIFIED</text>

        <rect x="190" y="182" width="144" height="48" rx="8" fill="var(--svg-node)" stroke="var(--amber)" stroke-width="1.4" />
        <text x="204" y="210" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">REPAIR (&le; 2)</text>

        <path d="M130 91 L172 91 M352 91 L394 91" stroke="var(--emerald)" stroke-width="1.8" />
        <path d="M286 142 L286 182 M190 206 Q92 206 74 120" stroke="var(--amber)" stroke-dasharray="4 4" stroke-width="1.5" fill="none" />
      </svg>`,
    },
    {
      stage: "Stage 04 / 05",
      formation: "Document RAG Vector Cloud",
      title: "04. Custom Document RAG & Portfolio Stress",
      body: "Upload credit memos or bond covenants in /rag (pre-seeded with 3 [SYNTHETIC SAMPLE] notes in memory) for 3-agent BM25 retrieval, risk extraction, and chunk-cited synthesis. In /portfolio, stress-test a 12-bond [SYNTHETIC PORTFOLIO] book with exact Decimal DV01, modified duration, and full-revaluation P&L.",
      example:
        "Applying a +100 bps parallel rate shock on the labelled [SYNTHETIC PORTFOLIO] recomputes every bond's clean price in Python Decimal, keeping USD and EUR books strictly separated with zero cross-currency blending.",
      svg: `<svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Illustrative example of Stage 04 Document RAG and Portfolio Stress engines">
        <rect x="0" y="0" width="520" height="260" rx="10" fill="var(--svg-bg)" />
        <text x="16" y="24" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE &middot; STAGE 04</text>

        <rect x="18" y="42" width="484" height="86" rx="9" fill="var(--svg-node)" stroke="var(--cobalt)" stroke-width="1.4" />
        <text x="34" y="68" fill="var(--cobalt)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">CUSTOM DOCUMENT RAG (/rag &middot; [SYNTHETIC SAMPLE])</text>
        <text x="34" y="92" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="10.5">Memos -&gt; Chunker (chk_*) -&gt; BM25 -&gt; 3-Agent Grounded Synthesis</text>
        <text x="34" y="112" fill="var(--ink-3)" font-family="Martian Mono, monospace" font-size="9.5">Retriever + Risk Extractor + Synthesizer with inline chunk citations</text>

        <rect x="18" y="148" width="484" height="86" rx="9" fill="var(--svg-node)" stroke="var(--amber)" stroke-width="1.4" />
        <text x="34" y="174" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">PORTFOLIO STRESS (/portfolio &middot; [SYNTHETIC PORTFOLIO])</text>
        <text x="34" y="198" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="10.5">+/-bps Rate &amp; Spread Shock -&gt; Exact Decimal DV01 &amp; Full-Reval P&amp;L</text>
        <text x="34" y="218" fill="var(--ink-3)" font-family="Martian Mono, monospace" font-size="9.5">12-bond book &middot; USD and EUR exposures reported separately</text>
      </svg>`,
    },
    {
      stage: "Stage 05 / 05",
      formation: "Approval Monolith",
      title: "05. Fail-Closed Human Approval Gate",
      body: "Verified drafts pause in WAITING_APPROVAL bound to an exact SHA-256 revision_hash. Approving via POST /v1/runs/{id}/approvals requires an Idempotency-Key and matching rev_<sha256> digest. If the underlying memo changed after review, stale approvals fail closed with HTTP 409 Conflict.",
      example:
        "A portfolio manager reviews rev_697c668b and clicks Approve. If another repair cycle had altered the memo to rev_9a14e20c in the meantime, the API rejects the stale sign-off with 409 Conflict instead of publishing unreviewed text.",
      svg: `<svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Illustrative example of Stage 05 fail-closed exact-revision SHA-256 human approval gate">
        <rect x="0" y="0" width="520" height="260" rx="10" fill="var(--svg-bg)" />
        <text x="16" y="24" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10" letter-spacing="0.08em">ILLUSTRATIVE EXAMPLE &middot; STAGE 05</text>

        <rect x="18" y="96" width="144" height="66" rx="8" fill="var(--svg-node)" stroke="var(--rule-strong)" stroke-width="1.3" />
        <text x="30" y="122" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11" font-weight="600">VERIFIED DRAFT</text>
        <text x="30" y="144" fill="var(--ink-2)" font-family="Martian Mono, monospace" font-size="10">rev_697c668b...</text>

        <rect x="202" y="84" width="124" height="90" rx="9" fill="var(--svg-node)" stroke="var(--amber)" stroke-width="1.5" />
        <text x="218" y="120" fill="var(--ink)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">HUMAN GATE</text>
        <text x="218" y="142" fill="var(--amber)" font-family="Martian Mono, monospace" font-size="10">hash === rev_</text>

        <rect x="368" y="48" width="134" height="58" rx="8" fill="var(--svg-node)" stroke="var(--emerald)" stroke-width="1.5" />
        <text x="390" y="81" fill="var(--emerald)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">PUBLISHED</text>

        <rect x="368" y="156" width="134" height="58" rx="8" fill="var(--svg-node)" stroke="var(--danger)" stroke-width="1.5" />
        <text x="382" y="189" fill="var(--danger)" font-family="Martian Mono, monospace" font-size="11.5" font-weight="600">409 CONFLICT</text>

        <path d="M162 129 L202 129" stroke="var(--ink-2)" stroke-width="1.6" />
        <path d="M326 114 L368 77" stroke="var(--emerald)" stroke-width="1.6" />
        <path d="M326 144 L368 185" stroke="var(--danger)" stroke-width="1.6" />
      </svg>`,
    },
  ];

  const archCopy = document.getElementById("arch-copy");
  const archSvg = document.getElementById("arch-svg");

  function renderStep(idx, morphNebula) {
    const s = STEPS[idx] || STEPS[0];
    if (archCopy) {
      archCopy.innerHTML = `
        <div>
          <div class="arch-stage-meta">
            <span class="eyebrow" style="margin:0">${s.stage}</span>
            <span class="mono" style="font-size:10.5px;color:var(--cobalt)">Nebula: ${s.formation}</span>
          </div>
          <h3>${s.title}</h3>
          <p class="arch-body">${s.body}</p>
        </div>
        <div class="concrete-example">
          <div class="concrete-label">Concrete Example</div>
          <p>${s.example}</p>
        </div>
      `;
    }
    if (archSvg) {
      archSvg.innerHTML = s.svg;
    }
    if (morphNebula && typeof setFormationOverride === "function") {
      setFormationOverride(idx);
    }
  }

  renderStep(0, false);

  document.querySelectorAll("#arch-tabs .pill-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#arch-tabs .pill-tab").forEach((b) => {
        b.setAttribute("aria-selected", "false");
      });
      btn.setAttribute("aria-selected", "true");
      renderStep(Number(btn.dataset.step), true);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Unified Full-App Router & Live Workbench Integration
  // ---------------------------------------------------------------------------
  const WORKBENCH_VIEWS = new Set([
    "research",
    "harness",
    "rag",
    "portfolio",
    "approvals",
    "traces",
    "issuers",
  ]);

  const overviewView = document.getElementById("overview-view");
  const workbenchView = document.getElementById("workbench-view");
  const workbenchMount = document.getElementById("workbench-mount");
  const appNavLinks = Array.from(document.querySelectorAll("#app-nav .app-nav-link"));

  let currentView = "overview";
  let workbenchInitialized = false;

  function ensureWorkbenchInit() {
    if (workbenchInitialized) return true;
    if (
      workbenchMount &&
      window.AegisWorkbench &&
      typeof window.AegisWorkbench.init === "function"
    ) {
      window.AegisWorkbench.init(workbenchMount, navigateToView);
      workbenchInitialized = true;
      return true;
    }
    return false;
  }

  function syncNavActive(view) {
    appNavLinks.forEach((link) => {
      const isMatch = link.dataset.nav === view;
      if (isMatch) {
        link.setAttribute("aria-current", "page");
        link.classList.add("is-active");
        if (typeof link.scrollIntoView === "function" && window.innerWidth <= 960) {
          link.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        }
      } else {
        link.removeAttribute("aria-current");
        link.classList.remove("is-active");
      }
    });
  }

  function resolveViewFromHash() {
    const raw = (window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
    if (WORKBENCH_VIEWS.has(raw)) return raw;
    return "overview";
  }

  function navigateToView(targetView, opts) {
    const options = opts || {};
    const normalized = WORKBENCH_VIEWS.has(targetView) ? targetView : "overview";
    const isWorkbench = normalized !== "overview";
    currentView = normalized;

    if (options.updateHash !== false) {
      const desiredHash = "#" + normalized;
      if (window.location.hash !== desiredHash) {
        try {
          window.history.pushState(null, "", desiredHash);
        } catch (_err) {
          window.location.hash = desiredHash;
        }
      }
    }

    if (overviewView) overviewView.hidden = isWorkbench;
    if (workbenchView) workbenchView.hidden = !isWorkbench;
    document.body.classList.toggle("in-workbench", isWorkbench);
    syncNavActive(normalized);

    if (isWorkbench) {
      const ready = ensureWorkbenchInit();
      if (ready && typeof window.AegisWorkbench.renderView === "function") {
        window.AegisWorkbench.renderView(normalized);
      } else if (workbenchMount) {
        workbenchMount.innerHTML = `
          <div class="wb-shell">
            <div class="wb-card">
              <div class="wb-card-title">Loading Aegis Workbench...</div>
              <p class="wb-subtitle">
                Initializing interactive workspace module for <code>#${normalized}</code>.
              </p>
            </div>
          </div>
        `;
      }
      if (options.scrollTop !== false) {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    } else if (options.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  // Bind all navigation links & workspace launcher cards
  document.addEventListener("click", (e) => {
    const trigger = e.target && e.target.closest ? e.target.closest("[data-nav]") : null;
    if (!trigger) return;
    const target = trigger.getAttribute("data-nav");
    if (!target) return;
    e.preventDefault();
    navigateToView(target);
  });

  window.addEventListener("hashchange", () => {
    const next = resolveViewFromHash();
    if (next !== currentView) {
      navigateToView(next, { updateHash: false });
    }
  });

  window.addEventListener("popstate", () => {
    const next = resolveViewFromHash();
    if (next !== currentView) {
      navigateToView(next, { updateHash: false });
    }
  });

  // Initialize workbench engine and render initial route
  ensureWorkbenchInit();
  const initialView = resolveViewFromHash();
  navigateToView(initialView, { updateHash: false, scrollTop: false });

  // ---------------------------------------------------------------------------
  // 4. Optional Run Locally & API Reference Modal
  // ---------------------------------------------------------------------------
  const localModal = document.getElementById("local-setup-modal");
  const closeLocalModalBtn = document.getElementById("close-local-modal");
  const setupTabPanel = document.getElementById("local-tab-setup");
  const apiTabPanel = document.getElementById("local-tab-api");
  let lastModalTrigger = null;

  function openLocalModal(initialTab) {
    if (!localModal) return;
    lastModalTrigger = document.activeElement;
    localModal.hidden = false;
    document.body.style.overflow = "hidden";
    if (initialTab) setModalTab(initialTab);
    if (closeLocalModalBtn) closeLocalModalBtn.focus();
  }

  function closeLocalModal() {
    if (!localModal || localModal.hidden) return;
    localModal.hidden = true;
    document.body.style.overflow = "";
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
  }

  function setModalTab(tabName) {
    const isApi = tabName === "api";
    if (setupTabPanel) setupTabPanel.hidden = isApi;
    if (apiTabPanel) apiTabPanel.hidden = !isApi;
    document.querySelectorAll("#local-modal-tabs .pill-tab").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.modalTab === (isApi ? "api" : "setup")));
    });
  }

  const topbarLocalBtn = document.getElementById("open-local-modal");
  if (topbarLocalBtn) {
    topbarLocalBtn.addEventListener("click", () => openLocalModal("setup"));
  }

  document.querySelectorAll("[data-open-local-modal]").forEach((btn) => {
    btn.addEventListener("click", () => openLocalModal("setup"));
  });

  if (closeLocalModalBtn) {
    closeLocalModalBtn.addEventListener("click", closeLocalModal);
  }

  if (localModal) {
    localModal.addEventListener("click", (e) => {
      if (e.target === localModal) closeLocalModal();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && localModal && !localModal.hidden) {
      closeLocalModal();
    }
  });

  document.querySelectorAll("#local-modal-tabs .pill-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      setModalTab(btn.dataset.modalTab || "setup");
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Filterable REST & SSE API Reference (inside Local Setup Modal)
  // ---------------------------------------------------------------------------
  const APIS = [
    ["GET", "/healthz", "kernel", "Liveness probe reporting runtime mode (live/fixture) and synthetic status."],
    ["GET", "/readyz", "kernel", "Readiness probe verifying PostgreSQL reachability and Alembic migration head."],
    ["GET", "/v1/issuers", "kernel", "List tracked credit issuers, accounting standards, and reporting currencies."],
    ["GET", "/v1/issuers/{id}/metrics?as_of=", "kernel", "8-period deterministic credit metrics with calculation_id links."],
    ["GET", "/v1/calculations/{id}", "kernel", "Full calculation formula, inputs, warnings, and evidence pointers."],
    ["GET", "/v1/evidence/{id}", "kernel", "Filing accession, XBRL concept, acceptance timestamp, and SEC source URL."],
    ["GET", "/v1/coverage?as_of=", "kernel", "Universe coverage, period completeness, and comparability notes."],
    ["POST", "/v1/runs", "runs", "Enqueue a durable multi-agent peer credit run (requires Idempotency-Key)."],
    ["GET", "/v1/runs/{id}/events", "runs", "Append-only SSE event stream honoring Last-Event-ID reconnect."],
    ["POST", "/v1/runs/{id}/approvals", "runs", "Approve or reject exact SHA-256 revision_hash (409 Conflict on stale revision)."],
    ["POST", "/v1/runs/{id}/cancel", "runs", "Request cooperative cancellation of an active multi-agent run."],
    ["GET", "/v1/portfolio", "portfolio", "Base valuation, modified duration, and DV01 for the [SYNTHETIC PORTFOLIO] book."],
    ["POST", "/v1/portfolio/stress", "portfolio", "Full-revaluation rate/spread shock and per-issuer override stress P&L."],
    ["GET / POST", "/v1/rag/documents", "rag", "List or ingest custom credit memos and covenants into content-addressed chunks."],
    ["POST", "/v1/rag/query", "rag", "Execute 3-agent Retriever -> Risk Extractor -> Grounded Synthesizer workflow."],
    ["GET / POST", "/v1/evals/benchmarks", "evals", "List or run paired Single-Agent vs Multi-Agent benchmarks (PLACEHOLDER SIMULATION)."],
    ["GET", "/v1/discovery/search?q=", "evals", "Search SEC EDGAR public company_tickers.json directory by ticker, name, or CIK."],
    ["POST", "/v1/discovery/ingest", "evals", "Preview SEC EDGAR submissions and companyfacts for a discovered public issuer."],
  ];

  const apiBody = document.getElementById("api-body");

  function methodClass(m) {
    if (m === "GET") return "method method-get";
    if (m === "POST") return "method method-post";
    return "method method-both";
  }

  function renderApi(cat) {
    if (!apiBody) return;
    apiBody.innerHTML = APIS.filter((r) => cat === "all" || r[2] === cat)
      .map(
        ([m, p, c, d]) =>
          `<tr><td><span class="${methodClass(m)}">${m}</span></td><td class="mono api-path">${p}</td><td class="mono api-domain">${c}</td><td class="api-desc">${d}</td></tr>`
      )
      .join("");
  }

  renderApi("all");

  document.querySelectorAll("#api-tabs .pill-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#api-tabs .pill-tab").forEach((b) => {
        b.setAttribute("aria-selected", "false");
      });
      btn.setAttribute("aria-selected", "true");
      renderApi(btn.dataset.cat || "all");
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Copy Quickstart Commands Button
  // ---------------------------------------------------------------------------
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.copy || "");
      if (!target) return;
      const text = target.textContent || "";
      navigator.clipboard.writeText(text).then(() => {
        const original = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = original;
        }, 1500);
      });
    });
  });
})();
