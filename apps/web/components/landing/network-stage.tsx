"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MutableRefObject } from "react";
import * as THREE from "three";

/** Static SVG film grain (inline data URI, zero external network requests). */
const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .9 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

const PALETTE = {
  ink: 0x050608,
  bone: 0xedeae3,
  mint: 0x45e0bc,
  pool: 0x6c9cff,
  amber: 0xffb020,
  grid: 0x1a202b,
  hazeCalm: new THREE.Color(0x141a24),
  hazeWarm: new THREE.Color(0x29110a),
} as const;

type CameraKeyframe = {
  t: number;
  pos: THREE.Vector3;
  look: THREE.Vector3;
};

const KEYFRAMES: readonly CameraKeyframe[] = [
  // Ch 0: Wide establishing hero shot slightly angled above the full lattice
  { t: 0.0, pos: new THREE.Vector3(3.4, 2.3, 9.2), look: new THREE.Vector3(-0.6, -0.35, -4.6) },
  // Ch 1: Glide into the 4 parallel analyst fan-out lanes
  { t: 0.25, pos: new THREE.Vector3(-2.9, 1.25, 2.5), look: new THREE.Vector3(0.45, -0.1, -3.4) },
  // Ch 2: Orbit around the deterministic verifier & amber repair loop
  { t: 0.5, pos: new THREE.Vector3(4.3, 0.95, -4.4), look: new THREE.Vector3(0.0, 0.05, -8.1) },
  // Ch 3: Pull into the custom Document RAG & portfolio intelligence cluster
  { t: 0.75, pos: new THREE.Vector3(6.9, 1.55, -1.1), look: new THREE.Vector3(3.75, 0.25, -4.1) },
  // Ch 4: Dramatic low-angle ascent framing the Human Approval Gate monolith
  { t: 1.0, pos: new THREE.Vector3(-2.4, -1.5, -8.3), look: new THREE.Vector3(0.0, 0.75, -13.2) },
];

function sampleCamera(progress: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
  const clamped = Math.max(0, Math.min(1, progress));
  let idx = 0;
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (clamped >= KEYFRAMES[i].t) idx = i;
  }
  const a = KEYFRAMES[idx];
  const b = KEYFRAMES[Math.min(idx + 1, KEYFRAMES.length - 1)];
  const span = Math.max(0.0001, b.t - a.t);
  const raw = Math.max(0, Math.min(1, (clamped - a.t) / span));
  // Smoothstep for cinematic ease between chapters
  const u = raw * raw * (3 - 2 * raw);
  outPos.lerpVectors(a.pos, b.pos, u);
  outLook.lerpVectors(a.look, b.look, u);
}

let cachedWebGL: boolean | null = null;

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  if (cachedWebGL !== null) return cachedWebGL;
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      testCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ??
      testCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    if (!gl) {
      cachedWebGL = false;
      return false;
    }
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    cachedWebGL = true;
    return true;
  } catch {
    cachedWebGL = false;
    return false;
  }
}

function subscribeReducedMotion(callback: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeNoop(): () => void {
  return () => {};
}

type SignalRunner = {
  curve: THREE.CatmullRomCurve3;
  offset: number;
  speed: number;
  color: THREE.Color;
};

/** Full-bleed static SVG orchestration lattice for reduced-motion or no-WebGL environments. */
function StaticOrchestrationFallback() {
  return (
    <div
      data-testid="constellation-svg-fallback"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050608]"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 62% at 62% 38%, rgba(20, 26, 36, 0.92) 0%, rgba(5, 6, 8, 0.98) 68%), linear-gradient(180deg, #050608 0%, #090b0f 100%)",
        }}
      />
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-90"
      >
        <defs>
          <linearGradient id="aegis-lane-mint" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#EDEAE3" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#45E0BC" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#EDEAE3" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="aegis-lane-pool" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#EDEAE3" stopOpacity="0.4" />
            <stop offset="55%" stopColor="#6C9CFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#EDEAE3" stopOpacity="0.5" />
          </linearGradient>
          <linearGradient id="aegis-amber-loop" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFB020" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FFB020" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        {/* Perspective architectural grid */}
        <g stroke="#1A202B" strokeWidth="1" opacity="0.55">
          <line x1="120" y1="680" x2="1320" y2="680" />
          <line x1="210" y1="590" x2="1230" y2="590" />
          <line x1="300" y1="510" x2="1140" y2="510" />
          <line x1="390" y1="440" x2="1050" y2="440" />
          <line x1="260" y1="740" x2="540" y2="380" />
          <line x1="560" y1="740" x2="680" y2="380" />
          <line x1="880" y1="740" x2="760" y2="380" />
          <line x1="1180" y1="740" x2="900" y2="380" />
        </g>

        {/* Layer 1: 4 parallel analyst lanes */}
        <g fill="none" strokeWidth="1.5">
          <path d="M 220 320 C 420 210, 620 205, 890 360" stroke="url(#aegis-lane-mint)" />
          <path d="M 220 320 C 430 280, 650 285, 890 360" stroke="url(#aegis-lane-mint)" />
          <path d="M 220 320 C 440 370, 660 390, 890 360" stroke="url(#aegis-lane-mint)" />
          <path d="M 220 320 C 460 455, 700 470, 890 360" stroke="url(#aegis-lane-pool)" />
        </g>

        {/* Layer 2: Amber repair feedback orbit */}
        <ellipse
          cx="890"
          cy="360"
          rx="112"
          ry="54"
          transform="rotate(-16 890 360)"
          fill="none"
          stroke="url(#aegis-amber-loop)"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Layer 2 -> Layer 3 Gate line */}
        <line x1="890" y1="360" x2="1220" y2="300" stroke="#EDEAE3" strokeWidth="1.6" opacity="0.7" />

        {/* Layer 0: Ingestion hub */}
        <g>
          <circle cx="220" cy="320" r="8" fill="#EDEAE3" />
          <circle cx="220" cy="320" r="22" fill="none" stroke="#EDEAE3" strokeOpacity="0.32" />
          <text x="195" y="286" fill="#A8A69F" fontSize="11" fontFamily="monospace">
            INGEST / AS-OF
          </text>
        </g>

        {/* Layer 1: Parallel lane nodes */}
        <g fontFamily="monospace" fontSize="11">
          <circle cx="535" cy="222" r="5" fill="#45E0BC" />
          <text x="548" y="218" fill="#EDEAE3">UPS</text>
          <circle cx="560" cy="288" r="5" fill="#45E0BC" />
          <text x="573" y="284" fill="#EDEAE3">VOD</text>
          <circle cx="570" cy="382" r="5" fill="#45E0BC" />
          <text x="583" y="378" fill="#EDEAE3">CMCSA</text>
          <circle cx="600" cy="452" r="5.5" fill="#6C9CFF" />
          <text x="614" y="448" fill="#EDEAE3">RAG</text>
        </g>

        {/* Layer 2: Verification octahedron */}
        <g transform="translate(890 360)">
          <polygon points="0,-34 28,0 0,34 -28,0" fill="#141A24" stroke="#EDEAE3" strokeWidth="1.4" />
          <polygon points="0,-18 15,0 0,18 -15,0" fill="none" stroke="#45E0BC" strokeWidth="1" opacity="0.85" />
          <circle cx="92" cy="-28" r="4" fill="#FFB020" />
          <text x="-40" y="56" fill="#A8A69F" fontSize="11" fontFamily="monospace">
            VERIFY / REPAIR
          </text>
        </g>

        {/* Layer 3: Human approval monolith */}
        <g transform="translate(1220 300)">
          <rect x="-11" y="-44" width="22" height="88" fill="#EDEAE3" fillOpacity="0.92" />
          <rect x="-19" y="-54" width="38" height="108" fill="none" stroke="#EDEAE3" strokeOpacity="0.35" />
          <text x="-46" y="76" fill="#EDEAE3" fontSize="11" fontFamily="monospace">
            APPROVAL GATE
          </text>
        </g>
      </svg>
    </div>
  );
}

export function NetworkStage({ progressRef }: { progressRef: MutableRefObject<number> }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(false);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [paused, setPaused] = useState(false);
  const [glFailed, setGlFailed] = useState(false);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
  const webglSupported = useSyncExternalStore(subscribeNoop, detectWebGL, () => true);
  const fallback = reducedMotion || !webglSupported || glFailed;

  const toggleMotion = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  useEffect(() => {
    if (fallback) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setGlFailed(true));
      return;
    }

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(PALETTE.ink, 1);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(PALETTE.ink, 0.036);

    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 80);
    const currentPos = KEYFRAMES[0].pos.clone();
    const currentLook = KEYFRAMES[0].look.clone();
    const targetPos = KEYFRAMES[0].pos.clone();
    const targetLook = KEYFRAMES[0].look.clone();
    camera.position.copy(currentPos);
    camera.lookAt(currentLook);

    // ------------------------------------------------------------------
    // 1. Atmospheric Horizon Glow Plane (shifts #141A24 -> #29110A in Ch 2)
    // ------------------------------------------------------------------
    const horizonUniforms = {
      uHeat: { value: 0 },
      uCalm: { value: PALETTE.hazeCalm.clone() },
      uWarm: { value: PALETTE.hazeWarm.clone() },
      uInk: { value: new THREE.Color(PALETTE.ink) },
    };
    const horizonMat = track(
      new THREE.ShaderMaterial({
        depthWrite: false,
        uniforms: horizonUniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uHeat;
          uniform vec3 uCalm;
          uniform vec3 uWarm;
          uniform vec3 uInk;
          void main() {
            vec2 p = vUv - vec2(0.55, 0.48);
            p.x *= 0.65;
            float dist = length(p);
            float glow = smoothstep(0.68, 0.0, dist);
            vec3 haze = mix(uCalm, uWarm, uHeat);
            vec3 col = mix(uInk, haze, glow * (0.85 + 0.25 * uHeat));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const horizonPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(58, 30)), horizonMat);
    horizonPlane.position.set(0, 1.2, -23.5);
    scene.add(horizonPlane);

    // ------------------------------------------------------------------
    // 2. Architectural Ground Lattice (subtle spatial anchor at y = -3.3)
    // ------------------------------------------------------------------
    const gridPts: number[] = [];
    const gridY = -3.3;
    for (let x = -12; x <= 12; x += 2) {
      gridPts.push(x, gridY, 6, x, gridY, -18);
    }
    for (let z = 6; z >= -18; z -= 2) {
      gridPts.push(-12, gridY, z, 12, gridY, z);
    }
    const gridGeo = track(new THREE.BufferGeometry());
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3));
    const gridMat = track(
      new THREE.LineBasicMaterial({ color: PALETTE.grid, transparent: true, opacity: 0.36 }),
    );
    scene.add(new THREE.LineSegments(gridGeo, gridMat));

    // ------------------------------------------------------------------
    // 3. Layer 0: Ingestion & Signal Hub (z ≈ +3.6)
    // ------------------------------------------------------------------
    const ingestOrigin = new THREE.Vector3(0, 0.25, 3.6);
    const boneMat = track(new THREE.MeshBasicMaterial({ color: PALETTE.bone }));
    const boneWireMat = track(
      new THREE.MeshBasicMaterial({ color: PALETTE.bone, wireframe: true, transparent: true, opacity: 0.32 }),
    );
    const ingestHub = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.32, 0)), boneMat);
    ingestHub.position.copy(ingestOrigin);
    scene.add(ingestHub);

    const ingestRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.72, 0.012, 8, 48)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.35 })),
    );
    ingestRing.position.copy(ingestOrigin);
    ingestRing.rotation.x = Math.PI * 0.42;
    scene.add(ingestRing);

    const satelliteLines: number[] = [];
    const satGeo = track(new THREE.BoxGeometry(0.11, 0.11, 0.11));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.35;
      const sx = Math.cos(a) * 1.45;
      const sy = ingestOrigin.y + Math.sin(a) * 0.78;
      const sz = ingestOrigin.z + 0.45 + (i % 2) * 0.25;
      const sat = new THREE.Mesh(satGeo, boneMat);
      sat.position.set(sx, sy, sz);
      scene.add(sat);
      satelliteLines.push(sx, sy, sz, ingestOrigin.x, ingestOrigin.y, ingestOrigin.z);
    }
    const satLineGeo = track(new THREE.BufferGeometry());
    satLineGeo.setAttribute("position", new THREE.Float32BufferAttribute(satelliteLines, 3));
    scene.add(
      new THREE.LineSegments(
        satLineGeo,
        track(new THREE.LineBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.28 })),
      ),
    );

    // ------------------------------------------------------------------
    // 4. Layer 1: 4 Parallel Analyst Fan-Out Lanes (UPS, VOD, CMCSA, RAG)
    // ------------------------------------------------------------------
    const verifierCenter = new THREE.Vector3(0, 0.0, -8.1);
    const laneConfigs = [
      { id: "UPS", x: -4.1, y: 0.85, color: PALETTE.mint },
      { id: "VOD", x: -1.45, y: -0.45, color: PALETTE.mint },
      { id: "CMCSA", x: 1.45, y: 0.6, color: PALETTE.mint },
      { id: "RAG", x: 4.15, y: 0.1, color: PALETTE.pool },
    ] as const;

    const signalRunners: SignalRunner[] = [];
    const nodeGeo = track(new THREE.OctahedronGeometry(0.15, 0));
    const ribLines: number[] = [];

    for (let li = 0; li < laneConfigs.length; li++) {
      const cfg = laneConfigs[li];
      const p0 = ingestOrigin.clone();
      const p1 = new THREE.Vector3(cfg.x * 0.62, cfg.y * 0.65 + 0.2, 0.6);
      const p2 = new THREE.Vector3(cfg.x, cfg.y, -2.5);
      const p3 = new THREE.Vector3(cfg.x * 0.72, cfg.y * 0.55 - 0.1, -5.4);
      const p4 = verifierCenter.clone();
      const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);

      // Primary glowing filament ribbon
      const tubeGeo = track(new THREE.TubeGeometry(curve, 64, 0.022, 6, false));
      const tubeMat = track(
        new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.72 }),
      );
      scene.add(new THREE.Mesh(tubeGeo, tubeMat));

      // Subtle parallel ghost rail offset slightly in Y
      const ghostPts = curve.getPoints(48).map((pt) => new THREE.Vector3(pt.x, pt.y - 0.14, pt.z));
      const ghostGeo = track(new THREE.BufferGeometry().setFromPoints(ghostPts));
      const ghostMat = track(
        new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.22 }),
      );
      scene.add(new THREE.Line(ghostGeo, ghostMat));

      // Analyst checkpoint nodes along the lane
      const nMat = track(new THREE.MeshBasicMaterial({ color: cfg.color }));
      for (const u of [0.34, 0.54, 0.74]) {
        const pt = curve.getPoint(u);
        const m = new THREE.Mesh(nodeGeo, nMat);
        m.position.copy(pt);
        scene.add(m);
        // Subtle vertical drop rib to the floor grid
        ribLines.push(pt.x, pt.y, pt.z, pt.x, gridY, pt.z);
      }

      // Luminous signal particles streaming continuously along each lane
      const col = new THREE.Color(cfg.color);
      for (let k = 0; k < 5; k++) {
        signalRunners.push({
          curve,
          offset: (k / 5 + li * 0.17) % 1,
          speed: 0.16 + li * 0.018,
          color: col,
        });
      }
    }

    // Custom Document RAG cluster around the RAG lane (x ≈ +4.15, z ≈ -4.0)
    const ragCenter = new THREE.Vector3(4.15, 0.25, -4.0);
    const ragEdges: number[] = [];
    const ragNodeGeo = track(new THREE.BoxGeometry(0.12, 0.12, 0.12));
    const ragNodeMat = track(new THREE.MeshBasicMaterial({ color: PALETTE.pool }));
    for (let i = 0; i < 10; i++) {
      const theta = (i / 10) * Math.PI * 2;
      const phi = (i % 3 - 1) * 0.55;
      const r = 1.05 + (i % 2) * 0.45;
      const rx = ragCenter.x + Math.cos(theta) * r;
      const ry = ragCenter.y + Math.sin(phi) * 0.9;
      const rz = ragCenter.z + Math.sin(theta) * r;
      const node = new THREE.Mesh(ragNodeGeo, i % 3 === 0 ? boneMat : ragNodeMat);
      node.position.set(rx, ry, rz);
      scene.add(node);
      ragEdges.push(ragCenter.x, ragCenter.y, ragCenter.z, rx, ry, rz);
    }
    const ragEdgeGeo = track(new THREE.BufferGeometry());
    ragEdgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(ragEdges, 3));
    scene.add(
      new THREE.LineSegments(
        ragEdgeGeo,
        track(new THREE.LineBasicMaterial({ color: PALETTE.pool, transparent: true, opacity: 0.34 })),
      ),
    );

    // Subtle vertical ribs to floor
    const ribGeo = track(new THREE.BufferGeometry());
    ribGeo.setAttribute("position", new THREE.Float32BufferAttribute(ribLines, 3));
    scene.add(
      new THREE.LineSegments(
        ribGeo,
        track(new THREE.LineBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.08 })),
      ),
    );

    // ------------------------------------------------------------------
    // 5. Layer 2: Deterministic Verification Core & Amber Repair Loop
    // ------------------------------------------------------------------
    const verifierGroup = new THREE.Group();
    verifierGroup.position.copy(verifierCenter);
    scene.add(verifierGroup);

    const coreOuter = new THREE.Mesh(track(new THREE.OctahedronGeometry(1.1, 0)), boneWireMat);
    const coreInner = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.56, 0)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.mint, wireframe: true, transparent: true, opacity: 0.65 })),
    );
    const coreRingA = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.55, 0.015, 8, 64)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.38 })),
    );
    coreRingA.rotation.x = Math.PI * 0.45;
    const coreRingB = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.85, 0.012, 8, 64)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.mint, transparent: true, opacity: 0.28 })),
    );
    coreRingB.rotation.y = Math.PI * 0.35;
    coreRingB.rotation.x = Math.PI * 0.18;
    verifierGroup.add(coreOuter, coreInner, coreRingA, coreRingB);

    // Orbital Amber Repair Feedback Loop curving around the verification core
    const repairPts: THREE.Vector3[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      repairPts.push(
        new THREE.Vector3(
          verifierCenter.x + Math.cos(a) * 2.25,
          verifierCenter.y + Math.sin(a) * 0.95,
          verifierCenter.z + Math.sin(a) * 1.45,
        ),
      );
    }
    const repairCurve = new THREE.CatmullRomCurve3(repairPts, true);
    const repairTube = new THREE.Mesh(
      track(new THREE.TubeGeometry(repairCurve, 72, 0.02, 6, true)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.82 })),
    );
    scene.add(repairTube);

    const amberColor = new THREE.Color(PALETTE.amber);
    for (let k = 0; k < 6; k++) {
      signalRunners.push({
        curve: repairCurve,
        offset: k / 6,
        speed: 0.22,
        color: amberColor,
      });
    }

    // ------------------------------------------------------------------
    // 6. Layer 3: Fail-Closed Human Approval Gate Monolith (z = -13.4)
    // ------------------------------------------------------------------
    const gatePos = new THREE.Vector3(0, 0.55, -13.4);
    const gateCurve = new THREE.CatmullRomCurve3([
      verifierCenter.clone(),
      new THREE.Vector3(0, 0.25, -10.8),
      gatePos.clone(),
    ]);
    scene.add(
      new THREE.Mesh(
        track(new THREE.TubeGeometry(gateCurve, 32, 0.026, 6, false)),
        track(new THREE.MeshBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.78 })),
      ),
    );
    const boneColor = new THREE.Color(PALETTE.bone);
    for (let k = 0; k < 3; k++) {
      signalRunners.push({ curve: gateCurve, offset: k / 3, speed: 0.25, color: boneColor });
    }

    const monolithGroup = new THREE.Group();
    monolithGroup.position.copy(gatePos);
    scene.add(monolithGroup);

    const monolithCore = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.62, 3.1, 0.22)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.bone })),
    );
    const monolithFrame = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.1, 3.65, 0.58)),
      boneWireMat,
    );
    const monolithHalo = new THREE.Mesh(
      track(new THREE.TorusGeometry(2.25, 0.014, 8, 64)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.bone, transparent: true, opacity: 0.26 })),
    );
    monolithGroup.add(monolithCore, monolithFrame, monolithHalo);

    // ------------------------------------------------------------------
    // 7. Animated Luminous Signal Particles (single THREE.Points draw call)
    // ------------------------------------------------------------------
    const particleCount = signalRunners.length;
    const particlePositions = new Float32Array(particleCount * 3);
    const particleColors = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const c = signalRunners[i].color;
      particleColors[i * 3] = c.r;
      particleColors[i * 3 + 1] = c.g;
      particleColors[i * 3 + 2] = c.b;
    }
    const particleGeo = track(new THREE.BufferGeometry());
    particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(particleColors, 3));

    const particleMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        vertexShader: `
          varying vec3 vColor;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(24.0 / -mvPosition.z, 3.5, 11.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float alpha = smoothstep(0.5, 0.05, d);
            gl_FragColor = vec4(vColor, alpha);
          }
        `,
      }),
    );
    scene.add(new THREE.Points(particleGeo, particleMat));

    // ------------------------------------------------------------------
    // 8. Listeners & RAF Loop (zero React state updates per frame)
    // ------------------------------------------------------------------
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = e.clientX / window.innerWidth - 0.5;
      pointerRef.current.y = e.clientY / window.innerHeight - 0.5;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setGlFailed(true);
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    canvas.addEventListener("webglcontextlost", onContextLost);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    const smoothPointer = { x: 0, y: 0 };
    const tmpVec = new THREE.Vector3();

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!pausedRef.current) {
        elapsed += dt;
      }

      // Scroll-choreographed camera interpolation + damped pointer parallax
      const progress = progressRef.current;
      sampleCamera(progress, targetPos, targetLook);

      const pDamp = 1 - Math.exp(-4.5 * dt);
      smoothPointer.x += (pointerRef.current.x - smoothPointer.x) * pDamp;
      smoothPointer.y += (pointerRef.current.y - smoothPointer.y) * pDamp;

      targetPos.x += smoothPointer.x * 0.9;
      targetPos.y -= smoothPointer.y * 0.55;

      const camDamp = 1 - Math.exp(-5.5 * dt);
      currentPos.lerp(targetPos, camDamp);
      currentLook.lerp(targetLook, camDamp);
      camera.position.copy(currentPos);
      camera.lookAt(currentLook);

      // Horizon warms subtly around Chapter 2 (progress ≈ 0.50)
      const heatTarget = Math.exp(-Math.pow((progress - 0.5) / 0.19, 2));
      horizonUniforms.uHeat.value += (heatTarget - horizonUniforms.uHeat.value) * camDamp;

      // Subtle sculptural rotation of verifier & ingestion rings
      if (!pausedRef.current) {
        coreOuter.rotation.y = elapsed * 0.24;
        coreInner.rotation.y = -elapsed * 0.36;
        coreInner.rotation.x = elapsed * 0.14;
        coreRingA.rotation.z = elapsed * 0.18;
        coreRingB.rotation.z = -elapsed * 0.15;
        ingestRing.rotation.z = elapsed * 0.22;
        monolithHalo.rotation.z = elapsed * 0.08;
      }

      // Advance luminous signal particles along filaments
      const posAttr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const runner = signalRunners[i];
        const raw = (runner.offset + elapsed * runner.speed) % 1;
        const u = Math.min(0.9999, Math.max(0, raw < 0 ? raw + 1 : raw));
        runner.curve.getPointAt(u, tmpVec);
        posAttr.setXYZ(i, tmpVec.x, tmpVec.y, tmpVec.z);
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
    };
  }, [fallback, progressRef]);

  return (
    <>
      {fallback ? (
        <StaticOrchestrationFallback />
      ) : (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 block h-full w-full bg-[#050608]"
        />
      )}

      {/* Atmospheric vignette + bottom-left editorial contrast scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            "radial-gradient(125% 95% at 58% 42%, transparent 45%, rgba(5, 6, 8, 0.78) 100%), linear-gradient(15deg, rgba(5, 6, 8, 0.88) 0%, rgba(5, 6, 8, 0.38) 42%, transparent 70%)",
        }}
      />

      {/* Subtle 5% static film grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2] opacity-[0.055]"
        style={{ backgroundImage: GRAIN_DATA_URI, backgroundRepeat: "repeat" }}
      />

      {/* WCAG 2.2.2 Pause / Play motion control (only when live WebGL is active) */}
      {!fallback ? (
        <button
          type="button"
          onClick={toggleMotion}
          className="fixed bottom-12 right-5 z-30 inline-flex items-center gap-2 rounded-[2px] border border-[#23272E] bg-[#050608]/85 px-3 py-1.5 font-mono text-[11px] tracking-wide text-[#EDEAE3] backdrop-blur-sm transition-[border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EDEAE3]"
        >
          <span
            aria-hidden="true"
            className={paused ? "h-1.5 w-1.5 rounded-full bg-[#FFB020]" : "h-1.5 w-1.5 rounded-full bg-[#45E0BC]"}
          />
          {paused ? "Play motion" : "Pause motion"}
        </button>
      ) : null}
    </>
  );
}
