import {
  normalizeDesign,
  type Body,
  type ControlProgram,
  type DesignFile,
  type Element,
  type Joint,
  type Mechanism,
  type MeshData,
  type Part,
  type Quat,
  type Vec3,
} from '@lab/schema';
import { quatFromAxisAngle, quatMul } from './mesh';

const DEG = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const rhat = (phi: number): Vec3 => [Math.cos(phi), Math.sin(phi), 0];
/** Direction the arm's leading face moves when the arm fires (angle decreasing). */
const that = (phi: number): Vec3 => [Math.sin(phi), -Math.cos(phi), 0];
const qz = (a: number): Quat => quatFromAxisAngle([0, 0, 1], a);
const qx90: Quat = quatFromAxisAngle([1, 0, 0], Math.PI / 2);

function part(p: Partial<Part> & Pick<Part, 'id' | 'name' | 'role' | 'shape' | 'material'>): Part {
  return { infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: true, ...p } as Part;
}

export const WHEEL_R = 0.035;
export const DECK_Y = 0.05;
export const DECK_T = 0.006;
export const TRAY_LEN = 0.12;
export const LAYER_T = 0.003;

/**
 * Parametric generator: design.yaml (concept + parameters) → fully specified rigid-body mechanism.
 * Coordinates: +x is the throw direction, +y up, ground at y = 0. Arm angle φ is measured about +z from +x;
 * firing decreases φ.
 */
export function buildMechanism(input: DesignFile, meshes: Record<string, MeshData> = {}): Mechanism {
  const d = normalizeDesign(input);
  const p = d.params as Record<string, number>;
  const c = d.concept;
  const g = (k: string) => {
    const v = p[k];
    if (v === undefined) throw new Error(`parameter ${k} missing for ${c}`);
    return v;
  };
  const L = g('armLength'), W = g('armWidth'), T = g('armThickness');
  const pivot: Vec3 = [g('pivotX'), g('pivotHeight'), 0];
  const stop = g('stopAngle');
  const cock = Math.max(g('cockAngle'), stop + 25 * DEG);
  const phi0 = c === 'cam' ? stop + 3 * DEG : cock;
  const q0 = qz(phi0);
  const infill = g('infill');
  const CL = g('chassisLength'), CW = g('chassisWidth');
  const deckTop = DECK_Y + DECK_T / 2;
  const assumptions: string[] = [
    'Rigid links; printed parts use an FDM density model (1.2 mm solid shell + sparse infill).',
    'Wheels are braked (no rolling); chassis is a free body on the ground with Coulomb friction.',
    'Bands/springs are massless; rubber stiffens beyond 2.5× stretch.',
    'Pivot friction is viscous; latch release uses Coulomb friction on the latch pin.',
  ];

  // ---------- custom CAD ----------
  const customArm = d.customParts.find((cp) => cp.role === 'arm');
  const customPayload = d.customParts.find((cp) => cp.role === 'payload');

  // ---------- arm ----------
  const armParts: Part[] = [];
  if (customArm && meshes[customArm.meshId]) {
    armParts.push(
      part({ id: 'arm-beam', name: customArm.name, role: 'arm', shape: { kind: 'mesh', meshId: customArm.meshId, scale: customArm.scale }, material: customArm.material, infill: customArm.infill, printed: true, offset: customArm.offset, rotation: q0 }),
    );
    assumptions.push(`Arm geometry from uploaded CAD "${customArm.name}" (convex hull used for contacts).`);
  } else {
    armParts.push(part({ id: 'arm-beam', name: 'Launch arm', role: 'arm', shape: { kind: 'box', size: [L + 0.02, W, T] }, material: 'PLA', infill, printed: true, offset: mul(rhat(phi0), L / 2 - 0.01), rotation: q0 }));
  }
  armParts.push(part({ id: 'arm-hub', name: 'Arm hub', role: 'arm', shape: { kind: 'cylinder', radius: W * 0.8, length: T * 1.6 }, material: 'PLA', infill: 1, printed: true, rotation: qx90, collide: false }));

  const payloadSide = 1;
  const leadOff = W / 2 + 0.002;
  const isHook = c === 'spring-hook';
  if (!isHook) {
    const depth = g('trayDepth') * (c === 'tip-tray' ? 1.4 : 1);
    const along = (s: number) => mul(rhat(phi0), s);
    const out = (s: number) => mul(that(phi0), s * payloadSide);
    armParts.push(part({ id: 'tray-floor', name: 'Tray floor', role: 'tray', shape: { kind: 'box', size: [TRAY_LEN, 0.004, 0.13] }, material: 'PLA', infill, printed: true, offset: add(along(L - TRAY_LEN / 2), out(leadOff)), rotation: q0 }));
    armParts.push(part({ id: 'tray-lip-outer', name: 'Tray outer lip', role: 'tray', shape: { kind: 'box', size: [0.004, depth, 0.13] }, material: 'PLA', infill, printed: true, offset: add(along(L + 0.002), out(leadOff + depth / 2)), rotation: q0 }));
    armParts.push(part({ id: 'tray-lip-inner', name: 'Tray inner lip', role: 'tray', shape: { kind: 'box', size: [0.004, depth * 0.6, 0.13] }, material: 'PLA', infill, printed: true, offset: add(along(L - TRAY_LEN - 0.002), out(leadOff + (depth * 0.6) / 2)), rotation: q0 }));
  } else {
    armParts.push(part({ id: 'hook', name: 'Radial hook', role: 'hook', shape: { kind: 'extrusion', profile: [[0, 0], [0.012, 0], [0.012, 0.03], [0.026, 0.03], [0.026, 0.038], [0, 0.038]], depth: 0.01 }, material: 'PETG', infill: 1, printed: true, offset: add(mul(rhat(phi0), L - 0.006), mul(that(phi0), W / 2)), rotation: quatMul(q0, qz(-Math.PI / 2)), collide: false }));
  }
  if (c === 'counterweight') {
    const m = g('counterweightMass');
    const side = Math.cbrt(m / 7850);
    armParts.push(part({ id: 'counterweight', name: 'Counterweight', role: 'counterweight', shape: { kind: 'box', size: [side * 1.4, side, side / 1.4] }, material: 'steel', offset: mul(rhat(phi0), -g('counterweightArm')), rotation: q0, massOverride: m }));
    armParts.push(part({ id: 'arm-tail', name: 'Arm tail', role: 'arm', shape: { kind: 'box', size: [g('counterweightArm') + 0.01, W, T] }, material: 'PLA', infill, printed: true, offset: mul(rhat(phi0), -g('counterweightArm') / 2), rotation: q0, collide: false }));
  }

  const bodies: Body[] = [{ id: 'arm', name: 'Arm', kind: 'dynamic', role: 'arm', position: pivot, rotation: [0, 0, 0, 1], parts: armParts }];

  // ---------- payload ----------
  const S = g('blanketSize');
  const fold = S / 4;
  const layers = 16;
  const h = layers * LAYER_T;
  let payloadCenter: Vec3;
  if (isHook) payloadCenter = add(pivot, add(mul(rhat(phi0), L - fold / 2), mul(that(phi0), W / 2 + 0.034 + h / 2)));
  else payloadCenter = add(pivot, add(mul(rhat(phi0), L - TRAY_LEN / 2), mul(that(phi0), leadOff + 0.002 + h / 2 + 0.001)));
  const payloadParts: Part[] = [];
  if (customPayload && meshes[customPayload.meshId]) {
    payloadParts.push(part({ id: 'payload', name: customPayload.name, role: 'payload', shape: { kind: 'mesh', meshId: customPayload.meshId, scale: customPayload.scale }, material: customPayload.material, infill: customPayload.infill, printed: true }));
    assumptions.push(`Payload is uploaded CAD "${customPayload.name}" treated as a rigid body; drag uses its projected area.`);
  } else {
    payloadParts.push(part({ id: 'payload', name: 'Folded fire blanket', role: 'payload', shape: { kind: 'box', size: [fold, h, fold] }, material: 'fabric', massOverride: g('payloadMass') }));
  }
  bodies.push({ id: 'payload', name: 'Payload', kind: 'dynamic', role: 'payload', position: payloadCenter, rotation: q0, parts: payloadParts, aero: { cd: customPayload?.cd ?? g('payloadCd') } });

  // ---------- chassis ----------
  const ch: Part[] = [
    part({ id: 'deck', name: 'Chassis deck (6 mm plywood)', role: 'chassis', shape: { kind: 'box', size: [CL, DECK_T, CW] }, material: 'plywood', printed: false, offset: [0, DECK_Y, 0], cots: '6 mm birch plywood, laser cut' }),
  ];
  for (const [i, sx, sz] of [[1, 1, 1], [2, 1, -1], [3, -1, 1], [4, -1, -1]] as const) {
    ch.push(part({ id: `wheel-${i}`, name: `Wheel ${i}`, role: 'wheel', shape: { kind: 'cylinder', radius: WHEEL_R, length: 0.02 }, material: 'rubber', offset: [sx * (CL / 2 - 0.04), WHEEL_R + 0.0005, sz * (CW / 2 + 0.012)], rotation: qx90, massOverride: 0.025 }));
  }
  const towerH = pivot[1] - deckTop;
  for (const s of [1, -1]) {
    ch.push(part({ id: `tower-${s > 0 ? 'l' : 'r'}`, name: `Pivot tower ${s > 0 ? 'L' : 'R'}`, role: 'tower', shape: { kind: 'box', size: [0.04, towerH + 0.015, 0.01] }, material: 'PLA', infill, printed: true, offset: [pivot[0], deckTop + (towerH + 0.015) / 2, s * (T / 2 + 0.008)] }));
  }
  const rs = 0.42 * L;
  ch.push(part({ id: 'stop', name: 'Arm stop (TPU lattice pad)', role: 'stop', shape: { kind: 'box', size: [0.03, 0.02, 0.03] }, material: 'TPU', infill: 0.3, printed: true, offset: add(pivot, add(mul(rhat(stop), rs), mul(that(stop), W / 2 + 0.0101))), rotation: qz(stop), collide: false }));
  ch.push(part({ id: 'battery', name: '2S LiPo 1000 mAh', role: 'electronics', shape: { kind: 'box', size: [0.07, 0.022, 0.035] }, material: 'electronics', offset: [-CL / 4, deckTop + 0.011, CW / 4], massOverride: 0.065, collide: false, cots: 'LiPo 2S 1000mAh' }));
  ch.push(part({ id: 'controller', name: 'Arduino Nano', role: 'electronics', shape: { kind: 'box', size: [0.045, 0.008, 0.018] }, material: 'electronics', offset: [CL / 4, deckTop + 0.004, -CW / 4], massOverride: 0.007, collide: false, cots: 'Arduino Nano' }));
  const ballast = g('ballast');
  if (ballast > 0.005) {
    const side = Math.cbrt(ballast / 7850);
    ch.push(part({ id: 'ballast', name: 'Steel ballast', role: 'bracket', shape: { kind: 'box', size: [side * 1.6, side / 1.6, side] }, material: 'steel', offset: [CL / 2 - side, deckTop + side / 3.2, 0], massOverride: ballast, collide: false, cots: 'Steel ballast plate' }));
  }

  // compliant bumper: 30 % gyroid TPU pad ≈ 3·10⁴ N/m, restitution ≈ 0.3
  const PAD_K = 3e4;
  const stopEl: Element = { kind: 'stop', id: 'stop', label: 'Arm stop', joint: 'pivot', angle: stop - phi0, k: PAD_K * rs * rs, restitution: 0.3, point: mul(rhat(phi0), rs), padArea: 9e-4, partId: 'stop' };
  const joints: Joint[] = [{ id: 'pivot', kind: 'revolute', a: 'chassis', b: 'arm', anchor: pivot, axis: [0, 0, 1], pinDiameter: 0.005, pinMaterial: 'steel', damping: g('pivotDamping') }];
  const elements: Element[] = [stopEl];
  let pre = 0.3;

  // ---------- energy source ----------
  const attachFrac = p.bandArmFrac ?? 0.55;
  const attachLocal = mul(rhat(phi0), attachFrac * L);
  const anchor: Vec3 = [pivot[0] + (p.anchorX ?? 0.14), p.anchorY ?? 0.42, 0];
  if (c === 'band-arm' || c === 'cord-latch' || c === 'tip-tray' || c === 'spring-hook') {
    ch.push(part({ id: 'band-post', name: c === 'spring-hook' ? 'Spring post' : 'Band post', role: 'bracket', shape: { kind: 'box', size: [0.016, anchor[1] - deckTop + 0.01, 0.016] }, material: 'PLA', infill, printed: true, offset: [anchor[0], (anchor[1] + deckTop) / 2, 0] }));
    if (c === 'spring-hook')
      elements.push({ kind: 'spring', id: 'spring', label: 'Extension spring', a: { body: 'chassis', point: anchor }, b: { body: 'arm', point: attachLocal }, k: g('springK'), rest: g('springRest'), damping: 0.4, count: 1, tensionOnly: true, stiffenAt: 0 });
    else
      elements.push({ kind: 'spring', id: 'bands', label: `${Math.round(g('bandCount'))}× rubber band`, a: { body: 'chassis', point: anchor }, b: { body: 'arm', point: attachLocal }, k: g('bandK'), rest: g('bandRest'), damping: 0.15, count: Math.round(g('bandCount')), tensionOnly: true, stiffenAt: 2.5 });
  }
  if (c === 'pneumatic') {
    const a0 = add(pivot, attachLocal);
    const base = add(a0, mul(that(phi0), -0.1));
    elements.push({ kind: 'piston', id: 'piston', label: 'Air cylinder', a: { body: 'chassis', point: base }, b: { body: 'arm', point: attachLocal }, bore: g('pistonBore'), pressure: g('pistonPressure'), stroke: g('pistonStroke'), deadLength: 0.15, gamma: 1.4, triggered: false });
    ch.push(part({ id: 'air-tank', name: 'Air reservoir (PET bottle)', role: 'bracket', shape: { kind: 'cylinder', radius: 0.03, length: 0.16 }, material: 'PETG', offset: [-CL / 4, deckTop + 0.03, -CW / 4], rotation: quatFromAxisAngle([0, 0, 1], Math.PI / 2), massOverride: 0.05, collide: false, cots: '0.5 L PET reservoir + solenoid valve' }));
  }
  if (c === 'flywheel') {
    const r = g('flywheelRadius'), m = g('flywheelMass');
    const t = Math.max(0.004, m / (7850 * Math.PI * r * r));
    bodies.push({ id: 'flywheel', name: 'Flywheel', kind: 'dynamic', role: 'flywheel', position: [pivot[0], pivot[1], T / 2 + 0.016 + t / 2], rotation: [0, 0, 0, 1], parts: [part({ id: 'flywheel-disk', name: 'Steel flywheel', role: 'flywheel', shape: { kind: 'cylinder', radius: r, length: t }, material: 'steel', rotation: qx90, collide: false })] });
    joints.push({ id: 'flywheel-axle', kind: 'revolute', a: 'chassis', b: 'flywheel', anchor: [pivot[0], pivot[1], T / 2 + 0.016 + t / 2], axis: [0, 0, -1], pinDiameter: 0.006, pinMaterial: 'steel', damping: 1e-5 });
    elements.push({ kind: 'motor', id: 'motor', label: 'DC motor (775)', joint: 'flywheel-axle', stallTorque: g('motorStall'), noLoadSpeed: g('motorRpm'), gearRatio: g('gearRatio'), efficiency: 0.8, voltage: 7.4, resistance: 0.9, rotorInertia: 8e-6 });
    elements.push({ kind: 'latch', id: 'clutch', label: 'Dog clutch', a: 'flywheel', b: 'arm', anchor: pivot, mode: 'engage', pivotJoint: 'pivot', leverArm: 0.02, capacity: 1e9, servoStallTorque: 0, friction: 0, pinRadius: 0, releaseAngle: stop + 10 * DEG - phi0 });
    pre = g('spinTime');
  }
  if (c === 'cam') {
    const camPos: Vec3 = [pivot[0] - 0.05, pivot[1] - 0.07, 0.03];
    bodies.push({ id: 'cam', name: 'Snail cam', kind: 'dynamic', role: 'cam', position: camPos, rotation: [0, 0, 0, 1], parts: [part({ id: 'cam-disk', name: 'Snail cam', role: 'cam', shape: { kind: 'extrusion', profile: snailProfile(0.018, 0.034), depth: 0.008 }, material: 'PETG', infill: 0.6, printed: true, collide: false })] });
    joints.push({ id: 'cam-joint', kind: 'revolute', a: 'chassis', b: 'cam', anchor: camPos, axis: [0, 0, 1], pinDiameter: 0.005, pinMaterial: 'steel', damping: 1e-4 });
    elements.push({ kind: 'motor', id: 'motor', label: 'Geared DC motor', joint: 'cam-joint', stallTorque: g('motorStall'), noLoadSpeed: g('motorRpm'), gearRatio: g('gearRatio'), efficiency: 0.7, voltage: 7.4, resistance: 2.5, rotorInertia: 1.5e-6 });
    elements.push({ kind: 'torsion', id: 'torsion', label: 'Torsion spring', joint: 'pivot', k: g('torsionK'), restAngle: stop - 12 * DEG - phi0, damping: 0 });
    elements.push({ kind: 'cam', id: 'cam', label: 'Cam follower', camJoint: 'cam-joint', followerJoint: 'pivot', cockAngle: cock - phi0, startAngle: 0, dropAngle: 300 * DEG, k: 400 });
  }

  // ---------- release ----------
  const latchPoint = add(pivot, mul(rhat(phi0), g('latchRadius')));
  if (c === 'cord-latch') {
    const cordAnchor = add(latchPoint, mul(that(phi0), -0.08));
    elements.push({ kind: 'cord', id: 'cord', label: 'Braided cord', a: { body: 'chassis', point: cordAnchor }, b: { body: 'arm', point: mul(rhat(phi0), g('latchRadius')) }, length: 0.08, k: 20000, damping: 5, active: true, releaseServo: { stallTorque: g('servoStall'), friction: g('latchFriction'), pinRadius: 0.003 }, partId: 'latch-pin' });
  } else if (c !== 'cam') {
    elements.push({ kind: 'latch', id: 'latch', label: 'Servo latch', a: 'chassis', b: 'arm', anchor: latchPoint, mode: 'hold', pivotJoint: 'pivot', leverArm: g('latchRadius'), capacity: g('latchCapacity'), servoStallTorque: g('servoStall'), friction: g('latchFriction'), pinRadius: 0.003, partId: 'latch-pin' });
  }
  if (c !== 'cam') {
    const lp = c === 'cord-latch' ? add(latchPoint, mul(that(phi0), -0.08)) : latchPoint;
    ch.push(part({ id: 'latch-pin', name: 'Latch pin + servo horn', role: 'bracket', shape: { kind: 'cylinder', radius: 0.003, length: 0.03 }, material: 'steel', offset: lp, rotation: qx90, collide: false }));
    ch.push(part({ id: 'servo', name: 'Latch servo (MG90S)', role: 'electronics', shape: { kind: 'box', size: [0.023, 0.022, 0.012] }, material: 'electronics', offset: [lp[0], Math.max(deckTop + 0.011, lp[1] - 0.02), -0.03], massOverride: 0.013, collide: false, cots: 'MG90S servo' }));
  }
  if (isHook) {
    elements.push({ kind: 'latch', id: 'hook-latch', label: 'Radial hook', a: 'arm', b: 'payload', anchor: add(pivot, add(mul(rhat(phi0), L), mul(that(phi0), W / 2 + 0.034))), mode: 'hold', leverArm: L, capacity: g('latchCapacity'), servoStallTorque: 1e9, friction: 0, pinRadius: 0, releaseAngle: g('hookReleaseAngle') - phi0, partId: 'hook' });
  }

  bodies.unshift({ id: 'chassis', name: 'Chassis', kind: 'dynamic', role: 'chassis', position: [0, 0, 0], rotation: [0, 0, 0, 1], parts: ch });

  // ---------- control program ----------
  let control: ControlProgram;
  if (c === 'flywheel')
    control = {
      initial: 'spin-up',
      states: [
        { name: 'spin-up', actions: [{ type: 'motor', target: 'motor', duty: 1 }], transitions: [{ to: 'fire', after: pre }] },
        { name: 'fire', actions: [{ type: 'latch', target: 'latch', action: 'release' }, { type: 'motor', target: 'motor', duty: 0 }], transitions: [{ to: 'clutch', after: 0.06 }] },
        { name: 'clutch', actions: [{ type: 'latch', target: 'clutch', action: 'engage' }], transitions: [] },
      ],
    };
  else if (c === 'cam') {
    pre = 0;
    control = {
      initial: 'wind',
      states: [
        { name: 'wind', actions: [{ type: 'motor', target: 'motor', duty: 1 }], transitions: [{ to: 'coast', when: { signal: 'joint:cam-joint:angle', op: '>', value: 330 * DEG } }, { to: 'coast', after: 4 }] },
        { name: 'coast', actions: [{ type: 'motor', target: 'motor', duty: 0 }], transitions: [] },
      ],
    };
  } else {
    const fire = c === 'cord-latch' ? { type: 'cord' as const, target: 'cord', action: 'cut' as const } : c === 'pneumatic' ? { type: 'piston' as const, target: 'piston' } : { type: 'latch' as const, target: 'latch', action: 'release' as const };
    const actions = c === 'pneumatic' ? [{ type: 'latch' as const, target: 'latch', action: 'release' as const }, fire] : [fire];
    control = { initial: 'armed', states: [{ name: 'armed', actions: [], transitions: [{ to: 'fire', after: pre }] }, { name: 'fire', actions, transitions: [] }] };
  }

  return {
    bodies,
    joints,
    elements,
    payload: { kind: customPayload ? 'rigid' : 'blanket', bodyId: 'payload', mass: g('payloadMass'), size: S, cd: g('payloadCd'), holder: isHook ? { type: 'hook', latchId: 'hook-latch' } : { type: 'tray', bodyId: 'arm' } },
    control,
    env: {
      gravity: 9.81, airDensity: 1.204, wind: [0, 0, 0], groundFriction: 0.6, groundRestitution: 0.1,
      target: { x: pivot[0] + g('targetDistance'), z: 0, radius: 0.4 },
      duration: (c === 'cam' ? 2 : pre) + 2.6, dt: 0.001,
    },
    meshes,
    roles: { chassis: 'chassis', arm: 'arm', pivotJoint: 'pivot', armAngle0: phi0, stopAngle: stop, armLength: L, pivot },
    assumptions,
  };
}

function snailProfile(r0: number, r1: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = r0 + ((r1 - r0) * i) / 35;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}
