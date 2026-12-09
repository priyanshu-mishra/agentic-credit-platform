"use client";

import * as React from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { AgentGraphTopology, GraphNode, GraphNodeState } from "@/lib/agent-graph-state";
import { cn } from "@/lib/utils";

export type AgentConstellationProps = {
  topology: AgentGraphTopology;
  height?: number;
  interactive?: boolean;
  className?: string;
};

const STATE_COLOR: Record<GraphNodeState, string> = {
  running: "#2DD4BF",
  waiting: "#F59E0B",
  failed: "#F87171",
  done: "#C8D0DC",
  idle: "#3B4250",
};

const STATE_EMISSIVE_INTENSITY: Record<GraphNodeState, number> = {
  running: 1.4,
  waiting: 1.15,
  failed: 1.1,
  done: 0.45,
  idle: 0.12,
};

let cachedWebGLSupport: boolean | null = null;

function getWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }
    const ext = gl.getExtension("WEBGL_lose_context");
    if (ext) ext.loseContext();
    cachedWebGLSupport = true;
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

const subscribeNoop = () => () => {};
const getServerFalse = () => false;
const getServerTrue = () => true;

function subscribeReducedMotion(cb: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeVisibility(cb: () => void): () => void {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}

function getDocHidden(): boolean {
  return document.hidden;
}

type ErrorBoundaryProps = {
  fallback: React.ReactNode;
  children: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

class CanvasErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function NodeSphere({ node, animate }: { node: GraphNode; animate: boolean }) {
  const meshRef = React.useRef<THREE.Mesh>(null);
  const haloRef = React.useRef<THREE.Mesh>(null);
  const color = STATE_COLOR[node.state];
  const emissiveIntensity = STATE_EMISSIVE_INTENSITY[node.state];
  const isActive = node.state === "running" || node.state === "waiting";
  const baseRadius = node.role === "synthesis" || node.role === "verify" ? 0.19 : 0.15;

  useFrame((state) => {
    if (!animate) return;
    const t = state.clock.getElapsedTime();
    if (meshRef.current && isActive) {
      const speed = node.state === "running" ? 2.1 : 1.4;
      const amp = node.state === "running" ? 0.11 : 0.07;
      const scale = 1 + Math.sin(t * speed) * amp;
      meshRef.current.scale.setScalar(scale);
    }
    if (haloRef.current && isActive) {
      haloRef.current.rotation.z = t * 0.45;
      haloRef.current.rotation.x = Math.PI / 3 + Math.sin(t * 0.6) * 0.18;
    }
  });

  return (
    <group position={node.pos}>
      <mesh ref={meshRef}>
        <sphereGeometry args={[baseRadius, 28, 28]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={emissiveIntensity}
          roughness={0.32}
          metalness={0.18}
        />
      </mesh>
      {isActive ? (
        <mesh ref={haloRef} rotation={[Math.PI / 3, 0, 0]}>
          <torusGeometry args={[baseRadius * 1.85, 0.014, 12, 40]} />
          <meshBasicMaterial
            color={color}
            wireframe
            transparent
            opacity={node.state === "running" ? 0.55 : 0.45}
          />
        </mesh>
      ) : null}
    </group>
  );
}

function ConstellationScene({
  topology,
  animate,
  interactive,
  pointerRef,
}: {
  topology: AgentGraphTopology;
  animate: boolean;
  interactive: boolean;
  pointerRef: React.RefObject<{ x: number; y: number }>;
}) {
  const groupRef = React.useRef<THREE.Group>(null);
  const phaseRef = React.useRef(0);

  const nodeMap = React.useMemo(() => {
    const map = new Map<string, GraphNode>();
    for (const n of topology.nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [topology.nodes]);

  const edgeSegments = React.useMemo(() => {
    const list: Array<{
      key: string;
      points: [number, number, number][];
      active: boolean;
      dashed: boolean;
    }> = [];
    for (const edge of topology.edges) {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      list.push({
        key: `${edge.from}->${edge.to}`,
        points: [a.pos, b.pos],
        active: edge.active,
        dashed: Boolean(edge.dashed),
      });
    }
    return list;
  }, [topology.edges, nodeMap]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    if (animate) {
      phaseRef.current += Math.min(delta, 0.05) * 0.22;
      const targetRotY = Math.sin(phaseRef.current) * 0.16 + (interactive ? pointerRef.current.x * 0.12 : 0);
      const targetRotX = Math.cos(phaseRef.current * 0.7) * 0.06 + (interactive ? -pointerRef.current.y * 0.08 : 0);
      groupRef.current.rotation.y += (targetRotY - groupRef.current.rotation.y) * 0.04;
      groupRef.current.rotation.x += (targetRotX - groupRef.current.rotation.x) * 0.04;
    }
  });

  return (
    <>
      <ambientLight intensity={0.55} />
      <pointLight position={[4, 4, 5]} intensity={1.1} color="#E6E8EB" />
      <pointLight position={[-4, -2, 3]} intensity={0.6} color="#2DD4BF" />
      <group ref={groupRef} position={[0, 0.08, 0]}>
        {edgeSegments.map((seg) => (
          <Line
            key={seg.key}
            points={seg.points}
            color={seg.active ? "#2DD4BF" : "#2A303C"}
            lineWidth={seg.active ? 1.5 : 1}
            transparent
            opacity={seg.active ? 0.55 : 0.35}
            dashed={seg.dashed}
            dashSize={0.14}
            gapSize={0.1}
          />
        ))}
        {topology.nodes.map((node) => (
          <NodeSphere key={node.id} node={node} animate={animate} />
        ))}
      </group>
    </>
  );
}

function ConstellationSvgFallback({
  topology,
  height,
}: {
  topology: AgentGraphTopology;
  height: number;
}) {
  const width = 800;
  const vbHeight = 320;

  const project = (pos: [number, number, number]): { x: number; y: number } => {
    const [px, py] = pos;
    const x = ((px + 4.1) / 8.2) * (width - 96) + 48;
    const y = ((-py + 1.8) / 3.6) * (vbHeight - 84) + 32;
    return { x, y };
  };

  const nodePositions = new Map<string, { x: number; y: number; node: GraphNode }>();
  for (const node of topology.nodes) {
    nodePositions.set(node.id, { ...project(node.pos), node });
  }

  return (
    <div
      data-testid="constellation-svg-fallback"
      className="relative flex w-full items-center justify-center overflow-hidden"
      style={{ height }}
    >
      <svg
        viewBox={`0 0 ${width} ${vbHeight}`}
        className="h-full w-full"
        role="img"
        aria-label="Multi-agent workflow topology constellation"
      >
        <defs>
          <radialGradient id="aegis-constellation-glow" cx="50%" cy="48%" r="50%">
            <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#0A0B0D" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width={width} height={vbHeight} fill="url(#aegis-constellation-glow)" />

        {topology.edges.map((edge) => {
          const a = nodePositions.get(edge.from);
          const b = nodePositions.get(edge.to);
          if (!a || !b) return null;
          return (
            <line
              key={`${edge.from}->${edge.to}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={edge.active ? "#2DD4BF" : "#2A303C"}
              strokeOpacity={edge.active ? 0.55 : 0.4}
              strokeWidth={edge.active ? 1.75 : 1.15}
              strokeDasharray={edge.dashed ? "5 4" : undefined}
            />
          );
        })}

        {topology.nodes.map((node) => {
          const p = nodePositions.get(node.id);
          if (!p) return null;
          const color = STATE_COLOR[node.state];
          const isActive = node.state === "running" || node.state === "waiting";
          const radius = node.role === "synthesis" || node.role === "verify" ? 10 : 8;
          return (
            <g key={node.id} transform={`translate(${p.x}, ${p.y})`}>
              {isActive ? (
                <circle
                  r={radius + 7}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.45}
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                />
              ) : null}
              <circle r={radius + 2} fill={color} fillOpacity={isActive ? 0.2 : 0.08} />
              <circle r={radius} fill={color} />
              <text
                y={radius + 16}
                textAnchor="middle"
                fill="#8B929C"
                fontSize="11"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AgentConstellation({
  topology,
  height = 280,
  interactive = false,
  className,
}: AgentConstellationProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const pointerRef = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const webglReady = React.useSyncExternalStore(subscribeNoop, getWebGLSupport, getServerFalse);
  const reducedMotion = React.useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerTrue);
  const docHidden = React.useSyncExternalStore(subscribeVisibility, getDocHidden, getServerFalse);
  const [contextLost, setContextLost] = React.useState(false);
  const [userPaused, setUserPaused] = React.useState(false);
  const [inView, setInView] = React.useState(true);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const use3D = webglReady && !contextLost && !reducedMotion;
  const isAnimating = use3D && !userPaused && !docHidden && inView;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !isAnimating || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerRef.current = { x: nx, y: ny };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
  };

  const fallback = <ConstellationSvgFallback topology={topology} height={height} />;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn(
        "relative overflow-hidden rounded-lg border border-[#23272E] bg-[#0A0B0D]",
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 55% at 50% 45%, rgba(45, 212, 191, 0.08) 0%, rgba(10, 11, 13, 0) 100%)",
        }}
        aria-hidden="true"
      />

      {use3D ? (
        <div style={{ height }} className="relative w-full">
          <CanvasErrorBoundary fallback={fallback}>
            <Canvas
              dpr={[1, 1.5]}
              frameloop={isAnimating ? "always" : "demand"}
              camera={{ position: [0, 0.2, 6.2], fov: 38 }}
              gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener(
                  "webglcontextlost",
                  (evt) => {
                    evt.preventDefault();
                    setContextLost(true);
                  },
                  false,
                );
              }}
            >
              <ConstellationScene
                topology={topology}
                animate={isAnimating}
                interactive={interactive}
                pointerRef={pointerRef}
              />
            </Canvas>
          </CanvasErrorBoundary>
        </div>
      ) : (
        fallback
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#23272E] bg-[#111317]/90 px-3 py-2 text-[11px] text-[#8B929C]">
        <div className="flex flex-wrap items-center gap-3" aria-label="Constellation node legend">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" aria-hidden="true" />
            <span>Active</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" aria-hidden="true" />
            <span>Waiting</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#C8D0DC]" aria-hidden="true" />
            <span>Done</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F87171]" aria-hidden="true" />
            <span>Failed</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {use3D ? (
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              className="rounded border border-[#23272E] bg-[#16191E] px-2 py-0.5 font-mono text-[11px] text-[#E6E8EB] transition-colors hover:border-[#2DD4BF]/50 hover:text-[#2DD4BF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2DD4BF]"
            >
              {userPaused ? "Play motion" : "Pause motion"}
            </button>
          ) : (
            <span className="font-mono text-[11px] text-[#8B929C]">Static topology</span>
          )}
        </div>
      </div>
    </div>
  );
}
