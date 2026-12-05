import { z } from 'zod';

/** All quantities are SI (m, kg, s, N, rad) unless the field name says otherwise. */
export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3>;
export const Quat = z.tuple([z.number(), z.number(), z.number(), z.number()]); // x y z w
export type Quat = z.infer<typeof Quat>;

export const Source = z.enum(['simulated', 'measured', 'ai_estimate']);
export type Source = z.infer<typeof Source>;

export const MaterialName = z.enum(['PLA', 'PETG', 'ABS', 'TPU', 'aluminium', 'steel', 'rubber', 'fabric', 'electronics', 'plywood']);
export type MaterialName = z.infer<typeof MaterialName>;

export interface MaterialProps {
  density: number; // kg/m^3 (solid)
  yield: number; // Pa
  E: number; // Pa
  friction: number;
  restitution: number;
  printable: boolean;
  look: 'matte' | 'metal' | 'rubber' | 'fabric' | 'pcb' | 'wood';
}

export const MATERIALS: Record<MaterialName, MaterialProps> = {
  PLA: { density: 1240, yield: 50e6, E: 3.5e9, friction: 0.45, restitution: 0.3, printable: true, look: 'matte' },
  PETG: { density: 1270, yield: 45e6, E: 2.1e9, friction: 0.45, restitution: 0.35, printable: true, look: 'matte' },
  ABS: { density: 1040, yield: 40e6, E: 2.2e9, friction: 0.45, restitution: 0.35, printable: true, look: 'matte' },
  TPU: { density: 1210, yield: 8e6, E: 0.05e9, friction: 0.9, restitution: 0.6, printable: true, look: 'rubber' },
  aluminium: { density: 2700, yield: 240e6, E: 69e9, friction: 0.4, restitution: 0.4, printable: false, look: 'metal' },
  steel: { density: 7850, yield: 350e6, E: 200e9, friction: 0.4, restitution: 0.4, printable: false, look: 'metal' },
  rubber: { density: 1100, yield: 15e6, E: 0.01e9, friction: 0.95, restitution: 0.5, printable: false, look: 'rubber' },
  fabric: { density: 400, yield: 20e6, E: 0.5e9, friction: 0.7, restitution: 0.05, printable: false, look: 'fabric' },
  electronics: { density: 1800, yield: 30e6, E: 10e9, friction: 0.5, restitution: 0.2, printable: false, look: 'pcb' },
  plywood: { density: 600, yield: 30e6, E: 8e9, friction: 0.5, restitution: 0.3, printable: false, look: 'wood' },
};

export const Shape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('box'), size: Vec3 }),
  /** Cylinder along local Y. */
  z.object({ kind: z.literal('cylinder'), radius: z.number().positive(), length: z.number().positive() }),
  z.object({ kind: z.literal('sphere'), radius: z.number().positive() }),
  /** Closed 2D profile in local XY, extruded symmetrically along local Z. */
  z.object({ kind: z.literal('extrusion'), profile: z.array(z.tuple([z.number(), z.number()])).min(3), depth: z.number().positive() }),
  /** Arbitrary triangle mesh (uploaded CAD), referenced by id in Mechanism.meshes. */
  z.object({ kind: z.literal('mesh'), meshId: z.string(), scale: z.number().positive().default(1) }),
]);
export type Shape = z.infer<typeof Shape>;

export const PartRole = z.enum(['chassis', 'wheel', 'tower', 'arm', 'tray', 'hook', 'stop', 'payload', 'flywheel', 'cam', 'counterweight', 'piston', 'bracket', 'electronics', 'custom']);
export type PartRole = z.infer<typeof PartRole>;

export const Part = z.object({
  id: z.string(),
  name: z.string(),
  role: PartRole,
  shape: Shape,
  material: MaterialName,
  /** 0..1, only meaningful for printed parts. */
  infill: z.number().min(0).max(1).default(1),
  printed: z.boolean().default(false),
  /** Pose relative to its body frame. */
  offset: Vec3.default([0, 0, 0]),
  rotation: Quat.default([0, 0, 0, 1]),
  /** For COTS parts whose mass is known (servo, battery). Overrides mesh-derived mass. */
  massOverride: z.number().positive().optional(),
  collide: z.boolean().default(true),
  cots: z.string().optional(),
});
export type Part = z.infer<typeof Part>;

export const Body = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['dynamic', 'fixed']).default('dynamic'),
  role: PartRole,
  position: Vec3,
  rotation: Quat.default([0, 0, 0, 1]),
  linvel: Vec3.optional(),
  angvel: Vec3.optional(),
  parts: z.array(Part).min(1),
  /** Apply quadratic aerodynamic drag to this body. */
  aero: z.object({ cd: z.number().positive(), area: z.number().positive().optional() }).optional(),
});
export type Body = z.infer<typeof Body>;

export const Joint = z.object({
  id: z.string(),
  kind: z.enum(['revolute', 'fixed', 'prismatic']),
  a: z.string(),
  b: z.string(),
  /** World-space anchor at t = 0. */
  anchor: Vec3,
  axis: Vec3.default([0, 0, 1]),
  limits: z.tuple([z.number(), z.number()]).optional(),
  /** Pin used for stress check. */
  pinDiameter: z.number().positive().default(0.005),
  pinMaterial: MaterialName.default('steel'),
  /** Viscous joint friction, N·m·s/rad. */
  damping: z.number().nonnegative().default(0),
});
export type Joint = z.infer<typeof Joint>;

const Anchor = z.object({ body: z.string(), point: Vec3 });

export const Element = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('spring'), id: z.string(), label: z.string(), a: Anchor, b: Anchor,
    /** Per strand, N/m. */
    k: z.number().nonnegative(), rest: z.number().nonnegative(), damping: z.number().nonnegative().default(0),
    count: z.number().int().positive().default(1),
    /** Bands and cords only pull. */
    tensionOnly: z.boolean().default(false),
    /** Progressive stiffening of rubber beyond this stretch ratio (0 = linear). */
    stiffenAt: z.number().nonnegative().default(0),
  }),
  z.object({ kind: z.literal('torsion'), id: z.string(), label: z.string(), joint: z.string(), k: z.number().nonnegative(), restAngle: z.number(), damping: z.number().nonnegative().default(0) }),
  z.object({ kind: z.literal('cord'), id: z.string(), label: z.string(), a: Anchor, b: Anchor, length: z.number().positive(), k: z.number().positive(), damping: z.number().nonnegative().default(0), active: z.boolean().default(true),
    /** Servo that drops the cord loop (jams if friction torque exceeds stall). */
    releaseServo: z.object({ stallTorque: z.number().nonnegative(), friction: z.number().nonnegative(), pinRadius: z.number().nonnegative() }).optional(),
    partId: z.string().optional() }),
  z.object({
    kind: z.literal('motor'), id: z.string(), label: z.string(), joint: z.string(),
    stallTorque: z.number().positive(), noLoadSpeed: z.number().positive(), gearRatio: z.number().positive().default(1),
    efficiency: z.number().min(0).max(1).default(0.8), voltage: z.number().positive().default(7.4), resistance: z.number().positive().default(1.2),
    /** Armature inertia (kg·m²); reflected to the output as J·G². */
    rotorInertia: z.number().nonnegative().default(3e-6),
  }),
  z.object({
    kind: z.literal('latch'), id: z.string(), label: z.string(), a: z.string(), b: z.string(), anchor: Vec3,
    mode: z.enum(['hold', 'engage']).default('hold'),
    /** Revolute joint whose load the latch carries (to compute holding force). */
    pivotJoint: z.string().optional(),
    /** Distance from pivot to latch point. */
    leverArm: z.number().positive().default(0.05),
    /** Holding force above which the latch slips (premature release). */
    capacity: z.number().positive().default(1e9),
    /** Release actuator. */
    servoStallTorque: z.number().nonnegative().default(0),
    friction: z.number().nonnegative().default(0.3),
    pinRadius: z.number().nonnegative().default(0.004),
    /** Optional automatic release when the pivot joint passes this angle (rad). */
    releaseAngle: z.number().optional(),
    partId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('piston'), id: z.string(), label: z.string(), a: Anchor, b: Anchor,
    bore: z.number().positive(), pressure: z.number().positive(), stroke: z.number().positive(), deadLength: z.number().positive().default(0.01), gamma: z.number().default(1.4),
    triggered: z.boolean().default(false),
  }),
  /** Compliant hard stop (bumper) on a revolute joint: one-sided spring–dashpot tuned to a restitution. */
  z.object({
    kind: z.literal('stop'), id: z.string(), label: z.string(), joint: z.string(),
    /** Joint angle (relative) at first contact; the stop acts when the joint moves past it away from 0. */
    angle: z.number(),
    k: z.number().positive(), restitution: z.number().min(0).max(1).default(0.3),
    /** Contact point on body b (local), used for force direction and pad stress. */
    point: Vec3, padArea: z.number().positive().default(9e-4), partId: z.string().optional(),
  }),
  z.object({
    kind: z.literal('cam'), id: z.string(), label: z.string(), camJoint: z.string(), followerJoint: z.string(),
    /** Follower angle at cam start / cam drop angle (rad of cam rotation). */
    cockAngle: z.number(), startAngle: z.number(), dropAngle: z.number(), k: z.number().positive(),
  }),
]);
export type Element = z.infer<typeof Element>;

export const ControlAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('motor'), target: z.string(), duty: z.number().min(-1).max(1) }),
  z.object({ type: z.literal('latch'), target: z.string(), action: z.enum(['release', 'engage']) }),
  z.object({ type: z.literal('piston'), target: z.string() }),
  z.object({ type: z.literal('cord'), target: z.string(), action: z.literal('cut') }),
]);
export type ControlAction = z.infer<typeof ControlAction>;

export const Transition = z.object({
  to: z.string(),
  after: z.number().nonnegative().optional(),
  when: z.object({ signal: z.string(), op: z.enum(['>', '<']), value: z.number() }).optional(),
});
export const ControlState = z.object({ name: z.string(), actions: z.array(ControlAction).default([]), transitions: z.array(Transition).default([]) });
export const ControlProgram = z.object({ initial: z.string(), states: z.array(ControlState).min(1) });
export type ControlProgram = z.infer<typeof ControlProgram>;
export type ControlState = z.infer<typeof ControlState>;

export const Environment = z.object({
  gravity: z.number().default(9.81),
  airDensity: z.number().nonnegative().default(1.204),
  wind: Vec3.default([0, 0, 0]),
  groundFriction: z.number().default(0.6),
  groundRestitution: z.number().default(0.1),
  target: z.object({ x: z.number(), z: z.number(), radius: z.number().positive() }).default({ x: 3, z: 0, radius: 0.6 }),
  duration: z.number().positive().default(3.5),
  dt: z.number().positive().default(0.001),
});
export type Environment = z.infer<typeof Environment>;

export const PayloadSpec = z.object({
  kind: z.enum(['blanket', 'rigid']),
  bodyId: z.string(),
  mass: z.number().positive(),
  /** Unfolded side length (blanket) in m. */
  size: z.number().positive(),
  /** Drag coefficient for the folded bundle / rigid body. */
  cd: z.number().positive(),
  holder: z.discriminatedUnion('type', [
    z.object({ type: z.literal('tray'), bodyId: z.string() }),
    z.object({ type: z.literal('hook'), latchId: z.string() }),
  ]),
});
export type PayloadSpec = z.infer<typeof PayloadSpec>;

export const MeshData = z.object({ positions: z.array(z.number()), indices: z.array(z.number().int()) });
export type MeshData = z.infer<typeof MeshData>;

export const Mechanism = z.object({
  bodies: z.array(Body),
  joints: z.array(Joint),
  elements: z.array(Element),
  payload: PayloadSpec.optional(),
  control: ControlProgram,
  env: Environment,
  meshes: z.record(z.string(), MeshData).default({}),
  /** Body ids that pivot the main arm and represent the chassis (for metrics). */
  roles: z
    .object({
      chassis: z.string().optional(),
      arm: z.string().optional(),
      pivotJoint: z.string().optional(),
      /** Absolute arm angle (rad, about +z from +x) when the pivot joint angle is 0. */
      armAngle0: z.number().optional(),
      stopAngle: z.number().optional(),
      armLength: z.number().optional(),
      pivot: Vec3.optional(),
    })
    .default({}),
  /** Free-text modelling assumptions shown with every result. */
  assumptions: z.array(z.string()).default([]),
});
export type Mechanism = z.infer<typeof Mechanism>;
