import * as THREE from "three";
import type { RobotMaterials } from "./materials";

export const SIGNAL_BUS_COLORS = {
  power: "#f59e0b",
  csi: "#22d3ee",
  ultrasonic: "#34d399",
  pwm: "#60a5fa",
  estop: "#e11d48",
  wifi: "#0284c7",
} as const;

export type SignalBusType = keyof typeof SIGNAL_BUS_COLORS;
export type SignalBusId = SignalBusType;
export type SignalBusHighlight = SignalBusId | readonly SignalBusId[] | null;

const ALL_SIGNAL_BUSES: readonly SignalBusId[] = [
  "power",
  "csi",
  "ultrasonic",
  "pwm",
  "estop",
  "wifi",
];
const SIGNAL_BUS_INDEX: Record<SignalBusId, number> = {
  power: 0,
  csi: 1,
  ultrasonic: 2,
  pwm: 3,
  estop: 4,
  wifi: 5,
};
const SIGNAL_BUS_CORE_COLORS: Record<SignalBusId, string> = {
  power: "#b45309",
  csi: "#0891b2",
  ultrasonic: "#059669",
  pwm: "#1d4ed8",
  estop: "#9f1239",
  wifi: "#0369a1",
};

const TWO_PI = Math.PI * 2;
const PACKET_EASE_K = 0.42;

/** Periodic C-infinity eased glide phase: decelerates smoothly into terminal ferrules, glides briskly mid-span. */
function easePacketPhase(rawPhase: number): number {
  return rawPhase - (PACKET_EASE_K / TWO_PI) * Math.sin(TWO_PI * rawPhase);
}

/** Instantaneous velocity ratio d(easePacketPhase)/dp in [1 - k, 1 + k]. */
function packetVelocityFactor(rawPhase: number): number {
  return 1 - PACKET_EASE_K * Math.cos(TWO_PI * rawPhase);
}

/** Smooth optical gate at source/destination ferrules so packets launch & absorb cleanly without popping. */
function ferrulePacketEnvelope(u: number): number {
  return (
    THREE.MathUtils.smoothstep(u, 0.0, 0.055) *
    (1 - THREE.MathUtils.smoothstep(u, 0.935, 1.0))
  );
}

/** C1-smooth cubic ease on [0, 1] so isolation cross-fades across h = 0 have zero slope kink or popping. */
function easeIsolationWeight(x: number): number {
  const c = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

interface BusCadenceProfile {
  /** Multiplier applied to each arc's base transport speed. */
  speedScale: number;
  /** Gaussian packet head sharpness in waveguide fragment shader. */
  headSharpness: number;
  /** Exponential tail decay rate behind each traveling pulse. */
  tailDecay: number;
  /** Spatial frequency of subtle fiber-optic striations along vUv.x. */
  striationFreq: number;
  /** Temporal velocity multiplier of fiber-optic striations. */
  striationSpeed: number;
}

const BUS_CADENCE_PROFILES: Record<SignalBusId, BusCadenceProfile> = {
  // 7.4 V regulated DC power rail: calm, continuous amber energy waves
  power: {
    speedScale: 0.80,
    headSharpness: 14.5,
    tailDecay: 8.4,
    striationFreq: 9.0,
    striationSpeed: 1.5,
  },
  // High-speed MIPI-CSI video bursts: surgical closely-spaced frame pairs
  csi: {
    speedScale: 1.44,
    headSharpness: 32.0,
    tailDecay: 20.5,
    striationFreq: 21.0,
    striationSpeed: 3.1,
  },
  // Crisp 18 ms HC-SR04 ultrasonic pings: staccato sonar burst + attenuated echo, then quiet listen dwell
  ultrasonic: {
    speedScale: 1.14,
    headSharpness: 34.0,
    tailDecay: 22.0,
    striationFreq: 13.0,
    striationSpeed: 2.0,
  },
  // Disciplined 50 Hz clocked motor/servo PWM drive pulse train
  pwm: {
    speedScale: 1.02,
    headSharpness: 26.5,
    tailDecay: 16.5,
    striationFreq: 17.0,
    striationSpeed: 2.4,
  },
  // Authoritative red NC E-Stop safety interlock heartbeat (lub-dub double beat + armed hold interval)
  estop: {
    speedScale: 0.86,
    headSharpness: 25.0,
    tailDecay: 14.0,
    striationFreq: 11.0,
    striationSpeed: 1.45,
  },
  // Local Wi-Fi (#0284c7) human-confirmation RF beacon cadence
  wifi: {
    speedScale: 1.0,
    headSharpness: 22.0,
    tailDecay: 13.5,
    striationFreq: 14.0,
    striationSpeed: 2.0,
  },
};

interface BusCadenceSample {
  u0: number;
  u1: number;
  g0: number;
  g1: number;
  v0: number;
  v1: number;
  headSharpness: number;
  tailDecay: number;
  striationFreq: number;
  striationSpeed: number;
}

/**
 * Evaluates physically distinct packet positions, intensity gates, and axial velocity
 * factors for each bus so 3D InstancedMesh photon darts and GLSL waveguide pulses stay
 * 100% phase-locked with zero per-frame allocations.
 */
function evalBusPacketCadence(
  bus: SignalBusId,
  elapsed: number,
  arcSpeed: number,
  arcPhase: number,
  reducedMotion: boolean,
  out: BusCadenceSample,
): void {
  const profile = BUS_CADENCE_PROFILES[bus];
  out.headSharpness = profile.headSharpness;
  out.tailDecay = profile.tailDecay;
  out.striationFreq = profile.striationFreq;
  out.striationSpeed = profile.striationSpeed;

  if (reducedMotion) {
    out.u0 = 0.34;
    out.u1 = 0.72;
    out.g0 = 0.92;
    out.g1 = 0.85;
    out.v0 = 1.0;
    out.v1 = 1.0;
    return;
  }

  const effSpeed = arcSpeed * profile.speedScale;
  const cycle = (((elapsed * effSpeed + arcPhase) % 1) + 1) % 1;

  if (bus === "csi") {
    // High-speed CSI video burst pair: two tightly spaced frames racing across the fiber
    const raw0 = cycle;
    const raw1 = (cycle + 0.22) % 1;
    out.u0 = easePacketPhase(raw0);
    out.u1 = easePacketPhase(raw1);
    out.g0 = 1.0 * ferrulePacketEnvelope(out.u0);
    out.g1 = 0.84 * ferrulePacketEnvelope(out.u1);
    out.v0 = 1.08 * packetVelocityFactor(raw0);
    out.v1 = 1.04 * packetVelocityFactor(raw1);
    return;
  }

  if (bus === "ultrasonic") {
    // Crisp 18 ms HC-SR04 sonar ping + trailing reflection ping, followed by quiet listening dwell
    const pingSpan = 0.52;
    if (cycle < pingSpan) {
      const p0 = cycle / pingSpan;
      // Snappy ease-out acoustic launch decelerating gently into the shield receiver
      const inv0 = 1 - p0;
      out.u0 = 1 - inv0 * inv0 * (1 - 0.18 * p0);
      out.g0 = THREE.MathUtils.smoothstep(p0, 0.0, 0.06) * (1 - THREE.MathUtils.smoothstep(p0, 0.90, 1.0));
      out.v0 = 1.24 - 0.32 * p0;
    } else {
      out.u0 = 0.999;
      out.g0 = 0;
      out.v0 = 1.0;
    }

    const echoStart = 0.13;
    const echoEnd = 0.61;
    if (cycle >= echoStart && cycle < echoEnd) {
      const p1 = (cycle - echoStart) / (echoEnd - echoStart);
      const inv1 = 1 - p1;
      out.u1 = 1 - inv1 * inv1 * (1 - 0.14 * p1);
      out.g1 =
        0.70 *
        THREE.MathUtils.smoothstep(p1, 0.0, 0.08) *
        (1 - THREE.MathUtils.smoothstep(p1, 0.88, 1.0));
      out.v1 = 1.15 - 0.26 * p1;
    } else {
      out.u1 = 0.999;
      out.g1 = 0;
      out.v1 = 1.0;
    }
    return;
  }

  if (bus === "estop") {
    // Authoritative NC E-Stop lub-dub double heartbeat followed by calm closed-loop hold
    const lubSpan = 0.44;
    if (cycle < lubSpan) {
      const p0 = cycle / lubSpan;
      out.u0 = easePacketPhase(p0);
      out.g0 =
        1.08 *
        THREE.MathUtils.smoothstep(p0, 0.0, 0.06) *
        (1 - THREE.MathUtils.smoothstep(p0, 0.92, 1.0));
      out.v0 = packetVelocityFactor(p0);
    } else {
      out.u0 = 0.999;
      out.g0 = 0;
      out.v0 = 1.0;
    }

    const dubStart = 0.16;
    const dubEnd = 0.60;
    if (cycle >= dubStart && cycle < dubEnd) {
      const p1 = (cycle - dubStart) / (dubEnd - dubStart);
      out.u1 = easePacketPhase(p1);
      out.g1 =
        0.82 *
        THREE.MathUtils.smoothstep(p1, 0.0, 0.07) *
        (1 - THREE.MathUtils.smoothstep(p1, 0.90, 1.0));
      out.v1 = packetVelocityFactor(p1);
    } else {
      out.u1 = 0.999;
      out.g1 = 0;
      out.v1 = 1.0;
    }
    return;
  }

  if (bus === "pwm") {
    // Crisp 50 Hz clocked PWM actuation pulse train (symmetrical 0.50 duty spacing)
    const raw0 = cycle;
    const raw1 = (cycle + 0.5) % 1;
    // Slightly sharper mid-span velocity shoulder for clocked PWM feel
    out.u0 = raw0 - (0.34 / TWO_PI) * Math.sin(TWO_PI * raw0);
    out.u1 = raw1 - (0.34 / TWO_PI) * Math.sin(TWO_PI * raw1);
    out.g0 = 1.0 * ferrulePacketEnvelope(out.u0);
    out.g1 = 0.92 * ferrulePacketEnvelope(out.u1);
    out.v0 = 1 - 0.34 * Math.cos(TWO_PI * raw0);
    out.v1 = 1 - 0.34 * Math.cos(TWO_PI * raw1);
    return;
  }

  // 7.4 V power rail & default: smooth, steady continuous current waves
  const raw0 = cycle;
  const raw1 = (cycle + 0.5) % 1;
  out.u0 = easePacketPhase(raw0);
  out.u1 = easePacketPhase(raw1);
  out.g0 = 0.94 * ferrulePacketEnvelope(out.u0);
  out.g1 = 0.94 * ferrulePacketEnvelope(out.u1);
  out.v0 = packetVelocityFactor(raw0);
  out.v1 = packetVelocityFactor(raw1);
}

/**
 * Cleanly spaced, anatomically grounded 3D midpoint anchors for all 6 buses in the
 * assembled robot state (pairwise minimum 3D separation >= 74 mm in robot local coords).
 */
const ASSEMBLED_BUS_TELEMETRY_ANCHORS: Record<
  SignalBusId,
  readonly [number, number, number]
> = {
  power: [0.068, 0.088, -0.048],
  csi: [-0.042, 0.128, 0.072],
  ultrasonic: [0.068, 0.118, 0.088],
  wifi: [-0.018, 0.210, -0.030],
  pwm: [0.024, 0.172, 0.064],
  estop: [-0.076, 0.122, -0.086],
};

const TUBULAR_SEGMENTS = 16;
const TWISTED_TUBULAR_SEGMENTS = 18;
const RADIAL_SEGMENTS = 6;

function createWireMesh(
  points: THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  name: string,
  tubularSegments: number = TUBULAR_SEGMENTS,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
  const geometry = new THREE.TubeGeometry(
    curve,
    tubularSegments,
    radius,
    RADIAL_SEGMENTS,
    false,
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createConnectorBox(
  size: [number, number, number],
  pos: [number, number, number],
  material: THREE.Material,
  name: string,
  rot?: [number, number, number],
  sharedGeometry?: THREE.BufferGeometry,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    sharedGeometry ?? new THREE.BoxGeometry(...size),
    material,
  );
  mesh.name = name;
  mesh.position.set(...pos);
  if (rot) {
    mesh.rotation.set(...rot);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Generates a helical strand offset along a centerline curve for realistic twisted-pair cabling. */
function buildTwistedStrandPoints(
  centerline: THREE.CatmullRomCurve3,
  helixRadius: number,
  turns: number,
  phaseOffset: number,
  segments: number = TWISTED_TUBULAR_SEGMENTS,
): THREE.Vector3[] {
  const frames = centerline.computeFrenetFrames(segments, false);
  const sampled = centerline.getPoints(segments);
  const pts: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    // Taper twist amplitude gently at connector terminations so leads seat cleanly
    const envelope = Math.sin(Math.min(1, t * 5) * (Math.PI / 2)) *
      Math.sin(Math.min(1, (1 - t) * 5) * (Math.PI / 2));
    const r = helixRadius * (0.35 + 0.65 * envelope);
    const angle = t * Math.PI * 2 * turns + phaseOffset;

    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    const offset = new THREE.Vector3()
      .addScaledVector(normal, Math.cos(angle) * r)
      .addScaledVector(binormal, Math.sin(angle) * r);

    pts.push(sampled[i].clone().add(offset));
  }

  return pts;
}

export type ComponentAnchorGetter = (
  id: string,
  out: THREE.Vector3,
  localOffset?: THREE.Vector3,
) => boolean;

export interface WiringHarnessOptions {
  /** Defer heavy exploded optical waveguide shaders, beads & manifold until ensureExplodedBuilt() or Data Flow activates. Defaults to true. */
  deferExplodedSignals?: boolean;
  /** Defer static physical cable meshes until ensureBuilt() or updateSignalFlow activates. Defaults to false. */
  deferStaticHarness?: boolean;
  /** Optional explicit prefers-reduced-motion override (defaults to window.matchMedia when available). */
  reducedMotion?: boolean;
  /** Optional externally owned mount group for the static harness. */
  targetGroup?: THREE.Group;
  /** Optional externally owned mount group for exploded signal waveguides. */
  targetExplodedSignalGroup?: THREE.Group;
  /** Optional externally owned array populated in-place with exploded signal hit proxies. */
  targetSignalHitProxies?: THREE.Mesh[];
}

export interface WiringHarnessRig {
  group: THREE.Group;
  explodedSignalGroup: THREE.Group;
  signalHitProxies: THREE.Mesh[];
  setDataFlowReveal: (progress: number) => void;
  getDataFlowReveal: () => number;
  setReducedMotion: (reduced: boolean) => void;
  isReducedMotion: () => boolean;
  ensureBuilt: () => void;
  ensureExplodedBuilt: () => void;
  ensureExplodedSignals: () => void;
  isExplodedSignalsBuilt: () => boolean;
  disposeExplodedSignals: () => void;
  updateSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress?: number,
  ) => void;
  updateExplodedSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress: number,
    getAnchorPos: ComponentAnchorGetter,
    highlightedBus?: SignalBusHighlight,
    wifiActive?: boolean,
    drawProgress?: number,
    drawProgressOverride?: number,
  ) => void;
  getBusTelemetryAnchor: (bus: SignalBusId, out: THREE.Vector3) => boolean;
  dispose: () => void;
}

interface SignalPulseTrack {
  slot: number;
  curve: THREE.CatmullRomCurve3;
  speed: number;
  phase: number;
  reverse: boolean;
}

interface OpticalWaveguideUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uTime: THREE.IUniform<number>;
  uSpeed: THREE.IUniform<number>;
  uPhase: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uBoost: THREE.IUniform<number>;
  uRevealProgress: THREE.IUniform<number>;
  uHighlight: THREE.IUniform<number>;
  uReducedMotion: THREE.IUniform<number>;
  uRadiusExpand: THREE.IUniform<number>;
  /** vec4(u0, g0, headSharpness, tailDecay) — phase-locked to 3D photon dart 0 */
  uPulseA: THREE.IUniform<THREE.Vector4>;
  /** vec4(u1, g1, striationFreq, striationSpeed) — phase-locked to 3D photon dart 1 */
  uPulseB: THREE.IUniform<THREE.Vector4>;
}

interface WifiRingUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uRevealProgress: THREE.IUniform<number>;
  uHighlight: THREE.IUniform<number>;
  uReducedMotion: THREE.IUniform<number>;
  uPulsePhase: THREE.IUniform<number>;
  uRadiusExpand: THREE.IUniform<number>;
}

interface ConsolidatedInstancedLayer {
  mesh: THREE.InstancedMesh;
  stateArray: Float32Array;
  stateAttr: THREE.InstancedBufferAttribute;
  busBySlot: SignalBusId[];
  count: number;
}

interface ConsolidatedSignalLayers {
  portFerrules: ConsolidatedInstancedLayer;
  portBrass: ConsolidatedInstancedLayer;
  portContactRings: ConsolidatedInstancedLayer;
  portLeds: ConsolidatedInstancedLayer;
  dartCores: ConsolidatedInstancedLayer;
  dartTips: ConsolidatedInstancedLayer;
  dartWakes: ConsolidatedInstancedLayer;
  wifiPortSlot: number;
  wifiDartSlotBase: number;
}

interface ManifoldInstancedPart {
  mesh: THREE.InstancedMesh;
  stateArray: Float32Array;
  stateAttr: THREE.InstancedBufferAttribute;
}

interface MotorManifoldLayers {
  body: ManifoldInstancedPart;
  brassCap: ManifoldInstancedPart;
  brassBase: ManifoldInstancedPart;
  jewelCores: ManifoldInstancedPart;
  contactRing: ManifoldInstancedPart;
}

type ExplodedArcEndpointMode = "standard" | "motor-trunk" | "motor-branch";
type MotorAnchorId = "tt-motor-fl" | "tt-motor-fr" | "tt-motor-rl" | "tt-motor-rr";

interface ExplodedSignalArc {
  bus: SignalBusType;
  isPrimaryTelemetryArc?: boolean;
  endpointMode: ExplodedArcEndpointMode;
  motorAnchorId?: MotorAnchorId;
  motorSide?: -1 | 1;
  motorFront?: -1 | 1;
  hideStartNode?: boolean;
  hideEndNode?: boolean;
  endNodeScale?: number;
  dartScale: number;
  baseOpacityScale: number;
  revealStart: number;
  revealEnd: number;
  fromId: string;
  toId: string;
  fromExactAnchorId?: string;
  toExactAnchorId?: string;
  fromOffset: THREE.Vector3;
  toOffset: THREE.Vector3;
  c1Offset: THREE.Vector3;
  c2Offset: THREE.Vector3;
  speed: number;
  phase: number;
  group: THREE.Group;
  tubeGeometry: THREE.BufferGeometry;
  totalIndices: number;
  tubePositions: Float32Array;
  tubeNormals: Float32Array;
  tubePosAttr: THREE.BufferAttribute;
  tubeNormAttr: THREE.BufferAttribute;
  hitMesh: THREE.Mesh;
  hitGeometry: THREE.BufferGeometry;
  hitPositions: Float32Array;
  hitPosAttr: THREE.BufferAttribute;
  waveguideMat: THREE.ShaderMaterial;
  uniforms: OpticalWaveguideUniforms;
  dartSlotBase: number;
  startPortSlot: number;
  endPortSlot: number;
  cachedP0: THREE.Vector3;
  cachedP3: THREE.Vector3;
  cachedMidpoint: THREE.Vector3;
  cachedArchScale: number;
  tubeCacheValid: boolean;
}

const EXPLODED_ARC_SEGMENTS = 32;
const EXPLODED_ARC_RADIAL = 8;
const EXPLODED_ARC_RADIUS = 0.00215;

const EXPLODED_HIT_SEGMENTS = 16;
const EXPLODED_HIT_RADIAL = 6;
const EXPLODED_HIT_RADIUS = 0.011;

// Lazily initialized shared cross-section trig & static topology tables (zero work during Hero boot)
interface RadialTrigTables {
  ringVerts: number;
  cos: Float32Array;
  sin: Float32Array;
}
interface SharedArcTopologyArrays {
  uvs: Float32Array;
  indices: Uint16Array;
}
let cachedArcTrigTables: RadialTrigTables | null = null;
let cachedHitTrigTables: RadialTrigTables | null = null;
let cachedArcTopology: SharedArcTopologyArrays | null = null;
let cachedHitIndices: Uint16Array | null = null;
let cachedZeroScaleMatrix: THREE.Matrix4 | null = null;

function getZeroScaleMatrix(): THREE.Matrix4 {
  if (!cachedZeroScaleMatrix) {
    cachedZeroScaleMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  return cachedZeroScaleMatrix;
}

function getArcTrigTables(): RadialTrigTables {
  if (!cachedArcTrigTables) {
    const ringVerts = EXPLODED_ARC_RADIAL + 1;
    const cos = new Float32Array(ringVerts);
    const sin = new Float32Array(ringVerts);
    for (let j = 0; j < ringVerts; j++) {
      const a = (j / EXPLODED_ARC_RADIAL) * TWO_PI;
      cos[j] = Math.cos(a);
      sin[j] = Math.sin(a);
    }
    cachedArcTrigTables = { ringVerts, cos, sin };
  }
  return cachedArcTrigTables;
}

function getHitTrigTables(): RadialTrigTables {
  if (!cachedHitTrigTables) {
    const ringVerts = EXPLODED_HIT_RADIAL + 1;
    const cos = new Float32Array(ringVerts);
    const sin = new Float32Array(ringVerts);
    for (let j = 0; j < ringVerts; j++) {
      const a = (j / EXPLODED_HIT_RADIAL) * TWO_PI;
      cos[j] = Math.cos(a);
      sin[j] = Math.sin(a);
    }
    cachedHitTrigTables = { ringVerts, cos, sin };
  }
  return cachedHitTrigTables;
}

function getSharedArcTopologyArrays(): SharedArcTopologyArrays {
  if (!cachedArcTopology) {
    const ringCount = EXPLODED_ARC_SEGMENTS + 1;
    const ringVerts = EXPLODED_ARC_RADIAL + 1;
    const totalVerts = ringCount * ringVerts;
    const uvs = new Float32Array(totalVerts * 2);
    const indices = new Uint16Array(EXPLODED_ARC_SEGMENTS * EXPLODED_ARC_RADIAL * 6);

    let uvIdx = 0;
    for (let i = 0; i < ringCount; i++) {
      const u = i / EXPLODED_ARC_SEGMENTS;
      for (let j = 0; j < ringVerts; j++) {
        uvs[uvIdx++] = u;
        uvs[uvIdx++] = j / EXPLODED_ARC_RADIAL;
      }
    }

    let idx = 0;
    for (let i = 0; i < EXPLODED_ARC_SEGMENTS; i++) {
      const row = i * ringVerts;
      const nextRow = (i + 1) * ringVerts;
      for (let j = 0; j < EXPLODED_ARC_RADIAL; j++) {
        const a = row + j;
        const b = nextRow + j;
        const c = nextRow + j + 1;
        const d = row + j + 1;
        indices[idx++] = a;
        indices[idx++] = b;
        indices[idx++] = d;
        indices[idx++] = b;
        indices[idx++] = c;
        indices[idx++] = d;
      }
    }
    cachedArcTopology = { uvs, indices };
  }
  return cachedArcTopology;
}

function getSharedHitIndexArray(): Uint16Array {
  if (!cachedHitIndices) {
    const ringVerts = EXPLODED_HIT_RADIAL + 1;
    const indices = new Uint16Array(EXPLODED_HIT_SEGMENTS * EXPLODED_HIT_RADIAL * 6);
    let idx = 0;
    for (let i = 0; i < EXPLODED_HIT_SEGMENTS; i++) {
      const row = i * ringVerts;
      const nextRow = (i + 1) * ringVerts;
      for (let j = 0; j < EXPLODED_HIT_RADIAL; j++) {
        const a = row + j;
        const b = nextRow + j;
        const c = nextRow + j + 1;
        const d = row + j + 1;
        indices[idx++] = a;
        indices[idx++] = b;
        indices[idx++] = d;
        indices[idx++] = b;
        indices[idx++] = c;
        indices[idx++] = d;
      }
    }
    cachedHitIndices = indices;
  }
  return cachedHitIndices;
}

const WAVEGUIDE_VERTEX_SHADER = /* glsl */ `
  uniform float uRadiusExpand;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 displacedPosition = position + normal * uRadiusExpand;
    vec4 mvPosition = modelViewMatrix * vec4(displacedPosition, 1.0);
    vec3 transformedNormal = normalMatrix * normal;
    float normalLen = length(transformedNormal);
    vViewNormal = normalLen > 1e-5 ? (transformedNormal / normalLen) : vec3(0.0, 0.0, 1.0);
    float viewLen = length(mvPosition.xyz);
    vViewDir = viewLen > 1e-5 ? (-mvPosition.xyz / viewLen) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WAVEGUIDE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uPhase;
  uniform float uOpacity;
  uniform float uBoost;
  uniform float uRevealProgress;
  uniform float uHighlight;
  uniform float uReducedMotion;
  uniform vec4 uPulseA;
  uniform vec4 uPulseB;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float reveal = clamp(uRevealProgress, 0.0, 1.0);
    // Uniform-only early exit keeps control flow uniform (zero loops, zero derivatives, zero ANGLE HLSL X3595 warnings)
    if (reveal <= 0.001 || uOpacity <= 0.001) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.72);
    float innerCore = pow(max(1e-4, ndotv), 1.52);

    // Subtle studio overhead glass capillary specular ridge (quiet industrial instrument finish)
    vec3 studioKeyDir = vec3(0.28, 0.88, 0.38);
    vec3 halfRaw = studioKeyDir + v;
    float halfLen = length(halfRaw);
    vec3 halfVec = halfLen > 1e-5 ? (halfRaw / halfLen) : vec3(0.0, 0.0, 1.0);
    float glassSpec = pow(max(1e-4, abs(dot(n, halfVec))), 26.0);

    float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
    float animTime = uTime * motionActive;

    // Smoothly interpolated C1 isolation state: -1.0 = dimmed wireframe, 0.0 = neutral, +1.0 = isolated/step-active
    float spotRaw = clamp(uHighlight, 0.0, 1.0);
    float dimRaw = clamp(-uHighlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    // True progressive strokeDashoffset-style reveal (vUv.x = 0 source -> 1 destination)
    // Seam-free optical capillary front masked strictly at reveal so leading meniscus never bleeds past drawRange;
    // dimmed non-selected conduits draw quietly without bright meniscus flashes.
    float revealMask = 1.0;
    float revealTip = 0.0;
    if (reveal < 0.999) {
      float strokeHead = reveal * 1.008;
      float distFromTip = vUv.x - strokeHead;
      float strokeCutoff = 1.0 - smoothstep(-0.004, 0.003, distFromTip);
      revealMask = strokeCutoff * smoothstep(0.0, 0.045, reveal);
      float tipWindow =
        smoothstep(0.015, 0.085, reveal) *
        (1.0 - smoothstep(0.88, 0.995, reveal));
      float headOffset = (distFromTip + 0.005) * 48.0;
      float headSpec = exp(-(headOffset * headOffset)) * (0.62 + 0.38 * innerCore);
      float behindTip = max(0.0, -distFromTip);
      float trailingTrace = exp(-behindTip * 24.0) * smoothstep(0.16, 0.0, behindTip);
      revealTip =
        (headSpec + trailingTrace * 0.38) *
        strokeCutoff *
        tipWindow *
        motionActive *
        (1.0 - 0.78 * dimAmount);
    }

    // Per-bus precision fiber-optic carrier striations (subtle instrument graticule, zero neon noise)
    float striationFreq = uPulseB.z;
    float striationSpeed = uPulseB.w;
    float dashCoord = fract(vUv.x * striationFreq - animTime * uSpeed * striationSpeed - uPhase * 4.0);
    float dash = smoothstep(0.18, 0.32, dashCoord) * (1.0 - smoothstep(0.52, 0.72, dashCoord));

    // Non-wrapping directional oscilloscope pulses: steep leading edge + calibrated exponential tail.
    // Smoothly emerge once the stroke-reveal draws past 58% (and fade out first when reversing) so draw-head and live packets never collide.
    float packetRevealGate = smoothstep(0.58, 0.96, reveal);
    float headSharpness = uPulseA.z * (1.0 + 0.18 * spotlight);
    float tailDecay = uPulseA.w * (1.0 + 0.08 * spotlight);

    float u1 = uPulseA.x;
    float g1 = uPulseA.y * packetRevealGate;
    float delta1 = u1 - vUv.x;
    float leadScale1 = delta1 < 0.0 ? (1.92 + 0.22 * spotlight) : 1.0;
    float h1 = delta1 * headSharpness * leadScale1;
    float head1 = exp(-(h1 * h1)) * g1;
    float behind1 = max(0.0, delta1);
    float tailMask1 = smoothstep(-0.004, 0.009, delta1) * smoothstep(0.32, 0.0, behind1);
    float tail1 = exp(-behind1 * tailDecay) * tailMask1 * g1;

    float u2 = uPulseB.x;
    float g2 = uPulseB.y * packetRevealGate;
    float delta2 = u2 - vUv.x;
    float leadScale2 = delta2 < 0.0 ? (1.92 + 0.22 * spotlight) : 1.0;
    float h2 = delta2 * headSharpness * leadScale2;
    float head2 = exp(-(h2 * h2)) * g2;
    float behind2 = max(0.0, delta2);
    float tailMask2 = smoothstep(-0.004, 0.009, delta2) * smoothstep(0.32, 0.0, behind2);
    float tail2 = exp(-behind2 * tailDecay) * tailMask2 * g2;

    // Accentuated harmonic data pulses along the focused bus:
    // 1) Phase-locked harmonic ripple trailing inside each traveling packet's wake
    // 2) Calibrated traveling carrier overtone keeping intermittent buses (NC E-Stop / HC-SR04) visibly live during dwell
    float harmFreq = striationFreq * 3.14159265;
    float harmPhase = animTime * uSpeed * striationSpeed * 3.14159265 + uPhase * 6.2831853;
    float harmWake1 = 0.5 + 0.5 * cos(behind1 * harmFreq - harmPhase);
    float harmWake2 = 0.5 + 0.5 * cos(behind2 * harmFreq - harmPhase);
    float harmonicTail =
      (tail1 * harmWake1 + tail2 * harmWake2) *
      spotlight *
      motionActive *
      0.42;

    float carrierPhase =
      vUv.x * striationFreq * 6.2831853 -
      animTime * uSpeed * striationSpeed * 6.2831853 -
      uPhase * 12.5663706;
    float carrierHarmonic =
      (0.5 + 0.5 * cos(carrierPhase)) *
      (0.65 + 0.35 * cos(carrierPhase * 0.5 + 1.5707963)) *
      spotlight *
      packetRevealGate *
      motionActive;

    float pulseHeadSum = clamp(head1 + head2, 0.0, 1.0);
    float pulseRaw = clamp(
      pulseHeadSum * (1.10 + 0.16 * spotlight) +
        (tail1 + tail2) * (0.44 + 0.08 * spotlight) +
        harmonicTail +
        carrierHarmonic * 0.22,
      0.0,
      1.0
    );

    // Calm static directional trace under prefers-reduced-motion:
    // Gentle source->destination optical ramp plus subtle asymmetric directional wakes anchored behind static darts (u1=0.34, u2=0.72)
    float staticWake1 =
      exp(-behind1 * 11.5) *
      smoothstep(-0.008, 0.012, delta1) *
      smoothstep(0.24, 0.0, behind1) *
      packetRevealGate;
    float staticWake2 =
      exp(-behind2 * 11.5) *
      smoothstep(-0.008, 0.012, delta2) *
      smoothstep(0.24, 0.0, behind2) *
      packetRevealGate;
    float staticDirectionalTrace = clamp(
      (0.14 + 0.15 * vUv.x) +
        (staticWake1 + staticWake2) * (0.28 + 0.16 * spotlight) +
        pulseHeadSum * (0.22 + 0.14 * spotlight) +
        dash * 0.04 * packetRevealGate,
      0.0,
      0.78
    );
    float pulse = mix(staticDirectionalTrace, pulseRaw, motionActive);

    // Smooth optical coupling into machined metallic port collars
    float endEnv = smoothstep(0.0, 0.032, vUv.x) * smoothstep(1.0, 0.968, vUv.x);
    float endWeight = 0.82 + 0.18 * endEnv;

    // Linear-space quiet industrial instrument shading calibrated for #000000 backdrop + sRGB output:
    // Boosted glass sheath luminance & crisp harmonic packet edge on isolated/step-active buses; zero neon blowout
    vec3 jewelTint = mix(uColor, vec3(0.94, 0.96, 1.0), 0.16 + 0.16 * spotlight);
    vec3 tipTint = mix(uColor, vec3(0.96, 0.98, 1.0), 0.38);

    vec3 glassBody = mix(uCoreColor * (0.50 + 0.18 * spotlight), uColor * (0.82 + 0.26 * spotlight), innerCore * (0.68 + 0.16 * spotlight));
    vec3 jewelRim = mix(uColor * (0.96 + 0.18 * spotlight), jewelTint * (1.12 + 0.20 * spotlight), 0.26 + 0.26 * spotlight);
    vec3 pulseColor = mix(uColor * (1.08 + 0.16 * spotlight), jewelTint * (1.24 + 0.18 * spotlight), 0.30 + 0.24 * spotlight + 0.20 * pulseHeadSum * spotlight);

    vec3 col = mix(glassBody, jewelRim, fresnel * (0.74 + 0.18 * spotlight));
    col += mix(uColor, vec3(0.90, 0.94, 1.0), 0.52) * glassSpec * (0.15 + 0.14 * spotlight) * (1.0 - 0.84 * dimAmount);
    float energyMix = clamp(
      dash * (0.055 * motionActive * packetRevealGate * (1.0 - 0.86 * dimAmount)) +
      pulse * (0.64 + 0.26 * spotlight) * uBoost * (1.0 - 0.82 * dimAmount),
      0.0,
      0.94
    );
    col = mix(col, pulseColor, energyMix);
    col = mix(col, tipTint * 1.16, clamp(revealTip * 0.86, 0.0, 0.90));

    // Quiet subtle wireframe chroma for non-selected buses: clean architectural contour without neon distraction
    vec3 wireframeCol = mix(uCoreColor * 0.42, uColor * 0.68, fresnel * 0.82);
    col = mix(col, wireframeCol, dimAmount * 0.90);

    // Linear-space soft-shoulder highlight compression prevents toneMapped:false white neon clipping
    vec3 excess = max(col - vec3(0.84), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.55);
    col = clamp(col, 0.0, 1.0);

    // Active glass sheath vs. quiet ~15% translucent wireframe silhouette when dimmed
    float activeRestingAlpha = clamp(
      0.40 + 0.28 * fresnel + 0.16 * spotlight + 0.03 * dash * motionActive * packetRevealGate + 0.07 * glassSpec,
      0.38,
      0.88
    );
    float wireframeRestingAlpha = mix(0.36, 0.74, pow(max(1e-4, fresnel), 0.88));
    float restingAlpha = mix(activeRestingAlpha, wireframeRestingAlpha, dimAmount);
    float pulseEnv = clamp(pulse * uBoost * (1.0 - 0.88 * dimAmount), 0.0, 1.0);
    float baseAlpha = mix(restingAlpha, mix(0.90, 0.98, spotlight), pulseEnv);
    float alpha = clamp((baseAlpha * endWeight * revealMask + revealTip * 0.34) * uOpacity, 0.0, 0.97);
    if (alpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

const WIFI_RING_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uOpacity;
  uniform float uRevealProgress;
  uniform float uHighlight;
  uniform float uReducedMotion;
  uniform float uPulsePhase;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float reveal = clamp(uRevealProgress, 0.0, 1.0);
    // Uniform-only early exit keeps control flow uniform (zero ANGLE HLSL X3595 warnings)
    if (reveal <= 0.001 || uOpacity <= 0.001) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);
    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.48);
    float innerCore = pow(max(1e-4, ndotv), 1.45);
    float centerFilament = pow(max(1e-4, ndotv), 3.6);

    float spotRaw = clamp(uHighlight, 0.0, 1.0);
    float dimRaw = clamp(-uHighlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
    float revealMask = 1.0;
    float revealTip = 0.0;
    if (reveal < 0.999) {
      float strokeHead = reveal * 1.010;
      float distFromTip = vUv.x - strokeHead;
      float strokeCutoff = 1.0 - smoothstep(-0.005, 0.004, distFromTip);
      revealMask = strokeCutoff * smoothstep(0.0, 0.045, reveal);
      float tipWindow =
        smoothstep(0.015, 0.085, reveal) *
        (1.0 - smoothstep(0.88, 0.995, reveal));
      float headOffset = (distFromTip + 0.006) * 42.0;
      float behindTip = max(0.0, -distFromTip);
      float trailingTrace = exp(-behindTip * 20.0) * smoothstep(0.16, 0.0, behindTip);
      revealTip =
        (exp(-(headOffset * headOffset)) * (0.62 + 0.38 * innerCore) + trailingTrace * 0.32) *
        strokeCutoff *
        tipWindow *
        motionActive *
        (1.0 - 0.78 * dimAmount);
    }

    // Crisp #0284c7 -> #38bdf8 -> #7dd3fc concentric RF wave-arc shading calibrated for #000000 backdrop
    vec3 skyCyanLinear = vec3(0.045, 0.535, 0.955);
    vec3 iceFilamentLinear = vec3(0.280, 0.740, 0.990);
    vec3 brightCore = mix(uColor * 1.24, skyCyanLinear, 0.42 + 0.26 * spotlight);
    vec3 body = mix(uCoreColor * 0.86, uColor * 1.18, 0.35 + 0.65 * fresnel);
    vec3 col = mix(body, brightCore, innerCore * (0.64 + 0.24 * spotlight));
    col = mix(col, iceFilamentLinear, centerFilament * (0.28 + 0.28 * spotlight) * (1.0 - 0.82 * dimAmount));

    // Crisp concentric Wi-Fi wave-arc modulation: fundamental dual-lobe + focused 4th-harmonic RF overtone
    float phaseRad = uPulsePhase * 6.2831853 * motionActive;
    float lobeFundamental = 0.5 + 0.5 * cos(vUv.x * 12.5663706 - phaseRad);
    float lobeHarmonic = 0.5 + 0.5 * cos(vUv.x * 25.1327412 + phaseRad * 2.0);
    float rfPattern = mix(lobeFundamental, lobeFundamental * 0.64 + lobeHarmonic * 0.36, spotlight);
    float arcEnvelope = mix(0.80, 1.0, rfPattern);
    float outwardCrest = 1.0 - clamp(uPulsePhase, 0.0, 1.0);
    float launchCrest =
      outwardCrest * (0.32 + 0.14 * spotlight) +
      (0.10 + 0.14 * spotlight) * rfPattern * (0.45 + 0.55 * motionActive);
    float nearBoost = launchCrest * (0.62 + 0.38 * motionActive) * (1.0 - 0.88 * dimAmount);
    col = mix(col, mix(brightCore, iceFilamentLinear, 0.35) * 1.16, clamp(nearBoost, 0.0, 0.50));
    col = mix(col, mix(uColor, iceFilamentLinear, 0.58), clamp(revealTip * 0.86, 0.0, 0.90));

    // Quiet ~15% subtle cerulean wireframe when another bus is isolated
    vec3 deepDim = mix(uCoreColor * 0.46, uColor * 0.72, fresnel * 0.80);
    col = mix(col, deepDim, dimAmount * 0.90);

    vec3 excess = max(col - vec3(0.86), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.50);
    col = clamp(col, 0.0, 1.0);

    float activeRingAlpha = (0.74 + 0.24 * max(innerCore, fresnel)) * mix(1.0, arcEnvelope, 0.55);
    float wireframeRingAlpha = mix(0.40, 0.76, pow(max(1e-4, fresnel), 0.88));
    float ringProfile = mix(activeRingAlpha, wireframeRingAlpha, dimAmount);
    float alpha = clamp(
      ringProfile * revealMask * uOpacity +
      revealTip * 0.34 * uOpacity,
      0.0,
      0.96
    );
    if (alpha <= 0.002) {
      discard;
    }
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

const INSTANCED_SURFACE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aInstanceColor;
  attribute vec4 aInstanceState;

  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vColor = aInstanceColor;
    vState = aInstanceState;
    vec4 localPos = instanceMatrix * vec4(position, 1.0);
    vec3 localNormal = mat3(instanceMatrix) * normal;

    vec4 mvPosition = modelViewMatrix * localPos;
    vec3 transformedNormal = normalMatrix * localNormal;
    float normalLen = length(transformedNormal);
    vViewNormal = normalLen > 1e-5 ? (transformedNormal / normalLen) : vec3(0.0, 0.0, 1.0);
    float viewLen = length(mvPosition.xyz);
    vViewDir = viewLen > 1e-5 ? (-mvPosition.xyz / viewLen) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const INSTANCED_METAL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float alpha = clamp(vState.x, 0.0, 1.0);
    if (alpha <= 0.002) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 2.1);

    // Lightweight machined-metal studio key + cool rim specular in linear space (zero X3595 warnings)
    vec3 keyDir = vec3(0.4490, 0.7782, 0.4390);
    vec3 fillDir = vec3(-0.6231, 0.3417, 0.7035);
    vec3 khRaw = keyDir + v;
    float khLen = length(khRaw);
    vec3 keyHalf = khLen > 1e-5 ? (khRaw / khLen) : vec3(0.0, 0.0, 1.0);
    vec3 fhRaw = fillDir + v;
    float fhLen = length(fhRaw);
    vec3 fillHalf = fhLen > 1e-5 ? (fhRaw / fhLen) : vec3(0.0, 0.0, 1.0);

    float keyDiff = clamp(dot(n, keyDir) * 0.5 + 0.5, 0.0, 1.0);
    float keySpec = pow(max(1e-4, dot(n, keyHalf)), 28.0);
    float fillSpec = pow(max(1e-4, dot(n, fillHalf)), 14.0);

    float boost = max(0.0, vState.y);
    float highlight = clamp(vState.z, -1.0, 1.0);
    float metalSheen = clamp(vState.w, 0.0, 1.0);
    float spotRaw = clamp(highlight, 0.0, 1.0);
    float dimRaw = clamp(-highlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    vec3 baseCol = vColor * (0.24 + 0.68 * keyDiff + 0.24 * boost);
    vec3 specTint = mix(vColor, vec3(0.94, 0.96, 1.0), 0.50 + 0.26 * metalSheen);
    vec3 col =
      baseCol +
      specTint * (keySpec * (0.54 + 0.34 * metalSheen) + fillSpec * 0.18) * (1.0 - 0.66 * dimAmount) +
      mix(vColor, vec3(0.72, 0.80, 0.92), 0.38) * fresnel * (0.26 + 0.18 * spotlight) * (1.0 - 0.58 * dimAmount);

    vec3 excess = max(col - vec3(0.88), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.40);
    col = clamp(col, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

const INSTANCED_OPTICAL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float alpha = clamp(vState.x, 0.0, 1.0);
    if (alpha <= 0.002) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.55);
    float innerCore = pow(max(1e-4, ndotv), 1.42);

    float emissiveBoost = max(0.0, vState.y);
    float highlight = clamp(vState.z, -1.0, 1.0);
    // rimMode: 0.0 = faceted optical core/LED, 0.22 = micro-ferrule contact ring, 0.5 = hot leading tip, 1.0 = translucent soft wake
    float rimMode = clamp(vState.w, 0.0, 1.0);
    float spotRaw = clamp(highlight, 0.0, 1.0);
    float dimRaw = clamp(-highlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    vec3 keyDir = vec3(0.3806, 0.8013, 0.4607);
    float facetShade = 0.66 + 0.34 * clamp(dot(n, keyDir) * 0.5 + 0.5, 0.0, 1.0);

    vec3 hotTint = mix(vColor, vec3(0.95, 0.97, 1.0), 0.24 + 0.16 * spotlight + 0.24 * (1.0 - abs(rimMode - 0.5) * 2.0));
    vec3 jewelBody = vColor * (0.60 + 0.42 * innerCore) * facetShade;
    vec3 col = mix(jewelBody, hotTint, clamp(fresnel * 0.50 + (0.28 + 0.20 * spotlight) * emissiveBoost * 0.46, 0.0, 0.92));

    // Preserve pure bus chroma when dimmed without muddy grey wash
    col = mix(col, vColor * (0.46 + 0.28 * fresnel), dimAmount * 0.86);

    vec3 excess = max(col - vec3(0.86), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.50);
    col = clamp(col, 0.0, 1.0);

    // Tapered optical wake softens gracefully at grazing angles
    float wakeSoftness = mix(1.0, 0.32 + 0.68 * innerCore, smoothstep(0.65, 1.0, rimMode));
    float finalAlpha = clamp(alpha * wakeSoftness, 0.0, 0.97);
    if (finalAlpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(col, finalAlpha);
    #include <colorspace_fragment>
  }
`;

function createOpticalWaveguideMaterial(
  colorHex: string,
  coreHex: string,
  speed: number,
  phase: number,
  bus: SignalBusId,
): { material: THREE.ShaderMaterial; uniforms: OpticalWaveguideUniforms } {
  const profile = BUS_CADENCE_PROFILES[bus];
  const uniforms: OpticalWaveguideUniforms = {
    uColor: { value: new THREE.Color(colorHex) },
    uCoreColor: { value: new THREE.Color(coreHex) },
    uTime: { value: 0 },
    uSpeed: { value: speed },
    uPhase: { value: phase },
    uOpacity: { value: 0 },
    uBoost: { value: 1 },
    uRevealProgress: { value: 1 },
    uHighlight: { value: 0 },
    uReducedMotion: { value: 0 },
    uRadiusExpand: { value: 0 },
    uPulseA: {
      value: new THREE.Vector4(0.34, 1.0, profile.headSharpness, profile.tailDecay),
    },
    uPulseB: {
      value: new THREE.Vector4(0.72, 1.0, profile.striationFreq, profile.striationSpeed),
    },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WAVEGUIDE_VERTEX_SHADER,
    fragmentShader: WAVEGUIDE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  material.customProgramCacheKey = () => "pyrobot-optical-waveguide-v8";
  return { material, uniforms };
}

function createWifiRingMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WifiRingUniforms;
} {
  const uniforms: WifiRingUniforms = {
    uColor: { value: new THREE.Color(SIGNAL_BUS_COLORS.wifi) },
    uCoreColor: { value: new THREE.Color(SIGNAL_BUS_CORE_COLORS.wifi) },
    uOpacity: { value: 0 },
    uRevealProgress: { value: 1 },
    uHighlight: { value: 0 },
    uReducedMotion: { value: 0 },
    uPulsePhase: { value: 0 },
    uRadiusExpand: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WAVEGUIDE_VERTEX_SHADER,
    fragmentShader: WIFI_RING_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  material.customProgramCacheKey = () => "pyrobot-wifi-ring-v7";
  return { material, uniforms };
}

function createInstancedMetalMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    vertexShader: INSTANCED_SURFACE_VERTEX_SHADER,
    fragmentShader: INSTANCED_METAL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  material.customProgramCacheKey = () => "pyrobot-instanced-metal-v5";
  return material;
}

function createInstancedOpticalMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    vertexShader: INSTANCED_SURFACE_VERTEX_SHADER,
    fragmentShader: INSTANCED_OPTICAL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  material.customProgramCacheKey = () => "pyrobot-instanced-optical-v5";
  return material;
}

function createDynamicArcTubeGeometry(
  sharedUvAttr: THREE.BufferAttribute,
  sharedIndexAttr: THREE.BufferAttribute,
): {
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  normals: Float32Array;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
} {
  const ringCount = EXPLODED_ARC_SEGMENTS + 1;
  const ringVerts = EXPLODED_ARC_RADIAL + 1;
  const totalVerts = ringCount * ringVerts;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  for (let i = 0; i < totalVerts; i++) {
    normals[i * 3 + 1] = 1;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("normal", normAttr);
  geometry.setAttribute("uv", sharedUvAttr);
  geometry.setIndex(sharedIndexAttr);
  return { geometry, positions, normals, posAttr, normAttr };
}

function createDynamicHitTubeGeometry(
  sharedHitIndexAttr: THREE.BufferAttribute,
): {
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  posAttr: THREE.BufferAttribute;
} {
  const ringCount = EXPLODED_HIT_SEGMENTS + 1;
  const ringVerts = EXPLODED_HIT_RADIAL + 1;
  const totalVerts = ringCount * ringVerts;
  const positions = new Float32Array(totalVerts * 3);

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setIndex(sharedHitIndexAttr);
  // Pre-allocate bounds once so single-pass tube rebuilds update raycast broadphase with zero allocations
  geometry.boundingBox = new THREE.Box3();
  geometry.boundingSphere = new THREE.Sphere();
  return { geometry, positions, posAttr };
}

export function buildWiringHarness(
  mats: RobotMaterials,
  options?: WiringHarnessOptions,
): WiringHarnessRig {
  const root = options?.targetGroup ?? new THREE.Group();
  root.name = "WiringHarness_Group";

  const explodedSignalGroup =
    options?.targetExplodedSignalGroup ?? new THREE.Group();
  explodedSignalGroup.name = "ExplodedSignalFlow_Group";
  explodedSignalGroup.visible = false;

  const signalHitProxies: THREE.Mesh[] = options?.targetSignalHitProxies ?? [];

  const heatShrinkMat = mats.icChipBlack;

  // Separate ownership sets so exploded waveguides can be disposed independently of static wires
  const staticOwnedGeometries = new Set<THREE.BufferGeometry>();
  const staticOwnedMaterials = new Set<THREE.Material>();
  const staticOwnedInstancedMeshes = new Set<THREE.InstancedMesh>();
  const explodedOwnedGeometries = new Set<THREE.BufferGeometry>();
  const explodedOwnedMaterials = new Set<THREE.Material>();
  const explodedOwnedInstancedMeshes = new Set<THREE.InstancedMesh>();

  let disposed = false;
  let staticBuilt = false;
  let explodedBuilt = false;
  let dataFlowReveal = 1.0;

  // Respect prefers-reduced-motion automatically in browser environments while remaining SSR/Node safe
  const motionQuery: MediaQueryList | null =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotionOverride: boolean | null =
    typeof options?.reducedMotion === "boolean" ? options.reducedMotion : null;
  let reducedMotion =
    reducedMotionOverride !== null
      ? reducedMotionOverride
      : Boolean(motionQuery?.matches);
  const onReducedMotionChange = (e: MediaQueryListEvent) => {
    if (reducedMotionOverride === null) {
      reducedMotion = e.matches;
    }
  };
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(onReducedMotionChange);
    }
  }

  let signalFlowGroup: THREE.Group | null = null;
  let staticPulseLayer: ManifoldInstancedPart | null = null;
  let staticPulseBuilt = false;
  let pulseTracks: SignalPulseTrack[] = [];
  let staticPulseCurves: {
    power: THREE.CatmullRomCurve3;
    csi: THREE.CatmullRomCurve3;
    servo: THREE.CatmullRomCurve3;
    estop: THREE.CatmullRomCurve3;
  } | null = null;

  const ensureStaticHarness = (): void => {
    if (staticBuilt || disposed) {
      return;
    }
    staticBuilt = true;

    // =========================================================================
    // 1. RED & BLACK POWER LEADS (Dual 18650 Battery Tray -> Freenove Shield Power Terminal)
    // =========================================================================
    const powerGroup = new THREE.Group();
    powerGroup.name = "PowerLeads_Harness";

  const powerCenterline = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.036, 0.076, -0.072),
      new THREE.Vector3(0.047, 0.080, -0.054),
      new THREE.Vector3(0.048, 0.097, -0.036),
      new THREE.Vector3(0.038, 0.092, -0.020),
      new THREE.Vector3(0.038, 0.086, -0.011),
    ],
    false,
    "catmullrom",
    0.5,
  );

  const powerSpecs: Array<{
    name: string;
    xOffset: number;
    mat: THREE.Material;
  }> = [
    { name: "PowerLead_Red_Pos", xOffset: 0.003, mat: mats.wireRed },
    { name: "PowerLead_Black_Gnd", xOffset: -0.003, mat: mats.wireBlack },
  ];

  for (const spec of powerSpecs) {
    const pts = [
      new THREE.Vector3(0.036 + spec.xOffset, 0.076, -0.072),
      new THREE.Vector3(0.047 + spec.xOffset * 0.6, 0.080, -0.054),
      new THREE.Vector3(0.048 + spec.xOffset * 0.5, 0.097, -0.036),
      new THREE.Vector3(0.038 + spec.xOffset, 0.092, -0.020),
      new THREE.Vector3(0.038 + spec.xOffset, 0.086, -0.011),
    ];
    powerGroup.add(createWireMesh(pts, 0.0017, spec.mat, spec.name));
  }

  // Heat-shrink collar mid-span and 2-pin power terminal plug on Freenove shield
  powerGroup.add(
    createConnectorBox(
      [0.0095, 0.0046, 0.006],
      [0.048, 0.097, -0.036],
      heatShrinkMat,
      "PowerLead_CableTie",
      [0.2, 0.25, 0],
    ),
  );
  powerGroup.add(
    createConnectorBox(
      [0.011, 0.0075, 0.0075],
      [0.038, 0.089, -0.016],
      heatShrinkMat,
      "PowerLead_ShieldPlug",
    ),
  );
  root.add(powerGroup);

  // =========================================================================
  // 2. BUNDLED 4-WIRE DUPONT JUMPER RIBBON (Freenove Shield -> Upper Deck Slot -> UNO Q Headers)
  // =========================================================================
  const dupontGroup = new THREE.Group();
  dupontGroup.name = "DupontBus_Harness";

  const dupontColors: Array<{ label: string; mat: THREE.Material }> = [
    { label: "Navy", mat: mats.wireNavy },
    { label: "Yellow", mat: mats.wireYellow },
    { label: "Red", mat: mats.wireRed },
    { label: "Black", mat: mats.wireBlack },
  ];

  const dupontPitch = 0.0023;
  dupontColors.forEach((wire, idx) => {
    const dx = (idx - 1.5) * dupontPitch;
    const pts = [
      new THREE.Vector3(0.022 + dx, 0.095, 0.040),
      new THREE.Vector3(0.020 + dx, 0.108, 0.014),
      new THREE.Vector3(0.018 + dx, 0.125, -0.014),
      new THREE.Vector3(0.023 + dx, 0.152, -0.022),
      new THREE.Vector3(0.026 + dx, 0.156, -0.026),
      new THREE.Vector3(0.026 + dx, 0.145, -0.028),
    ];
    dupontGroup.add(
      createWireMesh(pts, 0.00105, wire.mat, `DupontRibbon_${wire.label}`),
    );
  });

  // 4-pin female Dupont connector housings at both ends (shared geometry)
  const dupontHousingGeo = new THREE.BoxGeometry(0.0108, 0.009, 0.0032);
  staticOwnedGeometries.add(dupontHousingGeo);
  dupontGroup.add(
    createConnectorBox(
      [0.0108, 0.009, 0.0032],
      [0.022, 0.091, 0.040],
      heatShrinkMat,
      "DupontConnector_FreenoveEnd",
      undefined,
      dupontHousingGeo,
    ),
  );
  dupontGroup.add(
    createConnectorBox(
      [0.0108, 0.009, 0.0032],
      [0.026, 0.146, -0.028],
      heatShrinkMat,
      "DupontConnector_UnoQEnd",
      undefined,
      dupontHousingGeo,
    ),
  );
  root.add(dupontGroup);

  // =========================================================================
  // 3. FLAT SILVER CSI CAMERA FLEX RIBBON (AI Vision Camera Back -> Arduino UNO Q Camera Port)
  // =========================================================================
  const csiGroup = new THREE.Group();
  csiGroup.name = "CsiCameraFlex_Harness";

  // Planar YZ curve so scaling along X flattens the TubeGeometry into an accurate 12mm FFC ribbon
  // Plugs cleanly into the permanent 3D MIPI-CSI ZIF receptacle mounted on Arduino UNO Q
  const csiCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 0.080, 0.142),
      new THREE.Vector3(0, 0.083, 0.120),
      new THREE.Vector3(0, 0.104, 0.082),
      new THREE.Vector3(0, 0.130, 0.032),
      new THREE.Vector3(0, 0.1432, -0.0045),
    ],
    false,
    "catmullrom",
    0.5,
  );
  const csiGeo = new THREE.TubeGeometry(
    csiCurve,
    TUBULAR_SEGMENTS,
    0.00055,
    RADIAL_SEGMENTS,
    false,
  );
  csiGeo.scale(11, 1, 1);
  csiGeo.computeVertexNormals();

  const csiRibbon = new THREE.Mesh(csiGeo, mats.ribbonSilver);
  csiRibbon.name = "CsiFlexRibbon_Silver";
  csiRibbon.castShadow = true;
  csiRibbon.receiveShadow = true;
  csiGroup.add(csiRibbon);

  // Blue stiffener tabs (shared geometry) & camera-side ZIF latch (UNO Q ZIF receptacle is permanently built onto arduino-uno-q)
  const csiStiffenerGeo = new THREE.BoxGeometry(0.0124, 0.00135, 0.0042);
  staticOwnedGeometries.add(csiStiffenerGeo);
  csiGroup.add(
    createConnectorBox(
      [0.0145, 0.0032, 0.0042],
      [0, 0.080, 0.142],
      heatShrinkMat,
      "CsiZifLatch_Camera",
    ),
  );
  csiGroup.add(
    createConnectorBox(
      [0.0124, 0.00135, 0.0042],
      [0, 0.0808, 0.1375],
      mats.hcsr04BluePcb,
      "CsiStiffener_Camera",
      [-0.14, 0, 0],
      csiStiffenerGeo,
    ),
  );
  csiGroup.add(
    createConnectorBox(
      [0.0124, 0.00135, 0.0042],
      [0, 0.1432, -0.0015],
      mats.hcsr04BluePcb,
      "CsiStiffener_UnoQ",
      undefined,
      csiStiffenerGeo,
    ),
  );
  root.add(csiGroup);

  // =========================================================================
  // 4. TWISTED RED/BLACK SAFETY INTERLOCK CABLE (Manual E-Stop -> Freenove Motor Cutoff Terminal)
  // =========================================================================
  const estopGroup = new THREE.Group();
  estopGroup.name = "EStopInterlock_Harness";

  const estopCenterline = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.008, 0.133, -0.105),
      new THREE.Vector3(-0.026, 0.116, -0.101),
      new THREE.Vector3(-0.049, 0.104, -0.070),
      new THREE.Vector3(-0.049, 0.097, -0.028),
      new THREE.Vector3(-0.040, 0.088, 0.007),
    ],
    false,
    "catmullrom",
    0.5,
  );

  const twistedRedPts = buildTwistedStrandPoints(
    estopCenterline,
    0.00145,
    2.5,
    0,
    TWISTED_TUBULAR_SEGMENTS,
  );
  const twistedBlackPts = buildTwistedStrandPoints(
    estopCenterline,
    0.00145,
    2.5,
    Math.PI,
    TWISTED_TUBULAR_SEGMENTS,
  );

  estopGroup.add(
    createWireMesh(
      twistedRedPts,
      0.0012,
      mats.wireRed,
      "EStopInterlock_Red",
      TWISTED_TUBULAR_SEGMENTS,
    ),
  );
  estopGroup.add(
    createWireMesh(
      twistedBlackPts,
      0.0012,
      mats.wireBlack,
      "EStopInterlock_Black",
      TWISTED_TUBULAR_SEGMENTS,
    ),
  );

  // Under-deck strain relief boot & Freenove cutoff ferrule collar
  estopGroup.add(
    createConnectorBox(
      [0.007, 0.006, 0.007],
      [-0.008, 0.129, -0.105],
      heatShrinkMat,
      "EStop_StrainRelief",
    ),
  );
  estopGroup.add(
    createConnectorBox(
      [0.0065, 0.0055, 0.0075],
      [-0.040, 0.089, 0.007],
      heatShrinkMat,
      "EStop_CutoffTerminalBoot",
    ),
  );
  root.add(estopGroup);

  // =========================================================================
  // 5. SERVO SIGNAL LEAD (Single 180° Blanket-Arm Pivot Servo `arm-shoulder-servo` -> Freenove PWM Pins)
  // =========================================================================
  const servoGroup = new THREE.Group();
  servoGroup.name = "ShoulderServoLead_Harness";

  // Cleanly terminates at Anchor_arm-shoulder-servo (0.008, 0.163, 0.0706) and Anchor_shield-servo-pwm (0.008, 0.0865, 0.055),
  // routing right of the CSI flex ribbon (x > 0.0061) and forward of the 4-wire Dupont bus (z > 0.040).
  const servoWaypoints: ReadonlyArray<readonly [number, number, number]> = [
    [0.008, 0.163, 0.0706],
    [0.010, 0.151, 0.0735],
    [0.012, 0.138, 0.068],
    [0.012, 0.121, 0.062],
    [0.0095, 0.102, 0.0575],
    [0.008, 0.0865, 0.055],
  ];

  const servoCenterline = new THREE.CatmullRomCurve3(
    servoWaypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    "catmullrom",
    0.5,
  );

  const servoWires: Array<{ label: string; mat: THREE.Material }> = [
    { label: "Signal", mat: mats.wireYellow },
    { label: "Vcc", mat: mats.wireRed },
    { label: "Gnd", mat: mats.wireBlack },
  ];

  const servoPitch = 0.0019;
  servoWires.forEach((wire, idx) => {
    const dx = (idx - 1) * servoPitch;
    const pts = servoWaypoints.map(([x, y, z]) => new THREE.Vector3(x + dx, y, z));
    servoGroup.add(
      createWireMesh(pts, 0.00095, wire.mat, `ShoulderServo_${wire.label}`),
    );
  });

  // Molded strain-relief grommet at the single 180° shoulder pivot servo cable exit (`arm-shoulder-servo`)
  servoGroup.add(
    createConnectorBox(
      [0.0072, 0.0034, 0.0038],
      [0.008, 0.163, 0.0706],
      heatShrinkMat,
      "ShoulderServo_ExitGrommet",
    ),
  );

  // 3-pin black PWM servo header plug seated flush on Freenove shield header pins (`shield-servo-pwm`)
  servoGroup.add(
    createConnectorBox(
      [0.0078, 0.0075, 0.0032],
      [0.008, 0.0865, 0.055],
      heatShrinkMat,
      "ShoulderServo_PwmPlug",
    ),
  );
  root.add(servoGroup);

  // Store lean curve references & build lightweight 1-draw-call instanced pulse beads
  // reusing pyrobot-instanced-optical-v5 so precompileDetachedGroupAsync warms the shader ahead of time (zero mid-frame PBR stalls)
  staticPulseCurves = {
    power: powerCenterline,
    csi: csiCurve,
    servo: servoCenterline,
    estop: estopCenterline,
  };
  ensureStaticPulseBeads();
  };

  // =========================================================================
  // 6. OPT-IN SIGNAL & POWER FLOW PULSE LAYER (4 quiet-instrument beads — 1 InstancedMesh)
  // =========================================================================
  const ensureStaticPulseBeads = (): void => {
    if (staticPulseBuilt || disposed || !staticPulseCurves) {
      return;
    }
    staticPulseBuilt = true;

    const localSignalFlowGroup = new THREE.Group();
    localSignalFlowGroup.name = "SignalPowerFlow_Group";
    localSignalFlowGroup.visible = false;
    signalFlowGroup = localSignalFlowGroup;

    const pulseBeadGeo = new THREE.SphereGeometry(0.0024, 12, 10);
    staticOwnedGeometries.add(pulseBeadGeo);

    const pulseDefs: Array<{
      curve: THREE.CatmullRomCurve3;
      color: string;
      speed: number;
      phase: number;
      reverse: boolean;
    }> = [
      {
        curve: staticPulseCurves.power,
        color: SIGNAL_BUS_COLORS.power,
        speed: 0.72,
        phase: 0.0,
        reverse: false,
      },
      {
        curve: staticPulseCurves.csi,
        color: SIGNAL_BUS_COLORS.csi,
        speed: 0.94,
        phase: 0.25,
        reverse: false,
      },
      {
        curve: staticPulseCurves.servo,
        color: SIGNAL_BUS_COLORS.pwm,
        speed: 0.68,
        phase: 0.5,
        reverse: true,
      },
      {
        curve: staticPulseCurves.estop,
        color: SIGNAL_BUS_COLORS.estop,
        speed: 0.82,
        phase: 0.75,
        reverse: true,
      },
    ];

    const count = pulseDefs.length;
    const colorArray = new Float32Array(count * 3);
    const stateArray = new Float32Array(count * 4);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < count; i++) {
      tmpCol.set(pulseDefs[i].color);
      colorArray[i * 3] = tmpCol.r;
      colorArray[i * 3 + 1] = tmpCol.g;
      colorArray[i * 3 + 2] = tmpCol.b;
      stateArray[i * 4] = 0.92;
      stateArray[i * 4 + 1] = 1.25;
      stateArray[i * 4 + 2] = 0.0;
      stateArray[i * 4 + 3] = 0.0;
    }

    const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
    colorAttr.setUsage(THREE.StaticDrawUsage);
    const stateAttr = new THREE.InstancedBufferAttribute(stateArray, 4);
    stateAttr.setUsage(THREE.DynamicDrawUsage);
    pulseBeadGeo.setAttribute("aInstanceColor", colorAttr);
    pulseBeadGeo.setAttribute("aInstanceState", stateAttr);

    const pulseMat = createInstancedOpticalMaterial();
    staticOwnedMaterials.add(pulseMat);

    const pulseMesh = new THREE.InstancedMesh(pulseBeadGeo, pulseMat, count);
    pulseMesh.name = "SignalPowerFlow_PulseBeads";
    pulseMesh.castShadow = false;
    pulseMesh.receiveShadow = false;
    pulseMesh.frustumCulled = false;
    pulseMesh.renderOrder = 3;
    pulseMesh.userData.noShadow = true;
    pulseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zeroScaleMatrix = getZeroScaleMatrix();
    for (let i = 0; i < count; i++) {
      pulseMesh.setMatrixAt(i, zeroScaleMatrix);
    }
    pulseMesh.instanceMatrix.needsUpdate = true;
    staticOwnedInstancedMeshes.add(pulseMesh);
    localSignalFlowGroup.add(pulseMesh);

    staticPulseLayer = { mesh: pulseMesh, stateArray, stateAttr };
    pulseTracks = pulseDefs.map((def, idx) => ({
      slot: idx,
      curve: def.curve,
      speed: def.speed,
      phase: def.phase,
      reverse: def.reverse,
    }));

    root.add(localSignalFlowGroup);
  };

  if (options?.deferStaticHarness !== true) {
    ensureStaticHarness();
  }

  const tmpPulsePos = new THREE.Vector3();
  const tmpPulseQuat = new THREE.Quaternion();
  const tmpPulseScale = new THREE.Vector3();
  const tmpPulseMat4 = new THREE.Matrix4();
  let staticPulseCleared = true;

  const clearStaticPulseVisuals = (): void => {
    if (signalFlowGroup) {
      signalFlowGroup.visible = false;
    }
    if (!staticPulseLayer || staticPulseCleared) {
      return;
    }
    const zeroScaleMatrix = getZeroScaleMatrix();
    for (let i = 0; i < pulseTracks.length; i++) {
      staticPulseLayer.mesh.setMatrixAt(pulseTracks[i].slot, zeroScaleMatrix);
    }
    staticPulseLayer.stateArray.fill(0);
    staticPulseLayer.mesh.instanceMatrix.needsUpdate = true;
    staticPulseLayer.stateAttr.needsUpdate = true;
    staticPulseCleared = true;
  };

  const updateSignalFlow = (
    elapsed: number,
    enabled: boolean,
    explodeProgress?: number,
  ) => {
    if (disposed) return;
    const beadFade =
      explodeProgress === undefined
        ? 1
        : 1 - THREE.MathUtils.smoothstep(explodeProgress, 0.14, 0.26);
    const active = enabled && beadFade > 0.002;
    if (!active) {
      clearStaticPulseVisuals();
      return;
    }
    if (!staticBuilt) {
      ensureStaticHarness();
    }
    if (!staticPulseBuilt) {
      ensureStaticPulseBeads();
    }
    if (!signalFlowGroup || !staticPulseLayer) return;
    signalFlowGroup.visible = true;
    staticPulseCleared = false;

    const isReduced =
      reducedMotionOverride !== null
        ? reducedMotionOverride
        : motionQuery
          ? motionQuery.matches
          : reducedMotion;
    reducedMotion = isReduced;

    const beadOpacity = 0.92 * beadFade;
    const beadSizeScale = 0.35 + 0.65 * beadFade;

    for (let i = 0; i < pulseTracks.length; i++) {
      const track = pulseTracks[i];
      let u: number;
      if (isReduced) {
        u = 0.5;
      } else {
        const raw = ((elapsed * track.speed + track.phase) % 1 + 1) % 1;
        u = easePacketPhase(raw);
      }
      const t = track.reverse ? 1 - u : u;
      track.curve.getPointAt(t, tmpPulsePos);
      const s =
        (isReduced ? 0.92 : 0.84 + 0.26 * Math.sin(u * Math.PI)) *
        beadSizeScale;
      tmpPulseScale.set(s, s, s);
      tmpPulseMat4.compose(tmpPulsePos, tmpPulseQuat, tmpPulseScale);
      staticPulseLayer.mesh.setMatrixAt(track.slot, tmpPulseMat4);

      const base = track.slot * 4;
      staticPulseLayer.stateArray[base] = beadOpacity;
      staticPulseLayer.stateArray[base + 1] = isReduced ? 1.05 : 1.28;
      staticPulseLayer.stateArray[base + 2] = 0.0;
      staticPulseLayer.stateArray[base + 3] = 0.0;
    }
    staticPulseLayer.mesh.instanceMatrix.needsUpdate = true;
    staticPulseLayer.stateAttr.needsUpdate = true;
  };

  // =========================================================================
  // 7. EXPLODED-VIEW OPTICAL WAVEGUIDE BUSES (12 WAVEGUIDES — LAZILY BUILT)
  //    - Crisp 0.00215 m translucent glass fiber sheath with true progressive
  //      strokeDashoffset uRevealProgress shader + synchronized drawRange reveal
  //    - GPU vertex-shader radial spotlight swell (zero CPU rebuilds on hover)
  //    - Consolidated 6-layer InstancedMesh ports & photon darts (36 -> 6 draw calls)
  //    - Physically distinct per-bus packet cadences phase-locked to 3D darts
  //    - Smooth per-bus isolation damping & chroma-pure non-muddy dimming
  //    - Zero-collision corridor routing + 4-motor radial fan + #0284c7 Wi-Fi RF beacon
  // =========================================================================
  let explodedArcs: ExplodedSignalArc[] = [];
  let consolidatedLayers: ConsolidatedSignalLayers | null = null;
  let motorManifoldGroup: THREE.Group | null = null;
  let motorManifoldHitSphere: THREE.Mesh | null = null;
  let motorManifoldLayers: MotorManifoldLayers | null = null;
  let wifiBeaconGroup: THREE.Group | null = null;
  let wifiBeaconHitProxy: THREE.Mesh | null = null;
  let wifiRings: Array<{
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    uniforms: WifiRingUniforms;
    phaseOffset: number;
    revealStart: number;
    revealEnd: number;
  }> = [];

  const WIFI_RING_BASE_RADIUS = 0.045;
  const REDUCED_MOTION_WIFI_PHASES = [0.18, 0.48, 0.78] as const;
  const TOTAL_ARC_INDICES = EXPLODED_ARC_SEGMENTS * EXPLODED_ARC_RADIAL * 6;

  // Symmetric C2 quintic S-curve: zero velocity & zero acceleration at both 0 and 1
  // so forward draw-in AND reverse scroll scrubbing glide without popping or snapping.
  const easeRevealCurve = (t: number): number =>
    t * t * t * (t * (t * 6 - 15) + 10);

  const computeArcReveal = (arc: ExplodedSignalArc, reveal: number): number => {
    if (reveal >= 0.999) return 1;
    if (reveal <= arc.revealStart) return 0;
    const t = THREE.MathUtils.clamp(
      (reveal - arc.revealStart) / Math.max(arc.revealEnd - arc.revealStart, 0.001),
      0,
      1,
    );
    return easeRevealCurve(t);
  };

  const computeRangeReveal = (
    reveal: number,
    start: number,
    end: number,
  ): number => {
    if (reveal >= 0.999) return 1;
    if (reveal <= start) return 0;
    const t = THREE.MathUtils.clamp(
      (reveal - start) / Math.max(end - start, 0.001),
      0,
      1,
    );
    return easeRevealCurve(t);
  };

  const applyArcRevealGeometry = (
    arc: ExplodedSignalArc,
    arcReveal: number,
  ): void => {
    arc.uniforms.uRevealProgress.value = arcReveal;
    if (arcReveal <= 0.001) {
      arc.tubeGeometry.setDrawRange(0, 0);
    } else if (arcReveal >= 0.999) {
      arc.tubeGeometry.setDrawRange(0, arc.totalIndices);
    } else {
      const visibleSegs = Math.min(
        EXPLODED_ARC_SEGMENTS,
        Math.max(1, Math.ceil((arcReveal + 0.04) * EXPLODED_ARC_SEGMENTS)),
      );
      arc.tubeGeometry.setDrawRange(0, visibleSegs * EXPLODED_ARC_RADIAL * 6);
    }
  };

  const createConsolidatedLayer = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    busBySlot: SignalBusId[],
    colorResolver: (bus: SignalBusId) => THREE.Color,
    defaultRimOrSheen: number,
    name: string,
    renderOrder: number,
  ): ConsolidatedInstancedLayer => {
    const count = busBySlot.length;
    const colorArray = new Float32Array(count * 3);
    const stateArray = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const col = colorResolver(busBySlot[i]);
      colorArray[i * 3] = col.r;
      colorArray[i * 3 + 1] = col.g;
      colorArray[i * 3 + 2] = col.b;
      stateArray[i * 4] = 0.0;
      stateArray[i * 4 + 1] = 1.0;
      stateArray[i * 4 + 2] = 0.0;
      stateArray[i * 4 + 3] = defaultRimOrSheen;
    }

    const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
    colorAttr.setUsage(THREE.StaticDrawUsage);
    const stateAttr = new THREE.InstancedBufferAttribute(stateArray, 4);
    stateAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aInstanceColor", colorAttr);
    geometry.setAttribute("aInstanceState", stateAttr);

    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.userData.noShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zeroScaleMatrix = getZeroScaleMatrix();
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, zeroScaleMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    explodedOwnedInstancedMeshes.add(mesh);
    explodedSignalGroup.add(mesh);
    return { mesh, stateArray, stateAttr, busBySlot, count };
  };

  const ensureExplodedBuilt = (): void => {
    if (explodedBuilt || disposed) {
      return;
    }
    explodedBuilt = true;

    const signalHitProxyMat = new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    });
    explodedOwnedMaterials.add(signalHitProxyMat);

    // Shared immutable UV & index attributes across all 12 waveguide tubes & 12 hit proxies
    const arcTopo = getSharedArcTopologyArrays();
    const sharedArcUvAttr = new THREE.BufferAttribute(arcTopo.uvs, 2);
    const sharedArcIndexAttr = new THREE.Uint16BufferAttribute(arcTopo.indices, 1);
    const sharedHitIndexAttr = new THREE.Uint16BufferAttribute(
      getSharedHitIndexArray(),
      1,
    );

    // Refined quiet-instrument 8-sided faceted optical pulse bead oriented along +Y (+tangent):
    // max radius 0.0054 m, length 0.024 m (y = -0.0100 .. +0.0140).
    // Non-indexed CPU facet normals avoid flatShading dFdx/dFdy derivatives (zero X3595 warnings).
    const dartProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.0040),
      new THREE.Vector2(0.0020, -0.0056),
      new THREE.Vector2(0.0041, -0.0080),
      new THREE.Vector2(0.0052, -0.0100),
      new THREE.Vector2(0.0054, -0.0088),
      new THREE.Vector2(0.0048, -0.0044),
      new THREE.Vector2(0.0035, 0.0018),
      new THREE.Vector2(0.0018, 0.0082),
      new THREE.Vector2(0.0, 0.0140),
    ];
    const rawDartGeo = new THREE.LatheGeometry(dartProfile, 8);
    const photonDartGeo = rawDartGeo.toNonIndexed();
    rawDartGeo.dispose();
    photonDartGeo.computeVertexNormals();

    // Precision luminous leading tip nested cleanly at the bead's nose (+Y)
    const dartTipProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.0048),
      new THREE.Vector2(0.0025, 0.0066),
      new THREE.Vector2(0.0018, 0.0098),
      new THREE.Vector2(0.0008, 0.0132),
      new THREE.Vector2(0.0, 0.0154),
    ];
    const photonDartTipGeo = new THREE.LatheGeometry(dartTipProfile, 8);
    photonDartTipGeo.computeVertexNormals();

    // Subtle tapered optical wake trailing behind the pulse bead (-Y)
    const dartWakeProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.0220),
      new THREE.Vector2(0.0013, -0.0176),
      new THREE.Vector2(0.0030, -0.0130),
      new THREE.Vector2(0.0044, -0.0090),
      new THREE.Vector2(0.0038, -0.0052),
      new THREE.Vector2(0.0, -0.0040),
    ];
    const photonDartWakeGeo = new THREE.LatheGeometry(dartWakeProfile, 8);
    photonDartWakeGeo.computeVertexNormals();

    // Coaxial terminal port ferrule: satin titanium collar + brass inner chamfer + bus micro-ferrule contact ring + jewel LED
    const portCollarGeo = new THREE.TorusGeometry(0.0062, 0.00145, 12, 24);
    const portBrassChamferGeo = new THREE.TorusGeometry(0.0042, 0.00072, 10, 24);
    const portContactRingGeo = new THREE.TorusGeometry(0.0080, 0.00095, 10, 28);
    const portLedGeo = new THREE.SphereGeometry(0.0030, 14, 12);
    portLedGeo.scale(1, 1, 0.72);
    explodedOwnedGeometries.add(photonDartGeo);
    explodedOwnedGeometries.add(photonDartTipGeo);
    explodedOwnedGeometries.add(photonDartWakeGeo);
    explodedOwnedGeometries.add(portCollarGeo);
    explodedOwnedGeometries.add(portBrassChamferGeo);
    explodedOwnedGeometries.add(portContactRingGeo);
    explodedOwnedGeometries.add(portLedGeo);

    const explodedArcDefs: Array<{
      name: string;
      bus: SignalBusType;
      isPrimaryTelemetryArc?: boolean;
      endpointMode?: ExplodedArcEndpointMode;
      motorAnchorId?: MotorAnchorId;
      motorSide?: -1 | 1;
      motorFront?: -1 | 1;
      hideStartNode?: boolean;
      hideEndNode?: boolean;
      endNodeScale?: number;
      dartScale?: number;
      baseOpacityScale: number;
      revealStart: number;
      revealEnd: number;
      fromId: string;
      toId: string;
      fromExactAnchorId?: string;
      toExactAnchorId?: string;
      fromOffset: [number, number, number];
      toOffset: [number, number, number];
      arcColor: string;
      coreColor: string;
      c1Offset: [number, number, number];
      c2Offset: [number, number, number];
      speed: number;
      phase: number;
    }> = [
      {
        // 1. 7.4V Power (Stage 4: PWM / Power / E-Stop): clean mid-lower horizontal corridor
        name: "ExplodedArc_Power74V_BatteryToShield",
        bus: "power",
        isPrimaryTelemetryArc: true,
        baseOpacityScale: 1.0,
        revealStart: 0.50,
        revealEnd: 0.74,
        fromId: "battery-pack",
        toId: "freenove-shield",
        fromExactAnchorId: "battery-power-exit",
        toExactAnchorId: "shield-power-term",
        fromOffset: [0.022, -0.006, 0.022],
        toOffset: [0.036, -0.002, -0.028],
        arcColor: SIGNAL_BUS_COLORS.power,
        coreColor: SIGNAL_BUS_CORE_COLORS.power,
        c1Offset: [-0.018, 0.046, 0.112],
        c2Offset: [0.008, 0.002, 0.105],
        speed: 0.56,
        phase: 0.0,
      },
      {
        // 2. CSI Video (Stage 1: Sensors): leads the causal Data Flow reveal (AI Camera -> UNO Q)
        name: "ExplodedArc_CsiVideo_CamToUnoQ",
        bus: "csi",
        isPrimaryTelemetryArc: true,
        baseOpacityScale: 1.0,
        revealStart: 0.0,
        revealEnd: 0.27,
        fromId: "ai-camera",
        toId: "arduino-uno-q",
        fromExactAnchorId: "cam-csi-zif",
        toExactAnchorId: "unoq-csi-zif",
        fromOffset: [0.0, 0.0, -0.008],
        toOffset: [-0.014, 0.002, 0.024],
        arcColor: SIGNAL_BUS_COLORS.csi,
        coreColor: SIGNAL_BUS_CORE_COLORS.csi,
        c1Offset: [-0.105, 0.044, 0.186],
        c2Offset: [-0.010, 0.056, 0.194],
        speed: 0.76,
        phase: 0.125,
      },
      {
        // 3. SPI / I2C Bus (Stage 2: UNO Q Compute -> Shield): fires cleanly as CSI seats into UNO Q
        name: "ExplodedArc_SpiPwm_UnoQToShield",
        bus: "pwm",
        baseOpacityScale: 0.96,
        revealStart: 0.22,
        revealEnd: 0.46,
        fromId: "arduino-uno-q",
        toId: "freenove-shield",
        fromOffset: [0.030, 0.002, -0.022],
        toOffset: [0.028, 0.004, -0.022],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [0.048, 0.018, -0.036],
        c2Offset: [0.056, 0.010, -0.028],
        speed: 0.68,
        phase: 0.25,
      },
      {
        // 4. HC-SR04 Trig/Echo (Stage 1: Sensors): emerald waveguide sweeping outer-right behind CSI
        name: "ExplodedArc_Ultrasonic_HeadToShield",
        bus: "ultrasonic",
        isPrimaryTelemetryArc: true,
        baseOpacityScale: 1.0,
        revealStart: 0.04,
        revealEnd: 0.30,
        fromId: "ultrasonic-head",
        toId: "freenove-shield",
        fromOffset: [0.0, -0.011, -0.002],
        toOffset: [0.028, 0.004, 0.028],
        arcColor: SIGNAL_BUS_COLORS.ultrasonic,
        coreColor: SIGNAL_BUS_CORE_COLORS.ultrasonic,
        c1Offset: [0.098, -0.018, 0.026],
        c2Offset: [0.098, -0.016, 0.014],
        speed: 0.72,
        phase: 0.375,
      },
      {
        // 5. Servo PWM (Stage 4: PWM / Power / E-Stop): Shield -> Single 180° Blanket-Arm Pivot Servo (`arm-shoulder-servo`)
        name: "ExplodedArc_PwmServo_ShieldToBlanketArm",
        bus: "pwm",
        isPrimaryTelemetryArc: true,
        baseOpacityScale: 1.0,
        revealStart: 0.56,
        revealEnd: 0.82,
        fromId: "freenove-shield",
        toId: "blanket-arm",
        fromExactAnchorId: "shield-servo-pwm",
        toExactAnchorId: "arm-shoulder-servo",
        fromOffset: [0.008, 0.0025, 0.030],
        toOffset: [0.008, -0.082, 0.0086],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [0.048, 0.062, 0.182],
        c2Offset: [0.018, 0.056, 0.154],
        speed: 0.56,
        phase: 0.5,
      },
      {
        // 6. NC Safety E-Stop (Stage 4: PWM / Power / E-Stop): authoritative red interlock loop
        name: "ExplodedArc_NcInterlock_EStopToShield",
        bus: "estop",
        isPrimaryTelemetryArc: true,
        baseOpacityScale: 1.0,
        revealStart: 0.54,
        revealEnd: 0.78,
        fromId: "manual-stop",
        toId: "freenove-shield",
        fromExactAnchorId: "estop-nc-exit",
        toExactAnchorId: "shield-estop-nc",
        fromOffset: [0.0, -0.027, 0.0],
        toOffset: [-0.038, 0.002, -0.022],
        arcColor: SIGNAL_BUS_COLORS.estop,
        coreColor: SIGNAL_BUS_CORE_COLORS.estop,
        c1Offset: [-0.032, -0.008, -0.172],
        c2Offset: [0.048, 0.034, -0.178],
        speed: 0.62,
        phase: 0.625,
      },
      {
        // 7a. 4WD Drive PWM Trunk (Stage 4): Shield -> octagonal 4-way motor manifold
        name: "ExplodedArc_PwmDrive_ShieldToMotorHub",
        bus: "pwm",
        endpointMode: "motor-trunk",
        hideEndNode: true,
        baseOpacityScale: 0.94,
        revealStart: 0.56,
        revealEnd: 0.73,
        fromId: "freenove-shield",
        toId: "tt-motors",
        fromOffset: [-0.016, -0.014, 0.0],
        toOffset: [0.0, 0.0, 0.0],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [0.008, -0.042, -0.046],
        c2Offset: [0.014, -0.066, -0.016],
        speed: 0.64,
        phase: 0.72,
      },
      {
        // 7b. 4WD Drive PWM Branch FL: upward-arched (+0.026) radial feeder to Front-Left TT motor
        name: "ExplodedArc_PwmDrive_HubToMotorFL",
        bus: "pwm",
        endpointMode: "motor-branch",
        motorAnchorId: "tt-motor-fl",
        motorSide: -1,
        motorFront: 1,
        hideStartNode: true,
        dartScale: 0.84,
        baseOpacityScale: 0.84,
        revealStart: 0.76,
        revealEnd: 0.94,
        fromId: "tt-motors",
        toId: "tt-motor-fl",
        fromOffset: [0.0, 0.0, 0.0],
        toOffset: [0.0, 0.0, 0.0],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [-0.030, 0.026, 0.034],
        c2Offset: [-0.022, 0.020, 0.026],
        speed: 0.64,
        phase: 0.75,
      },
      {
        // 7c. 4WD Drive PWM Branch FR: upward-arched (+0.026) radial feeder to Front-Right TT motor
        name: "ExplodedArc_PwmDrive_HubToMotorFR",
        bus: "pwm",
        endpointMode: "motor-branch",
        motorAnchorId: "tt-motor-fr",
        motorSide: 1,
        motorFront: 1,
        hideStartNode: true,
        dartScale: 0.84,
        baseOpacityScale: 0.84,
        revealStart: 0.76,
        revealEnd: 0.94,
        fromId: "tt-motors",
        toId: "tt-motor-fr",
        fromOffset: [0.0, 0.0, 0.0],
        toOffset: [0.0, 0.0, 0.0],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [0.030, 0.026, 0.034],
        c2Offset: [0.022, 0.020, 0.026],
        speed: 0.64,
        phase: 0.75,
      },
      {
        // 7d. 4WD Drive PWM Branch RL: low-cradled (-0.026) radial feeder to Rear-Left TT motor (phase-locked to Trunk pulse 1)
        name: "ExplodedArc_PwmDrive_HubToMotorRL",
        bus: "pwm",
        endpointMode: "motor-branch",
        motorAnchorId: "tt-motor-rl",
        motorSide: -1,
        motorFront: -1,
        hideStartNode: true,
        dartScale: 0.84,
        baseOpacityScale: 0.84,
        revealStart: 0.80,
        revealEnd: 0.99,
        fromId: "tt-motors",
        toId: "tt-motor-rl",
        fromOffset: [0.0, 0.0, 0.0],
        toOffset: [0.0, 0.0, 0.0],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [-0.030, -0.026, -0.034],
        c2Offset: [-0.022, -0.020, -0.026],
        speed: 0.64,
        phase: 0.25,
      },
      {
        // 7e. 4WD Drive PWM Branch RR: low-cradled (-0.026) radial feeder to Rear-Right TT motor (phase-locked to Trunk pulse 1)
        name: "ExplodedArc_PwmDrive_HubToMotorRR",
        bus: "pwm",
        endpointMode: "motor-branch",
        motorAnchorId: "tt-motor-rr",
        motorSide: 1,
        motorFront: -1,
        hideStartNode: true,
        dartScale: 0.84,
        baseOpacityScale: 0.84,
        revealStart: 0.80,
        revealEnd: 0.99,
        fromId: "tt-motors",
        toId: "tt-motor-rr",
        fromOffset: [0.0, 0.0, 0.0],
        toOffset: [0.0, 0.0, 0.0],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [0.030, -0.026, -0.034],
        c2Offset: [0.022, -0.020, -0.026],
        speed: 0.64,
        phase: 0.25,
      },
      {
        // 8. Front RGB Bar & IR Bus (Stage 4): enters ledir-data-port cleanly
        name: "ExplodedArc_PwmLedIr_ShieldToLedIr",
        bus: "pwm",
        baseOpacityScale: 0.90,
        revealStart: 0.58,
        revealEnd: 0.82,
        fromId: "freenove-shield",
        toId: "led-and-ir",
        fromExactAnchorId: "shield-led-ir-port",
        toExactAnchorId: "ledir-data-port",
        fromOffset: [0.0, -0.004, 0.034],
        toOffset: [0.0, 0.006, -0.008],
        arcColor: SIGNAL_BUS_COLORS.pwm,
        coreColor: SIGNAL_BUS_CORE_COLORS.pwm,
        c1Offset: [-0.012, -0.010, 0.068],
        c2Offset: [-0.032, -0.004, 0.018],
        speed: 0.66,
        phase: 0.875,
      },
    ];

    // Allocate global consolidated slot indices across all 6 buses (1 InstancedMesh per visual layer)
    const portBusBySlot: SignalBusId[] = [];
    const dartBusBySlot: SignalBusId[] = [];
    const arcSlotAssignments: Array<{
      startPortSlot: number;
      endPortSlot: number;
      dartSlotBase: number;
    }> = [];

    for (let i = 0; i < explodedArcDefs.length; i++) {
      const def = explodedArcDefs[i];
      const startPortSlot = def.hideStartNode ? -1 : portBusBySlot.length;
      if (!def.hideStartNode) portBusBySlot.push(def.bus);
      const endPortSlot = def.hideEndNode ? -1 : portBusBySlot.length;
      if (!def.hideEndNode) portBusBySlot.push(def.bus);
      const dartSlotBase = dartBusBySlot.length;
      dartBusBySlot.push(def.bus, def.bus);
      arcSlotAssignments.push({ startPortSlot, endPortSlot, dartSlotBase });
    }

    // Reserve Wi-Fi RF emitter port & 2 ascending #0284c7 RF confirmation beads
    const wifiPortSlot = portBusBySlot.length;
    portBusBySlot.push("wifi");
    const wifiDartSlotBase = dartBusBySlot.length;
    dartBusBySlot.push("wifi", "wifi");

    // Only 2 lightweight zero-X3595 ShaderMaterials drive all 7 consolidated instanced layers AND the 4-way motor manifold
    const instancedMetalMat = createInstancedMetalMaterial();
    const instancedOpticalMat = createInstancedOpticalMaterial();
    explodedOwnedMaterials.add(instancedMetalMat);
    explodedOwnedMaterials.add(instancedOpticalMat);

    const titaniumColor = new THREE.Color("#5d6c82");
    const brassColor = new THREE.Color("#f0c050");
    const busJewelColors = {} as Record<SignalBusId, THREE.Color>;
    const busContactColors = {} as Record<SignalBusId, THREE.Color>;
    const busTipColors = {} as Record<SignalBusId, THREE.Color>;
    const busWakeColors = {} as Record<SignalBusId, THREE.Color>;
    for (let i = 0; i < ALL_SIGNAL_BUSES.length; i++) {
      const bus = ALL_SIGNAL_BUSES[i];
      const primary = new THREE.Color(SIGNAL_BUS_COLORS[bus]);
      const core = new THREE.Color(SIGNAL_BUS_CORE_COLORS[bus]);
      busJewelColors[bus] =
        bus === "wifi" ? primary.clone() : core.clone().lerp(primary, 0.76);
      busContactColors[bus] = primary.clone();
      busTipColors[bus] = new THREE.Color("#ffffff").lerp(primary, 0.40);
      busWakeColors[bus] = primary.clone();
    }

    consolidatedLayers = {
      portFerrules: createConsolidatedLayer(
        portCollarGeo,
        instancedMetalMat,
        portBusBySlot,
        () => titaniumColor,
        0.54,
        "ExplodedSignals_PortFerrules",
        2,
      ),
      portBrass: createConsolidatedLayer(
        portBrassChamferGeo,
        instancedMetalMat,
        portBusBySlot,
        () => brassColor,
        0.94,
        "ExplodedSignals_PortBrassChamfers",
        2,
      ),
      portContactRings: createConsolidatedLayer(
        portContactRingGeo,
        instancedOpticalMat,
        portBusBySlot,
        (b) => busContactColors[b],
        0.22,
        "ExplodedSignals_PortContactRings",
        3,
      ),
      portLeds: createConsolidatedLayer(
        portLedGeo,
        instancedOpticalMat,
        portBusBySlot,
        (b) => busJewelColors[b],
        0.0,
        "ExplodedSignals_PortJewelLeds",
        3,
      ),
      dartWakes: createConsolidatedLayer(
        photonDartWakeGeo,
        instancedOpticalMat,
        dartBusBySlot,
        (b) => busWakeColors[b],
        1.0,
        "ExplodedSignals_PhotonDartWakes",
        2,
      ),
      dartCores: createConsolidatedLayer(
        photonDartGeo,
        instancedOpticalMat,
        dartBusBySlot,
        (b) => busJewelColors[b],
        0.0,
        "ExplodedSignals_PhotonDartCores",
        3,
      ),
      dartTips: createConsolidatedLayer(
        photonDartTipGeo,
        instancedOpticalMat,
        dartBusBySlot,
        (b) => busTipColors[b],
        0.5,
        "ExplodedSignals_PhotonDartTips",
        4,
      ),
      wifiPortSlot,
      wifiDartSlotBase,
    };

    explodedArcs = explodedArcDefs.map((def, idx) => {
      const arcGroup = new THREE.Group();
      arcGroup.name = def.name;

      const { geometry, positions, normals, posAttr, normAttr } =
        createDynamicArcTubeGeometry(sharedArcUvAttr, sharedArcIndexAttr);
      explodedOwnedGeometries.add(geometry);

      const { material: waveguideMat, uniforms } = createOpticalWaveguideMaterial(
        def.arcColor,
        def.coreColor,
        def.speed,
        def.phase,
        def.bus,
      );
      explodedOwnedMaterials.add(waveguideMat);

      const tubeMesh = new THREE.Mesh(geometry, waveguideMat);
      tubeMesh.name = `${def.name}_WaveguideTube`;
      tubeMesh.castShadow = false;
      tubeMesh.receiveShadow = false;
      tubeMesh.frustumCulled = false;
      tubeMesh.renderOrder = 1;
      tubeMesh.userData.noShadow = true;
      arcGroup.add(tubeMesh);

      const {
        geometry: hitGeometry,
        positions: hitPositions,
        posAttr: hitPosAttr,
      } = createDynamicHitTubeGeometry(sharedHitIndexAttr);
      explodedOwnedGeometries.add(hitGeometry);

      const hitMesh = new THREE.Mesh(hitGeometry, signalHitProxyMat);
      hitMesh.name = `${def.name}_HitProxy`;
      hitMesh.visible = false;
      hitMesh.castShadow = false;
      hitMesh.receiveShadow = false;
      hitMesh.frustumCulled = false;
      hitMesh.userData.noShadow = true;
      hitMesh.userData.isHitProxy = true;
      hitMesh.userData.signalBus = def.bus;
      arcGroup.add(hitMesh);
      signalHitProxies.push(hitMesh);

      explodedSignalGroup.add(arcGroup);

      const slots = arcSlotAssignments[idx];
      const arcRec: ExplodedSignalArc = {
        bus: def.bus,
        isPrimaryTelemetryArc: def.isPrimaryTelemetryArc,
        endpointMode: def.endpointMode ?? "standard",
        motorAnchorId: def.motorAnchorId,
        motorSide: def.motorSide,
        motorFront: def.motorFront,
        hideStartNode: def.hideStartNode,
        hideEndNode: def.hideEndNode,
        endNodeScale: def.endNodeScale ?? 1.0,
        dartScale: def.dartScale ?? 1.0,
        baseOpacityScale: def.baseOpacityScale,
        revealStart: def.revealStart,
        revealEnd: def.revealEnd,
        fromId: def.fromId,
        toId: def.toId,
        fromExactAnchorId: def.fromExactAnchorId,
        toExactAnchorId: def.toExactAnchorId,
        fromOffset: new THREE.Vector3(...def.fromOffset),
        toOffset: new THREE.Vector3(...def.toOffset),
        c1Offset: new THREE.Vector3(...def.c1Offset),
        c2Offset: new THREE.Vector3(...def.c2Offset),
        speed: def.speed,
        phase: def.phase,
        group: arcGroup,
        tubeGeometry: geometry,
        totalIndices: TOTAL_ARC_INDICES,
        tubePositions: positions,
        tubeNormals: normals,
        tubePosAttr: posAttr,
        tubeNormAttr: normAttr,
        hitMesh,
        hitGeometry,
        hitPositions,
        hitPosAttr,
        waveguideMat,
        uniforms,
        dartSlotBase: slots.dartSlotBase,
        startPortSlot: slots.startPortSlot,
        endPortSlot: slots.endPortSlot,
        cachedP0: new THREE.Vector3(NaN, NaN, NaN),
        cachedP3: new THREE.Vector3(NaN, NaN, NaN),
        cachedMidpoint: new THREE.Vector3(),
        cachedArchScale: NaN,
        tubeCacheValid: false,
      };
      applyArcRevealGeometry(arcRec, computeArcReveal(arcRec, dataFlowReveal));
      return arcRec;
    });

    // =========================================================================
    // 7b. HORIZONTAL MACHINED OCTAGONAL 4-WAY PWM MOTOR DISTRIBUTION MANIFOLD
    //     Reuses instancedMetalMat & instancedOpticalMat directly (0 extra shader programs!)
    // =========================================================================
    motorManifoldGroup = new THREE.Group();
    motorManifoldGroup.name = "ExplodedMotorManifold_4WayOctagonalBlock";
    motorManifoldGroup.visible = false;

    const manifoldBodyGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.0072, 8);
    const manifoldBrassCapGeo = new THREE.CylinderGeometry(
      0.0108,
      0.012,
      0.0016,
      8,
    );
    const manifoldBrassBaseGeo = new THREE.CylinderGeometry(
      0.012,
      0.0112,
      0.0012,
      8,
    );
    const manifoldJewelGeo = new THREE.SphereGeometry(0.0054, 14, 10);
    manifoldJewelGeo.scale(1, 0.62, 1);
    const manifoldContactRingGeo = new THREE.TorusGeometry(0.0154, 0.00095, 10, 28);
    manifoldContactRingGeo.rotateX(Math.PI / 2);
    explodedOwnedGeometries.add(manifoldBodyGeo);
    explodedOwnedGeometries.add(manifoldBrassCapGeo);
    explodedOwnedGeometries.add(manifoldBrassBaseGeo);
    explodedOwnedGeometries.add(manifoldJewelGeo);
    explodedOwnedGeometries.add(manifoldContactRingGeo);

    const createManifoldInstancedPart = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      color: THREE.Color,
      transforms: readonly THREE.Matrix4[],
      defaultRimOrSheen: number,
      name: string,
      renderOrder: number,
    ): ManifoldInstancedPart => {
      const count = transforms.length;
      const colorArray = new Float32Array(count * 3);
      const stateArray = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        colorArray[i * 3] = color.r;
        colorArray[i * 3 + 1] = color.g;
        colorArray[i * 3 + 2] = color.b;
        stateArray[i * 4] = 0.96;
        stateArray[i * 4 + 1] = 1.0;
        stateArray[i * 4 + 2] = 0.0;
        stateArray[i * 4 + 3] = defaultRimOrSheen;
      }
      const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
      colorAttr.setUsage(THREE.StaticDrawUsage);
      const stateAttr = new THREE.InstancedBufferAttribute(stateArray, 4);
      stateAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("aInstanceColor", colorAttr);
      geometry.setAttribute("aInstanceState", stateAttr);

      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      mesh.userData.noShadow = true;
      for (let i = 0; i < count; i++) {
        mesh.setMatrixAt(i, transforms[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      explodedOwnedInstancedMeshes.add(mesh);
      return { mesh, stateArray, stateAttr };
    };

    const octRotMat = new THREE.Matrix4().makeRotationY(Math.PI / 8);
    const capMat = new THREE.Matrix4()
      .makeTranslation(0, 0.0044, 0)
      .multiply(octRotMat);
    const baseMat = new THREE.Matrix4()
      .makeTranslation(0, -0.0042, 0)
      .multiply(octRotMat);
    const jewelTopMat = new THREE.Matrix4().makeTranslation(0, 0.0054, 0);
    const jewelBotMat = new THREE.Matrix4()
      .makeTranslation(0, -0.0048, 0)
      .scale(new THREE.Vector3(0.82, 0.82, 0.82));
    const contactMat = new THREE.Matrix4();

    const manifoldBody = createManifoldInstancedPart(
      manifoldBodyGeo,
      instancedMetalMat,
      titaniumColor,
      [octRotMat],
      0.54,
      "ExplodedMotorManifold_OctagonalGunmetalBody",
      2,
    );
    const manifoldBrassCap = createManifoldInstancedPart(
      manifoldBrassCapGeo,
      instancedMetalMat,
      brassColor,
      [capMat],
      0.94,
      "ExplodedMotorManifold_BrassTopCap",
      2,
    );
    const manifoldBrassBase = createManifoldInstancedPart(
      manifoldBrassBaseGeo,
      instancedMetalMat,
      brassColor,
      [baseMat],
      0.94,
      "ExplodedMotorManifold_BrassBottomTrim",
      2,
    );
    const manifoldJewelCores = createManifoldInstancedPart(
      manifoldJewelGeo,
      instancedOpticalMat,
      busJewelColors.pwm,
      [jewelTopMat, jewelBotMat],
      0.0,
      "ExplodedMotorManifold_CobaltJewelCores",
      3,
    );
    const manifoldContactRing = createManifoldInstancedPart(
      manifoldContactRingGeo,
      instancedOpticalMat,
      busContactColors.pwm,
      [contactMat],
      0.22,
      "ExplodedMotorManifold_CobaltContactRing",
      3,
    );
    motorManifoldLayers = {
      body: manifoldBody,
      brassCap: manifoldBrassCap,
      brassBase: manifoldBrassBase,
      jewelCores: manifoldJewelCores,
      contactRing: manifoldContactRing,
    };

    const motorManifoldHitSphereGeo = new THREE.SphereGeometry(0.026, 10, 8);
    explodedOwnedGeometries.add(motorManifoldHitSphereGeo);
    motorManifoldHitSphere = new THREE.Mesh(
      motorManifoldHitSphereGeo,
      signalHitProxyMat,
    );
    motorManifoldHitSphere.name = "ExplodedMotorManifold_HitProxy";
    motorManifoldHitSphere.visible = false;
    motorManifoldHitSphere.castShadow = false;
    motorManifoldHitSphere.receiveShadow = false;
    motorManifoldHitSphere.frustumCulled = false;
    motorManifoldHitSphere.userData.noShadow = true;
    motorManifoldHitSphere.userData.isHitProxy = true;
    motorManifoldHitSphere.userData.signalBus = "pwm";

    motorManifoldGroup.add(
      manifoldBody.mesh,
      manifoldBrassCap.mesh,
      manifoldBrassBase.mesh,
      manifoldJewelCores.mesh,
      manifoldContactRing.mesh,
      motorManifoldHitSphere,
    );
    signalHitProxies.push(motorManifoldHitSphere);
    explodedSignalGroup.add(motorManifoldGroup);

    // =========================================================================
    // 8. INTERACTIVE WI-FI RF OPTICAL BEACON (#0284c7 on Arduino UNO Q RF Shield Can)
    //    3 crisp concentric wave-arc rings sharing 1 TorusGeometry & 1 compiled program,
    //    with 360-degree strokeDashoffset progressive reveal & ~16% wireframe dimming
    // =========================================================================
    wifiBeaconGroup = new THREE.Group();
    wifiBeaconGroup.name = "ExplodedWifiBeacon_UnoQRfCan";
    wifiBeaconGroup.visible = false;

    const wifiRingGeo = new THREE.TorusGeometry(
      WIFI_RING_BASE_RADIUS,
      0.00225,
      14,
      56,
    );
    wifiRingGeo.rotateX(Math.PI / 2);
    explodedOwnedGeometries.add(wifiRingGeo);

    wifiRings = [];
    for (let k = 0; k < 3; k++) {
      const { material: ringMat, uniforms } = createWifiRingMaterial();
      explodedOwnedMaterials.add(ringMat);

      const ringMesh = new THREE.Mesh(wifiRingGeo, ringMat);
      ringMesh.name = `ExplodedWifiBeacon_PulseRing_${k}`;
      ringMesh.castShadow = false;
      ringMesh.receiveShadow = false;
      ringMesh.frustumCulled = false;
      ringMesh.renderOrder = 2;
      ringMesh.userData.noShadow = true;
      wifiBeaconGroup.add(ringMesh);

      // Stage 3 (Local Wi-Fi): concentric wave arcs sweep open sequentially after UNO Q compute link
      const revealStart = 0.40 + k * 0.06;
      const revealEnd = 0.58 + k * 0.06;
      uniforms.uRevealProgress.value = computeRangeReveal(
        dataFlowReveal,
        revealStart,
        revealEnd,
      );

      wifiRings.push({
        mesh: ringMesh,
        mat: ringMat,
        uniforms,
        phaseOffset: k / 3,
        revealStart,
        revealEnd,
      });
    }

    // Solid tapered cylinder hit proxy covers emitter + center + expanding RF rings with zero center dead-zone
    const wifiBeaconHitCylinderGeo = new THREE.CylinderGeometry(
      0.046,
      0.022,
      0.064,
      12,
      1,
      false,
    );
    wifiBeaconHitCylinderGeo.computeBoundingBox();
    wifiBeaconHitCylinderGeo.computeBoundingSphere();
    explodedOwnedGeometries.add(wifiBeaconHitCylinderGeo);
    wifiBeaconHitProxy = new THREE.Mesh(
      wifiBeaconHitCylinderGeo,
      signalHitProxyMat,
    );
    wifiBeaconHitProxy.name = "ExplodedWifiBeacon_HitProxy";
    wifiBeaconHitProxy.visible = false;
    wifiBeaconHitProxy.castShadow = false;
    wifiBeaconHitProxy.receiveShadow = false;
    wifiBeaconHitProxy.frustumCulled = false;
    wifiBeaconHitProxy.userData.noShadow = true;
    wifiBeaconHitProxy.userData.isHitProxy = true;
    wifiBeaconHitProxy.userData.signalBus = "wifi";
    wifiBeaconGroup.add(wifiBeaconHitProxy);
    signalHitProxies.push(wifiBeaconHitProxy);

    explodedSignalGroup.add(wifiBeaconGroup);
  };

  if (options?.deferExplodedSignals === false) {
    ensureExplodedBuilt();
  }

  // Pre-allocated local-space telemetry anchor slots (zero per-frame allocations)
  const busTelemetryAnchors: Record<
    SignalBusId,
    { localPos: THREE.Vector3; valid: boolean }
  > = {
    power: { localPos: new THREE.Vector3(), valid: false },
    csi: { localPos: new THREE.Vector3(), valid: false },
    ultrasonic: { localPos: new THREE.Vector3(), valid: false },
    pwm: { localPos: new THREE.Vector3(), valid: false },
    estop: { localPos: new THREE.Vector3(), valid: false },
    wifi: { localPos: new THREE.Vector3(), valid: false },
  };
  // Convex-outward 3D local offsets keep floating telemetry chips clear of both their conduits and adjacent parts
  const BUS_TELEMETRY_ANCHOR_OFFSETS: Record<
    SignalBusId,
    readonly [number, number, number]
  > = {
    power: [0.0, 0.018, 0.018],
    csi: [-0.014, 0.022, 0.012],
    ultrasonic: [0.016, 0.020, 0.008],
    pwm: [0.010, 0.022, 0.014],
    estop: [-0.010, 0.020, -0.016],
    wifi: [0.0, 0.018, 0.0],
  };
  const resetBusTelemetryAnchors = () => {
    busTelemetryAnchors.power.valid = false;
    busTelemetryAnchors.csi.valid = false;
    busTelemetryAnchors.ultrasonic.valid = false;
    busTelemetryAnchors.pwm.valid = false;
    busTelemetryAnchors.estop.valid = false;
    busTelemetryAnchors.wifi.valid = false;
  };

  // Scratch vectors & unit axes for zero-allocation per-frame cubic Bezier & tube updates
  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  const WIFI_TILT_UP_AXIS = new THREE.Vector3(0, 0.968, 0.250).normalize();
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const WIFI_RF_CAN_OFFSET = new THREE.Vector3(-0.010, 0.006, -0.022);
  const WIFI_RF_CAN_UP_OFFSET = new THREE.Vector3(-0.010, 0.056, -0.022);
  const WIFI_EXACT_UP_OFFSET = new THREE.Vector3(0, 0.05, 0);
  const tmpP0 = new THREE.Vector3();
  const tmpC1 = new THREE.Vector3();
  const tmpC2 = new THREE.Vector3();
  const tmpP3 = new THREE.Vector3();
  const tmpMotorFL = new THREE.Vector3();
  const tmpMotorFR = new THREE.Vector3();
  const tmpMotorRL = new THREE.Vector3();
  const tmpMotorRR = new THREE.Vector3();
  const tmpMotorHub = new THREE.Vector3();
  const tmpWifiBase = new THREE.Vector3();
  const tmpWifiUpTip = new THREE.Vector3();
  const tmpWifiAxis = new THREE.Vector3();
  const tmpWifiQuat = new THREE.Quaternion();
  const tmpC = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpBinorm = new THREE.Vector3();
  const tmpRefUp = new THREE.Vector3();
  const tmpPrevNorm = new THREE.Vector3();
  const tmpBeadPos = new THREE.Vector3();
  const tmpBeadTan = new THREE.Vector3();
  const tmpEndTan = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpRingQuat = new THREE.Quaternion();
  const tmpMat4 = new THREE.Matrix4();
  const tmpContactMat4 = new THREE.Matrix4();
  const tmpScaleVec = new THREE.Vector3();

  // Pre-allocated smooth bus isolation state in [-1, +1], tactile focus confirmation wave,
  // and monotonic phase-accumulated clocks per bus + Wi-Fi RF beacon (zero phase-jump & zero per-frame allocations)
  const busSmoothHighlight: Record<SignalBusId, number> = {
    power: 0,
    csi: 0,
    ultrasonic: 0,
    pwm: 0,
    estop: 0,
    wifi: 0,
  };
  const busFocusFlash: Record<SignalBusId, number> = {
    power: 0,
    csi: 0,
    ultrasonic: 0,
    pwm: 0,
    estop: 0,
    wifi: 0,
  };
  const busPhaseClock: Record<SignalBusId, number> = {
    power: 0,
    csi: 0,
    ultrasonic: 0,
    pwm: 0,
    estop: 0,
    wifi: 0,
  };
  let wifiRingPhase = 0;
  let wifiEmitterPhase = 0;
  let prevSelectedMask = 0;
  let lastExplodedElapsed = Number.NaN;

  const setLayerState = (
    layer: ConsolidatedInstancedLayer,
    slot: number,
    alpha: number,
    boost: number,
    highlight: number,
    rimOrSheen: number,
  ): void => {
    if (slot < 0) return;
    const base = slot * 4;
    layer.stateArray[base] = alpha;
    layer.stateArray[base + 1] = boost;
    layer.stateArray[base + 2] = highlight;
    layer.stateArray[base + 3] = rimOrSheen;
  };

  const setPortInstanceMatrix = (
    layers: ConsolidatedSignalLayers,
    slot: number,
    mat: THREE.Matrix4,
    contactMat: THREE.Matrix4 = mat,
  ): void => {
    if (slot < 0) return;
    layers.portFerrules.mesh.setMatrixAt(slot, mat);
    layers.portBrass.mesh.setMatrixAt(slot, mat);
    layers.portContactRings.mesh.setMatrixAt(slot, contactMat);
    layers.portLeds.mesh.setMatrixAt(slot, mat);
  };

  const setDartInstanceMatrix = (
    layers: ConsolidatedSignalLayers,
    slot: number,
    mat: THREE.Matrix4,
  ): void => {
    if (slot < 0) return;
    layers.dartCores.mesh.setMatrixAt(slot, mat);
    layers.dartTips.mesh.setMatrixAt(slot, mat);
    layers.dartWakes.mesh.setMatrixAt(slot, mat);
  };

  const setPortInstanceState = (
    layers: ConsolidatedSignalLayers,
    slot: number,
    ferruleAlpha: number,
    ferruleBoost: number,
    brassBoost: number,
    ledAlpha: number,
    ledBoost: number,
    contactAlpha: number,
    contactBoost: number,
    highlight: number,
  ): void => {
    if (slot < 0) return;
    setLayerState(layers.portFerrules, slot, ferruleAlpha, ferruleBoost, highlight, 0.54);
    setLayerState(layers.portBrass, slot, ferruleAlpha, brassBoost, highlight, 0.94);
    setLayerState(layers.portContactRings, slot, contactAlpha, contactBoost, highlight, 0.22);
    setLayerState(layers.portLeds, slot, ledAlpha, ledBoost, highlight, 0.0);
  };

  const setDartInstanceState = (
    layers: ConsolidatedSignalLayers,
    slot: number,
    coreAlpha: number,
    coreBoost: number,
    tipAlpha: number,
    tipBoost: number,
    wakeAlpha: number,
    highlight: number,
  ): void => {
    if (slot < 0) return;
    setLayerState(layers.dartCores, slot, coreAlpha, coreBoost, highlight, 0.0);
    setLayerState(layers.dartTips, slot, tipAlpha, tipBoost, highlight, 0.5);
    setLayerState(layers.dartWakes, slot, wakeAlpha, coreBoost * 0.7, highlight, 1.0);
  };

  // Pre-allocated scratch cadence sample (zero per-frame allocations)
  const tmpCadence: BusCadenceSample = {
    u0: 0.34,
    u1: 0.72,
    g0: 1.0,
    g1: 1.0,
    v0: 1.0,
    v1: 1.0,
    headSharpness: 20.0,
    tailDecay: 12.0,
    striationFreq: 16.0,
    striationSpeed: 2.5,
  };

  const evalCubicBezier = (
    p0: THREE.Vector3,
    c1: THREE.Vector3,
    c2: THREE.Vector3,
    p3: THREE.Vector3,
    t: number,
    out: THREE.Vector3,
  ) => {
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    const w0 = mt2 * mt;
    const w1 = 3 * mt2 * t;
    const w2 = 3 * mt * t2;
    const w3 = t2 * t;
    out.set(
      w0 * p0.x + w1 * c1.x + w2 * c2.x + w3 * p3.x,
      w0 * p0.y + w1 * c1.y + w2 * c2.y + w3 * p3.y,
      w0 * p0.z + w1 * c1.z + w2 * c2.z + w3 * p3.z,
    );
  };

  const evalCubicBezierTangent = (
    p0: THREE.Vector3,
    c1: THREE.Vector3,
    c2: THREE.Vector3,
    p3: THREE.Vector3,
    t: number,
    out: THREE.Vector3,
  ) => {
    const mt = 1 - t;
    const w0 = 3 * mt * mt;
    const w1 = 6 * mt * t;
    const w2 = 3 * t * t;
    out.set(
      w0 * (c1.x - p0.x) + w1 * (c2.x - c1.x) + w2 * (p3.x - c2.x),
      w0 * (c1.y - p0.y) + w1 * (c2.y - c1.y) + w2 * (p3.y - c2.y),
      w0 * (c1.z - p0.z) + w1 * (c2.z - c1.z) + w2 * (p3.z - c2.z),
    );
    if (out.lengthSq() < 1e-10) {
      out.set(0, 1, 0);
    } else {
      out.normalize();
    }
  };

  let explodedVisualsCleared = true;

  const clearInstancedLayerVisuals = (
    layer: ConsolidatedInstancedLayer,
    zeroScaleMatrix: THREE.Matrix4,
  ): void => {
    for (let i = 0; i < layer.count; i++) {
      layer.mesh.setMatrixAt(i, zeroScaleMatrix);
    }
    layer.stateArray.fill(0);
    layer.mesh.instanceMatrix.needsUpdate = true;
    layer.stateAttr.needsUpdate = true;
  };

  const clearManifoldVisuals = (): void => {
    if (motorManifoldGroup) {
      motorManifoldGroup.visible = false;
      motorManifoldGroup.scale.setScalar(0);
    }
    if (motorManifoldHitSphere) {
      motorManifoldHitSphere.visible = false;
    }
    if (motorManifoldLayers) {
      motorManifoldLayers.body.stateArray.fill(0);
      motorManifoldLayers.body.stateAttr.needsUpdate = true;
      motorManifoldLayers.brassCap.stateArray.fill(0);
      motorManifoldLayers.brassCap.stateAttr.needsUpdate = true;
      motorManifoldLayers.brassBase.stateArray.fill(0);
      motorManifoldLayers.brassBase.stateAttr.needsUpdate = true;
      motorManifoldLayers.jewelCores.stateArray.fill(0);
      motorManifoldLayers.jewelCores.stateAttr.needsUpdate = true;
      motorManifoldLayers.contactRing.stateArray.fill(0);
      motorManifoldLayers.contactRing.stateAttr.needsUpdate = true;
    }
  };

  const clearExplodedVisuals = (): void => {
    explodedSignalGroup.visible = false;
    for (let i = 0; i < signalHitProxies.length; i++) {
      signalHitProxies[i].visible = false;
    }
    if (!explodedBuilt || explodedVisualsCleared) {
      return;
    }
    for (let i = 0; i < explodedArcs.length; i++) {
      const arc = explodedArcs[i];
      arc.group.visible = false;
      arc.hitMesh.visible = false;
      arc.uniforms.uOpacity.value = 0;
      arc.uniforms.uRadiusExpand.value = 0;
      applyArcRevealGeometry(arc, 0);
      arc.tubeCacheValid = false;
    }
    clearManifoldVisuals();
    if (wifiBeaconGroup) {
      wifiBeaconGroup.visible = false;
    }
    if (wifiBeaconHitProxy) {
      wifiBeaconHitProxy.visible = false;
    }
    for (let k = 0; k < wifiRings.length; k++) {
      const ring = wifiRings[k];
      ring.mesh.visible = false;
      ring.uniforms.uOpacity.value = 0;
      ring.uniforms.uRevealProgress.value = 0;
      ring.uniforms.uRadiusExpand.value = 0;
    }
    if (consolidatedLayers) {
      const zeroScaleMatrix = getZeroScaleMatrix();
      clearInstancedLayerVisuals(consolidatedLayers.portFerrules, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.portBrass, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.portContactRings, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.portLeds, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.dartCores, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.dartTips, zeroScaleMatrix);
      clearInstancedLayerVisuals(consolidatedLayers.dartWakes, zeroScaleMatrix);
    }
    explodedVisualsCleared = true;
  };

  const setDataFlowReveal = (progress: number): void => {
    const clamped = Number.isFinite(progress)
      ? THREE.MathUtils.clamp(progress, 0, 1)
      : 1;
    dataFlowReveal = clamped;
    if (!explodedBuilt || disposed) {
      return;
    }
    if (dataFlowReveal <= 0.002) {
      clearExplodedVisuals();
      return;
    }
    for (let i = 0; i < explodedArcs.length; i++) {
      const arc = explodedArcs[i];
      const arcReveal = computeArcReveal(arc, dataFlowReveal);
      applyArcRevealGeometry(arc, arcReveal);
    }
    for (let k = 0; k < wifiRings.length; k++) {
      const ring = wifiRings[k];
      ring.uniforms.uRevealProgress.value = computeRangeReveal(
        dataFlowReveal,
        ring.revealStart,
        ring.revealEnd,
      );
    }
  };

  const getDataFlowReveal = (): number => dataFlowReveal;

  const setReducedMotion = (reduced: boolean): void => {
    reducedMotionOverride = Boolean(reduced);
    reducedMotion = reducedMotionOverride;
  };

  const isReducedMotion = (): boolean => reducedMotion;

  const updateExplodedSignalFlow = (
    elapsed: number,
    enabled: boolean,
    explodeProgress: number,
    getAnchorPos: ComponentAnchorGetter,
    highlightedBus?: SignalBusHighlight,
    wifiActive?: boolean,
    drawProgress?: number,
    drawProgressOverride?: number,
  ) => {
    if (disposed) {
      explodedSignalGroup.visible = false;
      resetBusTelemetryAnchors();
      lastExplodedElapsed = Number.NaN;
      return;
    }
    const hasPrimaryDraw =
      typeof drawProgress === "number" && Number.isFinite(drawProgress);
    const hasOverrideDraw =
      typeof drawProgressOverride === "number" &&
      Number.isFinite(drawProgressOverride);
    if (hasPrimaryDraw && hasOverrideDraw) {
      dataFlowReveal = Math.min(
        THREE.MathUtils.clamp(drawProgress, 0, 1),
        THREE.MathUtils.clamp(drawProgressOverride, 0, 1),
      );
    } else if (hasPrimaryDraw) {
      dataFlowReveal = THREE.MathUtils.clamp(drawProgress, 0, 1);
    } else if (hasOverrideDraw) {
      dataFlowReveal = THREE.MathUtils.clamp(drawProgressOverride, 0, 1);
    }
    const active = enabled && explodeProgress > 0.14 && dataFlowReveal > 0.002;
    resetBusTelemetryAnchors();
    if (!active) {
      lastExplodedElapsed = Number.NaN;
      prevSelectedMask = 0;
      for (let i = 0; i < ALL_SIGNAL_BUSES.length; i++) {
        const bus = ALL_SIGNAL_BUSES[i];
        busSmoothHighlight[bus] = 0;
        busFocusFlash[bus] = 0;
      }
      clearExplodedVisuals();
      return;
    }

    if (!explodedBuilt) {
      ensureExplodedBuilt();
    }
    const layers = consolidatedLayers;
    if (!layers) return;
    explodedSignalGroup.visible = true;
    explodedVisualsCleared = false;

    const arcTrig = getArcTrigTables();
    const hitTrig = getHitTrigTables();
    const zeroScaleMatrix = getZeroScaleMatrix();
    const ringVerts = arcTrig.ringVerts;
    const cosTable = arcTrig.cos;
    const sinTable = arcTrig.sin;
    const hitRingVerts = hitTrig.ringVerts;
    const hitCosTable = hitTrig.cos;
    const hitSinTable = hitTrig.sin;

    const isReduced =
      reducedMotionOverride !== null
        ? reducedMotionOverride
        : motionQuery
          ? motionQuery.matches
          : reducedMotion;
    reducedMotion = isReduced;

    const fade = THREE.MathUtils.smoothstep(explodeProgress, 0.14, 0.36);
    const haloFade = fade * (0.35 + 0.65 * fade);
    const sweepRamp = THREE.MathUtils.smoothstep(explodeProgress, 0.14, 0.65);
    // Pull arched optical waveguides tightly back into assembled harness routing during Reassemble
    const settleTighten = THREE.MathUtils.smoothstep(explodeProgress, 0.14, 0.54);
    // Extinguish floating glow darts, wakes, contact halos & Wi-Fi rings ahead of final chassis closure
    const particleFade = THREE.MathUtils.smoothstep(explodeProgress, 0.22, 0.44);

    // Zero-allocation multi-bus bitmask parser supporting single bus or multi-bus step arrays
    // (e.g., Step 1 ['csi', 'ultrasonic'], Step 2 ['wifi'], Step 3 ['pwm'], Step 4 ['power', 'estop'])
    let highlightMask = 0;
    let hasHighlight = false;
    if (Array.isArray(highlightedBus)) {
      const list = highlightedBus as readonly SignalBusId[];
      for (let i = 0; i < list.length; i++) {
        const busIdx = SIGNAL_BUS_INDEX[list[i]];
        if (busIdx !== undefined) {
          highlightMask |= 1 << busIdx;
          hasHighlight = true;
        }
      }
    } else if (typeof highlightedBus === "string") {
      const busIdx = SIGNAL_BUS_INDEX[highlightedBus];
      if (busIdx !== undefined) {
        highlightMask = 1 << busIdx;
        hasHighlight = true;
      }
    }

    // Frame-rate-independent smooth exponential bus isolation damping in [-1, +1]
    // plus monotonic per-bus phase integration so tempo shifts on focus/dim NEVER cause phase jumps.
    const isInitialFrame = !Number.isFinite(lastExplodedElapsed);
    const rawDt = isInitialFrame ? 0 : elapsed - lastExplodedElapsed;
    const isBackwardSeek = !isInitialFrame && rawDt < -1e-4;
    const dt =
      isInitialFrame || isBackwardSeek || rawDt <= 0
        ? 0
        : rawDt > 0.6
          ? 0.016
          : Math.min(rawDt, 0.05);
    lastExplodedElapsed = elapsed;

    const highlightHasWifi = (highlightMask & (1 << 5)) !== 0;
    const isWifiTargetHighlighted = Boolean(wifiActive) || highlightHasWifi;
    const anySpotlight = hasHighlight || isWifiTargetHighlighted;
    const currentSelectedMask =
      highlightMask | (isWifiTargetHighlighted ? 1 << 5 : 0);

    for (let i = 0; i < ALL_SIGNAL_BUSES.length; i++) {
      const bus = ALL_SIGNAL_BUSES[i];
      const bit = 1 << i;
      const isBusSelected = (currentSelectedMask & bit) !== 0;
      const wasBusSelected = (prevSelectedMask & bit) !== 0;
      const target = !anySpotlight ? 0 : isBusSelected ? 1 : -1;

      if (isInitialFrame) {
        busSmoothHighlight[bus] = target;
        busFocusFlash[bus] = 0;
        busPhaseClock[bus] = Math.max(0, elapsed);
      } else {
        if (isBusSelected && !wasBusSelected && !reducedMotion) {
          busFocusFlash[bus] = 1.0;
        } else if (reducedMotion) {
          busFocusFlash[bus] = 0;
        } else if (dt > 0 && busFocusFlash[bus] > 0) {
          const decayed = busFocusFlash[bus] * Math.exp(-5.8 * dt);
          busFocusFlash[bus] = decayed < 0.002 ? 0 : decayed;
        }

        if (dt > 0) {
          const curr = busSmoothHighlight[bus];
          const rate = reducedMotion ? 24.0 : target > curr ? 12.5 : 9.2;
          const next = curr + (target - curr) * (1 - Math.exp(-rate * dt));
          busSmoothHighlight[bus] =
            Math.abs(target - next) < 0.002 ? target : next;
        } else if (reducedMotion) {
          // Under prefers-reduced-motion, keep interactive pill/step selection immediately responsive even at constant elapsed
          busSmoothHighlight[bus] = target;
        }

        if (isBackwardSeek) {
          busPhaseClock[bus] = Math.max(0, elapsed);
        } else if (dt > 0 && !reducedMotion) {
          const hBus = busSmoothHighlight[bus];
          const spotBus = easeIsolationWeight(hBus > 0 ? hBus : 0);
          const dimBus = easeIsolationWeight(hBus < 0 ? -hBus : 0);
          const tempoScale = 1.0 + 0.16 * spotBus - 0.18 * dimBus;
          busPhaseClock[bus] += dt * tempoScale;
        }
      }
    }
    prevSelectedMask = currentSelectedMask;

    // Monotonic phase integration for Local Wi-Fi (#0284c7) concentric RF wave arcs & emitter oscillator
    const wifiHPre = busSmoothHighlight.wifi;
    const wifiSpotPre = easeIsolationWeight(wifiHPre > 0 ? wifiHPre : 0);
    const wifiDimPre = easeIsolationWeight(wifiHPre < 0 ? -wifiHPre : 0);
    const wifiPulseRate = 0.56 + 0.20 * wifiSpotPre - 0.10 * wifiDimPre;
    if (isInitialFrame || isBackwardSeek) {
      const safeElapsed = Math.max(0, elapsed);
      wifiRingPhase = safeElapsed * 0.56;
      wifiEmitterPhase = safeElapsed * 3.6;
    } else if (dt > 0 && !reducedMotion) {
      wifiRingPhase += dt * wifiPulseRate;
      wifiEmitterPhase += dt * (3.6 + 1.2 * wifiSpotPre);
    }

    // Resolve exact registered 4-motor anchors (tt-motor-fl/fr/rl/rr) with graceful fallback to legacy tt-motors
    const hasExactFL = getAnchorPos("tt-motor-fl", tmpMotorFL);
    const hasExactFR = getAnchorPos("tt-motor-fr", tmpMotorFR);
    const hasExactRL = getAnchorPos("tt-motor-rl", tmpMotorRL);
    const hasExactRR = getAnchorPos("tt-motor-rr", tmpMotorRR);
    const hasExactMotors = hasExactFL && hasExactFR && hasExactRL && hasExactRR;

    const hasLegacyMotorAnchor =
      !hasExactMotors && getAnchorPos("tt-motors", tmpMotorFL);
    const hasMotorAnchor = hasExactMotors || hasLegacyMotorAnchor;

    const motorHubDrop = 0.010 + 0.032 * settleTighten;
    if (hasExactMotors) {
      const hubX =
        0.25 * (tmpMotorFL.x + tmpMotorFR.x + tmpMotorRL.x + tmpMotorRR.x);
      const hubZ =
        0.25 * (tmpMotorFL.z + tmpMotorFR.z + tmpMotorRL.z + tmpMotorRR.z);
      const hubY =
        0.25 * (tmpMotorFL.y + tmpMotorFR.y + tmpMotorRL.y + tmpMotorRR.y) -
        motorHubDrop;
      tmpMotorHub.set(hubX, hubY, hubZ);
    } else if (hasLegacyMotorAnchor) {
      const motorLocalT = THREE.MathUtils.clamp(
        (explodeProgress - 0.72) / 0.24,
        0,
        1,
      );
      const motorEased =
        motorLocalT < 0.5
          ? 4 * motorLocalT * motorLocalT * motorLocalT
          : 1 - Math.pow(-2 * motorLocalT + 2, 3) / 2;
      const motorSpanX = 0.132 + 0.056 * motorEased;
      const motorSpanZ = 0.146 + 0.028 * motorEased;

      const baseX = tmpMotorFL.x;
      const baseY = tmpMotorFL.y;
      const baseZ = tmpMotorFL.z;

      tmpMotorFL.set(baseX + 0.0032, baseY + 0.0025, baseZ - 0.063);
      tmpMotorFR.set(
        baseX + motorSpanX - 0.0032,
        baseY + 0.0025,
        baseZ - 0.063,
      );
      tmpMotorRL.set(
        baseX + 0.0032,
        baseY + 0.0025,
        baseZ - motorSpanZ + 0.063,
      );
      tmpMotorRR.set(
        baseX + motorSpanX - 0.0032,
        baseY + 0.0025,
        baseZ - motorSpanZ + 0.063,
      );

      const hubX = baseX + motorSpanX * 0.5;
      const hubZ = baseZ - motorSpanZ * 0.5;
      const hubY =
        0.25 * (tmpMotorFL.y + tmpMotorFR.y + tmpMotorRL.y + tmpMotorRR.y) -
        motorHubDrop;
      tmpMotorHub.set(hubX, hubY, hubZ);
    }

    let motorTrunkEndCouple = 0;

    for (let arcIdx = 0; arcIdx < explodedArcs.length; arcIdx++) {
      const arc = explodedArcs[arcIdx];
      let hasStart = false;
      let hasEnd = false;

      if (arc.endpointMode === "standard") {
        hasStart = arc.fromExactAnchorId
          ? getAnchorPos(arc.fromExactAnchorId, tmpP0) ||
            getAnchorPos(arc.fromId, tmpP0, arc.fromOffset)
          : getAnchorPos(arc.fromId, tmpP0, arc.fromOffset);
        hasEnd = arc.toExactAnchorId
          ? getAnchorPos(arc.toExactAnchorId, tmpP3) ||
            getAnchorPos(arc.toId, tmpP3, arc.toOffset)
          : getAnchorPos(arc.toId, tmpP3, arc.toOffset);
      } else if (arc.endpointMode === "motor-trunk") {
        hasStart = getAnchorPos(arc.fromId, tmpP0, arc.fromOffset);
        hasEnd = hasMotorAnchor;
        if (hasEnd) {
          tmpP3.set(
            tmpMotorHub.x + 0.012,
            tmpMotorHub.y + 0.001,
            tmpMotorHub.z,
          );
        }
      } else {
        // Symmetric 4-branch under-deck motor manifold feeder fanned radially outward
        hasStart = hasMotorAnchor;
        hasEnd = hasMotorAnchor;
        if (hasMotorAnchor) {
          tmpP0.set(
            tmpMotorHub.x + (arc.motorSide ?? 0) * 0.0098,
            tmpMotorHub.y,
            tmpMotorHub.z + (arc.motorFront ?? 0) * 0.0098,
          );
          if (arc.motorAnchorId === "tt-motor-fr") {
            tmpP3.copy(tmpMotorFR);
          } else if (arc.motorAnchorId === "tt-motor-rl") {
            tmpP3.copy(tmpMotorRL);
          } else if (arc.motorAnchorId === "tt-motor-rr") {
            tmpP3.copy(tmpMotorRR);
          } else {
            tmpP3.copy(tmpMotorFL);
          }
        }
      }

      if (!hasStart || !hasEnd) {
        arc.group.visible = false;
        arc.hitMesh.visible = false;
        setPortInstanceMatrix(layers, arc.startPortSlot, zeroScaleMatrix);
        setPortInstanceMatrix(layers, arc.endPortSlot, zeroScaleMatrix);
        setPortInstanceState(layers, arc.startPortSlot, 0, 0, 0, 0, 0, 0, 0, 0);
        setPortInstanceState(layers, arc.endPortSlot, 0, 0, 0, 0, 0, 0, 0, 0);
        setDartInstanceMatrix(layers, arc.dartSlotBase, zeroScaleMatrix);
        setDartInstanceMatrix(layers, arc.dartSlotBase + 1, zeroScaleMatrix);
        setDartInstanceState(layers, arc.dartSlotBase, 0, 0, 0, 0, 0, 0);
        setDartInstanceState(layers, arc.dartSlotBase + 1, 0, 0, 0, 0, 0, 0);
        continue;
      }

      const arcReveal = computeArcReveal(arc, dataFlowReveal);
      applyArcRevealGeometry(arc, arcReveal);

      const dist = tmpP0.distanceTo(tmpP3);
      if (dist < 1e-4 || arcReveal <= 0.002) {
        arc.group.visible = false;
        arc.hitMesh.visible = false;
        setPortInstanceMatrix(layers, arc.startPortSlot, zeroScaleMatrix);
        setPortInstanceMatrix(layers, arc.endPortSlot, zeroScaleMatrix);
        setPortInstanceState(layers, arc.startPortSlot, 0, 0, 0, 0, 0, 0, 0, 0);
        setPortInstanceState(layers, arc.endPortSlot, 0, 0, 0, 0, 0, 0, 0, 0);
        setDartInstanceMatrix(layers, arc.dartSlotBase, zeroScaleMatrix);
        setDartInstanceMatrix(layers, arc.dartSlotBase + 1, zeroScaleMatrix);
        setDartInstanceState(layers, arc.dartSlotBase, 0, 0, 0, 0, 0, 0);
        setDartInstanceState(layers, arc.dartSlotBase + 1, 0, 0, 0, 0, 0, 0);
        continue;
      }
      arc.group.visible = true;
      arc.hitMesh.visible = arcReveal > 0.15;

      const h = busSmoothHighlight[arc.bus];
      const rawFlash = busFocusFlash[arc.bus];
      const spotlight = easeIsolationWeight(h > 0 ? h : 0);
      const dimAmount = easeIsolationWeight(h < 0 ? -h : 0);
      // Smooth zero-pop attack-decay confirmation swell: starts at 0 on frame 0, peaks cleanly ~120ms in, fades to 0
      const focusFlash = 4.0 * rawFlash * (1.0 - rawFlash) * spotlight;
      // Active buses surge crisply with a calm selection confirmation swell; non-selected buses recede smoothly to ~15% wireframe
      const busOpacityFactor = 1.0 + 0.22 * spotlight - 0.74 * dimAmount;
      const busBoost =
        1.0 + 0.44 * spotlight + 0.18 * focusFlash - 0.80 * dimAmount;
      const effectiveOpacity = Math.min(
        1.0,
        haloFade * arc.baseOpacityScale * busOpacityFactor,
      );

      if (effectiveOpacity <= 0.003) {
        arc.group.visible = false;
        arc.hitMesh.visible = false;
        arc.uniforms.uOpacity.value = 0;
        arc.uniforms.uRadiusExpand.value = 0;
        setPortInstanceMatrix(layers, arc.startPortSlot, zeroScaleMatrix);
        setPortInstanceMatrix(layers, arc.endPortSlot, zeroScaleMatrix);
        setPortInstanceState(layers, arc.startPortSlot, 0, 0, 0, 0, 0, 0, 0, h);
        setPortInstanceState(layers, arc.endPortSlot, 0, 0, 0, 0, 0, 0, 0, h);
        setDartInstanceMatrix(layers, arc.dartSlotBase, zeroScaleMatrix);
        setDartInstanceMatrix(layers, arc.dartSlotBase + 1, zeroScaleMatrix);
        setDartInstanceState(layers, arc.dartSlotBase, 0, 0, 0, 0, 0, h);
        setDartInstanceState(layers, arc.dartSlotBase + 1, 0, 0, 0, 0, 0, h);
        continue;
      }

      // Elevated/outward cubic Bezier control points scaled smoothly with separation & drawn taut during Reassemble
      const archScale =
        arc.endpointMode === "motor-branch"
          ? settleTighten * (0.45 + 0.55 * sweepRamp)
          : Math.min(1.0, dist / 0.32) * settleTighten * (0.28 + 0.72 * sweepRamp);
      tmpC1
        .copy(tmpP0)
        .lerp(tmpP3, 1 / 3)
        .addScaledVector(arc.c1Offset, archScale);
      tmpC2
        .copy(tmpP0)
        .lerp(tmpP3, 2 / 3)
        .addScaledVector(arc.c2Offset, archScale);

      // CPU cache: skip tube vertex/normal rebuild when (p0, p3, archScale) delta < 1e-5.
      // Single-pass visual + hit-proxy tube generation with in-place AABB/sphere bounds (zero redundant Bezier/bounds passes!).
      // Isolation radial swell runs on GPU via uRadiusExpand -> zero CPU rebuilds on hover/click!
      const needsTubeRebuild =
        !arc.tubeCacheValid ||
        Math.abs(tmpP0.x - arc.cachedP0.x) >= 1e-5 ||
        Math.abs(tmpP0.y - arc.cachedP0.y) >= 1e-5 ||
        Math.abs(tmpP0.z - arc.cachedP0.z) >= 1e-5 ||
        Math.abs(tmpP3.x - arc.cachedP3.x) >= 1e-5 ||
        Math.abs(tmpP3.y - arc.cachedP3.y) >= 1e-5 ||
        Math.abs(tmpP3.z - arc.cachedP3.z) >= 1e-5 ||
        Math.abs(archScale - arc.cachedArchScale) >= 1e-5;

      if (needsTubeRebuild) {
        const verts = arc.tubePositions;
        const norms = arc.tubeNormals;
        const hitVerts = arc.hitPositions;
        let vIdx = 0;
        let nIdx = 0;
        let hvIdx = 0;
        let hitMinX = Infinity;
        let hitMinY = Infinity;
        let hitMinZ = Infinity;
        let hitMaxX = -Infinity;
        let hitMaxY = -Infinity;
        let hitMaxZ = -Infinity;

        for (let i = 0; i <= EXPLODED_ARC_SEGMENTS; i++) {
          const t = i / EXPLODED_ARC_SEGMENTS;
          evalCubicBezier(tmpP0, tmpC1, tmpC2, tmpP3, t, tmpC);
          evalCubicBezierTangent(tmpP0, tmpC1, tmpC2, tmpP3, t, tmpTan);

          if (i === 0) {
            if (Math.abs(tmpTan.y) < 0.9) {
              tmpRefUp.set(0, 1, 0);
            } else {
              tmpRefUp.set(1, 0, 0);
            }
            tmpNorm.crossVectors(tmpTan, tmpRefUp).normalize();
          } else {
            const dot = tmpPrevNorm.dot(tmpTan);
            tmpNorm.copy(tmpPrevNorm).addScaledVector(tmpTan, -dot);
            if (tmpNorm.lengthSq() < 1e-8) {
              if (Math.abs(tmpTan.y) < 0.9) {
                tmpRefUp.set(0, 1, 0);
              } else {
                tmpRefUp.set(1, 0, 0);
              }
              tmpNorm.crossVectors(tmpTan, tmpRefUp).normalize();
            } else {
              tmpNorm.normalize();
            }
          }
          tmpPrevNorm.copy(tmpNorm);
          tmpBinorm.crossVectors(tmpTan, tmpNorm);

          const r =
            EXPLODED_ARC_RADIUS * (0.86 + 0.14 * Math.sin(t * Math.PI));
          for (let j = 0; j < ringVerts; j++) {
            const ca = cosTable[j];
            const sa = sinTable[j];
            const nx = tmpNorm.x * ca + tmpBinorm.x * sa;
            const ny = tmpNorm.y * ca + tmpBinorm.y * sa;
            const nz = tmpNorm.z * ca + tmpBinorm.z * sa;

            verts[vIdx++] = tmpC.x + nx * r;
            verts[vIdx++] = tmpC.y + ny * r;
            verts[vIdx++] = tmpC.z + nz * r;

            norms[nIdx++] = nx;
            norms[nIdx++] = ny;
            norms[nIdx++] = nz;
          }

          // EXPLODED_HIT_SEGMENTS (16) = every even ring of EXPLODED_ARC_SEGMENTS (32) -> reuse tmpC/tmpNorm/tmpBinorm
          if ((i & 1) === 0) {
            for (let j = 0; j < hitRingVerts; j++) {
              const ca = hitCosTable[j];
              const sa = hitSinTable[j];
              const hx = tmpC.x + (tmpNorm.x * ca + tmpBinorm.x * sa) * EXPLODED_HIT_RADIUS;
              const hy = tmpC.y + (tmpNorm.y * ca + tmpBinorm.y * sa) * EXPLODED_HIT_RADIUS;
              const hz = tmpC.z + (tmpNorm.z * ca + tmpBinorm.z * sa) * EXPLODED_HIT_RADIUS;

              hitVerts[hvIdx++] = hx;
              hitVerts[hvIdx++] = hy;
              hitVerts[hvIdx++] = hz;

              if (hx < hitMinX) hitMinX = hx;
              if (hy < hitMinY) hitMinY = hy;
              if (hz < hitMinZ) hitMinZ = hz;
              if (hx > hitMaxX) hitMaxX = hx;
              if (hy > hitMaxY) hitMaxY = hy;
              if (hz > hitMaxZ) hitMaxZ = hz;
            }
          }

          if (i === EXPLODED_ARC_SEGMENTS >> 1) {
            arc.cachedMidpoint.copy(tmpC);
          }
        }
        arc.tubePosAttr.needsUpdate = true;
        arc.tubeNormAttr.needsUpdate = true;
        arc.hitPosAttr.needsUpdate = true;

        if (arc.hitGeometry.boundingBox && arc.hitGeometry.boundingSphere) {
          // Pad by 1e-5 m to cover Float64 -> Float32 vertex quantization cleanly
          const padMinX = hitMinX - 1e-5;
          const padMinY = hitMinY - 1e-5;
          const padMinZ = hitMinZ - 1e-5;
          const padMaxX = hitMaxX + 1e-5;
          const padMaxY = hitMaxY + 1e-5;
          const padMaxZ = hitMaxZ + 1e-5;
          arc.hitGeometry.boundingBox.min.set(padMinX, padMinY, padMinZ);
          arc.hitGeometry.boundingBox.max.set(padMaxX, padMaxY, padMaxZ);
          const cx = 0.5 * (padMinX + padMaxX);
          const cy = 0.5 * (padMinY + padMaxY);
          const cz = 0.5 * (padMinZ + padMaxZ);
          const dx = padMaxX - cx;
          const dy = padMaxY - cy;
          const dz = padMaxZ - cz;
          arc.hitGeometry.boundingSphere.center.set(cx, cy, cz);
          arc.hitGeometry.boundingSphere.radius = Math.sqrt(
            dx * dx + dy * dy + dz * dz,
          );
        }

        arc.cachedP0.copy(tmpP0);
        arc.cachedP3.copy(tmpP3);
        arc.cachedArchScale = archScale;
        arc.tubeCacheValid = true;
      }

      if (arc.isPrimaryTelemetryArc && arcReveal > 0.45) {
        const slot = busTelemetryAnchors[arc.bus];
        slot.localPos.copy(arc.cachedMidpoint);
        slot.valid = true;
      }

      // Evaluate physically distinct per-bus packet cadence once using monotonic phase clock (zero phase jump on focus/dim)
      const busTime = busPhaseClock[arc.bus];
      evalBusPacketCadence(
        arc.bus,
        busTime,
        arc.speed,
        arc.phase,
        reducedMotion,
        tmpCadence,
      );

      // Drive translucent glass sheath optical waveguide shader uniforms & smooth C1 isolation
      arc.uniforms.uTime.value = reducedMotion ? 0 : busTime;
      arc.uniforms.uOpacity.value = effectiveOpacity;
      arc.uniforms.uBoost.value = busBoost;
      arc.uniforms.uHighlight.value = h;
      arc.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
      arc.uniforms.uRadiusExpand.value =
        (0.00086 * spotlight + 0.00026 * focusFlash - 0.00040 * dimAmount) * fade;
      arc.uniforms.uPulseA.value.set(
        tmpCadence.u0,
        tmpCadence.g0 * particleFade,
        tmpCadence.headSharpness,
        tmpCadence.tailDecay,
      );
      arc.uniforms.uPulseB.value.set(
        tmpCadence.u1,
        tmpCadence.g1 * particleFade,
        tmpCadence.striationFreq,
        tmpCadence.striationSpeed,
      );

      // Per-bus ferrule, micro-ferrule contact ring & jewel LED optical state with packet launch/landing coupling
      const packetRevealGate =
        THREE.MathUtils.smoothstep(arcReveal, 0.58, 0.96) * particleFade;
      const startCouple = reducedMotion
        ? 0
        : Math.min(
            1,
            (tmpCadence.u0 < 0.14 ? (1 - tmpCadence.u0 / 0.14) * tmpCadence.g0 : 0) +
              (tmpCadence.u1 < 0.14 ? (1 - tmpCadence.u1 / 0.14) * tmpCadence.g1 : 0),
          ) *
          packetRevealGate *
          (1 - 0.82 * dimAmount);
      const endCouple = reducedMotion
        ? 0
        : Math.min(
            1,
            (tmpCadence.u0 > 0.86 ? ((tmpCadence.u0 - 0.86) / 0.14) * tmpCadence.g0 : 0) +
              (tmpCadence.u1 > 0.86 ? ((tmpCadence.u1 - 0.86) / 0.14) * tmpCadence.g1 : 0),
          ) *
          packetRevealGate *
          (1 - 0.82 * dimAmount);

      if (arc.endpointMode === "motor-trunk") {
        motorTrunkEndCouple = endCouple;
      }

      const ferruleAlpha = Math.min(0.98, haloFade * (0.96 - 0.78 * dimAmount));
      const ferruleBoost =
        0.26 + 0.28 * spotlight + 0.12 * focusFlash - 0.20 * dimAmount;
      const brassBoost =
        0.32 + 0.30 * spotlight + 0.12 * focusFlash - 0.22 * dimAmount;
      const ledAlpha = Math.min(0.98, particleFade * (0.96 - 0.80 * dimAmount));
      const ledBoost =
        1.12 + 0.56 * spotlight + 0.22 * focusFlash - 0.78 * dimAmount;
      const contactAlpha = Math.min(
        0.96,
        particleFade * (0.76 + 0.20 * spotlight + 0.08 * focusFlash - 0.62 * dimAmount),
      );
      const contactBoost =
        1.05 + 0.60 * spotlight + 0.26 * focusFlash - 0.75 * dimAmount;

      // Orient anodized ferrules + brass chamfer + illuminated micro-ferrule contact ring + jewel LED on endpoints
      const portSettleScale = 0.25 + 0.75 * fade;
      const nodePulse =
        (1.0 + 0.16 * spotlight - 0.10 * dimAmount) *
        portSettleScale *
        (reducedMotion
          ? 0.98
          : 0.96 + 0.04 * Math.sin(busTime * 3.6 + arc.phase * TWO_PI));

      if (arc.startPortSlot >= 0) {
        const startRevealScale = THREE.MathUtils.smoothstep(
          arcReveal,
          0.0,
          0.12,
        );
        if (startRevealScale > 0.01 && ferruleAlpha * startRevealScale > 0.004) {
          evalCubicBezierTangent(tmpP0, tmpC1, tmpC2, tmpP3, 0, tmpEndTan);
          if (tmpEndTan.z < -0.9999) {
            tmpRingQuat.set(1, 0, 0, 0);
          } else {
            tmpRingQuat.setFromUnitVectors(Z_AXIS, tmpEndTan);
          }
          const ps = nodePulse * startRevealScale;
          tmpScaleVec.set(ps, ps, ps);
          tmpMat4.compose(tmpP0, tmpRingQuat, tmpScaleVec);
          const cs = ps * (1.0 + 0.08 * startCouple);
          tmpScaleVec.set(cs, cs, cs);
          tmpContactMat4.compose(tmpP0, tmpRingQuat, tmpScaleVec);
          setPortInstanceMatrix(layers, arc.startPortSlot, tmpMat4, tmpContactMat4);
          setPortInstanceState(
            layers,
            arc.startPortSlot,
            ferruleAlpha * startRevealScale,
            ferruleBoost,
            brassBoost,
            ledAlpha * startRevealScale,
            ledBoost + 0.28 * startCouple,
            Math.min(0.97, (contactAlpha + 0.16 * startCouple) * startRevealScale),
            contactBoost + 0.52 * startCouple,
            h,
          );
        } else {
          setPortInstanceMatrix(layers, arc.startPortSlot, zeroScaleMatrix);
          setPortInstanceState(layers, arc.startPortSlot, 0, 0, 0, 0, 0, 0, 0, h);
        }
      }

      if (arc.endPortSlot >= 0) {
        const endRevealScale = THREE.MathUtils.smoothstep(
          arcReveal,
          0.86,
          0.99,
        );
        if (endRevealScale > 0.01 && ferruleAlpha * endRevealScale > 0.004) {
          evalCubicBezierTangent(tmpP0, tmpC1, tmpC2, tmpP3, 1, tmpEndTan);
          if (tmpEndTan.z < -0.9999) {
            tmpRingQuat.set(1, 0, 0, 0);
          } else {
            tmpRingQuat.setFromUnitVectors(Z_AXIS, tmpEndTan);
          }
          const arrivalSeat =
            arcReveal < 0.999
              ? Math.sin(endRevealScale * Math.PI) * 0.45 * (1 - 0.75 * dimAmount) * particleFade
              : 0;
          const ps = nodePulse * (arc.endNodeScale ?? 1.0) * endRevealScale;
          tmpScaleVec.set(ps, ps, ps);
          tmpMat4.compose(tmpP3, tmpRingQuat, tmpScaleVec);
          const cs = ps * (1.0 + 0.08 * endCouple + 0.06 * arrivalSeat);
          tmpScaleVec.set(cs, cs, cs);
          tmpContactMat4.compose(tmpP3, tmpRingQuat, tmpScaleVec);
          setPortInstanceMatrix(layers, arc.endPortSlot, tmpMat4, tmpContactMat4);
          setPortInstanceState(
            layers,
            arc.endPortSlot,
            ferruleAlpha * endRevealScale,
            ferruleBoost,
            brassBoost,
            ledAlpha * endRevealScale,
            ledBoost + 0.28 * endCouple + 0.30 * arrivalSeat,
            Math.min(
              0.97,
              (contactAlpha + 0.16 * endCouple + 0.18 * arrivalSeat) * endRevealScale,
            ),
            contactBoost + 0.52 * endCouple + 0.42 * arrivalSeat,
            h,
          );
        } else {
          setPortInstanceMatrix(layers, arc.endPortSlot, zeroScaleMatrix);
          setPortInstanceState(layers, arc.endPortSlot, 0, 0, 0, 0, 0, 0, 0, h);
        }
      }

      // Two crisp directional optical pulse darts phase-locked to each bus's physical cadence
      const dartHighlightScale =
        (1.0 + 0.20 * spotlight - 0.30 * dimAmount) *
        arc.dartScale *
        (0.35 + 0.65 * particleFade);
      const baseCoreAlpha = Math.min(
        0.98,
        particleFade * (0.95 + 0.04 * spotlight - 0.82 * dimAmount),
      );
      const baseCoreBoost =
        1.00 + 0.56 * spotlight + 0.16 * focusFlash - 0.66 * dimAmount;
      const baseTipAlpha = Math.min(
        0.98,
        particleFade * (0.94 + 0.05 * spotlight - 0.84 * dimAmount),
      );
      const baseTipBoost =
        1.22 + 0.54 * spotlight + 0.16 * focusFlash - 0.88 * dimAmount;
      const baseWakeAlpha = Math.max(
        0,
        particleFade * (0.32 + 0.26 * spotlight - 0.29 * dimAmount),
      );

      for (let b = 0; b < 2; b++) {
        const dartSlot = arc.dartSlotBase + b;
        const u = b === 0 ? tmpCadence.u0 : tmpCadence.u1;
        const gate = (b === 0 ? tmpCadence.g0 : tmpCadence.g1) * packetRevealGate;
        const velocityFactor = b === 0 ? tmpCadence.v0 : tmpCadence.v1;

        const dartVisible =
          particleFade > 0.005 &&
          baseCoreAlpha > 0.004 &&
          gate > 0.035 &&
          arcReveal > 0.58 &&
          u <= arcReveal - 0.008;
        if (!dartVisible) {
          setDartInstanceMatrix(layers, dartSlot, zeroScaleMatrix);
          setDartInstanceState(layers, dartSlot, 0, 0, 0, 0, 0, h);
          continue;
        }

        evalCubicBezier(tmpP0, tmpC1, tmpC2, tmpP3, u, tmpBeadPos);
        evalCubicBezierTangent(tmpP0, tmpC1, tmpC2, tmpP3, u, tmpBeadTan);

        if (tmpBeadTan.y < -0.9999) {
          tmpQuat.set(1, 0, 0, 0);
        } else {
          tmpQuat.setFromUnitVectors(UP_AXIS, tmpBeadTan);
        }

        const envelope = Math.sin(u * Math.PI);
        const revealLeadFade = THREE.MathUtils.smoothstep(
          arcReveal - u,
          0.0,
          0.12,
        );
        const gateScale = 0.72 + 0.28 * Math.min(1.0, gate);
        const s =
          (0.76 + 0.30 * envelope) *
          dartHighlightScale *
          revealLeadFade *
          gateScale;
        const axialStretch = reducedMotion
          ? 1.0
          : 0.90 + 0.16 * velocityFactor;

        tmpScaleVec.set(s, s * axialStretch, s);
        tmpMat4.compose(tmpBeadPos, tmpQuat, tmpScaleVec);
        setDartInstanceMatrix(layers, dartSlot, tmpMat4);

        const clampedGate = Math.min(1.0, gate);
        setDartInstanceState(
          layers,
          dartSlot,
          baseCoreAlpha * clampedGate,
          baseCoreBoost,
          baseTipAlpha * clampedGate,
          baseTipBoost,
          baseWakeAlpha * clampedGate,
          h,
        );
      }
    }

    // Horizontal machined octagonal 4-way PWM motor distribution manifold at tmpMotorHub (Stage 4: [0.70, 0.80])
    const manifoldReveal = computeRangeReveal(dataFlowReveal, 0.70, 0.80);
    const showMotorManifold =
      hasMotorAnchor && manifoldReveal > 0.01 && haloFade > 0.005;
    if (motorManifoldGroup && motorManifoldHitSphere) {
      if (showMotorManifold) {
        motorManifoldGroup.visible = true;
        motorManifoldHitSphere.visible = manifoldReveal > 0.4;
        const pwmH = busSmoothHighlight.pwm;
        const pwmRawFlash = busFocusFlash.pwm;
        const pwmSpotlight = easeIsolationWeight(pwmH > 0 ? pwmH : 0);
        const pwmDim = easeIsolationWeight(pwmH < 0 ? -pwmH : 0);
        const pwmFlash = 4.0 * pwmRawFlash * (1.0 - pwmRawFlash) * pwmSpotlight;
        const manifoldBreath = reducedMotion
          ? 1.0
          : 0.97 + 0.03 * Math.sin(busPhaseClock.pwm * 4.0 + 0.72 * TWO_PI) + 0.04 * motorTrunkEndCouple;
        const manifoldScale =
          (1.0 + 0.14 * pwmSpotlight + 0.04 * pwmFlash - 0.10 * pwmDim) *
          manifoldBreath *
          (0.08 + 0.92 * manifoldReveal) *
          (0.22 + 0.78 * fade);

        motorManifoldGroup.position.copy(tmpMotorHub);
        motorManifoldGroup.quaternion.identity();
        motorManifoldGroup.scale.setScalar(manifoldScale);

        if (motorManifoldLayers) {
          const mAlpha = Math.min(0.98, haloFade * manifoldReveal * (0.98 - 0.80 * pwmDim));
          const bodyBoost = 0.26 + 0.28 * pwmSpotlight + 0.12 * pwmFlash - 0.20 * pwmDim;
          const brassBoost = 0.32 + 0.30 * pwmSpotlight + 0.12 * pwmFlash - 0.22 * pwmDim;
          const jewelAlpha = Math.min(0.98, particleFade * manifoldReveal * (0.96 - 0.80 * pwmDim));
          const jewelBoost =
            1.12 + 0.56 * pwmSpotlight + 0.22 * pwmFlash + 0.36 * motorTrunkEndCouple - 0.78 * pwmDim;
          const ringAlpha = Math.min(
            0.98,
            particleFade * manifoldReveal * (0.86 + 0.12 * pwmSpotlight + 0.12 * motorTrunkEndCouple - 0.70 * pwmDim),
          );
          const ringBoost =
            1.10 + 0.60 * pwmSpotlight + 0.26 * pwmFlash + 0.48 * motorTrunkEndCouple - 0.76 * pwmDim;

          const bArr = motorManifoldLayers.body.stateArray;
          bArr[0] = mAlpha;
          bArr[1] = bodyBoost;
          bArr[2] = pwmH;
          bArr[3] = 0.54;
          motorManifoldLayers.body.stateAttr.needsUpdate = true;

          const capArr = motorManifoldLayers.brassCap.stateArray;
          capArr[0] = mAlpha;
          capArr[1] = brassBoost;
          capArr[2] = pwmH;
          capArr[3] = 0.94;
          motorManifoldLayers.brassCap.stateAttr.needsUpdate = true;

          const baseArr = motorManifoldLayers.brassBase.stateArray;
          baseArr[0] = mAlpha;
          baseArr[1] = brassBoost;
          baseArr[2] = pwmH;
          baseArr[3] = 0.94;
          motorManifoldLayers.brassBase.stateAttr.needsUpdate = true;

          const jArr = motorManifoldLayers.jewelCores.stateArray;
          jArr[0] = jewelAlpha;
          jArr[1] = jewelBoost;
          jArr[2] = pwmH;
          jArr[3] = 0.0;
          jArr[4] = jewelAlpha;
          jArr[5] = jewelBoost;
          jArr[6] = pwmH;
          jArr[7] = 0.0;
          motorManifoldLayers.jewelCores.stateAttr.needsUpdate = true;

          const cArr = motorManifoldLayers.contactRing.stateArray;
          cArr[0] = ringAlpha;
          cArr[1] = ringBoost;
          cArr[2] = pwmH;
          cArr[3] = 0.22;
          motorManifoldLayers.contactRing.stateAttr.needsUpdate = true;
        }
      } else {
        clearManifoldVisuals();
      }
    }

    // Interactive Wi-Fi RF optical beacon (#0284c7) above arduino-uno-q's RF shield can (Stage 3: Local Wi-Fi):
    // RF emitter seats at [0.34, 0.46] right after UNO Q compute link; 3 concentric wave arcs sweep [0.40, 0.70]
    const wifiReveal = computeRangeReveal(dataFlowReveal, 0.34, 0.72);
    const wifiPortReveal = computeRangeReveal(dataFlowReveal, 0.34, 0.46);
    const wifiH = busSmoothHighlight.wifi;
    const wifiRawFlash = busFocusFlash.wifi;
    const wifiSpotlight = wifiSpotPre;
    const wifiDim = wifiDimPre;
    const wifiFlash = 4.0 * wifiRawFlash * (1.0 - wifiRawFlash) * wifiSpotlight;
    const restingWifiVisible = explodeProgress > 0.22;
    // Always extinguish Wi-Fi RF rings & ascending glow beads once particleFade reaches 0 during Reassemble
    const isWifiBeaconActive =
      particleFade > 0.005 &&
      wifiReveal > 0.01 &&
      (isWifiTargetHighlighted || wifiSpotlight > 0.003 || restingWifiVisible);
    const hasExactWifiCan = getAnchorPos("unoq-wifi-can", tmpWifiBase);
    const hasUnoRfCanAnchor =
      hasExactWifiCan ||
      getAnchorPos("arduino-uno-q", tmpWifiBase, WIFI_RF_CAN_OFFSET);
    const hasUnoRfCan = isWifiBeaconActive && hasUnoRfCanAnchor;

    if (hasUnoRfCanAnchor) {
      const hasWifiUp = hasExactWifiCan
        ? getAnchorPos("unoq-wifi-can", tmpWifiUpTip, WIFI_EXACT_UP_OFFSET)
        : getAnchorPos("arduino-uno-q", tmpWifiUpTip, WIFI_RF_CAN_UP_OFFSET);
      if (hasWifiUp) {
        tmpWifiAxis.subVectors(tmpWifiUpTip, tmpWifiBase);
        if (tmpWifiAxis.lengthSq() > 1e-8) {
          tmpWifiAxis.normalize().lerp(WIFI_TILT_UP_AXIS, 0.72).normalize();
        } else {
          tmpWifiAxis.copy(WIFI_TILT_UP_AXIS);
        }
      } else {
        tmpWifiAxis.copy(WIFI_TILT_UP_AXIS);
      }

      if (hasUnoRfCan && wifiReveal > 0.42) {
        busTelemetryAnchors.wifi.localPos
          .copy(tmpWifiBase)
          .addScaledVector(tmpWifiAxis, 0.058);
        busTelemetryAnchors.wifi.valid = true;
      }
    }

    if (wifiBeaconGroup && wifiBeaconHitProxy) {
      wifiBeaconGroup.visible = hasUnoRfCan;
      wifiBeaconHitProxy.visible = hasUnoRfCan && wifiReveal > 0.35;
      if (hasUnoRfCan) {
        if (tmpWifiAxis.z < -0.9999) {
          tmpRingQuat.set(1, 0, 0, 0);
        } else {
          tmpRingQuat.setFromUnitVectors(Z_AXIS, tmpWifiAxis);
        }
        if (tmpWifiAxis.y < -0.9999) {
          tmpWifiQuat.set(1, 0, 0, 0);
        } else {
          tmpWifiQuat.setFromUnitVectors(UP_AXIS, tmpWifiAxis);
        }

        wifiBeaconHitProxy.position
          .copy(tmpWifiBase)
          .addScaledVector(tmpWifiAxis, 0.032);
        wifiBeaconHitProxy.quaternion.copy(tmpWifiQuat);

        const restingRamp = THREE.MathUtils.smoothstep(
          explodeProgress,
          0.22,
          0.42,
        );
        const neutralWifiGain = 0.94 * restingRamp;
        const wifiVisibilityGain =
          neutralWifiGain +
          (1.0 - neutralWifiGain) * wifiSpotlight -
          (neutralWifiGain - 0.30 * restingRamp) * wifiDim;

        const maxRingRadius = 0.050 + 0.014 * wifiSpotlight;
        const minRingRadius = 0.016;
        const riseSpan = 0.048 + 0.014 * wifiSpotlight;
        // Phase-continuous #0284c7 Local Wi-Fi emitter oscillator & 3-ring wavefront launch impulse
        const emitterOsc = reducedMotion ? 0 : Math.sin(wifiEmitterPhase);
        const ringLaunchPhase = (((wifiRingPhase * 3) % 1) + 1) % 1;
        const ringLaunchImpulse = reducedMotion
          ? 0
          : Math.pow(1 - ringLaunchPhase, 2.6);
        const emitterLaunchPulse =
          0.35 * (0.5 + 0.5 * emitterOsc) + 0.65 * ringLaunchImpulse;

        const wifiParticleScale = 0.35 + 0.65 * particleFade;
        const emitterPulse =
          (0.98 +
            0.16 * wifiSpotlight -
            0.10 * wifiDim +
            (0.05 + 0.07 * wifiSpotlight) * emitterOsc) *
          (0.15 + 0.85 * wifiPortReveal) *
          wifiParticleScale;
        const baseAlpha = Math.min(
          0.98,
          particleFade *
            wifiPortReveal *
            (wifiVisibilityGain * 1.12 + 0.10 * wifiSpotlight),
        );
        if (wifiPortReveal > 0.01 && baseAlpha > 0.004) {
          tmpScaleVec.set(emitterPulse, emitterPulse, emitterPulse);
          tmpMat4.compose(tmpWifiBase, tmpRingQuat, tmpScaleVec);
          const ecs = emitterPulse * (1.0 + 0.09 * emitterLaunchPulse * (1 - wifiDim));
          tmpScaleVec.set(ecs, ecs, ecs);
          tmpContactMat4.compose(tmpWifiBase, tmpRingQuat, tmpScaleVec);
          setPortInstanceMatrix(layers, layers.wifiPortSlot, tmpMat4, tmpContactMat4);
          setPortInstanceState(
            layers,
            layers.wifiPortSlot,
            baseAlpha * (1.0 - 0.80 * wifiDim),
            0.26 + 0.28 * wifiSpotlight + 0.14 * wifiFlash - 0.20 * wifiDim,
            0.32 + 0.30 * wifiSpotlight + 0.14 * wifiFlash - 0.22 * wifiDim,
            baseAlpha * (1.0 - 0.80 * wifiDim),
            1.24 +
              0.58 * wifiSpotlight +
              0.24 * wifiFlash -
              0.84 * wifiDim +
              (0.14 + 0.14 * wifiSpotlight) * (1.0 - wifiDim) * emitterLaunchPulse,
            Math.min(
              0.97,
              baseAlpha *
                (0.86 +
                  0.14 * wifiSpotlight +
                  0.08 * wifiFlash +
                  0.10 * ringLaunchImpulse * (1.0 - wifiDim) -
                  0.70 * wifiDim),
            ),
            1.20 +
              0.62 * wifiSpotlight +
              0.28 * wifiFlash -
              0.80 * wifiDim +
              0.38 * emitterLaunchPulse * (1.0 - wifiDim),
            wifiH,
          );
        } else {
          setPortInstanceMatrix(layers, layers.wifiPortSlot, zeroScaleMatrix);
          setPortInstanceState(layers, layers.wifiPortSlot, 0, 0, 0, 0, 0, 0, 0, wifiH);
        }

        // 2 ascending #0284c7 Local Wi-Fi confirmation beads locked to concentric wave arcs 0 & 1 (alert + supervisor ack)
        const wifiBeadScale =
          0.78 * (1.0 + 0.20 * wifiSpotlight - 0.30 * wifiDim) * wifiParticleScale;
        const wifiCoreAlpha = Math.min(
          0.98,
          particleFade *
            wifiVisibilityGain *
            (0.95 + 0.05 * wifiSpotlight - 0.84 * wifiDim),
        );
        const wifiCoreBoost = 1.14 + 0.58 * wifiSpotlight + 0.18 * wifiFlash - 0.74 * wifiDim;
        const wifiTipAlpha = Math.min(
          0.97,
          particleFade *
            wifiVisibilityGain *
            (0.94 + 0.05 * wifiSpotlight - 0.86 * wifiDim),
        );
        const wifiTipBoost = 1.30 + 0.54 * wifiSpotlight + 0.18 * wifiFlash - 0.90 * wifiDim;
        const wifiWakeAlpha = Math.max(
          0,
          particleFade *
            wifiVisibilityGain *
            (0.34 + 0.26 * wifiSpotlight - 0.30 * wifiDim),
        );

        for (let b = 0; b < 2; b++) {
          const dartSlot = layers.wifiDartSlotBase + b;
          let u: number;
          let velocityFactor = 1.0;
          const ackWeight = b === 0 ? 1.0 : 0.86;
          if (reducedMotion) {
            u = b === 0 ? 0.34 : 0.70;
          } else {
            const raw = (((wifiRingPhase + b / 3) % 1) + 1) % 1;
            u = easePacketPhase(raw);
            velocityFactor = packetVelocityFactor(raw);
          }
          const beadVisible =
            wifiCoreAlpha > 0.004 && wifiReveal > 0.26 && u <= wifiReveal;
          if (!beadVisible) {
            setDartInstanceMatrix(layers, dartSlot, zeroScaleMatrix);
            setDartInstanceState(layers, dartSlot, 0, 0, 0, 0, 0, wifiH);
            continue;
          }
          const beadHeight = 0.010 + u * riseSpan;
          tmpBeadPos
            .copy(tmpWifiBase)
            .addScaledVector(tmpWifiAxis, beadHeight);
          const env = Math.sin(u * Math.PI);
          const revealFade = THREE.MathUtils.smoothstep(
            wifiReveal - u,
            0.0,
            0.14,
          );
          const s = (0.76 + 0.28 * env) * wifiBeadScale * revealFade * (b === 0 ? 1.0 : 0.88);
          const axialStretch = reducedMotion
            ? 1.0
            : 0.90 + 0.14 * velocityFactor;
          tmpScaleVec.set(s, s * axialStretch, s);
          tmpMat4.compose(tmpBeadPos, tmpWifiQuat, tmpScaleVec);
          setDartInstanceMatrix(layers, dartSlot, tmpMat4);
          setDartInstanceState(
            layers,
            dartSlot,
            wifiCoreAlpha * ackWeight,
            wifiCoreBoost,
            wifiTipAlpha * ackWeight,
            wifiTipBoost,
            wifiWakeAlpha * ackWeight,
            wifiH,
          );
        }

        const ringRadiusExpand =
          (0.00082 * wifiSpotlight + 0.00024 * wifiFlash - 0.00038 * wifiDim) *
          particleFade;
        for (let k = 0; k < wifiRings.length; k++) {
          const ring = wifiRings[k];
          const ringReveal = computeRangeReveal(
            dataFlowReveal,
            ring.revealStart,
            ring.revealEnd,
          );
          if (ringReveal <= 0.002) {
            ring.mesh.visible = false;
            ring.uniforms.uOpacity.value = 0;
            ring.uniforms.uRevealProgress.value = 0;
            continue;
          }

          let p: number;
          if (reducedMotion) {
            p = REDUCED_MOTION_WIFI_PHASES[k] ?? 0.5;
          } else {
            p = (((wifiRingPhase + ring.phaseOffset) % 1) + 1) % 1;
          }
          // Crisp ease-out radial expansion from UNO Q RF can upward into telemetry arc tiers
          const pEased = 1 - Math.pow(1 - p, 2.15);
          const height = 0.009 + p * riseSpan;
          const ringRadius =
            minRingRadius + pEased * (maxRingRadius - minRingRadius);
          const radiusScale = ringRadius / WIFI_RING_BASE_RADIUS;
          const verticalTaper = 0.76 + 0.30 * (1 - p);
          const ringAlpha = Math.min(
            1.0,
            THREE.MathUtils.smoothstep(p, 0.0, 0.08) *
              Math.pow(1.0 - p, 0.92) *
              particleFade *
              (wifiVisibilityGain + 0.14 * wifiSpotlight),
          );

          if (ringAlpha <= 0.003) {
            ring.mesh.visible = false;
            ring.uniforms.uOpacity.value = 0;
            continue;
          }
          ring.mesh.visible = true;

          ring.mesh.position
            .copy(tmpWifiBase)
            .addScaledVector(tmpWifiAxis, height);
          ring.mesh.quaternion.copy(tmpWifiQuat);
          ring.mesh.scale.set(radiusScale, verticalTaper, radiusScale);

          ring.uniforms.uOpacity.value = ringAlpha;
          ring.uniforms.uRevealProgress.value = ringReveal;
          ring.uniforms.uHighlight.value = wifiH;
          ring.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
          ring.uniforms.uPulsePhase.value = p;
          ring.uniforms.uRadiusExpand.value = ringRadiusExpand;
        }
      } else {
        for (let k = 0; k < wifiRings.length; k++) {
          wifiRings[k].mesh.visible = false;
          wifiRings[k].uniforms.uOpacity.value = 0;
        }
        setPortInstanceMatrix(layers, layers.wifiPortSlot, zeroScaleMatrix);
        setPortInstanceState(layers, layers.wifiPortSlot, 0, 0, 0, 0, 0, 0, 0, wifiH);
        setDartInstanceMatrix(layers, layers.wifiDartSlotBase, zeroScaleMatrix);
        setDartInstanceMatrix(layers, layers.wifiDartSlotBase + 1, zeroScaleMatrix);
        setDartInstanceState(layers, layers.wifiDartSlotBase, 0, 0, 0, 0, 0, wifiH);
        setDartInstanceState(layers, layers.wifiDartSlotBase + 1, 0, 0, 0, 0, 0, wifiH);
      }
    }

    // Flush the 7 consolidated InstancedMesh transform & optical state buffers once per frame
    layers.portFerrules.mesh.instanceMatrix.needsUpdate = true;
    layers.portFerrules.stateAttr.needsUpdate = true;
    layers.portBrass.mesh.instanceMatrix.needsUpdate = true;
    layers.portBrass.stateAttr.needsUpdate = true;
    layers.portContactRings.mesh.instanceMatrix.needsUpdate = true;
    layers.portContactRings.stateAttr.needsUpdate = true;
    layers.portLeds.mesh.instanceMatrix.needsUpdate = true;
    layers.portLeds.stateAttr.needsUpdate = true;
    layers.dartCores.mesh.instanceMatrix.needsUpdate = true;
    layers.dartCores.stateAttr.needsUpdate = true;
    layers.dartTips.mesh.instanceMatrix.needsUpdate = true;
    layers.dartTips.stateAttr.needsUpdate = true;
    layers.dartWakes.mesh.instanceMatrix.needsUpdate = true;
    layers.dartWakes.stateAttr.needsUpdate = true;
  };

  const getBusTelemetryAnchor = (
    bus: SignalBusId,
    out: THREE.Vector3,
  ): boolean => {
    if (disposed) return false;
    if (!(bus in busTelemetryAnchors)) return false;

    if (explodedBuilt && explodedSignalGroup.visible) {
      const slot = busTelemetryAnchors[bus];
      if (slot.valid) {
        const offset = BUS_TELEMETRY_ANCHOR_OFFSETS[bus];
        out.set(
          slot.localPos.x + offset[0],
          slot.localPos.y + offset[1],
          slot.localPos.z + offset[2],
        );
        explodedSignalGroup.updateWorldMatrix(true, false);
        explodedSignalGroup.localToWorld(out);
        return true;
      }
      // Wait for this bus's own primary conduit stroke to reach its midpoint before surfacing its chip
      // (prevents premature fallback to assembled coordinates and subsequent mid-reveal teleporting)
      if (dataFlowReveal < 0.99) {
        return false;
      }
      // Fallback only when fully revealed and an individual component anchor was genuinely unavailable
      const fallback = ASSEMBLED_BUS_TELEMETRY_ANCHORS[bus];
      out.set(fallback[0], fallback[1], fallback[2]);
      explodedSignalGroup.updateWorldMatrix(true, false);
      explodedSignalGroup.localToWorld(out);
      return true;
    }

    // Assembled position: return cleanly spaced, non-overlapping 3D midpoint anchors for all 6 buses
    const assembled = ASSEMBLED_BUS_TELEMETRY_ANCHORS[bus];
    out.set(assembled[0], assembled[1], assembled[2]);
    root.updateWorldMatrix(true, false);
    root.localToWorld(out);
    return true;
  };

  const isExplodedSignalsBuilt = (): boolean => explodedBuilt && !disposed;

  const ensureBuilt = (): void => {
    if (disposed) return;
    ensureStaticHarness();
    ensureExplodedBuilt();
  };

  const disposeExplodedSignals = (): void => {
    if (!explodedBuilt) return;
    explodedBuilt = false;
    explodedVisualsCleared = true;
    lastExplodedElapsed = Number.NaN;
    prevSelectedMask = 0;
    wifiRingPhase = 0;
    wifiEmitterPhase = 0;
    for (let i = 0; i < ALL_SIGNAL_BUSES.length; i++) {
      const bus = ALL_SIGNAL_BUSES[i];
      busSmoothHighlight[bus] = 0;
      busFocusFlash[bus] = 0;
      busPhaseClock[bus] = 0;
    }
    explodedSignalGroup.visible = false;
    // Defensively collect any geometries/materials still attached before clearing
    explodedSignalGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        explodedOwnedGeometries.add(mesh.geometry);
      }
    });
    explodedSignalGroup.clear();
    signalHitProxies.length = 0;
    resetBusTelemetryAnchors();

    for (const im of explodedOwnedInstancedMeshes) {
      im.dispose();
    }
    for (const geo of explodedOwnedGeometries) {
      geo.dispose();
    }
    for (const mat of explodedOwnedMaterials) {
      mat.dispose();
    }
    explodedOwnedInstancedMeshes.clear();
    explodedOwnedGeometries.clear();
    explodedOwnedMaterials.clear();

    explodedArcs = [];
    consolidatedLayers = null;
    motorManifoldGroup = null;
    motorManifoldHitSphere = null;
    motorManifoldLayers = null;
    wifiBeaconGroup = null;
    wifiBeaconHitProxy = null;
    wifiRings = [];
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", onReducedMotionChange);
      } else if (typeof motionQuery.removeListener === "function") {
        motionQuery.removeListener(onReducedMotionChange);
      }
    }
    disposeExplodedSignals();

    // Dispose harness static geometries (materials on static wires belong to shared mats.*)
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) {
          staticOwnedGeometries.add(mesh.geometry);
        }
      }
    });
    for (const im of staticOwnedInstancedMeshes) {
      im.dispose();
    }
    for (const geo of staticOwnedGeometries) {
      geo.dispose();
    }
    for (const mat of staticOwnedMaterials) {
      mat.dispose();
    }
    staticOwnedInstancedMeshes.clear();
    staticOwnedGeometries.clear();
    staticOwnedMaterials.clear();
    staticBuilt = false;
    staticPulseBuilt = false;
    staticPulseCleared = true;
    staticPulseLayer = null;
    staticPulseCurves = null;
    pulseTracks = [];
    signalFlowGroup = null;
    root.visible = false;
    root.clear();
  };

  return {
    group: root,
    explodedSignalGroup,
    signalHitProxies,
    setDataFlowReveal,
    getDataFlowReveal,
    setReducedMotion,
    isReducedMotion,
    ensureBuilt,
    ensureExplodedBuilt,
    ensureExplodedSignals: ensureExplodedBuilt,
    isExplodedSignalsBuilt,
    disposeExplodedSignals,
    updateSignalFlow,
    updateExplodedSignalFlow,
    getBusTelemetryAnchor,
    dispose,
  };
}
