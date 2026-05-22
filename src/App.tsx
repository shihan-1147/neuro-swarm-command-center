import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Activity, Brain, Cpu, Globe, Hexagon, Layers,
  Network, Shield, Zap, Terminal, BarChart3,
  Wifi, Server, ChevronRight, AlertTriangle, XCircle,
  Volume2, VolumeX, Minus, X
} from 'lucide-react';
import {
  AreaChart, Area, RadarChart, Radar as RechartsRadar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, XAxis, YAxis, Tooltip
} from 'recharts';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';

let tauriWindow: { minimize: () => Promise<void>; close: () => Promise<void> } | null = null;
import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
  const win = getCurrentWindow();
  tauriWindow = { minimize: () => win.minimize(), close: () => win.close() };
}).catch(() => {
  tauriWindow = null;
});

interface TelemetryPoint {
  time: string;
  tensor: number;
  vram: number;
}

interface LogEntry {
  id: number;
  time: string;
  agent: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

interface Thread {
  id: string;
  name: string;
  progress: number;
  status: 'active' | 'idle' | 'spiking';
}

interface RadarMetric {
  metric: string;
  value: number;
  fullMark: number;
}

const AGENTS = ['Planner', 'Critic', 'Executor', 'Reflector', 'Archiver', 'Orchestrator'];
const LOG_MESSAGES = [
  'Dispatching inference batch #0x{hex}',
  'Gradient sync completed across {n} nodes',
  'Attention layer {n} cache flushed',
  'Token throughput: {n} tok/s — nominal',
  'VRAM allocation: {n}MB / 24576MB',
  'Embedding pipeline stage {n} — OK',
  'Context window utilization: {n}%',
  'Checkpoint saved: model_v{n}.pt',
  'Latency spike detected: {n}ms (threshold: 45ms)',
  'Dropped packet on shard-{n} — retrying',
  'MoE router dispatched to expert-{n}',
  'KV-cache compression ratio: {n}x',
  'Quantization pass {n}/4 — INT8',
  'Reward signal normalized: +{n}',
  'Pipeline bubble detected — draining',
];

const CRISIS_LOG_MESSAGES = [
  'CRITICAL: Tensor core {n} — thermal runaway detected',
  'PACKET LOSS: Shard-{n} unresponsive — {n}ms timeout',
  'TIMEOUT: Inference batch #0x{hex} exceeded 5000ms deadline',
  'CRITICAL: VRAM overflow — emergency OOM on device {n}',
  'SYSTEM FAILURE: Gradient sync lost {n} nodes',
  'ALERT: Context window corruption detected — seq_len {n}',
  'CRITICAL: MoE router deadlock — expert-{n} unreachable',
  'PACKET LOSS: Cross-shard communication failure on link-{n}',
  'TIMEOUT: Checkpoint write failed — disk I/O saturation',
  'CRITICAL: Reward signal NaN — training pipeline halted',
  'SYSTEM FAILURE: KV-cache deserialization error on layer {n}',
  'ALERT: Memory bus bandwidth exceeded — {n}% saturation',
  'CRITICAL: CUDA kernel launch failed — device {n} hung',
  'PACKET LOSS: RPC timeout on node AS-{n} — retrying 3/3',
  'TIMEOUT: Tokenizer deadlock — queue depth {n}',
];

function randHex(len: number) {
  return Array.from({ length: len }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('').toUpperCase();
}

function rand(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min: number, max: number) {
  return +(Math.random() * (max - min) + min).toFixed(1);
}

function generateTelemetry(): TelemetryPoint[] {
  const now = Date.now();
  return Array.from({ length: 20 }, (_, i) => {
    const t = new Date(now - (19 - i) * 2000);
    return {
      time: t.toLocaleTimeString('en-US', { hour12: false }),
      tensor: randFloat(45, 98),
      vram: randFloat(30, 85),
    };
  });
}

function generateLogEntry(id: number): LogEntry {
  const templates = LOG_MESSAGES[rand(0, LOG_MESSAGES.length - 1)];
  const message = templates
    .replace('{hex}', randHex(4))
    .replace('{n}', String(rand(1, 128)));
  const agent = AGENTS[rand(0, AGENTS.length - 1)];
  const types: LogEntry['type'][] = ['info', 'info', 'info', 'success', 'success', 'warning', 'error'];
  return {
    id,
    time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    agent,
    message,
    type: types[rand(0, types.length - 1)],
  };
}

function generateCrisisLogEntry(id: number): LogEntry {
  const templates = CRISIS_LOG_MESSAGES[rand(0, CRISIS_LOG_MESSAGES.length - 1)];
  const message = templates
    .replace(/{hex}/g, randHex(4))
    .replace(/{n}/g, String(rand(1, 256)));
  const agent = AGENTS[rand(0, AGENTS.length - 1)];
  const types: LogEntry['type'][] = ['error', 'error', 'error', 'warning', 'warning'];
  return {
    id,
    time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    agent,
    message,
    type: types[rand(0, types.length - 1)],
  };
}

function generateCrisisTelemetry(): TelemetryPoint {
  return {
    time: new Date().toLocaleTimeString('en-US', { hour12: false }),
    tensor: randFloat(88, 100),
    vram: randFloat(82, 99),
  };
}

function generateCrisisRadarMetrics(): RadarMetric[] {
  return [
    { metric: 'Latency', value: rand(85, 100), fullMark: 100 },
    { metric: 'Throughput', value: rand(5, 30), fullMark: 100 },
    { metric: 'Accuracy', value: rand(20, 50), fullMark: 100 },
    { metric: 'Ctx Window', value: rand(90, 100), fullMark: 100 },
    { metric: 'Memory', value: rand(92, 100), fullMark: 100 },
    { metric: 'Bandwidth', value: rand(95, 100), fullMark: 100 },
  ];
}

function generateRadarMetrics(): RadarMetric[] {
  return [
    { metric: 'Latency', value: rand(60, 95), fullMark: 100 },
    { metric: 'Throughput', value: rand(50, 98), fullMark: 100 },
    { metric: 'Accuracy', value: rand(70, 99), fullMark: 100 },
    { metric: 'Ctx Window', value: rand(40, 90), fullMark: 100 },
    { metric: 'Memory', value: rand(55, 95), fullMark: 100 },
    { metric: 'Bandwidth', value: rand(45, 92), fullMark: 100 },
  ];
}

function generateThreads(): Thread[] {
  return [
    { id: 'THR-0x' + randHex(2), name: 'Inference.Batch.0', progress: rand(10, 95), status: 'active' },
    { id: 'THR-0x' + randHex(2), name: 'Gradient.Sync', progress: rand(5, 80), status: 'active' },
    { id: 'THR-0x' + randHex(2), name: 'Tokenizer.Stream', progress: rand(20, 99), status: 'spiking' },
    { id: 'THR-0x' + randHex(2), name: 'MoE.Router.Pipe', progress: rand(15, 75), status: 'active' },
    { id: 'THR-0x' + randHex(2), name: 'KV.Cache.Compact', progress: rand(30, 90), status: 'idle' },
    { id: 'THR-0x' + randHex(2), name: 'Checkpoint.Writer', progress: rand(5, 60), status: 'idle' },
    { id: 'THR-0x' + randHex(2), name: 'Reward.Calc', progress: rand(10, 85), status: 'active' },
    { id: 'THR-0x' + randHex(2), name: 'Embed.LOOKUP', progress: rand(40, 99), status: 'spiking' },
  ];
}

const EDGE_NODES = [
  { x: 50, y: 50, label: 'US-W', active: true, lat: 37.7, lng: -122.4 },
  { x: 130, y: 45, label: 'US-E', active: true, lat: 40.7, lng: -74.0 },
  { x: 220, y: 40, label: 'EU-W', active: true, lat: 51.5, lng: -0.1 },
  { x: 290, y: 55, label: 'EU-C', active: false, lat: 48.8, lng: 2.3 },
  { x: 360, y: 50, label: 'AS-1', active: true, lat: 35.6, lng: 139.6 },
  { x: 420, y: 35, label: 'AS-2', active: true, lat: 31.2, lng: 121.4 },
  { x: 100, y: 120, label: 'SA-1', active: false, lat: -23.5, lng: -46.6 },
  { x: 260, y: 110, label: 'AF-1', active: false, lat: -33.9, lng: 18.4 },
  { x: 380, y: 115, label: 'OC-1', active: true, lat: -33.8, lng: 151.2 },
  { x: 320, y: 85, label: 'ME-1', active: true, lat: 25.2, lng: 55.2 },
  { x: 180, y: 75, label: 'EU-N', active: true, lat: 59.3, lng: 18.0 },
  { x: 450, y: 80, label: 'AS-3', active: false, lat: 1.3, lng: 103.8 },
];

const NODE_ARCS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6],
  [2, 10], [3, 9], [4, 8], [5, 11], [7, 9], [1, 6],
  [10, 3], [9, 4],
];

function latLngToVector3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -(radius * Math.sin(phi) * Math.cos(theta)),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function createArcPoints(start: THREE.Vector3, end: THREE.Vector3, segments: number = 32): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const dist = start.distanceTo(end);
  mid.normalize().multiplyScalar(start.length() + dist * 0.25);
  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  for (let i = 0; i <= segments; i++) {
    points.push(curve.getPoint(i / segments));
  }
  return points;
}

function HoloGlobeScene({ isCrisisMode, activeNodes }: { isCrisisMode: boolean; activeNodes: boolean[] }) {
  const groupRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  const globeColor = isCrisisMode ? '#FF3300' : '#00F0FF';
  const secondaryColor = isCrisisMode ? '#FFB800' : '#B026FF';

  const nodePositions = useMemo(() =>
    EDGE_NODES.map((n) => latLngToVector3(n.lat, n.lng, 1.02)),
    []
  );

  const arcPoints = useMemo(() =>
    NODE_ARCS.map(([a, b]) => {
      const pts = createArcPoints(nodePositions[a], nodePositions[b]);
      return pts.map((p) => [p.x, p.y, p.z] as [number, number, number]);
    }),
    [nodePositions]
  );

  useFrame((_, delta) => {
    if (groupRef.current) {
      const speed = isCrisisMode ? 0.6 : 0.08;
      groupRef.current.rotation.y += delta * speed;
    }
    if (glowRef.current) {
      const mat = glowRef.current.material as THREE.MeshBasicMaterial;
      const t = Date.now() * 0.002;
      mat.opacity = isCrisisMode
        ? 0.06 + Math.sin(t * 3) * 0.04
        : 0.04 + Math.sin(t) * 0.02;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.15, 0, 0.1]}>
      <mesh ref={glowRef}>
        <sphereGeometry args={[1.08, 32, 32]} />
        <meshBasicMaterial
          color={globeColor}
          transparent
          opacity={0.04}
          side={THREE.BackSide}
        />
      </mesh>

      <mesh>
        <icosahedronGeometry args={[1, 2]} />
        <meshBasicMaterial
          color={globeColor}
          wireframe
          transparent
          opacity={isCrisisMode ? 0.25 : 0.12}
        />
      </mesh>

      <mesh>
        <icosahedronGeometry args={[1.005, 1]} />
        <meshBasicMaterial
          color={secondaryColor}
          wireframe
          transparent
          opacity={isCrisisMode ? 0.12 : 0.06}
        />
      </mesh>

      <mesh>
        <sphereGeometry args={[0.99, 24, 24]} />
        <meshBasicMaterial
          color={globeColor}
          transparent
          opacity={0.015}
          side={THREE.BackSide}
        />
      </mesh>

      {nodePositions.map((pos, i) => {
        const isActive = activeNodes[i];
        const nodeColor = isActive
          ? (isCrisisMode ? '#FF3300' : '#00F0FF')
          : '#333344';
        return (
          <group key={EDGE_NODES[i].label} position={pos}>
            <mesh>
              <sphereGeometry args={[isActive ? 0.035 : 0.02, 12, 12]} />
              <meshBasicMaterial
                color={nodeColor}
                transparent
                opacity={isActive ? 0.9 : 0.3}
              />
            </mesh>
            {isActive && (
              <mesh>
                <sphereGeometry args={[0.06, 12, 12]} />
                <meshBasicMaterial
                  color={nodeColor}
                  transparent
                  opacity={0.15}
                />
              </mesh>
            )}
            {isActive && (
              <Html
                center
                position={[0, 0.08, 0]}
                style={{
                  pointerEvents: 'none',
                  userSelect: 'none',
                }}
              >
                <div
                  className="font-mono whitespace-nowrap"
                  style={{
                    fontSize: '8px',
                    color: isCrisisMode ? 'rgba(255,51,0,0.8)' : 'rgba(0,240,255,0.7)',
                    textShadow: isCrisisMode
                      ? '0 0 4px rgba(255,51,0,0.6)'
                      : '0 0 4px rgba(0,240,255,0.4)',
                    letterSpacing: '0.05em',
                  }}
                >
                  {EDGE_NODES[i].label}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {arcPoints.map((points, i) => {
        const [a, b] = NODE_ARCS[i];
        const bothActive = activeNodes[a] && activeNodes[b];
        return (
          <Line
            key={`arc-${i}`}
            points={points}
            color={bothActive ? (isCrisisMode ? '#FF3300' : '#00F0FF') : '#222233'}
            transparent
            opacity={bothActive ? (isCrisisMode ? 0.6 : 0.3) : 0.08}
            lineWidth={bothActive ? 1.5 : 0.5}
          />
        );
      })}

      {[0.4, 0.7, 1.0].map((r) => (
        <mesh key={`ring-${r}`} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r, r + 0.003, 64]} />
          <meshBasicMaterial
            color={globeColor}
            transparent
            opacity={isCrisisMode ? 0.12 : 0.06}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

const AGENT_POSITIONS = [
  { id: 'Orchestrator', x: 250, y: 60, isMaster: true },
  { id: 'Planner', x: 100, y: 140, isMaster: false },
  { id: 'Critic', x: 400, y: 140, isMaster: false },
  { id: 'Executor', x: 100, y: 260, isMaster: false },
  { id: 'Reflector', x: 250, y: 260, isMaster: false },
  { id: 'Archiver', x: 400, y: 260, isMaster: false },
];

const AGENT_CONNECTIONS = [
  { from: 0, to: 1 },
  { from: 0, to: 2 },
  { from: 1, to: 3 },
  { from: 1, to: 4 },
  { from: 2, to: 4 },
  { from: 2, to: 5 },
  { from: 3, to: 4 },
  { from: 4, to: 5 },
  { from: 0, to: 4 },
];

function getCurvePath(x1: number, y1: number, x2: number, y2: number) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const cx = mx - dy * 0.15;
  const cy = my + dx * 0.15;
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

function HoloNavBar({
  isCrisisMode,
  onToggleCrisis,
  isMuted,
  onToggleMute,
}: {
  isCrisisMode: boolean;
  onToggleCrisis: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
}) {
  const [utc, setUtc] = useState('');
  const [memAddr, setMemAddr] = useState('');
  const [quantumProgress, setQuantumProgress] = useState(0);

  useEffect(() => {
    const tick = () => {
      setUtc(new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC');
      setMemAddr(`0x${randHex(4)}:${randHex(4)}:${randHex(4)}`);
      setQuantumProgress(isCrisisMode ? rand(85, 99) : rand(12, 92));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const statuses = isCrisisMode
    ? [
        { label: 'CORE', color: 'bg-[#FF3300]', critical: true },
        { label: 'SWARM', color: 'bg-[#FF3300]', critical: true },
        { label: 'NET', color: 'bg-[#FFB800]', critical: true },
        { label: 'ALERT', color: 'bg-[#FF3300]', critical: true },
      ]
    : [
        { label: 'CORE', color: 'bg-[#00F0FF]', critical: false },
        { label: 'SWARM', color: 'bg-[#B026FF]', critical: false },
        { label: 'NET', color: 'bg-emerald-400', critical: false },
        { label: 'ALERT', color: 'bg-[#FFB800]', critical: true },
      ];

  const accentColor = isCrisisMode ? '#FF3300' : '#00F0FF';

  return (
    <motion.header
      data-tauri-drag-region
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      className={`glass-panel rounded-lg px-4 py-2.5 flex items-center justify-between gap-4 select-none ${isCrisisMode ? 'crisis-panel' : ''}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Brain
            className="w-5 h-5"
            style={{
              color: accentColor,
              filter: `drop-shadow(0 0 6px ${accentColor}80)`,
              animation: isCrisisMode ? 'blink-dot 0.5s ease-in-out infinite' : undefined,
            }}
          />
          <span
            className="font-display text-sm font-bold tracking-[0.2em]"
            style={{
              color: accentColor,
              textShadow: `0 0 8px ${accentColor}66`,
              animation: isCrisisMode ? 'crisis-text-pulse 0.6s ease-in-out infinite' : undefined,
            }}
          >
            {isCrisisMode ? '⚠ CRISIS' : 'NEURO-SWARM'}
          </span>
        </div>
        <div className="w-px h-5 bg-white/10 mx-1" />
        <span className="font-display text-[10px] tracking-[0.15em] text-white/40 uppercase">
          {isCrisisMode ? 'OVERLOAD PROTOCOL ACTIVE' : 'Command Center v3.7.1'}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onToggleCrisis}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-mono text-[10px] tracking-wider uppercase transition-all duration-300 ${
            isCrisisMode
              ? 'bg-[#FF3300]/20 border border-[#FF3300]/60 text-[#FF3300] shadow-[0_0_15px_rgba(255,51,0,0.3)]'
              : 'bg-[#FFB800]/10 border border-[#FFB800]/30 text-[#FFB800]/70 hover:text-[#FFB800] hover:border-[#FFB800]/50'
          }`}
          style={isCrisisMode ? { animation: 'crisis-text-pulse 0.8s ease-in-out infinite' } : undefined}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {isCrisisMode ? 'DEACTIVATE' : 'SIMULATE OVERLOAD'}
        </motion.button>

        {isCrisisMode && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={onToggleMute}
            className="flex items-center justify-center w-7 h-7 rounded bg-white/5 border border-white/10 hover:border-white/20 transition-colors"
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#FFB800]" />
            )}
          </motion.button>
        )}

        <div className="w-px h-5 bg-white/10" />

        <div className="flex items-center gap-3">
          {statuses.map((s) => (
            <div key={s.label} className="flex items-center gap-1.5">
              <div
                className={`w-1.5 h-1.5 rounded-full ${s.color}`}
                style={{
                  animation: s.critical
                    ? `blink-dot ${isCrisisMode ? '0.3s' : '0.8s'} ease-in-out infinite`
                    : 'pulse-cyan 2s ease-in-out infinite',
                }}
              />
              <span className="font-mono text-[10px] text-white/50 tracking-wider">
                {s.label}
              </span>
            </div>
          ))}
        </div>

        <div className="w-px h-5 bg-white/10" />

        <div className="flex items-center gap-2 overflow-hidden max-w-[200px]">
          <Hexagon className="w-3.5 h-3.5 text-[#B026FF]/60 shrink-0" />
          <span
            className="font-mono text-[10px] text-[#B026FF]/60 whitespace-nowrap"
            style={{ animation: `hex-scroll ${isCrisisMode ? '3s' : '12s'} linear infinite` }}
          >
            {memAddr} &nbsp; {memAddr} &nbsp;
          </span>
        </div>

        <div className="w-px h-5 bg-white/10" />

        <span
          className="font-mono text-[11px] tracking-wider whitespace-nowrap"
          style={{
            color: isCrisisMode ? '#FF3300' : 'rgba(0,240,255,0.7)',
          }}
        >
          {utc}
        </span>

        <div className="w-px h-5 bg-white/10" />

        <div className="flex items-center gap-2 min-w-[180px]">
          <Zap
            className="w-3.5 h-3.5"
            style={{
              color: isCrisisMode ? '#FF3300' : '#FFB800',
              animation: isCrisisMode ? 'blink-dot 0.3s ease-in-out infinite' : undefined,
            }}
          />
          <div className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden relative">
            <div
              className="h-full rounded-full transition-all duration-300 ease-out"
              style={{
                width: `${quantumProgress}%`,
                background: isCrisisMode
                  ? 'linear-gradient(90deg, #FF3300, #FFB800)'
                  : 'linear-gradient(90deg, #00F0FF, #B026FF)',
                backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 8px, rgba(0,0,0,0.3) 8px, rgba(0,0,0,0.3) 10px)',
                backgroundSize: '40px 100%',
                animation: `quantum-stripe ${isCrisisMode ? '0.3s' : '1s'} linear infinite`,
              }}
            />
          </div>
          <span className="font-mono text-[10px] text-white/50 w-8 text-right">
            {quantumProgress}%
          </span>
        </div>

        <div className="w-px h-5 bg-white/10" data-no-drag />

        <div className="flex items-center gap-1" data-no-drag>
          <button
            onClick={() => tauriWindow?.minimize()}
            className="flex items-center justify-center w-7 h-7 rounded hover:bg-white/10 transition-colors group"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5 text-white/40 group-hover:text-[#00F0FF] transition-colors" />
          </button>
          <button
            onClick={() => tauriWindow?.close()}
            className="flex items-center justify-center w-7 h-7 rounded hover:bg-red-500/20 transition-colors group"
            title="Close"
          >
            <X className="w-3.5 h-3.5 text-white/40 group-hover:text-red-400 transition-colors" />
          </button>
        </div>
      </div>
    </motion.header>
  );
}

function AgentSwarmTopology({
  selectedAgent,
  onSelectAgent,
  isCrisisMode,
}: {
  selectedAgent: string | null;
  onSelectAgent: (agent: string | null) => void;
  isCrisisMode: boolean;
}) {
  const [activeEdge, setActiveEdge] = useState(0);

  useEffect(() => {
    const interval = isCrisisMode ? 300 : 1500;
    const id = setInterval(() => {
      setActiveEdge((p) => (p + 1) % AGENT_CONNECTIONS.length);
    }, interval);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const selectedIdx = selectedAgent
    ? AGENT_POSITIONS.findIndex((n) => n.id === selectedAgent)
    : -1;

  const isEdgeConnected = (connIdx: number) => {
    if (!selectedAgent || selectedIdx < 0) return false;
    const conn = AGENT_CONNECTIONS[connIdx];
    return conn.from === selectedIdx || conn.to === selectedIdx;
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, delay: 0.2 }}
      className={`glass-panel rounded-lg p-3 flex flex-col h-full overflow-hidden ${isCrisisMode ? 'crisis-panel' : ''}`}
      style={{ animation: isCrisisMode ? 'crisis-breathe 0.8s ease-in-out infinite' : 'breathe-border 4s ease-in-out infinite' }}
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <Network className="w-4 h-4" style={{ color: isCrisisMode ? '#FF3300' : '#B026FF' }} />
        <span className="font-display text-xs tracking-[0.15em] text-white/70 uppercase">
          Agent Swarm Topology
        </span>
        {selectedAgent && (
          <span className="font-mono text-[9px] text-[#FFB800] ml-1">
            [{selectedAgent}]
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: isCrisisMode ? '#FF3300' : '#34d399',
              animation: `blink-dot ${isCrisisMode ? '0.3s' : '1.5s'} ease-in-out infinite`,
            }}
          />
          <span
            className="font-mono text-[9px]"
            style={{ color: isCrisisMode ? 'rgba(255,51,0,0.7)' : 'rgba(52,211,153,0.7)' }}
          >
            {isCrisisMode ? 'CRITICAL' : 'ONLINE'}
          </span>
        </div>
      </div>

      <div className="flex-1 relative">
        <svg viewBox="0 0 500 320" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id="glow-cyan-filter">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-purple-filter">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-selected-filter">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <radialGradient id="master-gradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#B026FF" stopOpacity="0.05" />
            </radialGradient>
            <radialGradient id="selected-gradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFB800" stopOpacity="0.4" />
              <stop offset="60%" stopColor="#FFB800" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#FFB800" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="crisis-gradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF3300" stopOpacity="0.5" />
              <stop offset="60%" stopColor="#FF3300" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#FF3300" stopOpacity="0" />
            </radialGradient>
          </defs>

          {AGENT_CONNECTIONS.map((conn, i) => {
            const from = AGENT_POSITIONS[conn.from];
            const to = AGENT_POSITIONS[conn.to];
            const path = getCurvePath(from.x, from.y, to.x, to.y);
            const isActive = i === activeEdge;
            const connected = isEdgeConnected(i);
            const crisisActive = isCrisisMode && isActive;
            return (
              <path
                key={`conn-${i}`}
                d={path}
                fill="none"
                stroke={
                  crisisActive
                    ? '#FF3300'
                    : connected
                    ? '#FFB800'
                    : isActive
                    ? '#00F0FF'
                    : 'rgba(0,240,255,0.12)'
                }
                strokeWidth={crisisActive ? 3 : connected ? 2.5 : isActive ? 2 : 1}
                strokeDasharray="8 6"
                style={{
                  animation: crisisActive
                    ? 'data-flow 0.15s linear infinite'
                    : isActive || connected
                    ? 'data-flow 0.6s linear infinite'
                    : 'data-flow 2s linear infinite',
                  filter: crisisActive
                    ? 'drop-shadow(0 0 8px rgba(255,51,0,0.9))'
                    : connected
                    ? 'drop-shadow(0 0 6px rgba(255,184,0,0.7))'
                    : isActive
                    ? 'drop-shadow(0 0 4px rgba(0,240,255,0.8))'
                    : 'none',
                  opacity: (selectedAgent && !connected) && !isCrisisMode ? 0.25 : 1,
                  transition: 'opacity 0.3s ease, stroke 0.3s ease',
                }}
              />
            );
          })}

          {AGENT_POSITIONS.map((node) => {
            const isSelected = selectedAgent === node.id;
            const isDimmed = selectedAgent && !isSelected && !isCrisisMode;
            const baseOpacity = isDimmed ? 0.3 : 1;

            const nodeStroke = isCrisisMode
              ? (node.isMaster ? '#FF3300' : '#FFB800')
              : isSelected
              ? '#FFB800'
              : node.isMaster
              ? '#00F0FF'
              : '#B026FF';

            const nodeFill = isCrisisMode
              ? (node.isMaster ? 'rgba(255,51,0,0.25)' : 'rgba(255,184,0,0.1)')
              : isSelected
              ? 'rgba(255,184,0,0.2)'
              : node.isMaster
              ? 'rgba(0,240,255,0.15)'
              : 'rgba(176,38,255,0.1)';

            return (
              <g
                key={node.id}
                style={{ cursor: 'pointer', opacity: baseOpacity, transition: 'opacity 0.3s ease' }}
                onClick={() => onSelectAgent(isSelected ? null : node.id)}
              >
                {(isSelected || (isCrisisMode && node.isMaster)) && (
                  <>
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="28"
                      fill={isCrisisMode && node.isMaster ? 'url(#crisis-gradient)' : 'url(#selected-gradient)'}
                      style={{ animation: `pulse-ring ${isCrisisMode ? '0.6s' : '1.2s'} ease-out infinite` }}
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="20"
                      fill="none"
                      stroke={isCrisisMode ? '#FF3300' : '#FFB800'}
                      strokeWidth="2"
                      opacity="0.6"
                      style={{ animation: `pulse-ring-outer ${isCrisisMode ? '0.8s' : '1.8s'} ease-out infinite` }}
                    />
                  </>
                )}

                {node.isMaster && !isSelected && !isCrisisMode && (
                  <>
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="18"
                      fill="none"
                      stroke="#00F0FF"
                      strokeWidth="1"
                      opacity="0.4"
                      style={{ animation: 'pulse-ring 2s ease-out infinite' }}
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="25"
                      fill="none"
                      stroke="#B026FF"
                      strokeWidth="0.5"
                      opacity="0.2"
                      style={{ animation: 'pulse-ring-outer 2.5s ease-out infinite' }}
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="28"
                      fill="url(#master-gradient)"
                    />
                  </>
                )}

                <circle
                  cx={node.x}
                  cy={node.y}
                  r={(isSelected || isCrisisMode) ? 18 : node.isMaster ? 16 : 12}
                  fill={nodeFill}
                  stroke={nodeStroke}
                  strokeWidth={isSelected || isCrisisMode ? 3 : node.isMaster ? 2 : 1}
                  filter={
                    isCrisisMode
                      ? 'url(#glow-selected-filter)'
                      : isSelected
                      ? 'url(#glow-selected-filter)'
                      : node.isMaster
                      ? 'url(#glow-cyan-filter)'
                      : 'url(#glow-purple-filter)'
                  }
                  style={{
                    animation: isCrisisMode
                      ? 'blink-dot 0.4s ease-in-out infinite'
                      : isSelected
                      ? 'blink-dot 1s ease-in-out infinite'
                      : 'node-pulse 3s ease-in-out infinite',
                    animationDelay: `${Math.random() * 2}s`,
                  }}
                />

                <text
                  x={node.x}
                  y={node.y + 1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={isCrisisMode ? '#FF3300' : isSelected ? '#FFB800' : node.isMaster ? '#00F0FF' : '#B026FF'}
                  fontSize="8"
                  fontFamily="'Orbitron', sans-serif"
                  fontWeight="600"
                >
                  {node.id.slice(0, 3).toUpperCase()}
                </text>

                <text
                  x={node.x}
                  y={node.y + ((isSelected || isCrisisMode) || node.isMaster ? 26 : 22)}
                  textAnchor="middle"
                  fill={isCrisisMode ? 'rgba(255,51,0,0.8)' : isSelected ? 'rgba(255,184,0,0.8)' : 'rgba(255,255,255,0.45)'}
                  fontSize="7"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {node.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex items-center justify-between mt-1 pt-2 border-t border-white/5 shrink-0">
        <span className="font-mono text-[9px] text-white/30">
          NODES: {AGENT_POSITIONS.length} | EDGES: {AGENT_CONNECTIONS.length}
        </span>
        <span className="font-mono text-[9px]" style={{ color: isCrisisMode ? 'rgba(255,51,0,0.5)' : 'rgba(0,240,255,0.5)' }}>
          {isCrisisMode ? '⚠ ALL HANDLERS OVERLOADED' : selectedAgent ? `FILTER: ${selectedAgent}` : 'SYNC: 12ms'}
        </span>
      </div>
    </motion.div>
  );
}

function ComputeTelemetry({ isCrisisMode }: { isCrisisMode: boolean }) {
  const [telemetry, setTelemetry] = useState<TelemetryPoint[]>(generateTelemetry());
  const [radarData, setRadarData] = useState<RadarMetric[]>(generateRadarMetrics());

  useEffect(() => {
    const interval = isCrisisMode ? 500 : 2000;
    const id = setInterval(() => {
      setTelemetry((prev) => {
        const next = [...prev.slice(1)];
        next.push(isCrisisMode ? generateCrisisTelemetry() : {
          time: new Date().toLocaleTimeString('en-US', { hour12: false }),
          tensor: randFloat(45, 98),
          vram: randFloat(30, 85),
        });
        return next;
      });
      setRadarData(isCrisisMode ? generateCrisisRadarMetrics() : generateRadarMetrics());
    }, interval);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const CustomTooltip = useCallback(({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number; dataKey: string }>; label?: string }) => {
    if (!active || !payload?.length) return null;
    return (
      <div className="glass-panel rounded px-3 py-2 text-xs font-mono">
        <p className="text-white/50 mb-1">{label}</p>
        {payload.map((p, i) => (
          <p key={i} style={{ color: i === 0 ? '#00F0FF' : '#B026FF' }}>
            {p.dataKey === 'tensor' ? 'Tensor Core' : 'VRAM BW'}: {p.value}%
          </p>
        ))}
      </div>
    );
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.3 }}
      className={`glass-panel rounded-lg p-3 flex flex-col h-full overflow-hidden ${isCrisisMode ? 'crisis-panel' : ''}`}
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <Cpu
          className="w-4 h-4"
          style={{
            color: isCrisisMode ? '#FF3300' : '#00F0FF',
            animation: isCrisisMode ? 'blink-dot 0.4s ease-in-out infinite' : undefined,
          }}
        />
        <span className="font-display text-xs tracking-[0.15em] text-white/70 uppercase">
          Core Compute Telemetry
        </span>
        <div className="ml-auto flex items-center gap-2">
          <span className="font-mono text-[9px]" style={{ color: isCrisisMode ? '#FF3300' : 'rgba(0,240,255,0.6)' }}>
            {telemetry[telemetry.length - 1]?.tensor}% TCU
          </span>
          <span className="font-mono text-[9px]" style={{ color: isCrisisMode ? '#FFB800' : 'rgba(176,38,255,0.6)' }}>
            {telemetry[telemetry.length - 1]?.vram}% VRAM
          </span>
        </div>
      </div>

      <div className="flex-1 flex gap-3 min-h-0">
        <div className="flex-1 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={telemetry} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
              <defs>
                <linearGradient id="tensor-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00F0FF" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#00F0FF" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="vram-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B026FF" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#B026FF" stopOpacity={0} />
                </linearGradient>
                <filter id="line-glow">
                  <feGaussianBlur stdDeviation="2" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <XAxis
                dataKey="time"
                tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 8, fontFamily: "'JetBrains Mono'" }}
                axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 8, fontFamily: "'JetBrains Mono'" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="tensor"
                stroke={isCrisisMode ? '#FF3300' : '#00F0FF'}
                strokeWidth={2}
                fill="url(#tensor-grad)"
                filter="url(#line-glow)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="vram"
                stroke={isCrisisMode ? '#FFB800' : '#B026FF'}
                strokeWidth={1.5}
                fill="url(#vram-grad)"
                filter="url(#line-glow)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="w-[45%] min-w-[140px]">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="70%">
              <PolarGrid stroke="rgba(255,255,255,0.06)" />
              <PolarAngleAxis
                dataKey="metric"
                tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 8, fontFamily: "'JetBrains Mono'" }}
              />
              <PolarRadiusAxis
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <RechartsRadar
                name="Metrics"
                dataKey="value"
                stroke={isCrisisMode ? '#FF3300' : '#00F0FF'}
                fill={isCrisisMode ? '#FF3300' : '#00F0FF'}
                fillOpacity={0.12}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </motion.div>
  );
}

function InferenceStreamTerminal({
  selectedAgent,
  onResetFilter,
  isCrisisMode,
}: {
  selectedAgent: string | null;
  onResetFilter: () => void;
  isCrisisMode: boolean;
}) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const logIdRef = useRef(0);

  useEffect(() => {
    const initial: LogEntry[] = [];
    for (let i = 0; i < 30; i++) {
      const entry = generateLogEntry(logIdRef.current++);
      initial.push(entry);
    }
    setLogs(initial);

    const id = setInterval(() => {
      setLogs((prev) => {
        const next = [...prev, generateLogEntry(logIdRef.current++)];
        return next.length > 120 ? next.slice(-120) : next;
      });
    }, 800);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isCrisisMode) return;
    const id = setInterval(() => {
      setLogs((prev) => {
        const batch = [
          generateCrisisLogEntry(logIdRef.current++),
          generateCrisisLogEntry(logIdRef.current++),
          generateCrisisLogEntry(logIdRef.current++),
        ];
        const next = [...prev, ...batch];
        return next.length > 120 ? next.slice(-120) : next;
      });
    }, 400);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const filteredLogs = selectedAgent
    ? logs.filter((l) => l.agent === selectedAgent)
    : logs;

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [filteredLogs]);

  const typeColor: Record<LogEntry['type'], string> = {
    info: 'text-[#00F0FF]',
    success: 'text-emerald-400',
    warning: 'text-[#FFB800]',
    error: 'text-red-400',
  };

  const agentColor: Record<string, string> = {
    Planner: 'text-[#B026FF]',
    Critic: 'text-[#00F0FF]',
    Executor: 'text-emerald-400',
    Reflector: 'text-[#FFB800]',
    Archiver: 'text-rose-400',
    Orchestrator: 'text-[#B026FF]',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.4 }}
      className={`glass-panel rounded-lg p-3 flex flex-col h-full relative overflow-hidden ${isCrisisMode ? 'crisis-panel' : ''}`}
    >
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        <div
          className="absolute left-0 right-0 h-[60px]"
          style={{
            background: isCrisisMode
              ? 'linear-gradient(180deg, rgba(255,51,0,0.08), transparent)'
              : 'linear-gradient(180deg, rgba(0,240,255,0.04), transparent)',
            animation: `scanline ${isCrisisMode ? '1s' : '3s'} linear infinite`,
          }}
        />
      </div>

      {isCrisisMode && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-[11]">
          <div
            className="absolute left-0 right-0 h-[30px]"
            style={{
              background: 'linear-gradient(180deg, rgba(255,51,0,0.12), transparent)',
              animation: 'crisis-scanline 1.5s linear infinite',
            }}
          />
        </div>
      )}

      <div className="flex items-center gap-2 mb-2 relative z-20 shrink-0">
        <Terminal
          className="w-4 h-4"
          style={{
            color: isCrisisMode ? '#FF3300' : '#34d399',
            animation: isCrisisMode ? 'blink-dot 0.5s ease-in-out infinite' : undefined,
          }}
        />
        <span className="font-display text-xs tracking-[0.15em] text-white/70 uppercase">
          Inference Stream
        </span>
        {isCrisisMode && (
          <span className="font-mono text-[9px] text-[#FF3300] bg-[#FF3300]/10 px-1.5 py-0.5 rounded"
            style={{ animation: 'crisis-text-pulse 0.6s ease-in-out infinite' }}>
            OVERLOAD
          </span>
        )}
        {selectedAgent && (
          <span className="font-mono text-[9px] text-[#FFB800] bg-[#FFB800]/10 px-1.5 py-0.5 rounded">
            {selectedAgent}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {selectedAgent && (
            <button
              onClick={onResetFilter}
              className="flex items-center gap-1 font-mono text-[9px] text-[#FFB800]/80 hover:text-[#FFB800] hover:bg-[#FFB800]/10 px-1.5 py-0.5 rounded transition-colors"
            >
              <XCircle className="w-3 h-3" />
              Reset Filter
            </button>
          )}
          <span className="font-mono text-[9px] text-white/30">
            {filteredLogs.length}/{logs.length} entries
          </span>
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: isCrisisMode ? '#FF3300' : '#34d399',
              animation: `blink-dot ${isCrisisMode ? '0.25s' : '1s'} ease-in-out infinite`,
            }}
          />
        </div>
      </div>

      <div
        ref={logContainerRef}
        className="flex-1 overflow-y-auto overflow-x-hidden font-mono text-[10px] leading-[1.7] relative z-20 space-y-0.5"
        style={{ scrollbarGutter: 'stable' }}
      >
        {filteredLogs.length === 0 && selectedAgent && (
          <div className="flex items-center justify-center h-full text-white/20 text-xs font-mono">
            No logs from {selectedAgent} — waiting for activity...
          </div>
        )}
        {filteredLogs.map((log) => (
          <div key={log.id} className="flex items-start gap-2 hover:bg-white/[0.02] px-1 rounded">
            <span className="text-white/25 shrink-0 tabular-nums">
              {log.time}
            </span>
            <span className={`${agentColor[log.agent] || 'text-white/40'} shrink-0 w-[72px] text-right`}>
              [{log.agent}]
            </span>
            <span className={`${typeColor[log.type]} break-all`}>
              {log.type === 'error' && <span className="text-red-400/80 mr-1">✖</span>}
              {log.type === 'success' && <span className="text-emerald-400/80 mr-1">✔</span>}
              {log.type === 'warning' && <span className="text-[#FFB800]/80 mr-1">⚠</span>}
              {log.message}
            </span>
          </div>
        ))}
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-[#030305] to-transparent pointer-events-none z-20" />
    </motion.div>
  );
}

function GlobalHeatmap({ isCrisisMode }: { isCrisisMode: boolean }) {
  const [threads, setThreads] = useState<Thread[]>(generateThreads());
  const [activeNodes, setActiveNodes] = useState<boolean[]>(
    EDGE_NODES.map((n) => n.active)
  );

  useEffect(() => {
    const interval = isCrisisMode ? 400 : 1500;
    const id = setInterval(() => {
      setThreads((prev) =>
        prev.map((t) => ({
          ...t,
          progress: isCrisisMode
            ? Math.min(99, t.progress + rand(-10, 20))
            : Math.min(99, t.progress + rand(-5, 12)),
          status: isCrisisMode
            ? (['active', 'spiking', 'spiking'] as const)[rand(0, 2)]
            : (['active', 'idle', 'spiking'] as const)[rand(0, 2)],
        }))
      );
      setActiveNodes((prev) =>
        prev.map((v) => (Math.random() > (isCrisisMode ? 0.4 : 0.15) ? !v : v))
      );
    }, interval);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const statusColors: Record<Thread['status'], string> = {
    active: 'bg-[#00F0FF]',
    idle: 'bg-white/20',
    spiking: 'bg-[#FFB800]',
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, delay: 0.3 }}
      className={`glass-panel rounded-lg p-3 flex flex-col h-full overflow-hidden ${isCrisisMode ? 'crisis-panel' : ''}`}
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <Globe
          className="w-4 h-4"
          style={{
            color: isCrisisMode ? '#FF3300' : '#00F0FF',
            animation: isCrisisMode ? 'blink-dot 0.4s ease-in-out infinite' : undefined,
          }}
        />
        <span className="font-display text-xs tracking-[0.15em] text-white/70 uppercase">
          Global Compute Network
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Wifi
            className="w-3 h-3"
            style={{ color: isCrisisMode ? '#FF3300' : '#34d399' }}
          />
          <span className="font-mono text-[9px]" style={{ color: isCrisisMode ? 'rgba(255,51,0,0.6)' : 'rgba(52,211,153,0.6)' }}>
            {activeNodes.filter(Boolean).length}/{EDGE_NODES.length}
          </span>
        </div>
      </div>

      <div className="mb-3 relative flex-none" style={{ height: '40%', minHeight: '120px' }}>
        <Canvas
          camera={{ position: [0, 0, 2.8], fov: 45 }}
          style={{ pointerEvents: 'none', background: 'transparent' }}
          gl={{ alpha: true, antialias: true }}
          dpr={[1, 2]}
        >
          <ambientLight intensity={0.1} />
          <HoloGlobeScene isCrisisMode={isCrisisMode} activeNodes={activeNodes} />
        </Canvas>
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at center, transparent 60%, ${isCrisisMode ? 'rgba(255,51,0,0.05)' : 'rgba(0,240,255,0.03)'} 100%)`,
          }}
        />
      </div>

      <div className="flex items-center gap-2 mb-2 shrink-0">
        <Layers className="w-3.5 h-3.5 text-[#B026FF]/60" />
        <span className="font-mono text-[10px] text-white/40 uppercase tracking-wider">
          Active Threads
        </span>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1.5 min-h-0">
        {threads.map((thread) => (
          <div
            key={thread.id}
            className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white/[0.02] transition-colors"
          >
            <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusColors[thread.status]}`}
              style={thread.status === 'spiking' ? { animation: 'blink-dot 0.5s ease-in-out infinite' } : undefined}
            />
            <span className="font-mono text-[9px] text-white/30 shrink-0 w-14">
              {thread.id}
            </span>
            <span className="font-mono text-[9px] text-white/50 truncate flex-1">
              {thread.name}
            </span>
            <div className="w-16 h-1.5 rounded-full bg-white/5 overflow-hidden shrink-0">
              <div
              className="h-full rounded-full transition-all duration-1000 ease-out"
              style={{
                width: `${thread.progress}%`,
                background: isCrisisMode
                  ? (thread.status === 'spiking' ? '#FF3300' : '#FFB800')
                  : thread.status === 'spiking'
                  ? '#FFB800'
                  : thread.status === 'active'
                  ? '#00F0FF'
                  : 'rgba(255,255,255,0.2)',
              }}
            />
            </div>
            <span className="font-mono text-[8px] text-white/25 w-6 text-right">
              {thread.progress}%
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function SystemStats({ isCrisisMode }: { isCrisisMode: boolean }) {
  const [stats, setStats] = useState({
    uptime: '0d 0h 0m',
    tokens: 0,
    requests: 0,
    errors: 0,
  });

  useEffect(() => {
    const startTime = Date.now();
    const id = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const secs = Math.floor(elapsed / 1000);
      const mins = Math.floor(secs / 60);
      const hrs = Math.floor(mins / 60);
      setStats({
        uptime: `${Math.floor(hrs / 24)}d ${hrs % 24}h ${mins % 60}m`,
        tokens: Math.floor(elapsed / 50) + rand(0, 100),
        requests: Math.floor(elapsed / 200) + rand(0, 20),
        errors: isCrisisMode ? rand(47, 128) : rand(0, 3),
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isCrisisMode]);

  const items = [
    { icon: Activity, label: 'UPTIME', value: stats.uptime, color: isCrisisMode ? 'text-[#FFB800]' : 'text-emerald-400' },
    { icon: BarChart3, label: 'TOKENS', value: stats.tokens.toLocaleString(), color: isCrisisMode ? 'text-[#FF3300]' : 'text-[#00F0FF]' },
    { icon: Server, label: 'REQUESTS', value: stats.requests.toLocaleString(), color: isCrisisMode ? 'text-[#FFB800]' : 'text-[#B026FF]' },
    { icon: AlertTriangle, label: 'ERRORS', value: String(stats.errors), color: isCrisisMode ? 'text-[#FF3300]' : 'text-[#FFB800]' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.6 }}
      className={`glass-panel rounded-lg px-4 py-2 flex items-center justify-between ${isCrisisMode ? 'crisis-panel' : ''}`}
    >
      {items.map((item, i) => (
        <div key={item.label} className="flex items-center gap-2">
          {i > 0 && <div className="w-px h-4 bg-white/5 mr-2" />}
          <item.icon className={`w-3.5 h-3.5 ${item.color} opacity-60`} />
          <span className="font-mono text-[9px] text-white/30 tracking-wider">
            {item.label}
          </span>
          <span className={`font-mono text-xs ${item.color} font-medium tabular-nums`}>
            {item.value}
          </span>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <Shield
          className="w-3.5 h-3.5"
          style={{
            color: isCrisisMode ? '#FF3300' : 'rgba(52,211,153,0.5)',
            animation: isCrisisMode ? 'blink-dot 0.4s ease-in-out infinite' : undefined,
          }}
        />
        <span
          className="font-mono text-[9px]"
          style={{ color: isCrisisMode ? 'rgba(255,51,0,0.7)' : 'rgba(52,211,153,0.5)' }}
        >
          {isCrisisMode ? 'COMPROMISED' : 'SECURE'}
        </span>
        <ChevronRight className="w-3 h-3 text-white/20" />
      </div>
    </motion.div>
  );
}

export default function App() {
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [isCrisisMode, setIsCrisisMode] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  const startAlarm = useCallback(() => {
    if (audioCtxRef.current) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(55, ctx.currentTime);
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(0.8, ctx.currentTime);
      lfoGain.gain.setValueAtTime(15, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start();
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      audioCtxRef.current = ctx;
      oscillatorRef.current = osc;
      gainRef.current = gain;
    } catch {
      // Audio not supported
    }
  }, []);

  const stopAlarm = useCallback(() => {
    try {
      oscillatorRef.current?.stop();
      audioCtxRef.current?.close();
    } catch {
      // Ignore
    }
    audioCtxRef.current = null;
    oscillatorRef.current = null;
    gainRef.current = null;
  }, []);

  useEffect(() => {
    if (gainRef.current) {
      gainRef.current.gain.setValueAtTime(isMuted ? 0 : 0.08, audioCtxRef.current?.currentTime ?? 0);
    }
  }, [isMuted]);

  const toggleCrisis = useCallback(() => {
    setIsCrisisMode((prev) => {
      const next = !prev;
      if (next) {
        startAlarm();
      } else {
        stopAlarm();
      }
      return next;
    });
  }, [startAlarm, stopAlarm]);

  useEffect(() => {
    return () => stopAlarm();
  }, [stopAlarm]);

  return (
    <div className={`h-screen overflow-hidden p-3 flex flex-col gap-3 relative ${isCrisisMode ? 'crisis-shake' : ''}`}>
      {isCrisisMode && <div className="crisis-overlay" />}

      <HoloNavBar
        isCrisisMode={isCrisisMode}
        onToggleCrisis={toggleCrisis}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((m) => !m)}
      />

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden">
        <div className="col-span-3 min-h-0 overflow-hidden">
          <AgentSwarmTopology
            selectedAgent={selectedAgent}
            onSelectAgent={setSelectedAgent}
            isCrisisMode={isCrisisMode}
          />
        </div>

        <div className="col-span-6 flex flex-col gap-3 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            <ComputeTelemetry isCrisisMode={isCrisisMode} />
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <InferenceStreamTerminal
              selectedAgent={selectedAgent}
              onResetFilter={() => setSelectedAgent(null)}
              isCrisisMode={isCrisisMode}
            />
          </div>
        </div>

        <div className="col-span-3 min-h-0 overflow-hidden">
          <GlobalHeatmap isCrisisMode={isCrisisMode} />
        </div>
      </div>

      <SystemStats isCrisisMode={isCrisisMode} />
    </div>
  );
}
