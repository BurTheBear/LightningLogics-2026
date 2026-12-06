import RAPIER from '@dimforge/rapier3d-compat';
import {
  MATERIALS,
  Mechanism as MechanismSchema,
  type CheckStatus,
  type Element,
  type Mechanism,
  type Metrics,
  type Part,
  type PartRole,
  type PartStress,
  type Quat,
  type SimEvent,
  type Vec3,
} from '@lab/schema';
import { Cloth } from './cloth';
import { combineMassProps, meshMassProps, principalFrame, printedDensityFactor, type MassProps } from './massprops';
import { mergeMeshes, projectedArea, rotateVec, shapeMesh, transformMesh, type Mesh } from './mesh';

let ready: Promise<void> | null = null;
/** Load the Rapier WASM module once (works in browsers, workers and Node). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init().then(() => undefined);
  return ready;
}

export interface SimOptions {
  payloadModel?: 'cloth' | 'point';
  record?: boolean;
  recordHz?: number;
  clothHz?: number;
  stopWhenSettled?: boolean;
  /** Cap on simulated time (s), overriding env.duration if smaller. */
  maxDuration?: number;
}

export interface Trace {
  dt: number;
  frames: number;
  bodyIds: string[];
  /** frames × bodies × 7 (px py pz qx qy qz qw) */
  poses: Float32Array;
  channels: Record<string, Float32Array>;
  elementIds: string[];
  elementKinds: string[];
  /** frames × elements × 7 (ax ay az bx by bz load) */
  elements: Float32Array;
  cloth?: { n: number; dt: number; frames: number; startTime: number; positions: Float32Array; tris: Uint32Array };
}

export interface BodyVisual {
  id: string;
  name: string;
  role: PartRole;
  parts: Part[];
  mass: number;
  com: Vec3;
}

export interface SimResult {
  metrics: Metrics;
  events: SimEvent[];
  checks: CheckStatus[];
  stresses: PartStress[];
  assumptions: string[];
  trace?: Trace;
  bodies: BodyVisual[];
  landing: { x: number; z: number } | null;
  steps: number;
  simTime: number;
  wallMs: number;
  payloadModel: 'cloth' | 'point';
}

// ---------------------------------------------------------------- helpers
type V = Vec3;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const conj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
const qmul = (a: Quat, b: Quat): Quat => {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
};
const vv = (v: { x: number; y: number; z: number }): V => [v.x, v.y, v.z];
const qq = (q: { x: number; y: number; z: number; w: number }): Quat => [q.x, q.y, q.z, q.w];
const R = (v: V) => ({ x: v[0], y: v[1], z: v[2] });
const RQ = (q: Quat) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });

const G = { ground: 1, chassis: 2, wheel: 4, arm: 8, stop: 16, payload: 32, tray: 64, misc: 128 } as const;
function groupsFor(role: PartRole | 'ground'): number {
  const m = (member: number, filter: number) => (member << 16) | filter;
  switch (role) {
    case 'ground': return m(G.ground, G.chassis | G.wheel | G.arm | G.payload);
    case 'wheel': return m(G.wheel, G.ground);
    case 'arm': case 'hook': case 'counterweight': return m(G.arm, G.stop | G.ground | G.payload);
    case 'tray': return m(G.tray, G.payload);
    case 'stop': return m(G.stop, G.arm);
    case 'payload': return m(G.payload, G.ground | G.tray | G.arm | G.chassis);
    case 'flywheel': case 'cam': case 'piston': return m(G.misc, 0);
    default: return m(G.chassis, G.ground | G.payload);
  }
}

/** Fibonacci-sphere lookup of projected area for aero on arbitrary meshes. */
class AreaTable {
  dirs: V[] = [];
  areas: number[] = [];
  constructor(mesh: Mesh, n = 200) {
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), th = ga * i;
      const d: V = [r * Math.cos(th), y, r * Math.sin(th)];
      this.dirs.push(d);
      this.areas.push(projectedArea(mesh, d));
    }
  }
  lookup(localDir: V): number {
    let best = -2, a = 0;
    for (let i = 0; i < this.dirs.length; i++) {
      const d = Math.abs(dot(this.dirs[i]!, localDir));
      if (d > best) { best = d; a = this.areas[i]!; }
    }
    return a;
  }
}

interface BodyRt {
  id: string;
  rb: RAPIER.RigidBody;
  mp: MassProps;
  /** COM in body frame */
  com: V;
  colliders: { partId: string; role: PartRole; c: RAPIER.Collider }[];
  aero?: { cd: number; area?: number; table: AreaTable };
  pos0: V;
  q0: Quat;
  dynamic: boolean;
  prevV: V;
  acc: V;
  // per-step accumulators
  F: V;
  T: V;
}

interface JointRt {
  id: string;
  a: BodyRt;
  b: BodyRt;
  axisA: V; // axis in a-frame
  anchorA: V; // in a-frame
  qrel0: Quat;
  angle: number;
  prevRaw: number;
  omega: number;
  damping: number;
  kind: string;
}

const PATM = 101325;

// ---------------------------------------------------------------- simulate
export function simulate(mechIn: Mechanism, opts: SimOptions = {}): SimResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mech = MechanismSchema.parse(mechIn);
  const env = mech.env;
  const dt = env.dt;
  const payloadModel = opts.payloadModel ?? 'cloth';
  const record = opts.record ?? true;
  const recordEvery = Math.max(1, Math.round(1 / ((opts.recordHz ?? 240) * dt)));
  const clothEvery = Math.max(1, Math.round(1 / ((opts.clothHz ?? 60) * dt)));
  const duration = Math.min(env.duration, opts.maxDuration ?? Infinity);
  const gvec: V = [0, -env.gravity, 0];

  const world = new RAPIER.World(R(gvec));
  world.timestep = dt;
  const SUBSTEPS = 8;
  world.integrationParameters.numSolverIterations = SUBSTEPS;
  // Rapier's substepped solver advances positions with (N+1)/2N of an explicit force's
  // acceleration, which makes explicitly applied springs gain energy like forward Euler.
  // Evaluating position-dependent forces at x + β·v·dt with β = (N−1)/2N restores a
  // symplectic (energy-bounded) update; validated in validation.ts (energy test).
  const BETA = (SUBSTEPS - 1) / (2 * SUBSTEPS);

  // ground
  const groundRb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.05, 0));
  const groundCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(25, 0.05, 25).setFriction(env.groundFriction).setRestitution(env.groundRestitution).setCollisionGroups(groupsFor('ground')),
    groundRb,
  );

  const bodies = new Map<string, BodyRt>();
  const visuals: BodyVisual[] = [];
  const partInfo = new Map<string, { part: Part; body: string; mass: number }>();
  const warnings: CheckStatus[] = [];

  for (const b of mech.bodies) {
    const pmps: MassProps[] = [];
    const meshesForAero: Mesh[] = [];
    for (const p of b.parts) {
      const local = transformMesh(shapeMesh(p.shape, mech.meshes), p.offset, p.rotation);
      const mat = MATERIALS[p.material];
      let mp = meshMassProps(local, mat.density);
      if (p.printed && mp.volume > 0) mp = meshMassProps(local, mat.density * printedDensityFactor(local, mp.volume, p.infill));
      if (p.massOverride && mp.mass > 0) {
        const s = p.massOverride / mp.mass;
        mp = { ...mp, mass: p.massOverride, inertia: mp.inertia.map((x) => x * s) as MassProps['inertia'] };
      }
      pmps.push(mp);
      partInfo.set(p.id, { part: p, body: b.id, mass: mp.mass });
      meshesForAero.push(local);
    }
    let mp = combineMassProps(pmps);
    // reflected gearbox/armature inertia J·G² about the motor axis
    for (const e of mech.elements) {
      if (e.kind !== 'motor') continue;
      const j = mech.joints.find((jj) => jj.id === e.joint);
      if (!j || j.b !== b.id || e.rotorInertia <= 0) continue;
      const n = rotateVec(conj(b.rotation), j.axis);
      const nl = len(n) || 1;
      const u: V = [n[0] / nl, n[1] / nl, n[2] / nl];
      const J = e.rotorInertia * e.gearRatio * e.gearRatio;
      const I = [...mp.inertia] as MassProps['inertia'];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) I[r * 3 + c] = I[r * 3 + c]! + J * u[r]! * u[c]!;
      mp = { ...mp, inertia: I };
    }
    const pf = principalFrame(mp.inertia);
    const desc = (b.kind === 'fixed' ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
      .setTranslation(...b.position)
      .setRotation(RQ(b.rotation))
      .setCanSleep(false);
    if (b.kind !== 'fixed') desc.setAdditionalMassProperties(mp.mass, R(mp.com), R(pf.moments), RQ(pf.quat));
    if (b.linvel) desc.setLinvel(...b.linvel);
    if (b.angvel) desc.setAngvel(R(b.angvel));
    const rb = world.createRigidBody(desc);
    const colliders: BodyRt['colliders'] = [];
    for (const p of b.parts) {
      if (!p.collide) continue;
      const mat = MATERIALS[p.material];
      let cd: RAPIER.ColliderDesc | null;
      switch (p.shape.kind) {
        case 'box': cd = RAPIER.ColliderDesc.cuboid(p.shape.size[0] / 2, p.shape.size[1] / 2, p.shape.size[2] / 2).setTranslation(...p.offset).setRotation(RQ(p.rotation)); break;
        case 'cylinder': cd = RAPIER.ColliderDesc.cylinder(p.shape.length / 2, p.shape.radius).setTranslation(...p.offset).setRotation(RQ(p.rotation)); break;
        case 'sphere': cd = RAPIER.ColliderDesc.ball(p.shape.radius).setTranslation(...p.offset); break;
        default: {
          const local = transformMesh(shapeMesh(p.shape, mech.meshes), p.offset, p.rotation);
          cd = RAPIER.ColliderDesc.convexHull(new Float32Array(local.positions));
          if (p.shape.kind === 'mesh') warnings.push({ id: `hull-${p.id}`, label: `Contacts for ${p.name}`, status: 'warn', detail: 'Uploaded mesh uses its convex hull for contact; concave pockets are filled.' });
        }
      }
      if (!cd) continue;
      cd.setDensity(0).setFriction(mat.friction).setRestitution(mat.restitution).setCollisionGroups(groupsFor(p.role));
      colliders.push({ partId: p.id, role: p.role, c: world.createCollider(cd, rb) });
    }
    const aeroMesh = meshesForAero.length ? mergeMeshes(meshesForAero) : null;
    const rt: BodyRt = {
      id: b.id, rb, mp, com: mp.com, colliders, pos0: b.position, q0: b.rotation, dynamic: b.kind !== 'fixed',
      aero: b.aero && aeroMesh ? { cd: b.aero.cd, area: b.aero.area, table: new AreaTable(aeroMesh, aeroMesh.indices.length > 600 ? 200 : 60) } : undefined,
      prevV: b.linvel ?? [0, 0, 0], acc: [0, 0, 0], F: [0, 0, 0], T: [0, 0, 0],
    };
    bodies.set(b.id, rt);
    visuals.push({ id: b.id, name: b.name, role: b.role, parts: b.parts, mass: mp.mass, com: mp.com });
  }
  const body = (id: string) => {
    const b = bodies.get(id);
    if (!b) throw new Error(`Unknown body "${id}"`);
    return b;
  };

  const pose = (b: BodyRt): { p: V; q: Quat } => ({ p: vv(b.rb.translation()), q: qq(b.rb.rotation()) });
  const worldPoint = (b: BodyRt, local: V): V => {
    const { p, q } = pose(b);
    return addv(p, rotateVec(q, local));
  };
  const worldCom = (b: BodyRt) => worldPoint(b, b.com);
  const pointVel = (b: BodyRt, wp: V): V => addv(vv(b.rb.linvel()), cross(vv(b.rb.angvel()), sub(wp, worldCom(b))));
  const localOf = (b: BodyRt, wp: V): V => {
    const { p, q } = pose(b);
    return rotateVec(conj(q), sub(wp, p));
  };
  const applyForce = (b: BodyRt, F: V, at: V) => {
    if (!b.dynamic) return;
    // NB: Rapier 0.21's addForceAtPoint measures the lever arm from the wrong origin, so the
    // moment is computed here about the body's true world-space centre of mass.
    const tq = cross(sub(at, worldCom(b)), F);
    b.rb.addForce(R(F), true);
    b.rb.addTorque(R(tq), true);
    b.F = addv(b.F, F);
    b.T = addv(b.T, tq);
  };
  const applyTorque = (b: BodyRt, T: V) => {
    if (!b.dynamic) return;
    b.rb.addTorque(R(T), true);
    b.T = addv(b.T, T);
  };

  // ---------------------------------------------------------------- joints
  const joints = new Map<string, JointRt>();
  for (const j of mech.joints) {
    const a = body(j.a), b = body(j.b);
    const la = localOf(a, j.anchor), lb = localOf(b, j.anchor);
    const axA = rotateVec(conj(pose(a).q), j.axis), axB = rotateVec(conj(pose(b).q), j.axis);
    let data: RAPIER.JointData;
    if (j.kind === 'revolute') data = RAPIER.JointData.revoluteWithAxes(R(la), R(lb), R(axA), R(axB));
    else if (j.kind === 'prismatic') data = RAPIER.JointData.prismatic(R(la), R(lb), R(axA));
    else data = RAPIER.JointData.fixed(R(la), RQ(conj(pose(a).q)), R(lb), RQ(conj(pose(b).q)));
    if (j.kind === 'prismatic' && j.limits) { data.limitsEnabled = true; data.limits = [j.limits[0], j.limits[1]]; }
    const ij = world.createImpulseJoint(data, a.rb, b.rb, true);
    // contacts stay enabled (the arm must hit the stop); collision groups filter the rest
    if (j.kind === 'revolute' && j.limits) (ij as RAPIER.RevoluteImpulseJoint).setLimits(j.limits[0], j.limits[1]);
    joints.set(j.id, { id: j.id, a, b, axisA: axA, anchorA: la, qrel0: qmul(conj(pose(a).q), pose(b).q), angle: 0, prevRaw: 0, omega: 0, damping: j.damping, kind: j.kind });
  }
  const jointOf = (id: string) => {
    const j = joints.get(id);
    if (!j) throw new Error(`Unknown joint "${id}"`);
    return j;
  };
  const updateJoint = (j: JointRt) => {
    const qa = pose(j.a).q, qb = pose(j.b).q;
    const qrel = qmul(conj(qa), qb);
    const qd = qmul(qrel, conj(j.qrel0));
    const raw = 2 * Math.atan2(dot([qd[0], qd[1], qd[2]], j.axisA), qd[3]);
    let d = raw - j.prevRaw;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    j.angle += d;
    j.prevRaw = raw;
    const axisW = rotateVec(qa, j.axisA);
    j.omega = dot(sub(vv(j.b.rb.angvel()), vv(j.a.rb.angvel())), axisW);
    return axisW;
  };

  // ---------------------------------------------------------------- element state
  type LatchRt = { el: Extract<Element, { kind: 'latch' }>; joint: RAPIER.ImpulseJoint | null; releaseAt: number | null; jammed: boolean; peakLoad: number; load: number; startSide: number };
  const latches = new Map<string, LatchRt>();
  const pistons = new Map<string, { el: Extract<Element, { kind: 'piston' }>; triggered: boolean; len0: number; work: number; fired: number | null }>();
  const cords = new Map<string, { el: Extract<Element, { kind: 'cord' }>; active: boolean; releaseAt: number | null; jammed: boolean; tension: number; peak: number }>();
  const motors = new Map<string, { el: Extract<Element, { kind: 'motor' }>; duty: number; current: number; speed: number; lowSince: number | null; stalled: boolean; work: number; peakCurrent: number }>();
  const cams = new Map<string, { el: Extract<Element, { kind: 'cam' }>; dropped: boolean; energy: number }>();

  const fixedJointBetween = (a: BodyRt, b: BodyRt, anchorW: V) => {
    const data = RAPIER.JointData.fixed(R(localOf(a, anchorW)), RQ(conj(pose(a).q)), R(localOf(b, anchorW)), RQ(conj(pose(b).q)));
    const ij = world.createImpulseJoint(data, a.rb, b.rb, true);
    ij.setContactsEnabled(false);
    return ij;
  };

  for (const el of mech.elements) {
    if (el.kind === 'latch') {
      const joint = el.mode === 'hold' ? fixedJointBetween(body(el.a), body(el.b), el.anchor) : null;
      latches.set(el.id, { el, joint, releaseAt: null, jammed: false, peakLoad: 0, load: 0, startSide: 0 });
    } else if (el.kind === 'piston') {
      const pa = worldPoint(body(el.a.body), el.a.point), pb = worldPoint(body(el.b.body), el.b.point);
      pistons.set(el.id, { el, triggered: el.triggered, len0: len(sub(pb, pa)), work: 0, fired: null });
    } else if (el.kind === 'cord') cords.set(el.id, { el, active: el.active, releaseAt: null, jammed: false, tension: 0, peak: 0 });
    else if (el.kind === 'motor') motors.set(el.id, { el, duty: 0, current: 0, speed: 0, lowSince: null, stalled: false, work: 0, peakCurrent: 0 });
    else if (el.kind === 'cam') cams.set(el.id, { el, dropped: false, energy: 0 });
  }

  // ---------------------------------------------------------------- roles
  const roles = mech.roles;
  const arm = roles.arm ? bodies.get(roles.arm) : undefined;
  const chassis = roles.chassis ? bodies.get(roles.chassis) : undefined;
  const pivotJ = roles.pivotJoint ? joints.get(roles.pivotJoint) : undefined;
  const pivotW: V = roles.pivot ?? (pivotJ ? worldPoint(pivotJ.a, pivotJ.anchorA) : [0, 0, 0]);
  const phi0 = roles.armAngle0 ?? 0;
  const pay = mech.payload ? bodies.get(mech.payload.bodyId) : undefined;
  const payCols = pay?.colliders.map((c) => c.c) ?? [];
  const trayCols = arm?.colliders.filter((c) => c.role === 'tray' || c.role === 'arm').map((c) => c.c) ?? [];
      const wheels = chassis ? mech.bodies.find((b) => b.id === chassis.id)!.parts.filter((p) => p.role === 'wheel') : [];

  let stopNow: { F: V; at: V; tau: number; r: number } | null = null;
  let stopEngaged = false;
  let stopEnergy = 0;
  // arm inertia about the pivot axis and its radial mass distribution (for the beam check)
  let armPivotInertia = 1e-6;
  const armSegments: { m: number; a: number; b: number }[] = [];
  if (arm && pivotJ) {
    const I = arm.mp.inertia;
    const c0 = sub(worldCom(arm), pivotW);
    armPivotInertia = I[8] + arm.mp.mass * (c0[0] ** 2 + c0[1] ** 2);
    const armDef = mech.bodies.find((b) => b.id === arm.id)!;
    const u0: V = [Math.cos(phi0), Math.sin(phi0), 0];
    for (const p of armDef.parts) {
      const m = partInfo.get(p.id)?.mass ?? 0;
      const sc = dot(p.offset, u0);
      const hx = p.shape.kind === 'box' ? p.shape.size[0] / 2 : 0;
      armSegments.push({ m, a: sc - hx, b: sc + hx });
    }
  }
  const stopInertia = armPivotInertia;
  const armOutboardQ = (rs: number) => {
    let q = 0;
    for (const sg of armSegments) {
      if (sg.b <= rs) continue;
      if (sg.b - sg.a < 1e-9) { q += sg.m * (sg.a - rs) * sg.a; continue; }
      const lo = Math.max(rs, sg.a), hi = sg.b;
      const F = (x: number) => x ** 3 / 3 - (rs * x * x) / 2;
      q += (sg.m / (sg.b - sg.a)) * (F(hi) - F(lo));
    }
    return q;
  };

  const cloth = mech.payload?.kind === 'blanket' && payloadModel === 'cloth' ? new Cloth(mech.payload.size, mech.payload.mass, 20, 1.2, 0.003, 4) : null;

  // ---------------------------------------------------------------- control
  const states = new Map(mech.control.states.map((s) => [s.name, s]));
  let state = mech.control.initial;
  let stateSince = 0;
  let fireTime: number | null = null;
  const events: SimEvent[] = [];
  const ev = (e: SimEvent) => events.push(e);

  const signal = (name: string): number => {
    const [kind, id, q] = name.split(':');
    if (kind === 'time') return t;
    if (kind === 'joint' && id) {
      const j = joints.get(id);
      if (!j) return NaN;
      return q === 'speed' ? j.omega : j.angle;
    }
    if (kind === 'motor' && id) return motors.get(id)?.speed ?? NaN;
    return NaN;
  };

  const enterState = (name: string) => {
    const s = states.get(name);
    if (!s) return;
    state = name;
    stateSince = t;
    for (const a of s.actions) {
      if (a.type === 'motor') { const m = motors.get(a.target); if (m) m.duty = a.duty; }
      else if (a.type === 'piston') { const p = pistons.get(a.target); if (p && !p.triggered) { p.triggered = true; p.fired = t; ev({ t, kind: 'piston-fire', label: 'Valve opened', partId: 'air-tank' }); fireTime ??= t; } }
      else if (a.type === 'cord') {
        const c = cords.get(a.target);
        if (c && c.active && c.releaseAt === null) {
          const rs = c.el.releaseServo;
          const req = rs ? rs.friction * c.tension * rs.pinRadius : 0;
          if (rs && req > rs.stallTorque) {
            c.jammed = true;
            ev({ t, kind: 'latch-jam', label: `Cord release jammed: pin friction torque ${req.toFixed(3)} N·m exceeds servo stall ${rs.stallTorque.toFixed(3)} N·m`, partId: c.el.partId, value: req, unit: 'N·m' });
          } else c.releaseAt = t + (rs ? 0.03 + 0.03 * (req / Math.max(rs.stallTorque, 1e-9)) / Math.max(0.05, 1 - req / Math.max(rs.stallTorque, 1e-9)) : 0);
          fireTime ??= t;
        }
      } else if (a.type === 'latch') {
        const l = latches.get(a.target);
        if (!l) continue;
        if (a.action === 'engage' && !l.joint) {
          l.joint = fixedJointBetween(body(l.el.a), body(l.el.b), l.el.anchor);
          ev({ t, kind: 'latch-engage', label: `${l.el.label} engaged`, partId: l.el.partId });
          fireTime ??= t;
        } else if (a.action === 'release' && l.joint && l.releaseAt === null && !l.jammed) {
          const req = l.el.friction * l.load * l.el.pinRadius;
          if (req > l.el.servoStallTorque) {
            l.jammed = true;
            ev({ t, kind: 'latch-jam', label: `Latch jammed: release torque ${req.toFixed(3)} N·m exceeds servo stall ${l.el.servoStallTorque.toFixed(3)} N·m`, partId: l.el.partId, value: req, unit: 'N·m' });
          } else {
            const ratio = req / Math.max(l.el.servoStallTorque, 1e-9);
            l.releaseAt = t + 0.03 + (0.03 * ratio) / Math.max(0.05, 1 - ratio);
          }
          fireTime ??= t;
        }
      }
    }
  };

  // ---------------------------------------------------------------- bookkeeping
  const nb = mech.bodies.length;
  const ne = mech.elements.length;
  const maxFrames = Math.ceil(duration / dt / recordEvery) + 2;
  const posesBuf = record ? new Float32Array(maxFrames * nb * 7) : new Float32Array(0);
  const elBuf = record ? new Float32Array(maxFrames * ne * 7) : new Float32Array(0);
  const chanNames = ['t', 'armAngle', 'armOmega', 'tilt', 'payX', 'payY', 'payZ', 'payV', 'ke', 'pe', 'elastic', 'input', 'losses', 'residual', 'motorCurrent', 'motorSpeed', 'pinForce', 'latchLoad', 'stopForce'] as const;
  const chans: Record<string, Float32Array> = {};
  if (record) for (const c of chanNames) chans[c] = new Float32Array(maxFrames);
  const clothFrames: Float32Array[] = [];
  let clothStart = -1;
  let frame = 0;

  let t = 0;
  let step = 0;
  let elementLoss = 0;
  let dragLoss = 0;
  let payloadDragLoss = 0;
  let releaseT: number | null = null;
  let releaseV: V = [0, 0, 0];
  let releasePayloadKE = 0;
  let noContactSince: number | null = null;
  let landT: number | null = null;
  let landPos: V | null = null;
  let peakY = -Infinity;
  let settledSince: number | null = null;
  let maxTilt = 0;
  let liftTime = 0;
  let lifted = false;
  let tipped = false;
  let stopContact = false;
  let firstImpact: number | null = null;
  let peakPin = 0, peakPinT = 0;
  let peakRootM = 0, peakRootT = 0;
  let peakStop = 0, peakTray = 0, peakHookLoad = 0;
  let E0: number | null = null;
  let driftMax = 0;
  let residualAtFire = 0;
  let storedAtFire = 0;
  let lastLedger = { ke: 0, pe: 0, el: 0, input: 0, loss: 0 };
  let camDropT: number | null = null;
  let peakKE = 0;
  let driftRef = 0;
  let driftAbs = 0;
  let peAtFire = 0;
  let peDrop = 0;

  const contactForce = (c1: RAPIER.Collider, c2: RAPIER.Collider): { F: V; at: V; n: number } => {
    let F: V = [0, 0, 0];
    let at: V = [0, 0, 0];
    let n = 0;
    world.contactPair(c1, c2, (m, flipped) => {
      const nrm = vv(m.normal());
      let imp = 0;
      for (let i = 0; i < m.numContacts(); i++) imp += m.contactImpulse(i);
      for (let i = 0; i < m.numSolverContacts(); i++) {
        const p = m.solverContactPoint(i);
        if (p) { at = addv(at, vv(p)); n++; }
      }
      // normal points from collider1 to collider2; force on c1 is −n·imp/dt
      const s = flipped ? 1 : -1;
      F = addv(F, scl(nrm, (s * imp) / dt));
      if (m.numSolverContacts() === 0 && m.numContacts() > 0 && m.contactDist(0) < 0.001) n = Math.max(n, 1);
    });
    return { F, at: n > 0 ? scl(at, 1 / n) : at, n };
  };

  const ledger = () => {
    let ke = 0, pe = 0;
    for (const b of bodies.values()) {
      if (!b.dynamic) continue;
      const v = vv(b.rb.linvel()), w = vv(b.rb.angvel());
      const q = pose(b).q;
      const wl = rotateVec(conj(q), w);
      const I = b.mp.inertia;
      const Iw: V = [I[0] * wl[0] + I[1] * wl[1] + I[2] * wl[2], I[3] * wl[0] + I[4] * wl[1] + I[5] * wl[2], I[6] * wl[0] + I[7] * wl[1] + I[8] * wl[2]];
      ke += 0.5 * b.mp.mass * dot(v, v) + 0.5 * dot(wl, Iw);
      pe += b.mp.mass * env.gravity * worldCom(b)[1];
    }
    let el = 0;
    for (const e of mech.elements) {
      if (e.kind === 'spring') {
        const s = len(sub(worldPoint(body(e.b.body), e.b.point), worldPoint(body(e.a.body), e.a.point))) - e.rest;
        if (e.tensionOnly && s <= 0) continue;
        el += e.count * springEnergy(e.k, s, e.rest, e.stiffenAt);
      } else if (e.kind === 'cord') {
        const c = cords.get(e.id)!;
        if (!c.active) continue;
        const s = len(sub(worldPoint(body(e.b.body), e.b.point), worldPoint(body(e.a.body), e.a.point))) - e.length;
        if (s > 0) el += 0.5 * e.k * s * s;
      } else if (e.kind === 'torsion') {
        const d = jointOf(e.joint).angle - e.restAngle;
        el += 0.5 * e.k * d * d;
      } else if (e.kind === 'cam') el += cams.get(e.id)!.energy;
    }
    el += stopEnergy;
    let input = 0;
    for (const m of motors.values()) input += m.work;
    for (const p of pistons.values()) input += p.work;
    return { ke, pe, el, input, loss: elementLoss + dragLoss };
  };

  // energy delivered by sources up to now: elastic released since firing + actuator work + PE given up by non-payload bodies
  let energyInAtRelease = 0;
  const energyIn = () => {
    const L = lastLedger;
    let peNonPayload = 0;
    for (const b of bodies.values()) if (b.dynamic && b !== pay) peNonPayload += b.mp.mass * env.gravity * worldCom(b)[1];
    return Math.max(0, storedAtFire - L.el) + Math.max(0, L.input - (latches.has('clutch') ? 0 : inputAtFire)) + Math.max(0, peNonPayloadAtFire - peNonPayload);
  };
  let inputAtFire = 0;
  let peNonPayloadAtFire = 0;

  // ---------------------------------------------------------------- main loop
  enterState(state);
  const maxSteps = Math.round(duration / dt);
  for (step = 0; step < maxSteps; step++) {
    // ---- control transitions
    const s = states.get(state);
    if (s)
      for (const tr of s.transitions) {
        const timeOk = tr.after === undefined || t - stateSince >= tr.after - 1e-9;
        const condOk = !tr.when || (tr.when.op === '>' ? signal(tr.when.signal) > tr.when.value : signal(tr.when.signal) < tr.when.value);
        if (timeOk && condOk && (tr.after !== undefined || tr.when)) { enterState(tr.to); break; }
      }

    for (const b of bodies.values()) {
      if (!b.dynamic) continue;
      b.rb.resetForces(true);
      b.rb.resetTorques(true);
      b.F = [0, 0, 0];
      b.T = [0, 0, 0];
    }
    const axes = new Map<string, V>();
    for (const j of joints.values()) axes.set(j.id, updateJoint(j));

    // ---- joint friction
    for (const j of joints.values()) {
      if (j.damping <= 0 || j.kind !== 'revolute') continue;
      const ax = axes.get(j.id)!;
      const tau = -j.damping * j.omega;
      applyTorque(j.b, scl(ax, tau));
      applyTorque(j.a, scl(ax, -tau));
      elementLoss += j.damping * j.omega * j.omega * dt;
    }

    // ---- force elements
    const elLoads: number[] = new Array(ne).fill(0);
    const elEnds: [V, V][] = new Array(ne);
    mech.elements.forEach((e, ei) => {
      if (e.kind === 'spring' || e.kind === 'cord' || e.kind === 'piston') {
        const A = body(e.a.body), B = body(e.b.body);
        const pa0 = worldPoint(A, e.a.point), pb0 = worldPoint(B, e.b.point);
        elEnds[ei] = [pa0, pb0];
        const va = pointVel(A, pa0), vb = pointVel(B, pb0);
        const pa = addv(pa0, scl(va, BETA * dt)), pb = addv(pb0, scl(vb, BETA * dt));
        const d = sub(pb, pa);
        const l = len(d);
        if (l < 1e-9) return;
        const u = scl(d, 1 / l);
        const vrel = dot(sub(vb, va), u);
        let F = 0; // tension positive (pulls together)
        if (e.kind === 'spring') {
          const sx = l - e.rest;
          if (!(e.tensionOnly && sx <= 0)) {
            F = e.count * springForce(e.k, sx, e.rest, e.stiffenAt) + e.count * e.damping * vrel;
            if (e.tensionOnly) F = Math.max(0, F);
            elementLoss += e.count * e.damping * vrel * vrel * dt;
          }
        } else if (e.kind === 'cord') {
          const c = cords.get(e.id)!;
          if (c.active && c.releaseAt !== null && t >= c.releaseAt) {
            c.active = false;
            ev({ t, kind: 'cord-cut', label: 'Cord loop released', partId: e.partId });
          }
          const sx = l - e.length;
          if (c.active && sx > 0) {
            F = Math.max(0, e.k * sx + e.damping * vrel);
            elementLoss += e.damping * vrel * vrel * dt;
          }
          c.tension = F;
          c.peak = Math.max(c.peak, F);
        } else {
          const p = pistons.get(e.id)!;
          const sx = l - p.len0;
          if (p.triggered && sx >= -1e-4 && sx < e.stroke) {
            const pabs = (e.pressure + PATM) * Math.pow(e.deadLength / (e.deadLength + Math.max(0, sx)), e.gamma);
            const push = Math.max(0, (pabs - PATM) * Math.PI * (e.bore / 2) ** 2);
            F = -push;
            p.work += push * vrel * dt;
          }
        }
        elLoads[ei] = F;
        if (F !== 0) {
          applyForce(A, scl(u, F), pa);
          applyForce(B, scl(u, -F), pb);
        }
      } else if (e.kind === 'torsion') {
        const j = jointOf(e.joint);
        const ax = axes.get(j.id)!;
        const tau = -e.k * (j.angle + BETA * dt * j.omega - e.restAngle) - e.damping * j.omega;
        elementLoss += e.damping * j.omega * j.omega * dt;
        applyTorque(j.b, scl(ax, tau));
        applyTorque(j.a, scl(ax, -tau));
        elLoads[ei] = tau;
        const aw = worldPoint(j.a, j.anchorA);
        elEnds[ei] = [aw, aw];
      } else if (e.kind === 'motor') {
        const m = motors.get(e.id)!;
        const j = jointOf(e.joint);
        const ax = axes.get(j.id)!;
        const wm = j.omega * e.gearRatio;
        m.speed = wm;
        let taum = 0;
        if (m.duty !== 0) taum = Math.max(-e.stallTorque, Math.min(e.stallTorque, e.stallTorque * (m.duty - wm / e.noLoadSpeed)));
        const kt = (e.stallTorque * e.resistance) / e.voltage;
        m.current = taum / kt;
        m.peakCurrent = Math.max(m.peakCurrent, Math.abs(m.current));
        const tauOut = taum * e.gearRatio * (taum * j.omega >= 0 ? e.efficiency : 1);
        applyTorque(j.b, scl(ax, tauOut));
        applyTorque(j.a, scl(ax, -tauOut));
        m.work += tauOut * j.omega * dt;
        elLoads[ei] = tauOut;
        const aw = worldPoint(j.a, j.anchorA);
        elEnds[ei] = [aw, aw];
        if (m.duty > 0.2 && Math.abs(wm) < 0.05 * e.noLoadSpeed * m.duty) {
          m.lowSince ??= t;
          if (!m.stalled && t - m.lowSince > 0.4) {
            m.stalled = true;
            ev({ t, kind: 'stall', label: `${e.label} stalled (${m.current.toFixed(1)} A)`, value: m.current, unit: 'A' });
          }
        } else m.lowSince = null;
      } else if (e.kind === 'cam') {
        const c = cams.get(e.id)!;
        const cj = jointOf(e.camJoint), fj = jointOf(e.followerJoint);
        const psi = Math.max(0, cj.angle);
        let tau = 0;
        c.energy = 0;
        if (!c.dropped) {
          if (psi >= e.dropAngle) {
            c.dropped = true;
            camDropT = t;
            fireTime ??= t;
            ev({ t, kind: 'cam-drop', label: 'Cam follower dropped off the cam edge', partId: 'cam-disk' });
          } else {
            const target = e.startAngle + (e.cockAngle - e.startAngle) * (psi / e.dropAngle);
            const err = target - fj.angle;
            if (err > 0) {
              tau = e.k * err - 2 * Math.sqrt(e.k * 0.02) * Math.min(0, fj.omega);
              c.energy = 0.5 * e.k * err * err;
              const fax = axes.get(fj.id)!, cax = axes.get(cj.id)!;
              applyTorque(fj.b, scl(fax, tau));
              applyTorque(fj.a, scl(fax, -tau));
              const ratio = (e.cockAngle - e.startAngle) / e.dropAngle;
              applyTorque(cj.b, scl(cax, -tau * ratio));
              applyTorque(cj.a, scl(cax, tau * ratio));
            }
          }
        }
        elLoads[ei] = tau;
        const aw = worldPoint(fj.a, fj.anchorA);
        elEnds[ei] = [aw, aw];
      } else if (e.kind === 'stop') {
        const j = jointOf(e.joint);
        const ax = axes.get(j.id)!;
        const ap = j.angle + BETA * dt * j.omega;
        const pen = e.angle < 0 ? e.angle - ap : ap - e.angle; // > 0 when compressed
        const pw = worldPoint(j.b, e.point);
        elEnds[ei] = [pw, pw];
        stopNow = null;
        if (pen > 0) {
          const dir = e.angle < 0 ? 1 : -1; // torque pushes the joint back toward 0
          const lnE = Math.log(Math.max(e.restitution, 1e-3));
          const zeta = -lnE / Math.sqrt(Math.PI * Math.PI + lnE * lnE);
          const c = 2 * zeta * Math.sqrt(e.k * stopInertia);
          const tau = Math.max(0, e.k * pen - c * dir * j.omega);
          const pivotPt = worldPoint(j.a, j.anchorA);
          const rvec = sub(pw, pivotPt);
          const r = len(rvec) || 1e-6;
          const tdir = scl(cross(ax, rvec), dir / (r * r)); // force direction × (1/r)
          const F = scl(tdir, tau);
          applyForce(j.b, F, pw);
          applyForce(j.a, scl(F, -1), pw);
          elementLoss += c * j.omega * j.omega * dt;
          const penNow = e.angle < 0 ? e.angle - j.angle : j.angle - e.angle;
          stopEnergy = penNow > 0 ? 0.5 * e.k * penNow * penNow : 0;
          stopNow = { F, at: pw, tau, r };
          elLoads[ei] = len(F);
          if (!stopEngaged && fireTime !== null) {
            ev({ t, kind: 'arm-stop', label: `Arm hit the stop at ${Math.abs(j.omega).toFixed(1)} rad/s`, partId: e.partId, value: Math.abs(j.omega), unit: 'rad/s' });
            firstImpact ??= t;
          }
          stopEngaged = true;
        } else {
          stopEngaged = false;
          stopEnergy = 0;
        }
      } else if (e.kind === 'latch') {
        elEnds[ei] = [e.anchor, e.anchor];
      }
    });

    // ---- aerodynamics on rigid bodies
    if (env.airDensity > 0)
      for (const b of bodies.values()) {
        if (!b.aero || !b.dynamic) continue;
        if (cloth && b === pay && releaseT !== null) continue; // cloth carries the aero after release
        const v = sub(vv(b.rb.linvel()), env.wind);
        const sp = len(v);
        if (sp < 1e-4) continue;
        const area = b.aero.area ?? b.aero.table.lookup(rotateVec(conj(pose(b).q), scl(v, 1 / sp)));
        const F = scl(v, -0.5 * env.airDensity * b.aero.cd * area * sp);
        applyForce(b, F, worldCom(b));
        const w = -dot(F, vv(b.rb.linvel())) * dt;
        dragLoss += w;
        if (b === pay) payloadDragLoss += w;
      }

    // ---- latches: load, slip, release
    for (const l of latches.values()) {
      if (!l.joint) continue;
      const e = l.el;
      const A = body(e.a), B = body(e.b);
      if (e.pivotJoint) {
        const pj = jointOf(e.pivotJoint);
        const ax = axes.get(pj.id)!;
        const pw = worldPoint(pj.a, pj.anchorA);
        let tau = dot(addv(B.T, cross(sub(worldCom(B), pw), B.F)), ax);
        tau += dot(cross(sub(worldCom(B), pw), scl(gvec, B.mp.mass)), ax);
        if (pay && mech.payload?.holder.type === 'tray' && releaseT === null && B === arm) tau += dot(cross(sub(worldCom(pay), pw), scl(gvec, pay.mp.mass)), ax);
        l.load = Math.abs(tau) / e.leverArm;
      } else {
        // carried body (hook): inertial + weight load
        l.load = B.mp.mass * len(sub(B.acc, gvec));
        peakHookLoad = Math.max(peakHookLoad, l.load);
      }
      l.peakLoad = Math.max(l.peakLoad, l.load);
      let release = false;
      if (e.mode === 'hold' && l.load > e.capacity && t > 0.02) {
        release = true;
        ev({ t, kind: 'latch-slip', label: `${e.label} slipped: load ${l.load.toFixed(0)} N exceeds capacity ${e.capacity.toFixed(0)} N`, partId: e.partId, value: l.load, unit: 'N' });
      }
      if (e.releaseAngle !== undefined && e.pivotJoint === undefined && pivotJ) {
        const ang = pivotJ.angle;
        if ((e.releaseAngle < 0 && ang <= e.releaseAngle) || (e.releaseAngle > 0 && ang >= e.releaseAngle)) release = true;
      } else if (e.releaseAngle !== undefined && e.pivotJoint) {
        const ang = jointOf(e.pivotJoint).angle;
        if (e.mode === 'engage' && ((e.releaseAngle < 0 && ang <= e.releaseAngle) || (e.releaseAngle > 0 && ang >= e.releaseAngle))) release = true;
      }
      if (l.releaseAt !== null && t >= l.releaseAt) release = true;
      if (release) {
        world.removeImpulseJoint(l.joint, true);
        l.joint = null;
        l.releaseAt = null;
        if (!events.some((x) => x.kind === 'latch-slip' && x.t === t)) ev({ t, kind: 'latch-release', label: `${e.label} released (holding load ${l.load.toFixed(0)} N)`, partId: e.partId, value: l.load, unit: 'N' });
        fireTime ??= t;
        if (mech.payload?.holder.type === 'hook' && mech.payload.holder.latchId === e.id && releaseT === null && pay) {
          releaseT = t;
          releaseV = vv(pay.rb.linvel());
          releasePayloadKE = 0.5 * pay.mp.mass * dot(releaseV, releaseV);
          energyInAtRelease = energyIn();
          ev({ t, kind: 'payload-release', label: `Blanket released at ${len(releaseV).toFixed(2)} m/s`, partId: 'payload', value: len(releaseV), unit: 'm/s' });
          if (cloth) clothStart = t;
        }
      }
    }

    // ---- step physics
    world.step();
    t += dt;
    for (const b of bodies.values()) {
      const v = vv(b.rb.linvel());
      b.acc = scl(sub(v, b.prevV), 1 / dt);
      b.prevV = v;
    }

    // ---- contacts, release, structural loads
    if (pay && arm) {
      let touching = false;
      let trayF: V = [0, 0, 0];
      for (const pc of payCols)
        for (const tc of trayCols) {
          const cf = contactForce(tc, pc);
          if (cf.n > 0) { touching = true; trayF = addv(trayF, cf.F); }
        }
      peakTray = Math.max(peakTray, len(trayF));
      if (mech.payload?.holder.type === 'tray' && releaseT === null && fireTime !== null && t > fireTime + 0.01) {
        if (!touching) {
          noContactSince ??= t;
          if (t - noContactSince >= 0.012) {
            releaseT = noContactSince;
            releaseV = vv(pay.rb.linvel());
            releasePayloadKE = 0.5 * pay.mp.mass * dot(releaseV, releaseV);
            energyInAtRelease = energyIn();
            ev({ t: releaseT, kind: 'payload-release', label: `Blanket left the tray at ${len(releaseV).toFixed(2)} m/s`, partId: 'payload', value: len(releaseV), unit: 'm/s' });
            if (cloth) clothStart = t;
          }
        } else noContactSince = null;
      }
    }
    if (arm && chassis) {
      const sn = stopNow as { F: V; at: V; tau: number; r: number } | null;
      const stopF: V = sn ? scl(sn.F, 1) : [0, 0, 0];
      const stopMag = len(stopF);
      stopContact = sn !== null;
      peakStop = Math.max(peakStop, stopMag);
      if (sn) {
        // distributed-inertia beam model: section at the stop carries α·∫(s − r_s) s dm of the outboard arm
        const alpha = sn.tau / Math.max(armPivotInertia, 1e-9);
        const M = alpha * armOutboardQ(sn.r);
        if (M > peakRootM) { peakRootM = M; peakRootT = t; }
      }
      // pivot reaction from Newton–Euler on the arm (valid while no latch acts on the arm)
      const armLatched = [...latches.values()].some((l) => l.joint && (l.el.a === arm.id || l.el.b === arm.id) && !(l.el.b === pay?.id));
      if (!armLatched) {
        let ext = addv(arm.F, scl(gvec, arm.mp.mass));
        ext = addv(ext, stopF);
        if (pay && releaseT === null && mech.payload?.holder.type === 'tray') {
          let pf: V = [0, 0, 0];
          for (const pc of payCols) for (const tc of trayCols) pf = addv(pf, contactForce(tc, pc).F);
          ext = addv(ext, pf);
          const M = Math.abs(dot(cross(sub(worldCom(pay), pivotW), pf), [0, 0, 1]));
          if (M > peakRootM) { peakRootM = M; peakRootT = t; }
        }
        const Fpin = len(sub(scl(arm.acc, arm.mp.mass), ext));
        if (Fpin > peakPin && Number.isFinite(Fpin)) { peakPin = Fpin; peakPinT = t; }
      }
      // spring moments about the pivot for the beam check
      mech.elements.forEach((e, ei) => {
        if ((e.kind === 'spring' || e.kind === 'cord' || e.kind === 'piston') && e.b.body === arm.id && elEnds[ei]) {
          const [pa, pb] = elEnds[ei]!;
          const d = sub(pb, pa);
          const l = len(d) || 1;
          const F = scl(d, -elLoads[ei]! / l);
          const M = Math.abs(dot(cross(sub(pb, pivotW), F), [0, 0, 1]));
          if (M > peakRootM) { peakRootM = M; peakRootT = t; }
        }
      });
    }

    // ---- chassis stability
    if (chassis) {
      const { p, q } = pose(chassis);
      const up = rotateVec(q, [0, 1, 0]);
      const tilt = Math.acos(Math.max(-1, Math.min(1, up[1])));
      maxTilt = Math.max(maxTilt, tilt);
      if (tilt > (50 * Math.PI) / 180 && !tipped) {
        tipped = true;
        ev({ t, kind: 'tip', label: `Chassis tipped over (${((tilt * 180) / Math.PI).toFixed(0)}°)`, partId: 'deck', value: tilt, unit: 'rad' });
      }
      let anyLift = false;
      for (const w of wheels) {
        const c = addv(p, rotateVec(q, w.offset));
        const r = w.shape.kind === 'cylinder' ? w.shape.radius : 0.03;
        if (c[1] - r > 0.002) anyLift = true;
      }
      if (anyLift) {
        liftTime += dt;
        if (!lifted) ev({ t, kind: 'chassis-lift', label: 'Wheel lifted off the ground', partId: 'deck' });
      }
      lifted = anyLift;
    }

    // ---- cloth
    if (cloth && pay) {
      if (releaseT === null || clothStart < 0) {
        cloth.setFromRigid(vv(pay.rb.translation()), pose(pay).q, vv(pay.rb.linvel()), vv(pay.rb.angvel()));
      } else {
        if (cloth.attached) cloth.attached = false;
        cloth.step(dt, env.gravity, env.airDensity, env.wind, env.groundFriction * 1.2, 2);
      }
      if (record && step % clothEvery === 0) clothFrames.push(new Float32Array(cloth.x));
    }

    // ---- flight bookkeeping
    if (pay && releaseT !== null) {
      const c: V = cloth && !cloth.attached ? cloth.centroid() : worldCom(pay);
      peakY = Math.max(peakY, c[1]);
      if (landT === null) {
        let landed = false;
        if (cloth && !cloth.attached) landed = cloth.minY() < cloth.thickness;
        else for (const pc of payCols) if (contactForce(groundCol, pc).n > 0) landed = true;
        if (landed && t > releaseT + 0.03) {
          landT = t;
          ev({ t, kind: 'payload-land', label: `Blanket touched down ${((c[0] - pivotW[0]) * 1000).toFixed(0)} mm out`, partId: 'payload', value: c[0] - pivotW[0], unit: 'm' });
        }
      }
      const speed = cloth && !cloth.attached ? cloth.maxSpeed() : len(vv(pay.rb.linvel()));
      if (landT !== null && speed < 0.08) {
        settledSince ??= t;
      } else settledSince = null;
      landPos = c;
    }

    // ---- energy ledger
    const L = ledger();
    lastLedger = L;
    const Etot = L.ke + L.pe + L.el - L.input + L.loss;
    E0 ??= Etot;
    const residual = Etot - E0;
    const ft = camDropT ?? fireTime;
    if (ft !== null && Math.abs(t - ft - dt) < dt / 2) {
      residualAtFire = residual;
      storedAtFire = L.el;
      inputAtFire = L.input;
      peAtFire = L.pe;
      peNonPayloadAtFire = 0;
      for (const b of bodies.values()) if (b.dynamic && b !== pay) peNonPayloadAtFire += b.mp.mass * env.gravity * worldCom(b)[1];
    }
    // conservative window: after firing, before any impact, release or wheel lift-off
    if (ft !== null && t > ft + dt && (firstImpact === null || t < firstImpact) && releaseT === null && liftTime === 0 && !latches.has('clutch')) {
      peakKE = Math.max(peakKE, L.ke);
      peDrop = Math.max(peDrop, Math.abs(peAtFire - L.pe));
      driftRef = Math.max(driftRef, storedAtFire, peakKE, peDrop, L.input, 0.05);
      driftAbs = Math.max(driftAbs, Math.abs(residual - residualAtFire));
      driftMax = driftAbs / driftRef;
    }

    // ---- record
    if (record && step % recordEvery === 0 && frame < maxFrames) {
      let k = frame * nb * 7;
      for (const b of mech.bodies) {
        const rt = bodies.get(b.id)!;
        const { p, q } = pose(rt);
        posesBuf.set([p[0], p[1], p[2], q[0], q[1], q[2], q[3]], k);
        k += 7;
      }
      k = frame * ne * 7;
      for (let ei = 0; ei < ne; ei++) {
        const ends = elEnds[ei];
        if (ends) elBuf.set([...ends[0], ...ends[1], elLoads[ei] ?? 0], k);
        k += 7;
      }
      const motor = [...motors.values()][0];
      const latch = [...latches.values()].find((l) => l.el.pivotJoint);
      const pv = pay ? vv(pay.rb.linvel()) : [0, 0, 0];
      const pc = pay ? (cloth && !cloth.attached ? cloth.centroid() : worldCom(pay)) : [0, 0, 0];
      const vals: Record<string, number> = {
        t,
        armAngle: phi0 + (pivotJ?.angle ?? 0),
        armOmega: pivotJ?.omega ?? 0,
        tilt: chassis ? Math.acos(Math.max(-1, Math.min(1, rotateVec(pose(chassis).q, [0, 1, 0])[1]))) : 0,
        payX: pc[0]!, payY: pc[1]!, payZ: pc[2]!, payV: len(pv as V),
        ke: L.ke, pe: L.pe - (E0 !== null ? 0 : 0), elastic: L.el, input: L.input, losses: L.loss, residual,
        motorCurrent: motor?.current ?? 0, motorSpeed: motor?.speed ?? 0,
        pinForce: peakPinT === t ? peakPin : 0,
        latchLoad: latch?.load ?? 0,
        stopForce: stopContact ? peakStop : 0,
      };
      for (const c of chanNames) chans[c]![frame] = vals[c]!;
      frame++;
    }

    if ((opts.stopWhenSettled ?? true) && settledSince !== null && t - settledSince > 0.25 && releaseT !== null && t > releaseT + 0.4) break;
    if (!pay && opts.stopWhenSettled === false) continue;
  }

  // ---------------------------------------------------------------- post-processing
  const stresses: PartStress[] = [];
  const pla = MATERIALS.PLA;
  const steel = MATERIALS.steel;
  const findPart = (id: string) => partInfo.get(id)?.part;
  const armBeam = findPart('arm-beam');
  const infill = armBeam?.infill ?? 1;
  const printAllow = (m = pla) => m.yield * 0.55 * (0.6 + 0.4 * infill);
  if (armBeam && armBeam.shape.kind === 'box') {
    const W = armBeam.shape.size[1], T = armBeam.shape.size[2];
    const sigma = (6 * peakRootM) / (T * W * W);
    stresses.push({ partId: 'arm-beam', name: armBeam.name, stress: sigma, allowable: printAllow(), safetyFactor: printAllow() / Math.max(sigma, 1), mode: 'bending at stop section (distributed inertia beam model)' });
  } else if (armBeam) {
    warnings.push({ id: 'beam-cad', label: 'Arm bending check', status: 'skipped', detail: 'Uploaded arm geometry has no simple beam section; bending check skipped.' });
  }
  const pj = mech.joints.find((j) => j.id === roles.pivotJoint);
  if (pj) {
    const d = pj.pinDiameter;
    const tau = peakPin / (2 * Math.PI * (d / 2) ** 2);
    const allowS = 0.577 * MATERIALS[pj.pinMaterial].yield;
    stresses.push({ partId: 'pivot-pin', name: `Pivot pin Ø${(d * 1000).toFixed(0)} mm`, stress: tau, allowable: allowS, safetyFactor: allowS / Math.max(tau, 1), mode: 'double shear' });
    const hub = findPart('arm-hub');
    if (hub && hub.shape.kind === 'cylinder') {
      const sb = peakPin / (d * hub.shape.length);
      const allowB = pla.yield * 0.5;
      stresses.push({ partId: 'arm-hub', name: 'Arm hub bore', stress: sb, allowable: allowB, safetyFactor: allowB / Math.max(sb, 1), mode: 'bearing on printed bore' });
    }
    const tower = findPart('tower-l');
    if (tower && tower.shape.kind === 'box') {
      const h = tower.shape.size[1], b = tower.shape.size[0], tt = tower.shape.size[2];
      const sigma = ((peakPin / 2) * h * (b / 2)) / ((tt * b ** 3) / 12);
      const allow = printAllow();
      stresses.push({ partId: 'tower-l', name: 'Pivot towers', stress: sigma, allowable: allow, safetyFactor: allow / Math.max(sigma, 1), mode: 'bending at tower base' });
    }
  }
  const tray = findPart('tray-floor');
  if (tray && tray.shape.kind === 'box') {
    const [Lt, tt, wt] = tray.shape.size;
    const M = (peakTray / 2) * (wt / 4);
    const sigma = (M * (tt / 2)) / ((Lt * tt ** 3) / 12);
    stresses.push({ partId: 'tray-floor', name: tray.name, stress: sigma, allowable: printAllow(), safetyFactor: printAllow() / Math.max(sigma, 1), mode: 'plate bending under blanket load' });
  }
  const stopP = findPart('stop');
  const stopEl = mech.elements.find((e) => e.kind === 'stop');
  if (stopP && stopEl && stopEl.kind === 'stop') {
    const sigma = peakStop / stopEl.padArea;
    const allow = MATERIALS.TPU.yield * 0.3;
    stresses.push({ partId: 'stop', name: stopP.name, stress: sigma, allowable: allow, safetyFactor: allow / Math.max(sigma, 1), mode: 'compression on impact' });
  }
  for (const l of latches.values()) {
    if (l.el.mode !== 'hold' || l.el.capacity >= 1e8) continue;
    stresses.push({ partId: l.el.partId ?? l.el.id, name: l.el.label, stress: l.peakLoad, allowable: l.el.capacity, safetyFactor: l.el.capacity / Math.max(l.peakLoad, 1e-6), mode: 'holding force vs capacity' });
  }
  for (const c of cords.values()) {
    const cap = 300; // braided 1 mm cord break load ≈ 300 N
    stresses.push({ partId: c.el.partId ?? c.el.id, name: c.el.label, stress: c.peak, allowable: cap, safetyFactor: cap / Math.max(c.peak, 1e-6), mode: 'tension vs break load' });
  }
  void steel;
  const minSF = stresses.length ? Math.min(...stresses.map((s) => s.safetyFactor)) : NaN;
  for (const s of stresses)
    if (s.safetyFactor < 1) ev({ t: s.partId === 'arm-beam' ? peakRootT : peakPinT, kind: 'part-overload', label: `${s.name} overloaded (SF ${s.safetyFactor.toFixed(2)}, ${s.mode})`, partId: s.partId, value: s.safetyFactor });

  const jammed = [...latches.values()].some((l) => l.jammed) || [...cords.values()].some((c) => c.jammed);
  const motorStall = [...motors.values()].some((m) => m.stalled);
  const stalled = jammed || motorStall || (mech.payload !== undefined && releaseT === null);
  const land = landPos ?? (pay ? worldCom(pay) : null);
  const target = env.target;
  const range = land ? land[0] - pivotW[0] : NaN;
  const targetError = land ? Math.hypot(land[0] - target.x, land[2] - target.z) : NaN;
  const printed = [...partInfo.values()].filter((p) => p.part.printed && p.part.role !== 'payload');
  const filament = printed.reduce((s, p) => s + p.mass, 0);
  const finalTilt = chassis ? Math.acos(Math.max(-1, Math.min(1, rotateVec(pose(chassis).q, [0, 1, 0])[1]))) : 0;
  if (finalTilt > (30 * Math.PI) / 180) tipped = true;

  const ft0 = camDropT ?? fireTime;
  const metrics: Metrics = {
    range,
    targetError,
    lateral: land ? Math.abs(land[2] - target.z) : NaN,
    launchSpeed: releaseT !== null ? len(releaseV) : 0,
    launchAngle: releaseT !== null ? Math.atan2(releaseV[1], Math.hypot(releaseV[0], releaseV[2])) : NaN,
    peakHeight: Number.isFinite(peakY) ? peakY : NaN,
    flightTime: releaseT !== null && landT !== null ? landT - releaseT : NaN,
    coverage: cloth && !cloth.attached ? cloth.coverage() : NaN,
    maxTilt,
    hopTime: liftTime,
    tipped: tipped ? 1 : 0,
    minSafetyFactor: minSF,
    peakPinForce: peakPin,
    storedEnergy: energyInAtRelease,
    payloadEnergy: releasePayloadKE,
    efficiency: releaseT !== null && energyInAtRelease > 1e-6 ? Math.min(1, releasePayloadKE / energyInAtRelease) : NaN,
    releaseTime: releaseT ?? NaN,
    stalled: stalled ? 1 : 0,
    energyDrift: ft0 === null || latches.has('clutch') ? NaN : driftMax,
    dragLoss: cloth && !cloth.attached ? cloth.dragWork : payloadDragLoss,
    filamentGrams: filament,
    printHours: (filament * 1000) / 11 + 0.25,
    cost: filament * 1000 * 0.022,
    success: land && !stalled && !tipped && (Number.isNaN(minSF) || minSF >= 1) && targetError <= target.radius ? 1 : 0,
  };

  const checks: CheckStatus[] = [];
  const ft = camDropT ?? fireTime;
  if (ft === null) checks.push({ id: 'energy', label: 'Energy ledger', status: 'skipped', detail: 'Mechanism never fired, so there is no conservative phase to check.' });
  else if (latches.get('clutch')) checks.push({ id: 'energy', label: 'Energy ledger', status: 'skipped', detail: 'Clutch engagement is an impulsive (inelastic) event at fire time; drift check needs a conservative phase.' });
  else checks.push({ id: 'energy', label: 'Energy ledger', status: driftMax > 0.02 ? 'warn' : 'pass', detail: `Drift ${(driftMax * 100).toFixed(2)}% of the energy in play during the free swing (limit 2%; window ends at the first impact, release or wheel lift-off). Later losses are attributed to contacts.` });
  checks.push({ id: 'structure', label: 'Structural check', status: Number.isNaN(minSF) ? 'skipped' : minSF < 1 ? 'fail' : minSF < 1.5 ? 'warn' : 'pass', detail: Number.isNaN(minSF) ? 'No load-bearing parts recognised.' : `Minimum safety factor ${minSF.toFixed(2)} (${stresses.reduce((a, b) => (a.safetyFactor < b.safetyFactor ? a : b)).name}).` });
  if (chassis) checks.push({ id: 'stability', label: 'Chassis stability', status: tipped ? 'fail' : liftTime > 0.02 ? 'warn' : 'pass', detail: `Max tilt ${((maxTilt * 180) / Math.PI).toFixed(1)}°, wheels airborne ${(liftTime * 1000).toFixed(0)} ms.` });
  if (mech.payload) checks.push({ id: 'release', label: 'Release', status: stalled ? 'fail' : 'pass', detail: stalled ? (jammed ? 'Release actuator jammed.' : motorStall ? 'Motor stalled.' : 'Payload never left the arm.') : `Released at ${releaseT?.toFixed(3)} s.` });
  if (mech.payload?.kind === 'blanket') checks.push({ id: 'cloth', label: 'Cloth payload', status: cloth ? 'pass' : 'skipped', detail: cloth ? '20×20 XPBD cloth with shielded aerodynamic pressure after release.' : 'Point-mass payload for batch runs (cloth disabled); coverage not computed.' });
  checks.push({ id: 'aero', label: 'Aerodynamics', status: env.airDensity > 0 ? 'pass' : 'skipped', detail: env.airDensity > 0 ? `Quadratic drag, ρ = ${env.airDensity} kg/m³, wind ${env.wind.map((w) => w.toFixed(1)).join('/')} m/s.` : 'Air density set to zero (vacuum run).' });
  checks.push(...warnings);

  const assumptions = [
    ...mech.assumptions,
    `Fixed ${Math.round(1 / dt)} Hz step (Rapier ${RAPIER.version()}), ${SUBSTEPS} solver substeps, predictive (β = ${BETA.toFixed(3)}) force evaluation for energy-consistent springs.`,
    'Joint reaction from Newton–Euler on the arm; beam/pin stresses from closed-form section formulas.',
    'Printed-part allowable = 55% of bulk yield × infill factor (layer adhesion).',
  ];

  world.free();
  const wallMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const trace: Trace | undefined = record
    ? {
        dt: dt * recordEvery,
        frames: frame,
        bodyIds: mech.bodies.map((b) => b.id),
        poses: posesBuf.slice(0, frame * nb * 7),
        channels: Object.fromEntries(Object.entries(chans).map(([k, v]) => [k, v.slice(0, frame)])),
        elementIds: mech.elements.map((e) => e.id),
        elementKinds: mech.elements.map((e) => e.kind),
        elements: elBuf.slice(0, frame * ne * 7),
        cloth: cloth && clothFrames.length
          ? (() => {
              const flat = new Float32Array(clothFrames.length * cloth.count * 3);
              clothFrames.forEach((f, i) => flat.set(f, i * cloth.count * 3));
              return { n: cloth.n, dt: dt * clothEvery, frames: clothFrames.length, startTime: dt * clothEvery, positions: flat, tris: cloth.tris };
            })()
          : undefined,
      }
    : undefined;
  void lastLedger;
  return { metrics, events: events.sort((a, b) => a.t - b.t), checks, stresses, assumptions, trace, bodies: visuals, landing: land ? { x: land[0], z: land[2] } : null, steps: step, simTime: t, wallMs, payloadModel: cloth ? 'cloth' : 'point' };
}

// ---------------------------------------------------------------- spring law
const STIFFEN = 2;
export function springForce(k: number, s: number, rest: number, stiffenAt: number): number {
  if (stiffenAt <= 0 || rest <= 0) return k * s;
  const s0 = (stiffenAt - 1) * rest;
  if (s <= s0) return k * s;
  const u = (s - s0) / rest;
  return k * s * (1 + STIFFEN * u * u);
}
export function springEnergy(k: number, s: number, rest: number, stiffenAt: number): number {
  const base = 0.5 * k * s * s;
  if (stiffenAt <= 0 || rest <= 0) return base;
  const s0 = (stiffenAt - 1) * rest;
  if (s <= s0) return base;
  const u = s - s0;
  return base + ((k * STIFFEN) / (rest * rest)) * (u ** 4 / 4 + (s0 * u ** 3) / 3);
}
