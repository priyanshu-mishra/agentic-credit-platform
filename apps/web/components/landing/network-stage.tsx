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
  blue: 0x6c9cff,
  hazeCalm: new THREE.Color(0x141a24),
  hazeWarm: new THREE.Color(0x29110a),
} as const;

type CameraKeyframe = {
  t: number;
  pos: THREE.Vector3;
  look: THREE.Vector3;
};

/**
 * 5 calm architectural camera keyframes gliding smoothly across the depth field.
 * All 3D filaments stay strictly in deep background (z = -4 to -22) so foreground
 * copy and custom SVG blueprints always retain clean breathing room.
 */
const KEYFRAMES: readonly CameraKeyframe[] = [
  // Ch 0: Calm wide horizon establishing shot
  { t: 0.0, pos: new THREE.Vector3(0.0, 1.35, 6.4), look: new THREE.Vector3(0.0, -0.45, -12.0) },
  // Ch 1: Subtle lateral drift across parallel signal filaments
  { t: 0.25, pos: new THREE.Vector3(-2.1, 1.15, 4.8), look: new THREE.Vector3(0.6, -0.3, -13.0) },
  // Ch 2: Centered architectural glide as horizon warms subtly for Verification/Repair
  { t: 0.5, pos: new THREE.Vector3(1.6, 0.9, 3.2), look: new THREE.Vector3(-0.35, -0.25, -14.5) },
  // Ch 3: Gentle elevated perspective over the receding floor grid
  { t: 0.75, pos: new THREE.Vector3(2.4, 1.4, 4.0), look: new THREE.Vector3(-0.7, -0.4, -13.5) },
  // Ch 4: Composed low-horizon alignment framing the final approval gate chapter
  { t: 1.0, pos: new THREE.Vector3(0.0, 0.75, 2.6), look: new THREE.Vector3(0.0, -0.1, -16.0) },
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

type SignalPulse = {
  curve: THREE.CatmullRomCurve3;
  offset: number;
  speed: number;
  color: THREE.Color;
};

/** Calm static architectural depth lattice for reduced-motion or no-WebGL environments. */
function StaticLatticeFallback() {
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
            "radial-gradient(120% 60% at 54% 38%, rgba(20, 26, 36, 0.85) 0%, rgba(5, 6, 8, 0.98) 70%), linear-gradient(180deg, #050608 0%, #07090d 100%)",
        }}
      />
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="aegis-bg-mint" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#45E0BC" stopOpacity="0" />
            <stop offset="50%" stopColor="#45E0BC" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#45E0BC" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aegis-bg-blue" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6C9CFF" stopOpacity="0" />
            <stop offset="50%" stopColor="#6C9CFF" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#6C9CFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle receding perspective floor grid */}
        <g stroke="#EDEAE3" strokeWidth="1" opacity="0.06">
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

        {/* 4 wide-arcing deep background signal filaments */}
        <g fill="none" strokeWidth="1.2">
          <path d="M -80 340 C 320 220, 960 200, 1520 310" stroke="url(#aegis-bg-mint)" />
          <path d="M -80 410 C 380 310, 980 280, 1520 390" stroke="url(#aegis-bg-blue)" />
          <path d="M -80 480 C 420 420, 1020 370, 1520 450" stroke="url(#aegis-bg-mint)" />
          <path d="M -80 540 C 460 490, 1060 440, 1520 510" stroke="url(#aegis-bg-blue)" />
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
    scene.fog = new THREE.FogExp2(PALETTE.ink, 0.044);

    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 80);
    const currentPos = KEYFRAMES[0].pos.clone();
    const currentLook = KEYFRAMES[0].look.clone();
    const targetPos = KEYFRAMES[0].pos.clone();
    const targetLook = KEYFRAMES[0].look.clone();
    camera.position.copy(currentPos);
    camera.lookAt(currentLook);

    // ------------------------------------------------------------------
    // 1. Atmospheric Horizon Glow Plane (#141A24 calm -> #29110A in Ch 3)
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
            vec2 p = vUv - vec2(0.52, 0.46);
            p.x *= 0.62;
            float dist = length(p);
            float glow = smoothstep(0.68, 0.0, dist);
            vec3 haze = mix(uCalm, uWarm, uHeat);
            vec3 col = mix(uInk, haze, glow * (0.82 + 0.22 * uHeat));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const horizonPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(66, 34)), horizonMat);
    horizonPlane.position.set(0, 1.0, -26.0);
    scene.add(horizonPlane);

    // ------------------------------------------------------------------
    // 2. Crisp Perspective Architectural Floor Grid (#EDEAE3 @ 0.06)
    // ------------------------------------------------------------------
    const gridPts: number[] = [];
    const gridY = -3.4;
    const gridHalfW = 20;
    const gridZNear = 4;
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
        color: PALETTE.bone,
        transparent: true,
        opacity: 0.06,
      }),
    );
    scene.add(new THREE.LineSegments(gridGeo, gridMat));

    // Subtle distant horizon datum line
    const datumGeo = track(new THREE.BufferGeometry());
    datumGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-24, -1.2, -21, 24, -1.2, -21], 3),
    );
    const datumMat = track(
      new THREE.LineBasicMaterial({
        color: PALETTE.bone,
        transparent: true,
        opacity: 0.05,
      }),
    );
    scene.add(new THREE.Line(datumGeo, datumMat));

    // ------------------------------------------------------------------
    // 3. 4 Wide-Arcing Deep-Background Signal Filaments (z = -4 to -22)
    // ------------------------------------------------------------------
    const filamentSpecs: ReadonlyArray<{
      color: number;
      points: readonly [number, number, number][];
      speed: number;
      pulses: number;
    }> = [
      {
        color: PALETTE.mint,
        points: [
          [-16, -0.6, -6.5],
          [-6.5, 1.6, -10.5],
          [3.5, 0.9, -14.0],
          [16, 1.9, -18.5],
        ],
        speed: 0.095,
        pulses: 4,
      },
      {
        color: PALETTE.blue,
        points: [
          [-17, 1.4, -12.0],
          [-5.0, -0.2, -9.0],
          [5.5, 1.5, -13.5],
          [17, -0.4, -17.0],
        ],
        speed: 0.082,
        pulses: 4,
      },
      {
        color: PALETTE.mint,
        points: [
          [-15, -1.6, -15.0],
          [-3.0, -0.8, -12.5],
          [6.5, -1.5, -16.5],
          [18, 0.2, -21.0],
        ],
        speed: 0.074,
        pulses: 3,
      },
      {
        color: PALETTE.blue,
        points: [
          [-18, 2.3, -17.5],
          [-6.0, 0.7, -15.5],
          [4.0, 2.0, -19.0],
          [16, 0.9, -22.0],
        ],
        speed: 0.068,
        pulses: 3,
      },
    ];

    const signalPulses: SignalPulse[] = [];

    for (let fi = 0; fi < filamentSpecs.length; fi++) {
      const spec = filamentSpecs[fi];
      const curve = new THREE.CatmullRomCurve3(
        spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      );
      const lineGeo = track(new THREE.BufferGeometry().setFromPoints(curve.getPoints(96)));
      const lineMat = track(
        new THREE.LineBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: 0.22,
        }),
      );
      scene.add(new THREE.Line(lineGeo, lineMat));

      const col = new THREE.Color(spec.color);
      for (let k = 0; k < spec.pulses; k++) {
        signalPulses.push({
          curve,
          offset: (k / spec.pulses + fi * 0.19) % 1,
          speed: spec.speed,
          color: col,
        });
      }
    }

    // ------------------------------------------------------------------
    // 4. Precision Light Pulses Gliding Along Filaments (1 draw call)
    // ------------------------------------------------------------------
    const pulseCount = signalPulses.length;
    const pulsePositions = new Float32Array(pulseCount * 3);
    const pulseColors = new Float32Array(pulseCount * 3);
    for (let i = 0; i < pulseCount; i++) {
      const c = signalPulses[i].color;
      pulseColors[i * 3] = c.r;
      pulseColors[i * 3 + 1] = c.g;
      pulseColors[i * 3 + 2] = c.b;
    }

    const pulseGeo = track(new THREE.BufferGeometry());
    pulseGeo.setAttribute("position", new THREE.BufferAttribute(pulsePositions, 3));
    pulseGeo.setAttribute("color", new THREE.BufferAttribute(pulseColors, 3));

    const pulseMat = track(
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
            gl_PointSize = clamp(28.0 / -mvPosition.z, 3.0, 8.5);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float alpha = smoothstep(0.5, 0.05, d) * 0.85;
            gl_FragColor = vec4(vColor, alpha);
          }
        `,
      }),
    );
    scene.add(new THREE.Points(pulseGeo, pulseMat));

    // ------------------------------------------------------------------
    // 5. Listeners & RAF Loop (zero React state updates per frame)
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

      // Scroll-choreographed camera interpolation + subtle damped pointer parallax
      const progress = progressRef.current;
      sampleCamera(progress, targetPos, targetLook);

      const pDamp = 1 - Math.exp(-4.0 * dt);
      smoothPointer.x += (pointerRef.current.x - smoothPointer.x) * pDamp;
      smoothPointer.y += (pointerRef.current.y - smoothPointer.y) * pDamp;

      targetPos.x += smoothPointer.x * 0.65;
      targetPos.y -= smoothPointer.y * 0.4;

      const camDamp = 1 - Math.exp(-5.0 * dt);
      currentPos.lerp(targetPos, camDamp);
      currentLook.lerp(targetLook, camDamp);
      camera.position.copy(currentPos);
      camera.lookAt(currentLook);

      // Horizon warms gently toward #29110A around Chapter 3 Verification/Repair (progress ≈ 0.50)
      const heatTarget = Math.exp(-Math.pow((progress - 0.5) / 0.2, 2));
      horizonUniforms.uHeat.value += (heatTarget - horizonUniforms.uHeat.value) * camDamp;

      // Advance precision light pulses along deep background filaments
      const posAttr = pulseGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pulseCount; i++) {
        const pulse = signalPulses[i];
        const raw = (pulse.offset + elapsed * pulse.speed) % 1;
        const u = Math.min(0.9999, Math.max(0, raw < 0 ? raw + 1 : raw));
        pulse.curve.getPointAt(u, tmpVec);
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
        <StaticLatticeFallback />
      ) : (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 block h-full w-full bg-[#050608]"
        />
      )}

      {/* Atmospheric vignette + editorial contrast scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            "radial-gradient(130% 95% at 50% 45%, transparent 40%, rgba(5, 6, 8, 0.8) 100%), linear-gradient(180deg, rgba(5, 6, 8, 0.45) 0%, transparent 25%, rgba(5, 6, 8, 0.55) 100%)",
        }}
      />

      {/* Subtle 5% static film grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2] opacity-[0.05]"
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
            className={
              paused ? "h-1.5 w-1.5 rounded-full bg-[#FFB020]" : "h-1.5 w-1.5 rounded-full bg-[#45E0BC]"
            }
          />
          {paused ? "Play motion" : "Pause motion"}
        </button>
      ) : null}
    </>
  );
}
