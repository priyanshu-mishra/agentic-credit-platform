"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MutableRefObject } from "react";
import * as THREE from "three";

/** Static SVG film grain (inline data URI, zero external network requests). */
const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .9 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

const PARTICLE_COUNT = 2400;
const DAMP_60HZ = 0.075;

export type StageNudge = {
  x: number;
  y: number;
  z: number;
};

type ThemePalette = {
  bgHex: number;
  bgCss: string;
  cobalt: THREE.Color;
  emerald: THREE.Color;
  bone: THREE.Color;
  amber: THREE.Color;
  red: THREE.Color;
  hazeCalm: THREE.Color;
  hazeWarm: THREE.Color;
  gridColor: THREE.Color;
  gridOpacity: number;
  datumOpacity: number;
  filamentOpacityScale: number;
  constellationOpacity: number;
};

const DARK_PALETTE: ThemePalette = {
  bgHex: 0x050608,
  bgCss: "#050608",
  cobalt: new THREE.Color(0x38bdf8),
  emerald: new THREE.Color(0x34d399),
  bone: new THREE.Color(0xf0ece4),
  amber: new THREE.Color(0xf59e0b),
  red: new THREE.Color(0xf87171),
  hazeCalm: new THREE.Color(0x131c2b),
  hazeWarm: new THREE.Color(0x2b150b),
  gridColor: new THREE.Color(0xf0ece4),
  gridOpacity: 0.065,
  datumOpacity: 0.06,
  filamentOpacityScale: 1.0,
  constellationOpacity: 0.24,
};

const LIGHT_PALETTE: ThemePalette = {
  bgHex: 0xf7f5f0,
  bgCss: "#F7F5F0",
  cobalt: new THREE.Color(0x1d4ed8),
  emerald: new THREE.Color(0x0d9488),
  bone: new THREE.Color(0x0d1b2a),
  amber: new THREE.Color(0xd97706),
  red: new THREE.Color(0xdc2626),
  hazeCalm: new THREE.Color(0xe7e1d5),
  hazeWarm: new THREE.Color(0xf2e0c8),
  gridColor: new THREE.Color(0x0d1b2a),
  gridOpacity: 0.075,
  datumOpacity: 0.07,
  filamentOpacityScale: 1.35,
  constellationOpacity: 0.28,
};

type CameraKeyframe = {
  t: number;
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
};

/**
 * 5 cinematic camera keyframes synchronized with the 5 morphing particle formations.
 */
const KEYFRAMES: readonly CameraKeyframe[] = [
  // Ch 0: Stratified Filing Lattice, wide angled hero shot
  {
    t: 0.0,
    pos: new THREE.Vector3(0.0, 3.6, 12.2),
    look: new THREE.Vector3(0.0, 0.15, -0.4),
    fov: 46,
  },
  // Ch 1: 3-Stream Parallel Analyst River, low sweeping tracking angle
  {
    t: 0.25,
    pos: new THREE.Vector3(-5.0, 1.3, 8.6),
    look: new THREE.Vector3(1.1, 0.0, -1.6),
    fov: 50,
  },
  // Ch 2: Orbital Verification Prism & Amber Repair Shockwave, close orbital angle
  {
    t: 0.5,
    pos: new THREE.Vector3(4.5, 2.5, 7.5),
    look: new THREE.Vector3(0.0, 0.2, -1.0),
    fov: 44,
  },
  // Ch 3: Document RAG Semantic Vector Cloud & Swarm Clusters, elevated angle
  {
    t: 0.75,
    pos: new THREE.Vector3(-3.7, 5.2, 9.4),
    look: new THREE.Vector3(0.5, -0.35, -1.2),
    fov: 52,
  },
  // Ch 4: Converged Approval Monolith + Halo, low-angle upward ascent
  {
    t: 1.0,
    pos: new THREE.Vector3(1.8, -1.7, 9.0),
    look: new THREE.Vector3(0.0, 1.4, 0.0),
    fov: 45,
  },
];

function sampleCamera(
  progress: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3,
): number {
  const clamped = Math.max(0, Math.min(1, progress));
  let idx = 0;
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (clamped >= KEYFRAMES[i].t) idx = i;
  }
  const a = KEYFRAMES[idx];
  const b = KEYFRAMES[Math.min(idx + 1, KEYFRAMES.length - 1)];
  const span = Math.max(0.0001, b.t - a.t);
  const raw = Math.max(0, Math.min(1, (clamped - a.t) / span));
  const u = raw * raw * (3 - 2 * raw);
  outPos.lerpVectors(a.pos, b.pos, u);
  outLook.lerpVectors(a.look, b.look, u);
  return a.fov + (b.fov - a.fov) * u;
}

/** Deterministic Mulberry32 PRNG (zero Math.random() in render or scene init). */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Formation = {
  positions: Float32Array;
  colorsDark: Float32Array;
  colorsLight: Float32Array;
};

type FormationBank = {
  formations: readonly Formation[];
  phases: Float32Array;
  sizes: Float32Array;
  riverLane: Uint8Array;
  prismRole: Uint8Array;
};

function setColorAt(arr: Float32Array, index: number, c: THREE.Color, brightness = 1): void {
  const o = index * 3;
  arr[o] = Math.min(1, c.r * brightness);
  arr[o + 1] = Math.min(1, c.g * brightness);
  arr[o + 2] = Math.min(1, c.b * brightness);
}

function buildFormationBank(): FormationBank {
  const rng = createRng(0xae615010);

  const formations: Formation[] = Array.from({ length: 5 }, () => ({
    positions: new Float32Array(PARTICLE_COUNT * 3),
    colorsDark: new Float32Array(PARTICLE_COUNT * 3),
    colorsLight: new Float32Array(PARTICLE_COUNT * 3),
  }));

  const phases = new Float32Array(PARTICLE_COUNT);
  const sizes = new Float32Array(PARTICLE_COUNT);
  const riverLane = new Uint8Array(PARTICLE_COUNT);
  const prismRole = new Uint8Array(PARTICLE_COUNT);

  // Octahedron wireframe vertices & edges for Ch 2
  const octR = 3.05;
  const octVerts: readonly [number, number, number][] = [
    [0, octR, 0],
    [0, -octR, 0],
    [octR, 0, 0],
    [-octR, 0, 0],
    [0, 0, octR],
    [0, 0, -octR],
  ];
  const octEdges: readonly [number, number][] = [
    [0, 2],
    [0, 3],
    [0, 4],
    [0, 5],
    [1, 2],
    [1, 3],
    [1, 4],
    [1, 5],
    [2, 4],
    [4, 3],
    [3, 5],
    [5, 2],
  ];

  // 4 semantic RAG cluster centroids for Ch 3
  const ragClusters: readonly {
    cx: number;
    cy: number;
    cz: number;
    r: number;
    key: "cobalt" | "emerald" | "bone" | "amber";
    secKey: "cobalt" | "emerald" | "bone";
  }[] = [
    { cx: -4.6, cy: 1.5, cz: -1.9, r: 1.9, key: "cobalt", secKey: "bone" },
    { cx: 4.5, cy: 1.8, cz: -2.6, r: 2.0, key: "emerald", secKey: "cobalt" },
    { cx: -2.9, cy: -1.6, cz: 1.4, r: 1.75, key: "bone", secKey: "cobalt" },
    { cx: 3.5, cy: -1.35, cz: 1.0, r: 1.8, key: "amber", secKey: "emerald" },
  ];
  const ragBridges: readonly [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [0, 3],
    [1, 2],
  ];

  const tmpDark = new THREE.Color();
  const tmpLight = new THREE.Color();

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const o = i * 3;
    phases[i] = rng() * Math.PI * 2;
    // Richer size hierarchy with occasional luminous anchor stars
    const isHubStar = rng() < 0.065;
    sizes[i] = isHubStar ? 1.65 + rng() * 0.7 : 0.85 + rng() * 0.98;

    // ------------------------------------------------------------------
    // Ch 0 (t = 0.0): Stratified Filing Lattice (3 horizontal XBRL planes)
    // ------------------------------------------------------------------
    {
      const f = formations[0];
      if (i < 1050) {
        const cols = 42;
        const rows = 25;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const gx = (col / (cols - 1) - 0.5) * 17.6 + (rng() - 0.5) * 0.16;
        const gz = (row / (rows - 1) - 0.5) * 12.6 - 1.3 + (rng() - 0.5) * 0.16;
        const gy = -1.85 + Math.sin(gx * 0.34 + gz * 0.24) * 0.14 + (rng() - 0.5) * 0.12;
        f.positions[o] = gx;
        f.positions[o + 1] = gy;
        f.positions[o + 2] = gz;
        const isCobaltNode = (col + row) % 7 === 0;
        const bright = 0.82 + rng() * 0.18;
        setColorAt(
          f.colorsDark,
          i,
          isCobaltNode ? DARK_PALETTE.cobalt : DARK_PALETTE.bone,
          bright,
        );
        setColorAt(
          f.colorsLight,
          i,
          isCobaltNode ? LIGHT_PALETTE.cobalt : LIGHT_PALETTE.bone,
          0.95,
        );
      } else if (i < 1950) {
        const idx = i - 1050;
        const cols = 36;
        const rows = 25;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const gx = (col / (cols - 1) - 0.5) * 15.2 + (rng() - 0.5) * 0.14;
        const gz = (row / (rows - 1) - 0.5) * 10.4 - 0.9 + (rng() - 0.5) * 0.14;
        const gy = 0.22 + Math.cos(gx * 0.38) * 0.1 + (rng() - 0.5) * 0.1;
        f.positions[o] = gx;
        f.positions[o + 1] = gy;
        f.positions[o + 2] = gz;
        const isEdge = col % 6 === 0 || row % 5 === 0;
        const isCobalt = (col + row) % 9 === 0;
        setColorAt(
          f.colorsDark,
          i,
          isCobalt ? DARK_PALETTE.cobalt : isEdge ? DARK_PALETTE.bone : DARK_PALETTE.emerald,
          isEdge ? 1.0 : 0.94,
        );
        setColorAt(
          f.colorsLight,
          i,
          isCobalt ? LIGHT_PALETTE.cobalt : isEdge ? LIGHT_PALETTE.bone : LIGHT_PALETTE.emerald,
          1.0,
        );
      } else {
        const idx = i - 1950;
        const cols = 30;
        const rows = 15;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const gx = (col / (cols - 1) - 0.5) * 16.0 + 1.1 + (rng() - 0.5) * 0.22;
        const gz = (row / (rows - 1) - 0.5) * 9.0 - 2.3 + (rng() - 0.5) * 0.22;
        const gy = 2.15 + Math.max(0, gx * 0.065) + (rng() - 0.5) * 0.2;
        f.positions[o] = gx;
        f.positions[o + 1] = gy;
        f.positions[o + 2] = gz;
        const isAmber = idx % 3 === 0;
        setColorAt(
          f.colorsDark,
          i,
          isAmber ? DARK_PALETTE.amber : DARK_PALETTE.red,
          0.9 + rng() * 0.1,
        );
        setColorAt(
          f.colorsLight,
          i,
          isAmber ? LIGHT_PALETTE.amber : LIGHT_PALETTE.red,
          0.96,
        );
      }
    }

    // ------------------------------------------------------------------
    // Ch 1 (t = 0.25): 3-Stream Parallel Analyst River (UPS / VOD / CMCSA)
    // ------------------------------------------------------------------
    {
      const f = formations[1];
      const lane = i % 3;
      riverLane[i] = lane;
      const u = Math.floor(i / 3) / (PARTICLE_COUNT / 3) + (rng() - 0.5) * 0.016;
      const x = (u - 0.5) * 22.0;
      const laneOffsetY = (1 - lane) * 1.75;
      const lanePhase = lane * 2.1;
      const ribbonWidth = (rng() - 0.5) * 0.78;
      const ribbonDepth = (rng() - 0.5) * 0.75;

      const y = laneOffsetY + Math.sin(x * 0.42 + lanePhase) * 0.65 + ribbonWidth * 0.48;
      const z = -1.2 + Math.cos(x * 0.34 + lanePhase * 0.8) * 1.35 + ribbonDepth;

      f.positions[o] = x;
      f.positions[o + 1] = y;
      f.positions[o + 2] = z;

      const mixT = rng() * 0.4;
      if (lane === 0) {
        tmpDark.copy(DARK_PALETTE.cobalt).lerp(DARK_PALETTE.bone, mixT);
        tmpLight.copy(LIGHT_PALETTE.cobalt).lerp(LIGHT_PALETTE.bone, mixT);
      } else if (lane === 1) {
        tmpDark.copy(DARK_PALETTE.emerald).lerp(DARK_PALETTE.bone, mixT);
        tmpLight.copy(LIGHT_PALETTE.emerald).lerp(LIGHT_PALETTE.bone, mixT);
      } else {
        tmpDark.copy(DARK_PALETTE.bone).lerp(DARK_PALETTE.amber, mixT * 0.8);
        tmpLight.copy(LIGHT_PALETTE.bone).lerp(LIGHT_PALETTE.amber, mixT * 0.8);
      }
      setColorAt(f.colorsDark, i, tmpDark, 0.96);
      setColorAt(f.colorsLight, i, tmpLight, 0.98);
    }

    // ------------------------------------------------------------------
    // Ch 2 (t = 0.50): Orbital Verification Prism & Amber Repair Shockwave
    // ------------------------------------------------------------------
    {
      const f = formations[2];
      if (i < 960) {
        prismRole[i] = 0;
        const edgeIdx = i % octEdges.length;
        const [aIdx, bIdx] = octEdges[edgeIdx];
        const va = octVerts[aIdx];
        const vb = octVerts[bIdx];
        const t = rng();
        const jitter = 0.065;
        f.positions[o] = va[0] + (vb[0] - va[0]) * t + (rng() - 0.5) * jitter;
        f.positions[o + 1] = va[1] + (vb[1] - va[1]) * t + 0.2 + (rng() - 0.5) * jitter;
        f.positions[o + 2] = va[2] + (vb[2] - va[2]) * t - 1.0 + (rng() - 0.5) * jitter;
        const isVert = t < 0.08 || t > 0.92;
        setColorAt(
          f.colorsDark,
          i,
          isVert ? DARK_PALETTE.emerald : DARK_PALETTE.bone,
          isVert ? 1.0 : 0.92,
        );
        setColorAt(
          f.colorsLight,
          i,
          isVert ? LIGHT_PALETTE.emerald : LIGHT_PALETTE.bone,
          1.0,
        );
      } else if (i < 1560) {
        prismRole[i] = 1;
        const theta = rng() * Math.PI * 2;
        const cosPhi = rng() * 2 - 1;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const r = Math.pow(rng(), 0.55) * 1.32;
        f.positions[o] = r * sinPhi * Math.cos(theta);
        f.positions[o + 1] = 0.2 + r * cosPhi;
        f.positions[o + 2] = -1.0 + r * sinPhi * Math.sin(theta);
        const mixT = rng() * 0.45;
        tmpDark.copy(DARK_PALETTE.emerald).lerp(DARK_PALETTE.cobalt, mixT);
        tmpLight.copy(LIGHT_PALETTE.emerald).lerp(LIGHT_PALETTE.cobalt, mixT);
        setColorAt(f.colorsDark, i, tmpDark, 0.98);
        setColorAt(f.colorsLight, i, tmpLight, 1.0);
      } else {
        prismRole[i] = 2;
        const angle = rng() * Math.PI * 2;
        const ringR = 3.75 + Math.pow(rng(), 0.7) * 1.55;
        const tilt = 0.28;
        const rx = Math.cos(angle) * ringR;
        const rz = Math.sin(angle) * ringR;
        const waveY = Math.sin(angle * 4) * 0.16 + (rng() - 0.5) * 0.26;
        const ry = waveY * Math.cos(tilt) - rz * Math.sin(tilt);
        const tz = waveY * Math.sin(tilt) + rz * Math.cos(tilt);
        f.positions[o] = rx;
        f.positions[o + 1] = 0.2 + ry;
        f.positions[o + 2] = -1.0 + tz;
        const outerEmber = ringR > 4.92;
        setColorAt(
          f.colorsDark,
          i,
          outerEmber ? DARK_PALETTE.red : DARK_PALETTE.amber,
          0.98,
        );
        setColorAt(
          f.colorsLight,
          i,
          outerEmber ? LIGHT_PALETTE.red : LIGHT_PALETTE.amber,
          0.98,
        );
      }
    }

    // ------------------------------------------------------------------
    // Ch 3 (t = 0.75): Document RAG Semantic Vector Cloud & Swarm Clusters
    // ------------------------------------------------------------------
    {
      const f = formations[3];
      if (i < 1920) {
        const cIdx = i % ragClusters.length;
        const cl = ragClusters[cIdx];
        const theta = rng() * Math.PI * 2;
        const cosPhi = rng() * 2 - 1;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const r = Math.pow(rng(), 0.65) * cl.r;
        f.positions[o] = cl.cx + r * sinPhi * Math.cos(theta);
        f.positions[o + 1] = cl.cy + r * cosPhi;
        f.positions[o + 2] = cl.cz + r * sinPhi * Math.sin(theta);
        const mixT = r / cl.r;
        tmpDark.copy(DARK_PALETTE[cl.key]).lerp(DARK_PALETTE[cl.secKey], mixT);
        tmpLight.copy(LIGHT_PALETTE[cl.key]).lerp(LIGHT_PALETTE[cl.secKey], mixT);
        setColorAt(f.colorsDark, i, tmpDark, 0.95);
        setColorAt(f.colorsLight, i, tmpLight, 0.98);
      } else {
        const bIdx = (i - 1920) % ragBridges.length;
        const [aIdx, cIdx] = ragBridges[bIdx];
        const ca = ragClusters[aIdx];
        const cb = ragClusters[cIdx];
        const t = rng();
        const arcLift = Math.sin(t * Math.PI) * 0.9;
        f.positions[o] = ca.cx + (cb.cx - ca.cx) * t + (rng() - 0.5) * 0.16;
        f.positions[o + 1] = ca.cy + (cb.cy - ca.cy) * t + arcLift + (rng() - 0.5) * 0.16;
        f.positions[o + 2] = ca.cz + (cb.cz - ca.cz) * t + (rng() - 0.5) * 0.16;
        setColorAt(f.colorsDark, i, DARK_PALETTE.cobalt, 1.0);
        setColorAt(f.colorsLight, i, LIGHT_PALETTE.cobalt, 1.0);
      }
    }

    // ------------------------------------------------------------------
    // Ch 4 (t = 1.0): Converged Approval Monolith + Verification Halo
    // ------------------------------------------------------------------
    {
      const f = formations[4];
      if (i < 1920) {
        const height = 8.6;
        const halfW = 1.08;
        const halfD = 1.08;
        const y = -2.8 + rng() * height;
        const face = i % 4;
        let x = 0;
        let z = 0;
        const edgeBias = rng() < 0.35 ? (rng() < 0.5 ? -1 : 1) : rng() * 2 - 1;
        const jitter = (rng() - 0.5) * 0.085;
        if (face === 0) {
          x = edgeBias * halfW;
          z = halfD + jitter;
        } else if (face === 1) {
          x = edgeBias * halfW;
          z = -halfD + jitter;
        } else if (face === 2) {
          x = halfW + jitter;
          z = edgeBias * halfD;
        } else {
          x = -halfW + jitter;
          z = edgeBias * halfD;
        }
        const band = Math.abs(Math.sin(y * 3.14159)) > 0.96;
        f.positions[o] = x;
        f.positions[o + 1] = y;
        f.positions[o + 2] = z;
        setColorAt(
          f.colorsDark,
          i,
          band ? DARK_PALETTE.cobalt : DARK_PALETTE.bone,
          band ? 1.0 : 0.82 + rng() * 0.18,
        );
        setColorAt(
          f.colorsLight,
          i,
          band ? LIGHT_PALETTE.cobalt : LIGHT_PALETTE.bone,
          0.96,
        );
      } else {
        const angle =
          ((i - 1920) / (PARTICLE_COUNT - 1920)) * Math.PI * 2 + (rng() - 0.5) * 0.02;
        const haloR = 2.95 + (rng() - 0.5) * 0.18;
        f.positions[o] = Math.cos(angle) * haloR;
        f.positions[o + 1] = 1.45 + (rng() - 0.5) * 0.09;
        f.positions[o + 2] = Math.sin(angle) * haloR;
        setColorAt(f.colorsDark, i, DARK_PALETTE.emerald, 1.0);
        setColorAt(f.colorsLight, i, LIGHT_PALETTE.emerald, 1.0);
      }
    }
  }

  return { formations, phases, sizes, riverLane, prismRole };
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

function subscribeTheme(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getIsLightThemeSnapshot(): boolean {
  return document.documentElement.dataset.theme === "light";
}

function subscribeNoop(): () => void {
  return () => {};
}

type SignalPulse = {
  curve: THREE.CatmullRomCurve3;
  offset: number;
  speed: number;
  role: "cobalt" | "emerald" | "bone" | "amber";
};

/** Calm static architectural depth lattice for reduced-motion or no-WebGL environments. */
function StaticLatticeFallback({ isLight }: { isLight: boolean }) {
  const bg = isLight ? "#F7F5F0" : "#050608";
  const emerald = isLight ? "#0D9488" : "#34D399";
  const cobalt = isLight ? "#1D4ED8" : "#38BDF8";
  const bone = isLight ? "#0D1B2A" : "#F0ECE4";
  const gridOpacity = isLight ? 0.08 : 0.06;

  return (
    <div
      data-testid="constellation-svg-fallback"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ backgroundColor: bg }}
    >
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? "radial-gradient(120% 60% at 54% 38%, rgba(231, 225, 213, 0.85) 0%, rgba(247, 245, 240, 0.98) 70%), linear-gradient(180deg, #F7F5F0 0%, #EFECE4 100%)"
            : "radial-gradient(120% 60% at 54% 38%, rgba(19, 28, 43, 0.88) 0%, rgba(5, 6, 8, 0.98) 70%), linear-gradient(180deg, #050608 0%, #07090d 100%)",
        }}
      />
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="aegis-bg-mint" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={emerald} stopOpacity="0" />
            <stop offset="50%" stopColor={emerald} stopOpacity="0.28" />
            <stop offset="100%" stopColor={emerald} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aegis-bg-blue" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={cobalt} stopOpacity="0" />
            <stop offset="50%" stopColor={cobalt} stopOpacity="0.28" />
            <stop offset="100%" stopColor={cobalt} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aegis-bg-bone" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={bone} stopOpacity="0" />
            <stop offset="50%" stopColor={bone} stopOpacity="0.18" />
            <stop offset="100%" stopColor={bone} stopOpacity="0" />
          </linearGradient>
        </defs>

        <g stroke={bone} strokeWidth="1" opacity={gridOpacity}>
          <line x1="60" y1="760" x2="1380" y2="760" />
          <line x1="150" y1="670" x2="1290" y2="670" />
          <line x1="250" y1="590" x2="1190" y2="590" />
          <line x1="350" y1="520" x2="1090" y2="520" />
          <line x1="440" y1="460" x2="1000" y2="460" />
          <line x1="140" y1="840" x2="540" y2="430" />
          <line x1="430" y1="840" x2="640" y2="430" />
          <line x1="720" y1="840" x2="720" y2="430" />
          <line x1="1010" y1="840" x2="800" y2="430" />
          <line x1="1300" y1="840" x2="900" y2="430" />
        </g>

        <g fill="none" strokeWidth="1.25">
          <path d="M -80 300 C 320 180, 960 170, 1520 280" stroke="url(#aegis-bg-mint)" />
          <path d="M -80 370 C 360 260, 980 240, 1520 350" stroke="url(#aegis-bg-blue)" />
          <path d="M -80 440 C 400 360, 1000 320, 1520 420" stroke="url(#aegis-bg-bone)" />
          <path d="M -80 500 C 420 430, 1020 380, 1520 470" stroke="url(#aegis-bg-mint)" />
          <path d="M -80 560 C 460 500, 1060 450, 1520 530" stroke="url(#aegis-bg-blue)" />
          <path d="M -80 620 C 500 570, 1100 510, 1520 590" stroke="url(#aegis-bg-bone)" />
        </g>
      </svg>
    </div>
  );
}

export function NetworkStage({
  progressRef,
  stageNudgeRef,
}: {
  progressRef: MutableRefObject<number>;
  stageNudgeRef?: MutableRefObject<StageNudge>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(false);
  const pointerRef = useRef({ x: 0, y: 0 });
  const isLightRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [glFailed, setGlFailed] = useState(false);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
  const isLight = useSyncExternalStore(subscribeTheme, getIsLightThemeSnapshot, () => false);
  const webglSupported = useSyncExternalStore(subscribeNoop, detectWebGL, () => true);
  const fallback = reducedMotion || !webglSupported || glFailed;

  const toggleMotion = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  useEffect(() => {
    isLightRef.current = isLight;
  }, [isLight]);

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

    const initialLight = document.documentElement.dataset.theme === "light";
    isLightRef.current = initialLight;
    const initPal = initialLight ? LIGHT_PALETTE : DARK_PALETTE;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(initPal.bgHex, 1);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(initPal.bgHex, 0.03);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      KEYFRAMES[0].fov,
      window.innerWidth / window.innerHeight,
      0.1,
      90,
    );
    const currentPos = KEYFRAMES[0].pos.clone();
    const currentLook = KEYFRAMES[0].look.clone();
    const targetPos = KEYFRAMES[0].pos.clone();
    const targetLook = KEYFRAMES[0].look.clone();
    let currentFov = KEYFRAMES[0].fov;
    camera.position.copy(currentPos);
    camera.lookAt(currentLook);

    // ------------------------------------------------------------------
    // 1. Atmospheric Horizon Glow Shader Plane
    // ------------------------------------------------------------------
    const horizonUniforms = {
      uHeat: { value: 0 },
      uCalm: { value: initPal.hazeCalm.clone() },
      uWarm: { value: initPal.hazeWarm.clone() },
      uInk: { value: new THREE.Color(initPal.bgHex) },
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
            vec2 p = vUv - vec2(0.52, 0.46);
            p.x *= 0.62;
            float dist = length(p);
            float glow = smoothstep(0.74, 0.0, dist);
            vec3 haze = mix(uCalm, uWarm, uHeat);
            vec3 col = mix(uInk, haze, glow * (0.85 + 0.25 * uHeat));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const horizonPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(82, 44)), horizonMat);
    horizonPlane.position.set(0, 1.2, -28.0);
    scene.add(horizonPlane);

    // ------------------------------------------------------------------
    // 2. Perspective Architectural Floor Grid + Horizon Datum
    // ------------------------------------------------------------------
    const gridPts: number[] = [];
    const gridY = -3.8;
    const gridHalfW = 24;
    const gridZNear = 8;
    const gridZFar = -28;
    for (let x = -gridHalfW; x <= gridHalfW; x += 2) {
      gridPts.push(x, gridY, gridZNear, x, gridY, gridZFar);
    }
    for (let z = gridZNear; z >= gridZFar; z -= 2) {
      gridPts.push(-gridHalfW, gridY, z, gridHalfW, gridY, z);
    }
    const gridGeo = track(new THREE.BufferGeometry());
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3));
    const gridMat = track(
      new THREE.LineBasicMaterial({
        color: initPal.gridColor,
        transparent: true,
        opacity: initPal.gridOpacity,
      }),
    );
    scene.add(new THREE.LineSegments(gridGeo, gridMat));

    const datumGeo = track(new THREE.BufferGeometry());
    datumGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-28, -1.4, -22, 28, -1.4, -22], 3),
    );
    const datumMat = track(
      new THREE.LineBasicMaterial({
        color: initPal.gridColor,
        transparent: true,
        opacity: initPal.datumOpacity,
      }),
    );
    scene.add(new THREE.Line(datumGeo, datumMat));

    // ------------------------------------------------------------------
    // 3. 2,400-Particle Morphing Credit Nebula (5 deterministic formations)
    // ------------------------------------------------------------------
    const bank = buildFormationBank();
    const currentPositions = new Float32Array(bank.formations[0].positions);
    const currentColors = new Float32Array(
      initialLight ? bank.formations[0].colorsLight : bank.formations[0].colorsDark,
    );

    const nebulaGeo = track(new THREE.BufferGeometry());
    const nebulaPosAttr = new THREE.BufferAttribute(currentPositions, 3);
    const nebulaColAttr = new THREE.BufferAttribute(currentColors, 3);
    nebulaGeo.setAttribute("position", nebulaPosAttr);
    nebulaGeo.setAttribute("color", nebulaColAttr);
    nebulaGeo.setAttribute("aSize", new THREE.BufferAttribute(bank.sizes, 1));

    const nebulaMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: initialLight ? THREE.NormalBlending : THREE.AdditiveBlending,
        vertexColors: true,
        uniforms: {
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
          uLightMode: { value: initialLight ? 1.0 : 0.0 },
        },
        vertexShader: `
          attribute float aSize;
          varying vec3 vColor;
          varying float vDepthAlpha;
          uniform float uPixelRatio;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            float dist = max(1.2, -mvPosition.z);
            gl_PointSize = clamp((48.0 * aSize * uPixelRatio) / dist, 2.3, 13.5);
            vDepthAlpha = smoothstep(34.0, 3.8, dist);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vDepthAlpha;
          uniform float uLightMode;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float core = smoothstep(0.25, 0.0, d);
            float halo = smoothstep(0.5, 0.06, d) * mix(0.68, 0.42, uLightMode);
            float alpha = clamp(core * 0.92 + halo, 0.0, 1.0) * (0.48 + 0.52 * vDepthAlpha);
            vec3 finalColor = mix(vColor * (1.0 + core * 0.42), vColor * (0.94 + core * 0.1), uLightMode);
            gl_FragColor = vec4(finalColor, alpha * mix(1.0, 0.88, uLightMode));
          }
        `,
      }),
    );
    scene.add(new THREE.Points(nebulaGeo, nebulaMat));

    // ------------------------------------------------------------------
    // 4. Luminous Constellation Filament Edges Connecting Key Agent Hubs
    // ------------------------------------------------------------------
    const hubNodes: readonly [number, number, number][] = [
      [-6.8, 0.4, -3.2], // 0: Planner hub
      [-1.8, 2.3, -2.4], // 1: UPS Analyst hub
      [-1.6, 0.1, -1.6], // 2: VOD Analyst hub
      [-1.8, -2.0, -2.6], // 3: CMCSA Analyst hub
      [3.2, 0.4, -2.2], // 4: 9-Check Verifier hub
      [7.0, 0.6, -3.4], // 5: Human Sign-Off hub
      [0.8, 2.8, -5.2], // 6: Upper semantic anchor
      [0.9, -2.4, -4.8], // 7: Lower semantic anchor
    ];
    const hubEdges: readonly [number, number][] = [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [2, 3],
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 5],
      [1, 6],
      [6, 4],
      [3, 7],
      [7, 4],
      [0, 6],
      [5, 6],
    ];
    const constellationVerts: number[] = [];
    for (const [a, b] of hubEdges) {
      constellationVerts.push(...hubNodes[a], ...hubNodes[b]);
    }
    const constellationGeo = track(new THREE.BufferGeometry());
    constellationGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(constellationVerts, 3),
    );
    const constellationMat = track(
      new THREE.LineBasicMaterial({
        color: initPal.cobalt,
        transparent: true,
        opacity: initPal.constellationOpacity,
      }),
    );
    const constellationMesh = new THREE.LineSegments(constellationGeo, constellationMat);
    scene.add(constellationMesh);

    // ------------------------------------------------------------------
    // 5. 6 Glowing Curved Neural Filaments (CatmullRomCurve3) + Pulses
    // ------------------------------------------------------------------
    const filamentSpecs: ReadonlyArray<{
      role: "cobalt" | "emerald" | "bone" | "amber";
      points: readonly [number, number, number][];
      speed: number;
      pulses: number;
      baseOpacity: number;
    }> = [
      {
        role: "emerald",
        points: [
          [-16, -0.8, -6.5],
          [-6.2, 1.9, -10.5],
          [3.6, 1.1, -13.5],
          [16, 2.2, -17.5],
        ],
        speed: 0.102,
        pulses: 4,
        baseOpacity: 0.28,
      },
      {
        role: "cobalt",
        points: [
          [-17, 1.8, -11.5],
          [-5.0, -0.4, -8.5],
          [5.4, 1.6, -12.5],
          [17, -0.5, -16.5],
        ],
        speed: 0.089,
        pulses: 4,
        baseOpacity: 0.28,
      },
      {
        role: "bone",
        points: [
          [-15, -1.8, -13.5],
          [-3.2, -0.5, -10.5],
          [6.2, -1.4, -14.8],
          [18, 0.4, -19.5],
        ],
        speed: 0.076,
        pulses: 3,
        baseOpacity: 0.18,
      },
      {
        role: "emerald",
        points: [
          [-18, 2.8, -15.5],
          [-6.0, 0.9, -13.5],
          [4.2, 2.4, -17.0],
          [16, 1.1, -20.5],
        ],
        speed: 0.082,
        pulses: 3,
        baseOpacity: 0.22,
      },
      {
        role: "cobalt",
        points: [
          [-14, 0.2, -5.0],
          [-4.0, -2.1, -7.8],
          [5.0, -0.6, -11.0],
          [15, -1.8, -15.0],
        ],
        speed: 0.094,
        pulses: 4,
        baseOpacity: 0.25,
      },
      {
        role: "amber",
        points: [
          [-16, 3.6, -18.5],
          [-4.5, 2.2, -16.0],
          [5.8, 3.1, -19.0],
          [17, 1.9, -22.5],
        ],
        speed: 0.068,
        pulses: 3,
        baseOpacity: 0.17,
      },
    ];

    const signalPulses: SignalPulse[] = [];
    const filamentEntries: Array<{
      mat: THREE.LineBasicMaterial;
      role: "cobalt" | "emerald" | "bone" | "amber";
      baseOpacity: number;
    }> = [];

    for (let fi = 0; fi < filamentSpecs.length; fi++) {
      const spec = filamentSpecs[fi];
      const curve = new THREE.CatmullRomCurve3(
        spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      );
      const lineGeo = track(new THREE.BufferGeometry().setFromPoints(curve.getPoints(96)));
      const lineMat = track(
        new THREE.LineBasicMaterial({
          color: initPal[spec.role],
          transparent: true,
          opacity: spec.baseOpacity * initPal.filamentOpacityScale,
        }),
      );
      filamentEntries.push({ mat: lineMat, role: spec.role, baseOpacity: spec.baseOpacity });
      scene.add(new THREE.Line(lineGeo, lineMat));

      for (let k = 0; k < spec.pulses; k++) {
        signalPulses.push({
          curve,
          offset: (k / spec.pulses + fi * 0.17) % 1,
          speed: spec.speed,
          role: spec.role,
        });
      }
    }

    // Precision light pulses gliding along the 6 neural filaments (1 draw call)
    const pulseCount = signalPulses.length;
    const pulsePositions = new Float32Array(pulseCount * 3);
    const pulseColors = new Float32Array(pulseCount * 3);
    const syncPulseColors = (pal: ThemePalette) => {
      for (let i = 0; i < pulseCount; i++) {
        const c = pal[signalPulses[i].role];
        pulseColors[i * 3] = c.r;
        pulseColors[i * 3 + 1] = c.g;
        pulseColors[i * 3 + 2] = c.b;
      }
    };
    syncPulseColors(initPal);

    const pulseGeo = track(new THREE.BufferGeometry());
    const pulsePosAttr = new THREE.BufferAttribute(pulsePositions, 3);
    const pulseColAttr = new THREE.BufferAttribute(pulseColors, 3);
    pulseGeo.setAttribute("position", pulsePosAttr);
    pulseGeo.setAttribute("color", pulseColAttr);

    const pulseMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: initialLight ? THREE.NormalBlending : THREE.AdditiveBlending,
        vertexColors: true,
        uniforms: {
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
        },
        vertexShader: `
          varying vec3 vColor;
          uniform float uPixelRatio;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp((42.0 * uPixelRatio) / max(1.0, -mvPosition.z), 4.0, 12.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float alpha = smoothstep(0.5, 0.04, d) * 0.94;
            gl_FragColor = vec4(vColor, alpha);
          }
        `,
      }),
    );
    scene.add(new THREE.Points(pulseGeo, pulseMat));

    // Apply theme changes live without recreating the WebGL context
    let appliedLight = initialLight;
    const applyTheme = (lightMode: boolean) => {
      appliedLight = lightMode;
      const pal = lightMode ? LIGHT_PALETTE : DARK_PALETTE;
      renderer.setClearColor(pal.bgHex, 1);
      fog.color.setHex(pal.bgHex);
      horizonUniforms.uCalm.value.copy(pal.hazeCalm);
      horizonUniforms.uWarm.value.copy(pal.hazeWarm);
      horizonUniforms.uInk.value.setHex(pal.bgHex);

      gridMat.color.copy(pal.gridColor);
      gridMat.opacity = pal.gridOpacity;
      datumMat.color.copy(pal.gridColor);
      datumMat.opacity = pal.datumOpacity;

      constellationMat.color.copy(pal.cobalt);
      constellationMat.opacity = pal.constellationOpacity;

      for (const entry of filamentEntries) {
        entry.mat.color.copy(pal[entry.role]);
        entry.mat.opacity = Math.min(0.6, entry.baseOpacity * pal.filamentOpacityScale);
      }

      syncPulseColors(pal);
      pulseColAttr.needsUpdate = true;

      const blending = lightMode ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (nebulaMat.blending !== blending) {
        nebulaMat.blending = blending;
        nebulaMat.needsUpdate = true;
      }
      nebulaMat.uniforms.uLightMode.value = lightMode ? 1.0 : 0.0;

      if (pulseMat.blending !== blending) {
        pulseMat.blending = blending;
        pulseMat.needsUpdate = true;
      }
    };

    const themeObserver = new MutationObserver(() => {
      const nextLight = document.documentElement.dataset.theme === "light";
      isLightRef.current = nextLight;
      if (nextLight !== appliedLight) {
        applyTheme(nextLight);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    // ------------------------------------------------------------------
    // 6. Listeners & RAF Loop (zero React state updates per frame)
    // ------------------------------------------------------------------
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      nebulaMat.uniforms.uPixelRatio.value = dpr;
      pulseMat.uniforms.uPixelRatio.value = dpr;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointerRef.current.x = Math.max(-0.5, Math.min(0.5, e.clientX / window.innerWidth - 0.5));
      pointerRef.current.y = Math.max(-0.5, Math.min(0.5, e.clientY / window.innerHeight - 0.5));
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
    const smoothNudge = { x: 0, y: 0, z: 0 };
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

      // Frame-rate-independent damping equivalent to 0.075 at 60fps
      const damp = 1 - Math.pow(1 - DAMP_60HZ, dt * 60);

      // Scroll-choreographed camera interpolation + FOV + damped mouse parallax (±0.6 units) + stage nudge
      const progress = Math.max(0, Math.min(1, progressRef.current));
      const targetFov = sampleCamera(progress, targetPos, targetLook);

      smoothPointer.x += (pointerRef.current.x - smoothPointer.x) * damp;
      smoothPointer.y += (pointerRef.current.y - smoothPointer.y) * damp;

      if (stageNudgeRef) {
        smoothNudge.x += (stageNudgeRef.current.x - smoothNudge.x) * damp;
        smoothNudge.y += (stageNudgeRef.current.y - smoothNudge.y) * damp;
        smoothNudge.z += (stageNudgeRef.current.z - smoothNudge.z) * damp;
      }

      targetPos.x += smoothPointer.x * 1.2 + smoothNudge.x;
      targetPos.y -= smoothPointer.y * 0.9 - smoothNudge.y;
      targetPos.z += smoothNudge.z;

      targetLook.x += smoothNudge.x * 0.35;
      targetLook.y += smoothNudge.y * 0.25;

      currentPos.lerp(targetPos, damp);
      currentLook.lerp(targetLook, damp);
      camera.position.copy(currentPos);
      camera.lookAt(currentLook);

      if (Math.abs(targetFov - currentFov) > 0.002) {
        currentFov += (targetFov - currentFov) * damp;
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      // Gentle breathing yaw on the constellation hub graph
      constellationMesh.rotation.y = Math.sin(elapsed * 0.22) * 0.09;
      constellationMesh.position.y = Math.cos(elapsed * 0.35) * 0.12;

      // Horizon haze warms smoothly around Ch 2 (progress ≈ 0.50)
      const heatTarget = Math.exp(-Math.pow((progress - 0.5) / 0.19, 2));
      horizonUniforms.uHeat.value += (heatTarget - horizonUniforms.uHeat.value) * damp;

      // Determine adjacent chapter formations & smooth blend factor
      const scaled = progress * 4;
      const idxA = Math.min(3, Math.floor(scaled));
      const idxB = Math.min(4, idxA + 1);
      const frac = scaled - idxA;
      const blend = frac * frac * (3 - 2 * frac);

      const posA = bank.formations[idxA].positions;
      const posB = bank.formations[idxB].positions;
      const colA = appliedLight
        ? bank.formations[idxA].colorsLight
        : bank.formations[idxA].colorsDark;
      const colB = appliedLight
        ? bank.formations[idxB].colorsLight
        : bank.formations[idxB].colorsDark;

      const riverWeight = Math.exp(-Math.pow((progress - 0.25) / 0.16, 2));
      const prismWeight = Math.exp(-Math.pow((progress - 0.5) / 0.16, 2));
      const monolithWeight = Math.exp(-Math.pow((progress - 1.0) / 0.18, 2));

      const prismAngle = elapsed * 0.34;
      const cosP = Math.cos(prismAngle);
      const sinP = Math.sin(prismAngle);
      const ringAngle = -elapsed * 0.58;
      const cosR = Math.cos(ringAngle);
      const sinR = Math.sin(ringAngle);

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const o = i * 3;
        const phase = bank.phases[i];

        let tx = posA[o] + (posB[o] - posA[o]) * blend;
        let ty = posA[o + 1] + (posB[o + 1] - posA[o + 1]) * blend;
        let tz = posA[o + 2] + (posB[o + 2] - posA[o + 2]) * blend;

        // Subtle universal breathing drift
        const breath = Math.sin(elapsed * 0.92 + phase) * 0.065;
        ty += breath;

        // Ch 1: Continuous braided left-to-right drift along the 3 analyst streams
        if (riverWeight > 0.01) {
          const lane = bank.riverLane[i];
          const streamShift = ((tx + 11.0 + elapsed * (1.85 + lane * 0.25)) % 22.0) - 11.0;
          const waveY = Math.sin(streamShift * 0.42 + lane * 2.1) * 0.2;
          tx += (streamShift - tx) * riverWeight * 0.45;
          ty += waveY * riverWeight;
        }

        // Ch 2: Rotate crystalline octahedron + spin amber repair shockwave ring
        if (prismWeight > 0.01) {
          const role = bank.prismRole[i];
          const lx = tx;
          const lz = tz + 1.0;
          const c = role === 2 ? cosR : cosP;
          const s = role === 2 ? sinR : sinP;
          const rx = lx * c - lz * s;
          const rz = lx * s + lz * c - 1.0;
          tx += (rx - tx) * prismWeight;
          tz += (rz - tz) * prismWeight;
        }

        // Ch 4: Gentle verification halo shimmer around the monolith
        if (monolithWeight > 0.01 && i >= 1920) {
          const hCos = Math.cos(elapsed * 0.42);
          const hSin = Math.sin(elapsed * 0.42);
          const rx = tx * hCos - tz * hSin;
          const rz = tx * hSin + tz * hCos;
          tx += (rx - tx) * monolithWeight;
          tz += (rz - tz) * monolithWeight;
        }

        currentPositions[o] += (tx - currentPositions[o]) * damp;
        currentPositions[o + 1] += (ty - currentPositions[o + 1]) * damp;
        currentPositions[o + 2] += (tz - currentPositions[o + 2]) * damp;

        const tr = colA[o] + (colB[o] - colA[o]) * blend;
        const tg = colA[o + 1] + (colB[o + 1] - colA[o + 1]) * blend;
        const tb = colA[o + 2] + (colB[o + 2] - colA[o + 2]) * blend;

        currentColors[o] += (tr - currentColors[o]) * damp;
        currentColors[o + 1] += (tg - currentColors[o + 1]) * damp;
        currentColors[o + 2] += (tb - currentColors[o + 2]) * damp;
      }
      nebulaPosAttr.needsUpdate = true;
      nebulaColAttr.needsUpdate = true;

      // Advance precision light pulses along the 6 neural filaments
      for (let i = 0; i < pulseCount; i++) {
        const pulse = signalPulses[i];
        const raw = (pulse.offset + elapsed * pulse.speed) % 1;
        const u = Math.min(0.9999, Math.max(0, raw < 0 ? raw + 1 : raw));
        pulse.curve.getPointAt(u, tmpVec);
        pulsePosAttr.setXYZ(i, tmpVec.x, tmpVec.y, tmpVec.z);
      }
      pulsePosAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      themeObserver.disconnect();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
    };
  }, [fallback, progressRef, stageNudgeRef]);

  return (
    <>
      {fallback ? (
        <StaticLatticeFallback isLight={isLight} />
      ) : (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 block h-full w-full"
          style={{ backgroundColor: isLight ? LIGHT_PALETTE.bgCss : DARK_PALETTE.bgCss }}
        />
      )}

      {/* Theme-reactive atmospheric vignette for foreground readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background: isLight
            ? "radial-gradient(120% 90% at 50% 42%, rgba(247, 245, 240, 0.28) 18%, rgba(247, 245, 240, 0.82) 100%), linear-gradient(180deg, rgba(247, 245, 240, 0.45) 0%, rgba(247, 245, 240, 0.16) 32%, rgba(247, 245, 240, 0.62) 100%)"
            : "radial-gradient(120% 90% at 50% 42%, rgba(5, 6, 8, 0.24) 18%, rgba(5, 6, 8, 0.84) 100%), linear-gradient(180deg, rgba(5, 6, 8, 0.48) 0%, rgba(5, 6, 8, 0.16) 32%, rgba(5, 6, 8, 0.64) 100%)",
        }}
      />

      {/* Subtle static film grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2]"
        style={{
          opacity: isLight ? 0.025 : 0.05,
          backgroundImage: GRAIN_DATA_URI,
          backgroundRepeat: "repeat",
        }}
      />

      {/* WCAG 2.2.2 Pause / Play motion control (only when live WebGL is active) */}
      {!fallback ? (
        <button
          type="button"
          onClick={toggleMotion}
          className="fixed bottom-12 right-5 z-30 inline-flex items-center gap-2 rounded-[2px] border border-[#23272E] bg-[#050608]/88 px-3 py-1.5 font-mono text-[11px] tracking-wide text-[#EDEAE3] backdrop-blur-sm transition-[border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EDEAE3]"
        >
          <span
            aria-hidden="true"
            className={
              paused ? "h-1.5 w-1.5 rounded-full bg-[#F59E0B]" : "h-1.5 w-1.5 rounded-full bg-[#34D399]"
            }
          />
          {paused ? "Play motion" : "Pause motion"}
        </button>
      ) : null}
    </>
  );
}
