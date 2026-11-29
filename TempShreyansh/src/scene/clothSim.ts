import * as THREE from "three";

export interface BlanketClothSim {
  resetOverhead: (liftY?: number) => void;
  step: (dt: number, releaseProgress: number) => void;
  writeToGeometry: (geo: THREE.PlaneGeometry) => void;
  getCenterHeight: () => number;
}

// ---------------------------------------------------------------------------
// Analytic Kitchen Collision Constants (meters, rig-local coordinates)
// ---------------------------------------------------------------------------
export const FLOOR_Y = 0.0038;

// Flush-mounted recessed induction cooktop (0.40 x 0.36 m, glass top at y = 0.005 m; tight 0.0068 m collision plane)
const PLINTH_HALF_X = 0.203;
const PLINTH_HALF_Z = 0.183;
export const PLINTH_TOP_Y = 0.0068;
const PLINTH_CORNER_R = 0.006;
const PLINTH_TOP_BEVEL = 0.001;
const PLINTH_INNER_X = PLINTH_HALF_X - PLINTH_CORNER_R;
const PLINTH_INNER_Z = PLINTH_HALF_Z - PLINTH_CORNER_R;
const PLINTH_BEVEL_Y = PLINTH_TOP_Y - PLINTH_TOP_BEVEL;
const PLINTH_TOP_BEVEL_SQ = PLINTH_TOP_BEVEL * PLINTH_TOP_BEVEL;

// Commercial stainless skillet (Ø 0.223 m visual, wall height 0.068 m, lip y = 0.073 m;
// collider SKILLET_R = 0.118, rim height 0.0748 m, 7.5 mm rounded bevel — exported for tests/clothSim.test.ts)
export const SKILLET_R = 0.118;
export const SKILLET_RIM_Y = 0.0748;
export const SKILLET_CENTER_Y = 0.0732;
export const SKILLET_RIM_BEVEL = 0.0075;
export const SKILLET_CORE_R = SKILLET_R - SKILLET_RIM_BEVEL;
export const SKILLET_BEVEL_Y = SKILLET_RIM_Y - SKILLET_RIM_BEVEL;
export const SKILLET_BASE_R = 0.1145;

// Smooth C1 tangent-matched rolled-lip skillet fillet strictly enclosing both the exported test
// envelope and the visual stainless skillet (lip r = 0.1122 m, y = 0.0730 m) + 1.8 mm shell half-thickness.
// Exact resolution-aware circular & diagonal bevel-chord sagitta padding is added inside createBlanketClothSim()
// so vertices AND inner-shell triangle chords never clip the chrome lip at 20-seg mobile or 24-seg desktop
// while hugging the rolled rim tightly with zero floating shadow gap.
const EFF_SKILLET_R = SKILLET_R + 0.00075;
const EFF_RIM_Y = SKILLET_RIM_Y + 0.00175;
const EFF_BEVEL_R = 0.0064;
const EFF_BASE_R = SKILLET_BASE_R + 0.00018;
const CENTER_PROBE_RADIUS_SQ = 0.08 * 0.08;

// C1 zero-cliff flat-topped stadium handle capsule aligned with the riveted All-Clad stainless handle
// (angled at -2.48 rad -> (-0.79, 0, +0.61), pitched upward 0.26 rad / 15° matching handleArm.rotation.z;
// flat central crown across the concave U-trough's raised side rails + C1 elliptical side roll-off
// contours the Y-forked bolster saddle, rivets, and shaft with >=1.5 mm inner-shell chord clearance)
const HANDLE_ANGLE = -2.48;
const HANDLE_COS = Math.cos(HANDLE_ANGLE);
const HANDLE_SIN = -Math.sin(HANDLE_ANGLE);
const HANDLE_REF_ALONG = 0.112;
const HANDLE_TIP_ALONG = 0.242;
const HANDLE_INV_SPAN = 1 / (HANDLE_TIP_ALONG - HANDLE_REF_ALONG);
const HANDLE_TIP_CAP_R = 0.015;
const HANDLE_INV_TIP_CAP_R = 1 / HANDLE_TIP_CAP_R;
const HANDLE_START_ALONG = HANDLE_REF_ALONG - HANDLE_TIP_CAP_R;
const HANDLE_END_ALONG = HANDLE_TIP_ALONG + HANDLE_TIP_CAP_R;
const HANDLE_CENTER_Y0 = 0.0604;
const HANDLE_CENTER_DY = 0.0340;
const HANDLE_SWEEP_Y = 0.0021;
const HANDLE_FLAT_LAT = 0.0058;
const HANDLE_RX_BASE = 0.0204;
const HANDLE_RX_TAPER = 0.0030;
const HANDLE_RY_TOP = 0.0078;
const HANDLE_RY_BOT = 0.0065;
// Conservative world-XZ bounding box around the tilted handle capsule (skips handle math for ~96% of vertices)
const HANDLE_BBOX_MAX_X = -0.042;
const HANDLE_BBOX_MIN_Z = 0.018;

// Rear kitchen backsplash cove guard (cove fillet at world z = 0.702 => rig-local z = 0.242)
const BACKSPLASH_MAX_Z = 0.235;
// Subtle drop compensation balances asymmetric handle-neck lift (-X, +Z) so front-left & front-right
// pull-tab flanks settle symmetrically around the skillet rim without needing a step-1 clamp Z-jump
const CLOTH_CENTER_X = -0.0012;
const CLOTH_CENTER_Z = 0.0016;
// 45° rest-grid rotation so a flat scalloped hem edge faces the -135° hero camera
// (stopping around y ~= 0.036-0.039 m to expose 45-50% of the gleaming lower stainless skillet belly)
const CLOTH_YAW = Math.PI / 4;
const CLOTH_COS = Math.cos(CLOTH_YAW);
const CLOTH_SIN = Math.sin(CLOTH_YAW);

// ---------------------------------------------------------------------------
// Heavy Woven Fiberglass Verlet Tuning (aerodynamic billow, weighted hem, thermal settle)
// ---------------------------------------------------------------------------
const FIXED_DT = 1 / 150;
const GRAVITY = -9.81;
const GRAVITY_STEP_Y = GRAVITY * FIXED_DT * FIXED_DT;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 5;
// 6 symmetric Gauss-Seidel iterations (3 forward + 3 reverse structural passes) eliminate
// directional sweep bias, keep woven rim strain tight, and end on a collision projection pass.
const SOLVER_ITERATIONS = 6;

// Airborne descent -> progressive heavy-weave settle damping -> calm post-smother rest
const AIR_DAMPING_FREEFALL = 0.985;
const AIR_DAMPING_HORIZ_SETTLE = 0.938;
const AIR_DAMPING_VERT_SETTLE = 0.952;
const AIR_DAMPING_CALM = 0.805;
// Normal-aware contact damping: smooth brushed-stainless rollover -> firm Coulomb rest grip, zero bounce
const CONTACT_TOP_TANGENT_SLIP_INITIAL = 0.34;
const CONTACT_TOP_TANGENT_SLIP_SETTLED = 0.006;
const CONTACT_TOP_REBOUND_DAMP = 0.008;
const CONTACT_WALL_RADIAL_DAMP = 0.012;
const CONTACT_WALL_VERT_SLIP_INITIAL = 0.84;
const CONTACT_WALL_VERT_SLIP_SETTLED = 0.10;
const CONTACT_BEVEL_HORIZ_SLIP_INITIAL = 0.52;
const CONTACT_BEVEL_HORIZ_SLIP_SETTLED = 0.015;
const CONTACT_BEVEL_VERT_DAMP = 0.030;
const SLEEP_VEL_SQ_INITIAL = 1.6e-10;
const SLEEP_VEL_SQ_SETTLED = 4.0e-9;
const FREE_SLEEP_VEL_SQ = 9.0e-10;
// Static Coulomb friction threshold on flat top/cooktop contact (arrests slow asymmetric overhang creep)
const STATIC_FRICTION_TAN_SQ = 4.9e-8; // (0.22 mm/substep)^2
// Whole-cloth deterministic sleep: once settled past thermal cut-off & calm ramp and every vertex
// moves < 0.035 mm/substep for 6 consecutive substeps, step() early-outs in O(1) (~0 CPU).
const WHOLE_SLEEP_DISP_SQ = 1.225e-9;
const SLEEP_CONFIRM_SUBSTEPS = 6;
const SETTLE_DAMP_RAMP_STEPS = 54;
const THERMAL_DURATION_STEPS = 60;
const CALM_RAMP_STEPS = 26;
const THERMAL_PLUME_R_SQ = (EFF_SKILLET_R + 0.018) * (EFF_SKILLET_R + 0.018);
const INV_THERMAL_PLUME_R_SQ = 1 / THERMAL_PLUME_R_SQ;
const THERMAL_START_Y = EFF_RIM_Y + 0.088;
const INV_THERMAL_APPROACH_SPAN = 1 / (THERMAL_START_Y - SKILLET_CENTER_Y);

// Aerodynamic parachute billow & ground-effect cushion tuning during arm-release descent
// Calibrated for heavy ~450 g/m² woven EN 1869 mineral-fiber cloth (richer air-cushion weight,
// cleaner downward hem peel without outward lampshade flare on rim approach)
const AERO_DRAG_EDGE = 10.6;
const AERO_DRAG_DOME = 23.2;
const AERO_DRAG_CAP = 0.35;
const AERO_LATERAL_BILLOW = 0.044;
const AERO_BILLOW_FADE_TOP = 0.052;
const AERO_BILLOW_FADE_BOT = 0.014;
const INV_AERO_BILLOW_FADE_SPAN = 1 / (AERO_BILLOW_FADE_TOP - AERO_BILLOW_FADE_BOT);
const AERO_GROUND_CUSHION_Y = EFF_RIM_Y + 0.054;
const INV_AERO_GROUND_SPAN = 1 / 0.054;

// Heavy ~450 g/m² woven EN 1869 fiberglass stiffness: inextensible warp/weft, spatially graduated
// bias shear & anisotropic skirt bend (supple radial lip-wrap so the heavy hem hangs plumb against
// the tapered skillet wall + stiffer circumferential hem bend & cylinder-matched skip-2 overlock
// hem springs so excess perimeter forms crisp, broad woven corner folds without 3-cell accordion crimping)
const STIFF_STRUCTURAL = 0.995;
const STIFF_SHEAR_CORE = 0.50;
const STIFF_SHEAR_SKIRT = 0.35;
const STIFF_BEND_CORE = 0.25;
const STIFF_BEND_SKIRT_RADIAL = 0.115;
const STIFF_BEND_SKIRT_CIRC = 0.210;
const STIFF_BEND_HEM_SKIP2 = 0.108;
// Natural cylinder-wrap chord factor (sin(dTheta/2)/(dTheta/2) ~= 0.996 on R=0.118m, lightly eased to 0.980)
// for outer-hem skip-2 overlock stiffness: eliminates forced 3-cell accordion zig-zagging while giving
// the stitched fiberglass hem authentic weight, crisp corner folds, and fast deterministic settle parity
const HEM_SKIP2_REST_SQ_SCALE = 0.984 * 0.984;
// Reinforced stitched fiberglass hem & weighted pull-tab corners (lower invMass = heavier stitched hem)
const INNER_HEM_INV_MASS = 0.85;
const PERIMETER_INV_MASS = 0.70;
const CORNER_INV_MASS = 0.60;
// Graduated weighted-hem + radial corner gravity bias (heavy ~450 g/m² overlock binding & corners lead descent cleanly)
const INNER_HEM_GRAV_MUL = 1.04;
const PERIMETER_GRAV_MUL = 1.11;
const CORNER_GRAV_MUL = 1.14;
const RADIAL_SKIRT_GRAV_BIAS = 0.036;
const CORNER_GRAV_BIAS = 0.036;
// Subtle height-aware rim-hug wall entrainment on flared hanging skirt vertices during rollover
// (tracks the tapered skillet wall, attenuated to 0 over the handle bolster via rimHugMask,
// and tapers to exact zero by end of settle ramp so settled cloth rests naturally with zero bias)
const SKIRT_RIM_HUG_STRENGTH = 0.00150;

export const DEFAULT_BLANKET_SIZE = 0.266;
export const DEFAULT_SEGMENTS = 24;
const DEFAULT_LIFT_Y = 0.22;
const SPREADER_RELEASE_END = 0.045;
const SPREADER_CLAMP_HALF_X = 0.056;
const SPREADER_MAX_CLAMP_STEP_DY = 0.0034;
// Inner pan center threshold below rim bevel: skirt vertices (r > 0.05 m) push radially to wallR instead of popping upward
const SKIRT_RADIAL_GUARD_SQ = 0.05 * 0.05;

// Pre-packed Float64Array slot indices (eliminates V8 HeapNumber boxing across kernel call boundaries)
const CFG_COLLIDER_MAX_Y = 0;
const CFG_EFF_HANDLE_MAX_Y = 1;
const CFG_EFF_HANDLE_RX_BASE = 2;
const CFG_EFF_HANDLE_RY_TOP = 3;
const CFG_INV_HANDLE_RY_TOP = 4;
const CFG_INV_HANDLE_RY_BOT = 5;
const CFG_EFF_RIM_Y = 6;
const CFG_EFF_RIM_Y_GUARD = 7;
const CFG_EFF_SKILLET_R = 8;
const CFG_EFF_SKILLET_R_SQ = 9;
const CFG_EFF_CORE_R = 10;
const CFG_EFF_CORE_R_SQ = 11;
const CFG_INV_EFF_CORE_R_SQ = 12;
const CFG_EFF_BEVEL_Y = 13;
const CFG_EFF_BEVEL_R = 14;
const CFG_EFF_BEVEL_R_SQ = 15;
const CFG_EFF_CAVITY_DEPTH = 16;
const CFG_EFF_BASE_R = 17;
const CFG_EFF_WALL_DR = 18;
const CFG_INV_EFF_WALL_SPAN_Y = 19;
const CFG_RIM_WRAP_INNER_R_SQ = 20;
const CFG_RIM_WRAP_OUTER_R_SQ = 21;
const CFG_RIM_WRAP_MIN_Y = 22;
const CFG_INV_RIM_EDGE = 23;
const CFG_INV_Y_BAND = 24;
const CFG_HUG_BASE_R = 25;
const CFG_HUG_MIN_R_SQ = 26;
const CFG_HUG_TOP_Y = 27;
const CFG_LEN = 28;

const ST_ACCUM = 0;
const ST_OVERHEAD_Y = 1;
const ST_CENTER_HEIGHT = 2;
const ST_MIN_POS_Y = 3;
const ST_MAX_POS_Z = 4;
const ST_DAMP_H = 5;
const ST_DAMP_V = 6;
const ST_RIM_HUG_W = 7;
const ST_SETTLE_EASE = 8;
const ST_CALM_EASE = 9;
const ST_THERMAL_ENV = 10;
const ST_T_SEC = 11;
const ST_MAX_DISP_SQ = 12;
const ST_RELEASE_P = 13;
const ST_LEN = 14;

// ---------------------------------------------------------------------------
// Module-Scope Monomorphic Float64 Kernels (full TurboFan BCE, zero HeapNumber boxing, zero GC)
// ---------------------------------------------------------------------------
function solveConstraintsForward(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  cA: Uint16Array,
  cB: Uint16Array,
  cRestSq: Float64Array,
  cWeightA: Float64Array,
  cWeightB: Float64Array,
  endC: number,
): void {
  for (let c = 0; c < endC; c++) {
    const a = cA[c];
    const b = cB[c];
    const ax = posX[a];
    const ay = posY[a];
    const az = posZ[a];
    const bx = posX[b];
    const by = posY[b];
    const bz = posZ[b];
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const distSq = dx * dx + dy * dy + dz * dz;
    const rSq = cRestSq[c];
    const diff = (distSq - rSq) / (distSq + rSq);
    const fA = diff * cWeightA[c];
    const fB = diff * cWeightB[c];

    posX[a] = ax + dx * fA;
    posY[a] = ay + dy * fA;
    posZ[a] = az + dz * fA;
    posX[b] = bx - dx * fB;
    posY[b] = by - dy * fB;
    posZ[b] = bz - dz * fB;
  }
}

function solveConstraintsReverse(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  cA: Uint16Array,
  cB: Uint16Array,
  cRestSq: Float64Array,
  cWeightA: Float64Array,
  cWeightB: Float64Array,
  endC: number,
): void {
  for (let c = endC - 1; c >= 0; c--) {
    const a = cA[c];
    const b = cB[c];
    const ax = posX[a];
    const ay = posY[a];
    const az = posZ[a];
    const bx = posX[b];
    const by = posY[b];
    const bz = posZ[b];
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const distSq = dx * dx + dy * dy + dz * dz;
    const rSq = cRestSq[c];
    const diff = (distSq - rSq) / (distSq + rSq);
    const fA = diff * cWeightA[c];
    const fB = diff * cWeightB[c];

    posX[a] = ax + dx * fA;
    posY[a] = ay + dy * fA;
    posZ[a] = az + dz * fA;
    posX[b] = bx - dx * fB;
    posY[b] = by - dy * fB;
    posZ[b] = bz - dz * fB;
  }
}

function solveConstraintsPinned(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  invMass: Float64Array,
  cA: Uint16Array,
  cB: Uint16Array,
  cRestSq: Float64Array,
  cStiff: Float64Array,
  endC: number,
  reverse: boolean,
): void {
  const start = reverse ? endC - 1 : 0;
  const stop = reverse ? -1 : endC;
  const delta = reverse ? -1 : 1;
  for (let c = start; c !== stop; c += delta) {
    const a = cA[c];
    const b = cB[c];
    const invA = invMass[a];
    const invB = invMass[b];
    const wSum = invA + invB;
    if (wSum <= 0) continue;

    const ax = posX[a];
    const ay = posY[a];
    const az = posZ[a];
    const bx = posX[b];
    const by = posY[b];
    const bz = posZ[b];
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const distSq = dx * dx + dy * dy + dz * dz;
    const rSq = cRestSq[c];
    const factor = ((distSq - rSq) / (distSq + rSq)) * (cStiff[c] / wSum);
    const ox = dx * factor;
    const oy = dy * factor;
    const oz = dz * factor;

    if (invA > 0) {
      posX[a] = ax + ox * invA;
      posY[a] = ay + oy * invA;
      posZ[a] = az + oz * invA;
    }
    if (invB > 0) {
      posX[b] = bx - ox * invB;
      posY[b] = by - oy * invB;
      posZ[b] = bz - oz * invB;
    }
  }
}

function applyThermalUpdraftKernel(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  invMass: Float64Array,
  edgeMask: Float64Array,
  aeroDirX: Float64Array,
  aeroDirZ: Float64Array,
  cosPA: Float64Array,
  sinPA: Float64Array,
  cosPB: Float64Array,
  sinPB: Float64Array,
  count: number,
  holdSpreaderClamp: number,
  stateF64: Float64Array,
  cfg: Float64Array,
): void {
  const thermalEnv = stateF64[ST_THERMAL_ENV];
  const tSec = stateF64[ST_T_SEC];
  const effRimY = cfg[CFG_EFF_RIM_Y];
  const effCoreRSq = cfg[CFG_EFF_CORE_R_SQ];

  const tA = tSec * 23.0;
  const tB = tSec * 38.5;
  const sinTA = Math.sin(tA);
  const cosTA = Math.cos(tA);
  const sinTB = Math.sin(tB);
  const cosTB = Math.cos(tB);
  const thermalScale = -GRAVITY_STEP_Y * thermalEnv;

  for (let i = 0; i < count; i++) {
    if (holdSpreaderClamp !== 0 && invMass[i] === 0) continue;
    const py = posY[i];
    if (py >= THERMAL_START_Y) continue;
    const px = posX[i];
    const pz = posZ[i];
    const rSq = px * px + pz * pz;
    if (rSq >= THERMAL_PLUME_R_SQ) continue;

    const radialPlume = 1 - rSq * INV_THERMAL_PLUME_R_SQ;
    const heightAttn =
      py <= effRimY ? 1 : (THERMAL_START_Y - py) * INV_THERMAL_APPROACH_SPAN;
    const wave =
      0.58 * (sinTA * cosPA[i] + cosTA * sinPA[i]) +
      0.42 * (sinTB * cosPB[i] + cosTB * sinPB[i]);
    const em = edgeMask[i];
    const k = thermalScale * heightAttn;
    const bowlLift =
      rSq < effCoreRSq ? 2.15 * radialPlume * radialPlume * (0.38 + 0.62 * wave) : 0;
    posY[i] = py + k * (bowlLift + 0.1 * em * wave);
    const ventLat = k * 0.085 * em * wave;
    posX[i] = px + aeroDirX[i] * ventLat;
    posZ[i] = pz + aeroDirZ[i] * ventLat;
  }
}

function integrateVerletKernel(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  prevX: Float64Array,
  prevY: Float64Array,
  prevZ: Float64Array,
  domeFactor: Float64Array,
  aeroDirX: Float64Array,
  aeroDirZ: Float64Array,
  gravStepY: Float64Array,
  rimHugMask: Float64Array,
  contactMask: Uint8Array,
  count: number,
  stateF64: Float64Array,
  cfg: Float64Array,
): void {
  const dampH = stateF64[ST_DAMP_H];
  const dampV = stateF64[ST_DAMP_V];
  const rimHugWeight = stateF64[ST_RIM_HUG_W];
  const effRimY = cfg[CFG_EFF_RIM_Y];
  const effWallDr = cfg[CFG_EFF_WALL_DR];
  const invEffWallSpanY = cfg[CFG_INV_EFF_WALL_SPAN_Y];
  const hugTopY = cfg[CFG_HUG_TOP_Y];
  const hugBaseR = cfg[CFG_HUG_BASE_R];
  const hugMinRSq = cfg[CFG_HUG_MIN_R_SQ];

  let minPosY = Infinity;
  let maxPosZ = -Infinity;
  const billowMinY = effRimY + AERO_BILLOW_FADE_BOT;
  const billowMaxY = effRimY + AERO_BILLOW_FADE_TOP;
  const dragMinY = PLINTH_TOP_Y + 0.006;

  for (let i = 0; i < count; i++) {
    contactMask[i] = 0;

    const px = posX[i];
    const py = posY[i];
    const pz = posZ[i];

    let vx = (px - prevX[i]) * dampH;
    let vy = (py - prevY[i]) * dampV;
    let vz = (pz - prevZ[i]) * dampH;

    if (vy < 0 && py > dragMinY) {
      const dome = domeFactor[i];
      let drag = -vy * (AERO_DRAG_EDGE + AERO_DRAG_DOME * dome);
      if (py < AERO_GROUND_CUSHION_Y && py > SKILLET_CENTER_Y) {
        drag += -vy * 14.0 * dome * ((AERO_GROUND_CUSHION_Y - py) * INV_AERO_GROUND_SPAN);
      }
      vy *= 1 - (drag > AERO_DRAG_CAP ? AERO_DRAG_CAP : drag);
      if (py > billowMinY) {
        const billowFade =
          py >= billowMaxY ? 1 : (py - billowMinY) * INV_AERO_BILLOW_FADE_SPAN;
        const billowPush = -vy * AERO_LATERAL_BILLOW * billowFade;
        vx += aeroDirX[i] * billowPush;
        vz += aeroDirZ[i] * billowPush;
      }
    }

    // Height-aware Coandă / gravity-plumb rim-hug on flared hanging skirt vertices during rollover
    // (tracks the tapered skillet belly while masked cleanly to zero over the handle bolster)
    if (rimHugWeight > 0 && py < hugTopY && py > PLINTH_TOP_Y + 0.004) {
      const rSq = px * px + pz * pz;
      if (rSq > hugMinRSq) {
        const maskW = rimHugMask[i];
        if (maskW > 0) {
          let hFrac = (py - PLINTH_TOP_Y) * invEffWallSpanY;
          if (hFrac < 0) hFrac = 0;
          else if (hFrac > 1) hFrac = 1;
          const localHugR = hugBaseR + effWallDr * hFrac;
          if (rSq > localHugR * localHugR) {
            const r = Math.sqrt(rSq);
            const flare = r - localHugR;
            const excess = flare > 0.022 ? 0.022 : flare;
            const hugK = (rimHugWeight * maskW * excess) / (0.012 * r);
            vx -= px * hugK;
            vz -= pz * hugK;
          }
        }
      }
    }

    prevX[i] = px;
    prevY[i] = py;
    prevZ[i] = pz;

    const nx = px + vx;
    const ny = py + vy + gravStepY[i];
    const nz = pz + vz;
    posX[i] = nx;
    posY[i] = ny;
    posZ[i] = nz;
    if (ny < minPosY) minPosY = ny;
    if (nz > maxPosZ) maxPosZ = nz;
  }

  stateF64[ST_MIN_POS_Y] = minPosY;
  stateF64[ST_MAX_POS_Z] = maxPosZ;
}

function projectCollisionsKernel(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  invMass: Float64Array,
  contactMask: Uint8Array,
  count: number,
  checkPinned: number,
  cfg: Float64Array,
): void {
  const colliderMaxY = cfg[CFG_COLLIDER_MAX_Y];
  const effHandleMaxY = cfg[CFG_EFF_HANDLE_MAX_Y];
  const effHandleRxBase = cfg[CFG_EFF_HANDLE_RX_BASE];
  const effHandleRyTop = cfg[CFG_EFF_HANDLE_RY_TOP];
  const invHandleRyTop = cfg[CFG_INV_HANDLE_RY_TOP];
  const invHandleRyBot = cfg[CFG_INV_HANDLE_RY_BOT];
  const effRimY = cfg[CFG_EFF_RIM_Y];
  const effRimYGuard = cfg[CFG_EFF_RIM_Y_GUARD];
  const effSkilletRSq = cfg[CFG_EFF_SKILLET_R_SQ];
  const effCoreR = cfg[CFG_EFF_CORE_R];
  const effCoreRSq = cfg[CFG_EFF_CORE_R_SQ];
  const invEffCoreRSq = cfg[CFG_INV_EFF_CORE_R_SQ];
  const effBevelY = cfg[CFG_EFF_BEVEL_Y];
  const effBevelR = cfg[CFG_EFF_BEVEL_R];
  const effBevelRSq = cfg[CFG_EFF_BEVEL_R_SQ];
  const effCavityDepth = cfg[CFG_EFF_CAVITY_DEPTH];
  const effBaseR = cfg[CFG_EFF_BASE_R];
  const effWallDr = cfg[CFG_EFF_WALL_DR];
  const invEffWallSpanY = cfg[CFG_INV_EFF_WALL_SPAN_Y];

  for (let i = 0; i < count; i++) {
    if (checkPinned !== 0 && invMass[i] === 0) continue;
    let py = posY[i];
    let pz = posZ[i];
    if (py >= colliderMaxY && pz <= BACKSPLASH_MAX_Z) continue;

    let px = posX[i];
    let mask = 0;

    // 1. C1 zero-cliff flat-topped stadium handle capsule (conservative XZ bbox skips ~96% of verts)
    //    Flat central crown (|lat| <= HANDLE_FLAT_LAT) clears both raised concave U-trough rails without
    //    inflating the centerline gap, while C1 elliptical side shoulders hug the bolster organically.
    if (px < HANDLE_BBOX_MAX_X && pz > HANDLE_BBOX_MIN_Z && py < effHandleMaxY) {
      const along = px * HANDLE_COS + pz * HANDLE_SIN;
      if (along > HANDLE_START_ALONG && along < HANDLE_END_ALONG) {
        const lat = -px * HANDLE_SIN + pz * HANDLE_COS;
        const absLat = lat < 0 ? -lat : lat;
        if (absLat < effHandleRxBase) {
          const alongClamped =
            along < HANDLE_REF_ALONG
              ? HANDLE_REF_ALONG
              : along > HANDLE_TIP_ALONG
                ? HANDLE_TIP_ALONG
                : along;
          const dAlong = along - alongClamped;
          const t = (alongClamped - HANDLE_REF_ALONG) * HANDLE_INV_SPAN;
          const rx = effHandleRxBase - HANDLE_RX_TAPER * t;
          if (absLat < rx) {
            const cy = HANDLE_CENTER_Y0 + HANDLE_CENTER_DY * t + HANDLE_SWEEP_Y * t * (1 - t);
            const dy = py - cy;
            const invRy = dy >= 0 ? invHandleRyTop : invHandleRyBot;
            const latExcess = absLat > HANDLE_FLAT_LAT ? absLat - HANDLE_FLAT_LAT : 0;
            const rxRem = rx - HANDLE_FLAT_LAT;
            const nx = latExcess / rxRem;
            const ny = dy * invRy;
            const na = dAlong * HANDLE_INV_TIP_CAP_R;
            const qSq = nx * nx + ny * ny + na * na;
            if (qSq < 1) {
              if (qSq > 1e-10) {
                const invQ = 1 / Math.sqrt(qSq);
                const newAlong = alongClamped + dAlong * invQ;
                const newLat =
                  latExcess > 0
                    ? (lat < 0 ? -(HANDLE_FLAT_LAT + latExcess * invQ) : HANDLE_FLAT_LAT + latExcess * invQ)
                    : lat;
                py = cy + dy * invQ;
                px = newAlong * HANDLE_COS - newLat * HANDLE_SIN;
                pz = newAlong * HANDLE_SIN + newLat * HANDLE_COS;
              } else {
                py = cy + effHandleRyTop;
              }
              mask |= 3;
            }
          }
        }
      }
    }

    // 2. Skillet C1 central cavity + tangent-matched rolled lip bevel + leak-free tapered outer wall
    if (py < effRimYGuard) {
      const rSq = px * px + pz * pz;
      if (rSq < effSkilletRSq) {
        if (py >= effBevelY) {
          if (rSq <= effCoreRSq) {
            const u = rSq * invEffCoreRSq;
            const cavityY = SKILLET_CENTER_Y + effCavityDepth * u * (2 - u);
            if (py < cavityY) {
              py = cavityY;
              mask |= 1;
            }
          } else {
            const r = Math.sqrt(rSq);
            const dr = r - effCoreR;
            const dy = py - effBevelY;
            const dSq = dr * dr + dy * dy;
            if (dSq < effBevelRSq) {
              if (dSq > 1e-10) {
                const inv = effBevelR / Math.sqrt(dSq);
                const newR = effCoreR + dr * inv;
                py = effBevelY + dy * inv;
                const scale = newR / r;
                px *= scale;
                pz *= scale;
              } else {
                py = effRimY;
              }
              mask |= 3;
            }
          }
        } else if (rSq > SKIRT_RADIAL_GUARD_SQ) {
          let hFrac = (py - PLINTH_TOP_Y) * invEffWallSpanY;
          if (hFrac < 0) hFrac = 0;
          else if (hFrac > 1) hFrac = 1;
          const wallR = effBaseR + effWallDr * hFrac;
          if (rSq < wallR * wallR) {
            const scale = wallR / Math.sqrt(rSq);
            px *= scale;
            pz *= scale;
            mask |= 2;
          }
        } else {
          const u = rSq * invEffCoreRSq;
          const cavityY = SKILLET_CENTER_Y + effCavityDepth * u * (2 - u);
          if (py < cavityY) {
            py = cavityY;
            mask |= 1;
          }
        }
      }
    }

    // 3. Flush induction cooktop deck & micro-bevel
    if (py < PLINTH_TOP_Y) {
      const ax = px < 0 ? -px : px;
      const az = pz < 0 ? -pz : pz;
      if (ax < PLINTH_HALF_X && az < PLINTH_HALF_Z) {
        const sx = px < 0 ? -1 : 1;
        const sz = pz < 0 ? -1 : 1;
        const qx = ax - PLINTH_INNER_X;
        const qz = az - PLINTH_INNER_Z;

        let sdXZ: number;
        let nx: number;
        let nz: number;
        if (qx > 0 && qz > 0) {
          const d = Math.sqrt(qx * qx + qz * qz);
          sdXZ = d - PLINTH_CORNER_R;
          const inv = d > 1e-7 ? 1 / d : 0;
          nx = sx * qx * inv;
          nz = sz * qz * inv;
        } else if (qx > qz) {
          sdXZ = qx - PLINTH_CORNER_R;
          nx = sx;
          nz = 0;
        } else {
          sdXZ = qz - PLINTH_CORNER_R;
          nx = 0;
          nz = sz;
        }

        if (sdXZ < 0) {
          if (sdXZ <= -PLINTH_TOP_BEVEL) {
            py = PLINTH_TOP_Y;
            mask |= 1;
          } else if (py > PLINTH_BEVEL_Y) {
            const dr = sdXZ + PLINTH_TOP_BEVEL;
            const dy = py - PLINTH_BEVEL_Y;
            const dSq = dr * dr + dy * dy;
            if (dSq < PLINTH_TOP_BEVEL_SQ) {
              if (dSq > 1e-10) {
                const d = Math.sqrt(dSq);
                const push = (PLINTH_TOP_BEVEL - d) / d;
                const pushR = dr * push;
                px += nx * pushR;
                pz += nz * pushR;
                py += dy * push;
              } else {
                py = PLINTH_TOP_Y;
              }
              mask |= 3;
            }
          } else {
            px -= nx * sdXZ;
            pz -= nz * sdXZ;
            mask |= 2;
          }
        }
      }
    }

    // 4. Rear kitchen backsplash curb plane guard
    if (pz > BACKSPLASH_MAX_Z) {
      pz = BACKSPLASH_MAX_Z;
      mask |= 2;
    }

    // 5. Brushed stainless kitchen countertop datum
    if (py < FLOOR_Y) {
      py = FLOOR_Y;
      mask |= 1;
    }

    if (mask !== 0) {
      posX[i] = px;
      posY[i] = py;
      posZ[i] = pz;
      contactMask[i] |= mask;
    }
  }
}

function applyContactFrictionKernel(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  prevX: Float64Array,
  prevY: Float64Array,
  prevZ: Float64Array,
  invMass: Float64Array,
  contactMask: Uint8Array,
  count: number,
  flags: number,
  stateF64: Float64Array,
  cfg: Float64Array,
): void {
  const holdSpreaderClamp = (flags & 1) !== 0;
  const hasThermal = (flags & 2) !== 0;
  const allowFreeSleep = (flags & 4) !== 0;
  const settleEase = stateF64[ST_SETTLE_EASE];
  const calmEase = stateF64[ST_CALM_EASE];
  const effCoreRSq = cfg[CFG_EFF_CORE_R_SQ];
  const invEffCoreRSq = cfg[CFG_INV_EFF_CORE_R_SQ];
  const effCavityDepth = cfg[CFG_EFF_CAVITY_DEPTH];

  const topTangentSlip =
    (CONTACT_TOP_TANGENT_SLIP_INITIAL +
      (CONTACT_TOP_TANGENT_SLIP_SETTLED - CONTACT_TOP_TANGENT_SLIP_INITIAL) * settleEase) *
    (1 - calmEase * 0.85);
  const wallVertSlip =
    (CONTACT_WALL_VERT_SLIP_INITIAL +
      (CONTACT_WALL_VERT_SLIP_SETTLED - CONTACT_WALL_VERT_SLIP_INITIAL) * settleEase) *
    (1 - calmEase * 0.72);
  const bevelHorizSlip =
    (CONTACT_BEVEL_HORIZ_SLIP_INITIAL +
      (CONTACT_BEVEL_HORIZ_SLIP_SETTLED - CONTACT_BEVEL_HORIZ_SLIP_INITIAL) * settleEase) *
    (1 - calmEase * 0.85);
  const contactSleepSq =
    SLEEP_VEL_SQ_INITIAL + (SLEEP_VEL_SQ_SETTLED - SLEEP_VEL_SQ_INITIAL) * calmEase;
  const staticGrip = !hasThermal ? 0.35 * settleEase + 0.65 * calmEase : 0;
  let maxStepDispSq = 0;

  for (let i = 0; i < count; i++) {
    if (holdSpreaderClamp && invMass[i] === 0) continue;
    let px = posX[i];
    const py = posY[i];
    let pz = posZ[i];
    const oldX = prevX[i];
    const oldY = prevY[i];
    const oldZ = prevZ[i];
    let vx = px - oldX;
    const vy = py - oldY;
    let vz = pz - oldZ;
    const mask = contactMask[i];
    if (mask === 1 && staticGrip > 0) {
      const vTanSq = vx * vx + vz * vz;
      if (vTanSq < STATIC_FRICTION_TAN_SQ) {
        const oldRSq = oldX * oldX + oldZ * oldZ;
        const onSkilletTop = oldRSq <= effCoreRSq && py >= SKILLET_CENTER_Y - 1e-5;
        if (onSkilletTop || py <= PLINTH_TOP_Y + 0.001) {
          const keep = 1 - staticGrip;
          px = oldX + vx * keep;
          pz = oldZ + vz * keep;
          posX[i] = px;
          posZ[i] = pz;
          if (onSkilletTop) {
            const newRSq = px * px + pz * pz;
            const u = newRSq < effCoreRSq ? newRSq * invEffCoreRSq : 1;
            const cavY = SKILLET_CENTER_Y + effCavityDepth * u * (2 - u);
            if (posY[i] < cavY) {
              posY[i] = cavY;
            }
          }
          vx = px - oldX;
          vz = pz - oldZ;
        }
      }
    }
    const vSq = vx * vx + vy * vy + vz * vz;
    if (vSq > maxStepDispSq) maxStepDispSq = vSq;
    if (mask !== 0) {
      if (!hasThermal && vSq < contactSleepSq) {
        prevX[i] = px;
        prevY[i] = py;
        prevZ[i] = pz;
      } else if (mask === 1) {
        prevX[i] = px - vx * topTangentSlip;
        prevY[i] = py - vy * CONTACT_TOP_REBOUND_DAMP;
        prevZ[i] = pz - vz * topTangentSlip;
      } else if (mask === 2) {
        prevX[i] = px - vx * CONTACT_WALL_RADIAL_DAMP;
        prevY[i] = py - vy * wallVertSlip;
        prevZ[i] = pz - vz * CONTACT_WALL_RADIAL_DAMP;
      } else {
        prevX[i] = px - vx * bevelHorizSlip;
        prevY[i] = py - vy * CONTACT_BEVEL_VERT_DAMP;
        prevZ[i] = pz - vz * bevelHorizSlip;
      }
    } else if (allowFreeSleep && vSq < FREE_SLEEP_VEL_SQ) {
      prevX[i] = px;
      prevY[i] = py;
      prevZ[i] = pz;
    }
  }

  stateF64[ST_MAX_DISP_SQ] = maxStepDispSq;
}

function setCornerRawNormal(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  rawNorm: Float32Array,
  iCorner: number,
  iAdjC: number,
  iAdjR: number,
  iDiag: number,
  flipSign: number,
): void {
  const ux = posX[iAdjC] - posX[iCorner] + (posX[iDiag] - posX[iAdjR]);
  const uy = posY[iAdjC] - posY[iCorner] + (posY[iDiag] - posY[iAdjR]);
  const uz = posZ[iAdjC] - posZ[iCorner] + (posZ[iDiag] - posZ[iAdjR]);
  const vx = posX[iAdjR] - posX[iCorner] + (posX[iDiag] - posX[iAdjC]);
  const vy = posY[iAdjR] - posY[iCorner] + (posY[iDiag] - posY[iAdjC]);
  const vz = posZ[iAdjR] - posZ[iCorner] + (posZ[iDiag] - posZ[iAdjC]);
  const nx = (vy * uz - vz * uy) * flipSign;
  const ny = (vz * ux - vx * uz) * flipSign;
  const nz = (vx * uy - vy * ux) * flipSign;
  const lenSq = nx * nx + ny * ny + nz * nz;
  const i3 = iCorner * 3;
  if (lenSq > 1e-14) {
    const invLen = 1 / Math.sqrt(lenSq);
    rawNorm[i3] = nx * invLen;
    rawNorm[i3 + 1] = ny * invLen;
    rawNorm[i3 + 2] = nz * invLen;
  }
}

function computeRimSmoothNormals(
  posX: Float64Array,
  posY: Float64Array,
  posZ: Float64Array,
  rawNorm: Float32Array,
  cachedNorm: Float32Array,
  shoulderIdx: Uint16Array,
  shoulderWt: Float32Array,
  rows: number,
  cols: number,
  segs: number,
  cfg: Float64Array,
): void {
  const rimWrapInnerRSq = cfg[CFG_RIM_WRAP_INNER_R_SQ];
  const rimWrapOuterRSq = cfg[CFG_RIM_WRAP_OUTER_R_SQ];
  const rimWrapMinY = cfg[CFG_RIM_WRAP_MIN_Y];
  const invRimEdge = cfg[CFG_INV_RIM_EDGE];
  const invYBand = cfg[CFG_INV_Y_BAND];

  // Pass 1: Area-weighted grid normals into rawNorm with faithful local hem tangents
  // (avoids 2nd-ring fold-lean sign flips along buckled scalloped corners)
  for (let r = 0; r < rows; r++) {
    const rowOffset = r * cols;
    const rPrevOffset = (r > 0 ? r - 1 : 0) * cols;
    const rNextOffset = (r < segs ? r + 1 : segs) * cols;
    const rInOffset = r === 0 ? 2 * cols : r === segs ? (segs - 2) * cols : rowOffset;
    const onBorderR = r === 0 || r === segs;
    for (let c = 0; c < cols; c++) {
      const idx = rowOffset + c;
      let ux: number;
      let uy: number;
      let uz: number;
      if (c === 0) {
        const i1 = rowOffset + 1;
        const i2 = rowOffset + 2;
        ux = 0.88 * (posX[i1] - posX[idx]) + 0.12 * (posX[i2] - posX[i1]);
        uy = 0.88 * (posY[i1] - posY[idx]) + 0.12 * (posY[i2] - posY[i1]);
        uz = 0.88 * (posZ[i1] - posZ[idx]) + 0.12 * (posZ[i2] - posZ[i1]);
      } else if (c === segs) {
        const i1 = rowOffset + segs - 1;
        const i2 = rowOffset + segs - 2;
        ux = 0.88 * (posX[idx] - posX[i1]) + 0.12 * (posX[i1] - posX[i2]);
        uy = 0.88 * (posY[idx] - posY[i1]) + 0.12 * (posY[i1] - posY[i2]);
        uz = 0.88 * (posZ[idx] - posZ[i1]) + 0.12 * (posZ[i1] - posZ[i2]);
      } else {
        const iL = rowOffset + c - 1;
        const iR = rowOffset + c + 1;
        ux = posX[iR] - posX[iL];
        uy = posY[iR] - posY[iL];
        uz = posZ[iR] - posZ[iL];
      }

      let vx: number;
      let vy: number;
      let vz: number;
      if (onBorderR) {
        if (r === 0) {
          const i1 = cols + c;
          const i2 = rInOffset + c;
          vx = 0.88 * (posX[i1] - posX[idx]) + 0.12 * (posX[i2] - posX[i1]);
          vy = 0.88 * (posY[i1] - posY[idx]) + 0.12 * (posY[i2] - posY[i1]);
          vz = 0.88 * (posZ[i1] - posZ[idx]) + 0.12 * (posZ[i2] - posZ[i1]);
        } else {
          const i1 = (segs - 1) * cols + c;
          const i2 = rInOffset + c;
          vx = 0.88 * (posX[idx] - posX[i1]) + 0.12 * (posX[i1] - posX[i2]);
          vy = 0.88 * (posY[idx] - posY[i1]) + 0.12 * (posY[i1] - posY[i2]);
          vz = 0.88 * (posZ[idx] - posZ[i1]) + 0.12 * (posZ[i1] - posZ[i2]);
        }
      } else {
        const iU = rPrevOffset + c;
        const iD = rNextOffset + c;
        vx = posX[iD] - posX[iU];
        vy = posY[iD] - posY[iU];
        vz = posZ[iD] - posZ[iU];
      }

      const nx = vy * uz - vz * uy;
      const ny = vz * ux - vx * uz;
      const nz = vx * uy - vy * ux;
      const lenSq = nx * nx + ny * ny + nz * nz;
      const i3 = idx * 3;
      if (lenSq > 1e-14) {
        const invLen = 1 / Math.sqrt(lenSq);
        rawNorm[i3] = nx * invLen;
        rawNorm[i3 + 1] = ny * invLen;
        rawNorm[i3 + 2] = nz * invLen;
      } else {
        rawNorm[i3] = 0;
        rawNorm[i3 + 1] = 1;
        rawNorm[i3 + 2] = 0;
      }
    }
  }

  // Well-conditioned full-quad normals at the 4 superellipse corners
  setCornerRawNormal(posX, posY, posZ, rawNorm, 0, 1, cols, cols + 1, 1);
  setCornerRawNormal(posX, posY, posZ, rawNorm, segs, segs - 1, cols + segs, cols + segs - 1, -1);
  setCornerRawNormal(posX, posY, posZ, rawNorm, segs * cols, segs * cols + 1, (segs - 1) * cols, (segs - 1) * cols + 1, -1);
  setCornerRawNormal(
    posX,
    posY,
    posZ,
    rawNorm,
    segs * cols + segs,
    segs * cols + segs - 1,
    (segs - 1) * cols + segs,
    (segs - 1) * cols + segs - 1,
    1,
  );

  // Pass 2: Fold-preserving C1 curvature-adaptive smoothing (rawNorm -> cachedNorm) with
  // zero-allocation inlined shoulder-band weight capture into shoulderIdx / shoulderWt.
  const rowStride3 = cols * 3;
  let shoulderCount = 0;
  for (let r = 0; r < rows; r++) {
    const rowOffset = r * cols;
    const rInterior = r > 0 && r < segs;
    for (let c = 0; c < cols; c++) {
      const idx = rowOffset + c;
      const i3 = idx * 3;
      const nx0 = rawNorm[i3];
      const ny0 = rawNorm[i3 + 1];
      const nz0 = rawNorm[i3 + 2];

      if (rInterior && c > 0 && c < segs) {
        const iL = i3 - 3;
        const iR = i3 + 3;
        const iU = i3 - rowStride3;
        const iD = i3 + rowStride3;
        const iUL = iU - 3;
        const iUR = iU + 3;
        const iDL = iD - 3;
        const iDR = iD + 3;

        const avgX =
          (rawNorm[iL] + rawNorm[iR] + rawNorm[iU] + rawNorm[iD]) * 0.185185185 +
          (rawNorm[iUL] + rawNorm[iUR] + rawNorm[iDL] + rawNorm[iDR]) * 0.064814815;
        const avgY =
          (rawNorm[iL + 1] + rawNorm[iR + 1] + rawNorm[iU + 1] + rawNorm[iD + 1]) * 0.185185185 +
          (rawNorm[iUL + 1] + rawNorm[iUR + 1] + rawNorm[iDL + 1] + rawNorm[iDR + 1]) * 0.064814815;
        const avgZ =
          (rawNorm[iL + 2] + rawNorm[iR + 2] + rawNorm[iU + 2] + rawNorm[iD + 2]) * 0.185185185 +
          (rawNorm[iUL + 2] + rawNorm[iUR + 2] + rawNorm[iDL + 2] + rawNorm[iDR + 2]) * 0.064814815;

        const curv = 1 - (nx0 * avgX + ny0 * avgY + nz0 * avgZ);
        let shoulderW = 0;
        const py = posY[idx];
        if (py > rimWrapMinY && ny0 > 0.02) {
          const px = posX[idx];
          const pz = posZ[idx];
          const rSq = px * px + pz * pz;
          const yT = (py - rimWrapMinY) * invYBand;
          const yW = yT >= 1 ? 1 : yT * yT * (3 - 2 * yT);
          const nyLoT = (ny0 - 0.02) * 5.0;
          const nyLoW = nyLoT >= 1 ? 1 : nyLoT * nyLoT * (3 - 2 * nyLoT);
          if (rSq > rimWrapInnerRSq && rSq < rimWrapOuterRSq) {
            const rInT = (rSq - rimWrapInnerRSq) * invRimEdge;
            const rInW = rInT >= 1 ? 1 : rInT * rInT * (3 - 2 * rInT);
            const rOutT = (rimWrapOuterRSq - rSq) * invRimEdge;
            const rOutW = rOutT >= 1 ? 1 : rOutT * rOutT * (3 - 2 * rOutT);
            shoulderW = rInW * rOutW * yW * nyLoW;
          }
          // Smoothly include the curved handle bolster notch in the curvature-adaptive shoulder band
          if (px < HANDLE_BBOX_MAX_X && pz > HANDLE_BBOX_MIN_Z) {
            const hAlong = px * HANDLE_COS + pz * HANDLE_SIN;
            if (hAlong > HANDLE_START_ALONG && hAlong < 0.165) {
              const hLat = -px * HANDLE_SIN + pz * HANDLE_COS;
              const absHLat = hLat < 0 ? -hLat : hLat;
              if (absHLat < 0.042) {
                const latFade = 1 - absHLat / 0.042;
                const handleW = latFade * latFade * (3 - 2 * latFade) * yW * nyLoW * 0.92;
                if (handleW > shoulderW) shoulderW = handleW;
              }
            }
          }
          if (shoulderW > 0.005) {
            shoulderIdx[shoulderCount] = idx;
            shoulderWt[shoulderCount] = shoulderW;
            shoulderCount++;
          }
        }

        const baseBlend = 0.09 + curv * 0.22;
        const skirtBlend = baseBlend > 0.22 ? 0.22 : baseBlend;
        const rimBlendRaw = 0.36 + curv * 1.15;
        const rimBlend = rimBlendRaw > 0.66 ? 0.66 : rimBlendRaw;
        const blend = skirtBlend + (rimBlend - skirtBlend) * shoulderW;
        const keep = 1 - blend;
        const sx = nx0 * keep + avgX * blend;
        const sy = ny0 * keep + avgY * blend;
        const sz = nz0 * keep + avgZ * blend;
        const sLenSq = sx * sx + sy * sy + sz * sz;
        if (sLenSq > 1e-14) {
          const invS = 1 / Math.sqrt(sLenSq);
          cachedNorm[i3] = sx * invS;
          cachedNorm[i3 + 1] = sy * invS;
          cachedNorm[i3 + 2] = sz * invS;
        } else {
          cachedNorm[i3] = nx0;
          cachedNorm[i3 + 1] = ny0;
          cachedNorm[i3 + 2] = nz0;
        }
      } else {
        const cPrev = c > 0 ? c - 1 : 0;
        const cNext = c < segs ? c + 1 : segs;
        const rPrev = r > 0 ? r - 1 : 0;
        const rNext = r < segs ? r + 1 : segs;
        const rIn = r === 0 ? 1 : r === segs ? segs - 1 : r;
        const cIn = c === 0 ? 1 : c === segs ? segs - 1 : c;
        const iIn = (rIn * cols + cIn) * 3;
        let iA: number;
        let iB: number;
        if (r === 0 || r === segs) {
          iA = (rowOffset + cPrev) * 3;
          iB = (rowOffset + cNext) * 3;
        } else {
          iA = (rPrev * cols + c) * 3;
          iB = (rNext * cols + c) * 3;
        }
        const sx = nx0 * 0.46 + (rawNorm[iA] + rawNorm[iB]) * 0.15 + rawNorm[iIn] * 0.24;
        const sy = ny0 * 0.46 + (rawNorm[iA + 1] + rawNorm[iB + 1]) * 0.15 + rawNorm[iIn + 1] * 0.24;
        const sz = nz0 * 0.46 + (rawNorm[iA + 2] + rawNorm[iB + 2]) * 0.15 + rawNorm[iIn + 2] * 0.24;
        const sLenSq = sx * sx + sy * sy + sz * sz;
        if (sLenSq > 1e-14) {
          const invS = 1 / Math.sqrt(sLenSq);
          cachedNorm[i3] = sx * invS;
          cachedNorm[i3 + 1] = sy * invS;
          cachedNorm[i3 + 2] = sz * invS;
        } else {
          cachedNorm[i3] = nx0;
          cachedNorm[i3 + 1] = ny0;
          cachedNorm[i3 + 2] = nz0;
        }
      }
    }
  }

  // Pass 3: Sparse two-stage rolled-lip shoulder relaxation ONLY over pre-captured shoulderIdx vertices
  // (~110 verts instead of full grid — eliminates rim polygon faceting while keeping hanging corner folds crisp)
  rawNorm.set(cachedNorm);
  if (shoulderCount > 0) {
    for (let s = 0; s < shoulderCount; s++) {
      const i3 = shoulderIdx[s] * 3;
      const w = shoulderWt[s];
      const iL = i3 - 3;
      const iR = i3 + 3;
      const iU = i3 - rowStride3;
      const iD = i3 + rowStride3;
      const nW = 0.115 * w;
      const selfW = 1 - 4 * nW;
      const sx = rawNorm[i3] * selfW + (rawNorm[iL] + rawNorm[iR] + rawNorm[iU] + rawNorm[iD]) * nW;
      const sy = rawNorm[i3 + 1] * selfW + (rawNorm[iL + 1] + rawNorm[iR + 1] + rawNorm[iU + 1] + rawNorm[iD + 1]) * nW;
      const sz = rawNorm[i3 + 2] * selfW + (rawNorm[iL + 2] + rawNorm[iR + 2] + rawNorm[iU + 2] + rawNorm[iD + 2]) * nW;
      const sLenSq = sx * sx + sy * sy + sz * sz;
      if (sLenSq > 1e-14) {
        const invS = 1 / Math.sqrt(sLenSq);
        cachedNorm[i3] = sx * invS;
        cachedNorm[i3 + 1] = sy * invS;
        cachedNorm[i3 + 2] = sz * invS;
      }
    }
    // Second sparse micro-pass over the same ~110 rolled-lip vertices for silky specular roll-off
    for (let s = 0; s < shoulderCount; s++) {
      const i3 = shoulderIdx[s] * 3;
      rawNorm[i3] = cachedNorm[i3];
      rawNorm[i3 + 1] = cachedNorm[i3 + 1];
      rawNorm[i3 + 2] = cachedNorm[i3 + 2];
    }
    for (let s = 0; s < shoulderCount; s++) {
      const i3 = shoulderIdx[s] * 3;
      const w = shoulderWt[s];
      const iL = i3 - 3;
      const iR = i3 + 3;
      const iU = i3 - rowStride3;
      const iD = i3 + rowStride3;
      const nW = 0.085 * w;
      const selfW = 1 - 4 * nW;
      const sx = rawNorm[i3] * selfW + (rawNorm[iL] + rawNorm[iR] + rawNorm[iU] + rawNorm[iD]) * nW;
      const sy = rawNorm[i3 + 1] * selfW + (rawNorm[iL + 1] + rawNorm[iR + 1] + rawNorm[iU + 1] + rawNorm[iD + 1]) * nW;
      const sz = rawNorm[i3 + 2] * selfW + (rawNorm[iL + 2] + rawNorm[iR + 2] + rawNorm[iU + 2] + rawNorm[iD + 2]) * nW;
      const sLenSq = sx * sx + sy * sy + sz * sz;
      if (sLenSq > 1e-14) {
        const invS = 1 / Math.sqrt(sLenSq);
        cachedNorm[i3] = sx * invS;
        cachedNorm[i3 + 1] = sy * invS;
        cachedNorm[i3 + 2] = sz * invS;
      }
    }
  }

  // Gentle scalloped-hem perimeter continuity micro-pass (smooths corner/hem vertical normal kinks
  // so the 3.6 mm extruded bevel edge stays uniform without flattening horizontal pleat crests)
  for (let k = 0; k < cols; k++) {
    const kPrev = k > 0 ? k - 1 : 0;
    const kNext = k < segs ? k + 1 : segs;
    for (let side = 0; side < 2; side++) {
      const r = side === 0 ? 0 : segs;
      const rIn = side === 0 ? 1 : segs - 1;
      const rowOff = r * cols;
      const i3 = (rowOff + k) * 3;
      const iA = (rowOff + kPrev) * 3;
      const iB = (rowOff + kNext) * 3;
      const iIn = (rIn * cols + k) * 3;
      const sx = rawNorm[i3] * 0.62 + (rawNorm[iA] + rawNorm[iB]) * 0.12 + rawNorm[iIn] * 0.14;
      const sy = rawNorm[i3 + 1] * 0.50 + (rawNorm[iA + 1] + rawNorm[iB + 1]) * 0.14 + rawNorm[iIn + 1] * 0.22;
      const sz = rawNorm[i3 + 2] * 0.62 + (rawNorm[iA + 2] + rawNorm[iB + 2]) * 0.12 + rawNorm[iIn + 2] * 0.14;
      const sLenSq = sx * sx + sy * sy + sz * sz;
      if (sLenSq > 1e-14) {
        const invS = 1 / Math.sqrt(sLenSq);
        cachedNorm[i3] = sx * invS;
        cachedNorm[i3 + 1] = sy * invS;
        cachedNorm[i3 + 2] = sz * invS;
      }
    }
    if (k > 0 && k < segs) {
      for (let side = 0; side < 2; side++) {
        const c = side === 0 ? 0 : segs;
        const cIn = side === 0 ? 1 : segs - 1;
        const i3 = (k * cols + c) * 3;
        const iA = (kPrev * cols + c) * 3;
        const iB = (kNext * cols + c) * 3;
        const iIn = (k * cols + cIn) * 3;
        const sx = rawNorm[i3] * 0.62 + (rawNorm[iA] + rawNorm[iB]) * 0.12 + rawNorm[iIn] * 0.14;
        const sy = rawNorm[i3 + 1] * 0.50 + (rawNorm[iA + 1] + rawNorm[iB + 1]) * 0.14 + rawNorm[iIn + 1] * 0.22;
        const sz = rawNorm[i3 + 2] * 0.62 + (rawNorm[iA + 2] + rawNorm[iB + 2]) * 0.12 + rawNorm[iIn + 2] * 0.14;
        const sLenSq = sx * sx + sy * sy + sz * sz;
        if (sLenSq > 1e-14) {
          const invS = 1 / Math.sqrt(sLenSq);
          cachedNorm[i3] = sx * invS;
          cachedNorm[i3 + 1] = sy * invS;
          cachedNorm[i3 + 2] = sz * invS;
        }
      }
    }
  }
}

export function createBlanketClothSim(
  sizeM: number = DEFAULT_BLANKET_SIZE,
  segments: number = DEFAULT_SEGMENTS,
): BlanketClothSim {
  const segs = Math.max(2, Math.min(64, Math.floor(segments)));
  const cols = segs + 1;
  const rows = segs + 1;
  const count = cols * rows;
  const stepSize = sizeM / segs;
  const halfSize = sizeM * 0.5;
  const invHalfSize = 1 / halfSize;

  // Exact resolution-aware circular & 45°-diagonal bevel-chord sagitta compensation over the rolled skillet rim
  // and handle capsule so vertices AND inner-shell (-1.8 mm) triangle chords clear the chrome lip at both
  // 20-seg mobile & 24-seg desktop without inflating a floating rim gap.
  const chordSagitta = (stepSize * stepSize) / (8 * SKILLET_R);
  const excessStep = stepSize > 0.0062 ? stepSize - 0.0062 : 0;
  const coarseMobilePad = stepSize > 0.0115 ? (stepSize - 0.0115) * 0.38 : 0;
  const bevelSagitta = Math.min(0.0052, excessStep * 0.25 + coarseMobilePad);
  const effSkilletR = EFF_SKILLET_R + chordSagitta * 2.2 + bevelSagitta * 0.78;
  const effSkilletRSq = effSkilletR * effSkilletR;
  const effRimY = EFF_RIM_Y + bevelSagitta * 1.28;
  const effRimYGuard = effRimY + 0.001;
  const effBevelR = EFF_BEVEL_R;
  const effBevelRSq = effBevelR * effBevelR;
  const effCoreR = effSkilletR - effBevelR;
  const effCoreRSq = effCoreR * effCoreR;
  const invEffCoreRSq = 1 / effCoreRSq;
  const effBevelY = effRimY - effBevelR;
  const effCavityDepth = effRimY - SKILLET_CENTER_Y;
  const effBaseR = EFF_BASE_R + chordSagitta;
  const effWallDr = effSkilletR - effBaseR;
  const invEffWallSpanY = 1 / (effBevelY - PLINTH_TOP_Y);
  const effHandleRxBase = HANDLE_RX_BASE + bevelSagitta * 0.68;
  const effHandleRyTop = HANDLE_RY_TOP + bevelSagitta * 0.68;
  const invHandleRyTop = 1 / effHandleRyTop;
  const invHandleRyBot = 1 / HANDLE_RY_BOT;
  const effHandleMaxY = HANDLE_CENTER_Y0 + HANDLE_CENTER_DY + effHandleRyTop + 0.003;
  const colliderMaxY = effHandleMaxY > effRimY + 0.002 ? effHandleMaxY : effRimY + 0.002;
  // Rim-wrap shading transition zone radii squared for curvature-adaptive normal smoothing
  const rimWrapInnerRSq = (effCoreR - 0.028) * (effCoreR - 0.028);
  const rimWrapOuterRSq = (effSkilletR + 0.018) * (effSkilletR + 0.018);
  const rimWrapMinY = effBevelY - 0.028;
  const rimBandSpan = rimWrapOuterRSq - rimWrapInnerRSq;
  const invRimEdge = rimBandSpan > 1e-9 ? 1 / (rimBandSpan * 0.24) : 0;
  const invYBand = effBevelY > rimWrapMinY ? 1 / (effBevelY - rimWrapMinY) : 0;
  const hugBaseR = effBaseR + 0.0042;

  // Pack all constant per-instance floats into one unboxed Float64Array (eliminates V8 HeapNumber boxing)
  const cfg = new Float64Array(CFG_LEN);
  cfg[CFG_COLLIDER_MAX_Y] = colliderMaxY;
  cfg[CFG_EFF_HANDLE_MAX_Y] = effHandleMaxY;
  cfg[CFG_EFF_HANDLE_RX_BASE] = effHandleRxBase;
  cfg[CFG_EFF_HANDLE_RY_TOP] = effHandleRyTop;
  cfg[CFG_INV_HANDLE_RY_TOP] = invHandleRyTop;
  cfg[CFG_INV_HANDLE_RY_BOT] = invHandleRyBot;
  cfg[CFG_EFF_RIM_Y] = effRimY;
  cfg[CFG_EFF_RIM_Y_GUARD] = effRimYGuard;
  cfg[CFG_EFF_SKILLET_R] = effSkilletR;
  cfg[CFG_EFF_SKILLET_R_SQ] = effSkilletRSq;
  cfg[CFG_EFF_CORE_R] = effCoreR;
  cfg[CFG_EFF_CORE_R_SQ] = effCoreRSq;
  cfg[CFG_INV_EFF_CORE_R_SQ] = invEffCoreRSq;
  cfg[CFG_EFF_BEVEL_Y] = effBevelY;
  cfg[CFG_EFF_BEVEL_R] = effBevelR;
  cfg[CFG_EFF_BEVEL_R_SQ] = effBevelRSq;
  cfg[CFG_EFF_CAVITY_DEPTH] = effCavityDepth;
  cfg[CFG_EFF_BASE_R] = effBaseR;
  cfg[CFG_EFF_WALL_DR] = effWallDr;
  cfg[CFG_INV_EFF_WALL_SPAN_Y] = invEffWallSpanY;
  cfg[CFG_RIM_WRAP_INNER_R_SQ] = rimWrapInnerRSq;
  cfg[CFG_RIM_WRAP_OUTER_R_SQ] = rimWrapOuterRSq;
  cfg[CFG_RIM_WRAP_MIN_Y] = rimWrapMinY;
  cfg[CFG_INV_RIM_EDGE] = invRimEdge;
  cfg[CFG_INV_Y_BAND] = invYBand;
  cfg[CFG_HUG_BASE_R] = hugBaseR;
  cfg[CFG_HUG_MIN_R_SQ] = hugBaseR * hugBaseR;
  cfg[CFG_HUG_TOP_Y] = effBevelY + 0.003;

  // Pre-allocated SoA Float64 vertex buffers (eliminates float32<->float64 conversions in V8 TurboFan
  // hot loops while fitting entirely in L1 cache) + Float32 normal cache & sparse shoulder list
  const posX = new Float64Array(count);
  const posY = new Float64Array(count);
  const posZ = new Float64Array(count);
  const prevX = new Float64Array(count);
  const prevY = new Float64Array(count);
  const prevZ = new Float64Array(count);
  const homeX = new Float64Array(count);
  const homeZ = new Float64Array(count);
  const baseInvMass = new Float64Array(count);
  const invMass = new Float64Array(count);
  const gravStepY = new Float64Array(count);
  const rimHugMask = new Float64Array(count);
  const rawNorm = new Float32Array(count * 3);
  const cachedNorm = new Float32Array(count * 3);
  const shoulderIdx = new Uint16Array(count);
  const shoulderWt = new Float32Array(count);
  // Precomputed aerodynamic & thermal-flutter per-vertex tables (eliminates per-vertex sqrt/trig in hot loop)
  const domeFactor = new Float64Array(count);
  const edgeMask = new Float64Array(count);
  const aeroDirX = new Float64Array(count);
  const aeroDirZ = new Float64Array(count);
  const cosPA = new Float64Array(count);
  const sinPA = new Float64Array(count);
  const cosPB = new Float64Array(count);
  const sinPB = new Float64Array(count);
  const initArchY = new Float64Array(count);
  // Contact bitmask per vertex: 0 = free, 1 = top/floor, 2 = vertical wall, 3 = bevel/handle/mixed
  const contactMask = new Uint8Array(count);

  const SUPER_EXP = 2.20;
  const INV_SUPER_EXP = 1 / SUPER_EXP;
  const INV_EDGE_BAND = 1 / 0.45;
  const CORNER_FOLD_RADIAL = 0.00058;
  const MICRO_PLEAT_RADIAL = 0.00042;
  // Resolution-normalized perimeter reach compensation: coarse mobile grids (20-seg) have larger
  // bevel sagitta + slightly wider structural convergence than 24-seg desktop; adding ~1.15 mm/seg
  // below DEFAULT_SEGMENTS aligns 20-seg & 24-seg lower skillet belly exposure inside 45-50%
  const resSkirtReachComp = segs < DEFAULT_SEGMENTS ? (DEFAULT_SEGMENTS - segs) * 0.00115 : 0;
  // Focused front-skirt fullness along the camera-facing 45° edge (ux = -1) plus balanced flank
  // shoulder coverage around the ±52° pull-tab zones so the front hem drapes evenly around
  // y ~= 0.036-0.039 m (preserving 45-50% exposure of the gleaming lower stainless skillet belly),
  // tucks both 24 mm crimson pull tabs cleanly beneath the stitched hem, and keeps the badge flat and crisp
  const FRONT_CENTER_LOBE = 0.0144;
  const FRONT_LOBE_CENTER_UZ = 0.0;
  const FRONT_LOBE_INV_SIGMA = 1 / 0.72;
  const PULL_TAB_FLANK_LOBE = 0.0039;
  const invMaxCornerR = 1 / (halfSize * Math.SQRT2 * Math.pow(0.5, INV_SUPER_EXP));

  for (let iz = 0; iz < rows; iz++) {
    const gzRaw = -halfSize + iz * stepSize;
    const uz = gzRaw * invHalfSize;
    const absUz = Math.abs(uz);
    const absUzPow = Math.pow(absUz, SUPER_EXP);
    const scaleX = Math.pow(1 - 0.5 * absUzPow, INV_SUPER_EXP);
    const rowOffset = iz * cols;
    const distZ = iz < segs - iz ? iz : segs - iz;
    const onBorderZ = distZ === 0;
    for (let ix = 0; ix < cols; ix++) {
      const idx = rowOffset + ix;
      const gxRaw = -halfSize + ix * stepSize;
      // Smooth superellipse mapping (|x|^2.18 + |z|^2.18 <= halfSize^2.18) preserving crisp
      // woven corners with natural scalloped rim flutes and zero dog-ear spikes
      const ux = gxRaw * invHalfSize;
      const absUx = Math.abs(ux);
      const absUxPow = Math.pow(absUx, SUPER_EXP);
      const scaleZ = Math.pow(1 - 0.5 * absUxPow, INV_SUPER_EXP);
      let gx = gxRaw * scaleX;
      let gz = gzRaw * scaleZ;

      // Deterministic 4-corner-aligned woven fold seeding + twin flanking micro-pleats + broad front-skirt
      // fullness distributed smoothly from ux = 0 -> -1 so the front 'PYRO · 14×14″ EN 1869' badge keeps
      // near-1:1 UV proportions while each corner forms a crisp, museum-grade woven fiberglass fold
      const uMax = absUx > absUz ? absUx : absUz;
      const rLocal = Math.hypot(gx, gz);
      let pleatArchY = 0;
      if (rLocal > 1e-6) {
        let undul = 0;
        if (uMax > 0.55) {
          const edgeT = uMax >= 1 ? 1 : (uMax - 0.55) * INV_EDGE_BAND;
          const edgeW = edgeT * edgeT * (3 - 2 * edgeT);
          const theta = Math.atan2(gz, gx);
          // Keep the front badge face (ux < -0.50, |uz| < 0.44) calm and flat for crisp typography
          const inFrontBadge = ux < -0.50 && absUz < 0.44;
          const pleatScale = inFrontBadge ? 0.16 : 1.0;
          // -cos(4*theta) peaks at the 4 woven corners (±45°, ±135°); cos(8*theta) sculpts flanking valleys
          const cornerWave = -Math.cos(theta * 4.0);
          const microWave = Math.cos(theta * 8.0);
          undul +=
            resSkirtReachComp * edgeW +
            (cornerWave * CORNER_FOLD_RADIAL + microWave * MICRO_PLEAT_RADIAL) *
              edgeW *
              pleatScale;
          // Out-of-plane overhead corner-fold seed steers heavy woven fiberglass into crisp conical corner folds
          pleatArchY =
            (cornerWave * 0.0014 + microWave * 0.0005) *
            edgeW *
            (inFrontBadge ? 0.15 : 1.0);
        }
        if (ux < 0) {
          const frontT = ux <= -1 ? 1 : -ux;
          const frontW = frontT * frontT * (3 - 2 * frontT);
          const duz = (uz - FRONT_LOBE_CENTER_UZ) * FRONT_LOBE_INV_SIGMA;
          undul += FRONT_CENTER_LOBE * frontW * Math.exp(-duz * duz);
        }
        // Balanced flank shoulder coverage beside both ±52° crimson pull-tab anchors (uz = ±1, centered
        // at ux = -0.74 just behind the front corners so the full 24 mm webbing width emerges cleanly
        // beneath the stitched hem at matched left/right shoulder height with zero cloth overhang)
        if (absUz > 0.55 && ux < -0.15) {
          const flankT = absUz >= 1 ? 1 : (absUz - 0.55) / 0.45;
          const flankW = flankT * flankT * (3 - 2 * flankT);
          const dux = (ux + 0.72) / 0.34;
          const rightBoost = uz > 0 ? 1.50 : 0.18;
          undul += PULL_TAB_FLANK_LOBE * rightBoost * flankW * Math.exp(-dux * dux);
        }
        if (undul !== 0) {
          const radialScale = (rLocal + undul) / rLocal;
          gx *= radialScale;
          gz *= radialScale;
        }
      }

      const rx = gx * CLOTH_COS - gz * CLOTH_SIN;
      const rz = gx * CLOTH_SIN + gz * CLOTH_COS;
      const hx = CLOTH_CENTER_X + rx;
      const hz = CLOTH_CENTER_Z + rz;
      homeX[idx] = hx;
      homeZ[idx] = hz;

      // Precomputed per-vertex rim-hug weight:
      // - Smoothly attenuated to 0 over the upper-right handle bolster so the handle notch drapes organically
      // - Slightly boosted (1.22x) across the camera-facing front skirt so the badge face hangs crisp & plumb
      const hAlong = hx * HANDLE_COS + hz * HANDLE_SIN;
      const hAbsLat = Math.abs(-hx * HANDLE_SIN + hz * HANDLE_COS);
      let handleClear = 1;
      if (hAlong > 0.072 && hAbsLat < 0.062) {
        const latT = hAbsLat <= 0.022 ? 0 : (hAbsLat - 0.022) / (0.062 - 0.022);
        handleClear = latT * latT * (3 - 2 * latT);
      }
      const frontBoost = ux < -0.45 && absUz < 0.65 ? 1.22 : 1.0;
      rimHugMask[idx] = handleClear * frontBoost;

      // Aerodynamic parachute dome profile & precomputed radial billow direction
      const rHome = Math.hypot(rx, rz);
      const rNorm = Math.min(1, rHome * invMaxCornerR);
      const oneMinusR2 = Math.max(0, 1 - rNorm * rNorm);
      const dome = oneMinusR2 * Math.sqrt(oneMinusR2);
      domeFactor[idx] = dome;
      const eMask = Math.min(1, 3.2 * rNorm * (1 - 0.42 * rNorm));
      edgeMask[idx] = eMask;
      if (rHome > 1e-6) {
        const dirScale = (eMask * (1 - dome)) / rHome;
        aeroDirX[idx] = rx * dirScale;
        aeroDirZ[idx] = rz * dirScale;
      }

      // Precomputed dual-servo spreader unfurl camber + low-frequency corner-fold pleat seed
      // (zero runtime trig in resetOverhead(), exact C1 match with spreader-bar clamp height)
      initArchY[idx] =
        dome * 0.0052 +
        Math.cos(rx * invHalfSize * 1.15) * 0.0018 +
        Math.sin(rz * invHalfSize * 1.35 + rx * 4.2) * 0.0010 +
        pleatArchY;

      // Deterministic incommensurate spatial wave phases for organic thermal-updraft flutter
      const pA = rx * 28.5 + rz * 19.0 + rNorm * 4.2;
      const pB = rx * 20.5 - rz * 31.5 - rNorm * 3.1;
      cosPA[idx] = Math.cos(pA);
      sinPA[idx] = Math.sin(pA);
      cosPB[idx] = Math.cos(pB);
      sinPB[idx] = Math.sin(pB);

      const distX = ix < segs - ix ? ix : segs - ix;
      const onBorderX = distX === 0;
      const minBorderDist = distX < distZ ? distX : distZ;
      // Graduated weighted fiberglass hem: reinforced stitched pull-tab corners (heaviest) -> doubled hem -> inner seam -> weave interior
      const isCorner = distX <= 1 && distZ <= 1 && (onBorderX || onBorderZ);
      const w = isCorner
        ? CORNER_INV_MASS
        : onBorderX || onBorderZ
          ? PERIMETER_INV_MASS
          : minBorderDist === 1
            ? INNER_HEM_INV_MASS
            : 1;
      baseInvMass[idx] = w;
      invMass[idx] = w;
      const gMulBase = isCorner
        ? CORNER_GRAV_MUL
        : onBorderX || onBorderZ
          ? PERIMETER_GRAV_MUL
          : minBorderDist === 1
            ? INNER_HEM_GRAV_MUL
            : 1;
      // Smooth radial skirt + corner gravity bias so heavy ~450 g/m² woven corners lead descent cleanly
      const skirtT = rNorm > 0.50 ? (rNorm - 0.50) * 2.0 : 0;
      const skirtW = skirtT * skirtT * (3 - 2 * skirtT);
      const cornerProd = absUx * absUz;
      const cornerProx = cornerProd * cornerProd;
      const gMul = gMulBase + RADIAL_SKIRT_GRAV_BIAS * skirtW + CORNER_GRAV_BIAS * cornerProx;
      gravStepY[idx] = GRAVITY_STEP_Y * gMul;
    }
  }

  // Pre-allocated cache-friendly interleaved constraint buffers (2 prefetch streams instead of 5):
  // [0..structEnd) = structural springs; [structEnd..constraintCount) = shear + bend + hem skip-2 bend springs
  const structuralCount = 2 * (segs + 1) * segs;
  const shearCount = 2 * segs * segs;
  const bendCount = segs >= 2 ? 2 * (segs + 1) * (segs - 1) : 0;
  let hemBend2Count = 0;
  if (segs >= 3) {
    for (let iz = 0; iz < rows; iz++) {
      if (iz < 2 || iz > segs - 2) hemBend2Count += segs - 2;
    }
    for (let ix = 0; ix < cols; ix++) {
      if (ix < 2 || ix > segs - 2) hemBend2Count += segs - 2;
    }
  }
  const constraintCount = structuralCount + shearCount + bendCount + hemBend2Count;

  const cA = new Uint16Array(constraintCount);
  const cB = new Uint16Array(constraintCount);
  // Flat SoA squared rest lengths & precomputed unconstrained Gauss-Seidel weights preserve
  // full V8 TurboFan bounds-check elimination on loop index `c` (zero per-constraint bounds checks)
  const cRestSq = new Float64Array(constraintCount);
  const cStiff = new Float64Array(constraintCount);
  const cWeightA = new Float64Array(constraintCount);
  const cWeightB = new Float64Array(constraintCount);

  let write = 0;
  const addConstraint = (a: number, b: number, stiff: number, restSqScale: number = 1) => {
    cA[write] = a;
    cB[write] = b;
    const dx = homeX[b] - homeX[a];
    const dz = homeZ[b] - homeZ[a];
    cRestSq[write] = (dx * dx + dz * dz) * restSqScale;
    cStiff[write] = stiff;
    const invA = baseInvMass[a];
    const invB = baseInvMass[b];
    const stiffOverSum = stiff / (invA + invB);
    cWeightA[write] = stiffOverSum * invA;
    cWeightB[write] = stiffOverSum * invB;
    write++;
  };

  // Structural springs (horizontal + vertical)
  for (let iz = 0; iz < rows; iz++) {
    const rowOffset = iz * cols;
    for (let ix = 0; ix < cols; ix++) {
      const idx = rowOffset + ix;
      if (ix < segs) addConstraint(idx, idx + 1, STIFF_STRUCTURAL);
      if (iz < segs) addConstraint(idx, idx + cols, STIFF_STRUCTURAL);
    }
  }
  const structEnd = write;

  // Spatially graduated shear & bend stiffness helper (zero runtime cost — precomputed into cWeightA/B):
  // Core crown & front badge zone stay crisp and undistorted; outer rim-wrap & hanging skirt stay
  // supple enough to bend cleanly 90° over the rolled lip into organic conical pleats hugging the wall.
  const coreStiffRadius = effCoreR - 0.008;
  const skirtStiffSpan = 0.028;
  const computeSkirtBlend = (a: number, b: number): number => {
    const mx = 0.5 * (homeX[a] + homeX[b]) - CLOTH_CENTER_X;
    const mz = 0.5 * (homeZ[a] + homeZ[b]) - CLOTH_CENTER_Z;
    const rMid = Math.hypot(mx, mz);
    if (rMid <= coreStiffRadius) return 0;
    const t = (rMid - coreStiffRadius) / skirtStiffSpan;
    const tc = t >= 1 ? 1 : t;
    return tc * tc * (3 - 2 * tc);
  };

  // Shear springs (both cell diagonals)
  for (let iz = 0; iz < segs; iz++) {
    const rowOffset = iz * cols;
    for (let ix = 0; ix < segs; ix++) {
      const idx = rowOffset + ix;
      const b1 = computeSkirtBlend(idx, idx + cols + 1);
      const b2 = computeSkirtBlend(idx + 1, idx + cols);
      addConstraint(idx, idx + cols + 1, STIFF_SHEAR_CORE + (STIFF_SHEAR_SKIRT - STIFF_SHEAR_CORE) * b1);
      addConstraint(idx + 1, idx + cols, STIFF_SHEAR_CORE + (STIFF_SHEAR_SKIRT - STIFF_SHEAR_CORE) * b2);
    }
  }

  // Resolution-normalized anisotropic skirt bending stiffness (20-seg mobile & 24-seg desktop wrap identically):
  // radial lip-wrap springs stay supple so heavy fiberglass drapes plumb against the skillet wall,
  // while circumferential skirt springs stay firmer to sculpt broad, organic mineral-fiber flutes.
  const resBendScale = Math.min(1.0, (segs / DEFAULT_SEGMENTS) * (segs / DEFAULT_SEGMENTS));
  const bendCore = STIFF_BEND_CORE * (0.75 + 0.25 * resBendScale);
  const bendSkirtRadial = STIFF_BEND_SKIRT_RADIAL * resBendScale;
  const bendSkirtCirc = STIFF_BEND_SKIRT_CIRC * resBendScale;

  // Bend springs (skip-1 horizontal + vertical with radial/circumferential skirt anisotropy)
  for (let iz = 0; iz < rows; iz++) {
    const rowOffset = iz * cols;
    const distZ = iz < segs - iz ? iz : segs - iz;
    for (let ix = 0; ix < cols; ix++) {
      const idx = rowOffset + ix;
      const distX = ix < segs - ix ? ix : segs - ix;
      if (ix + 2 < cols) {
        const b = computeSkirtBlend(idx, idx + 2);
        const midDistX = ix + 1 < segs - (ix + 1) ? ix + 1 : segs - (ix + 1);
        const targetSkirt = distZ <= midDistX ? bendSkirtCirc : bendSkirtRadial;
        addConstraint(idx, idx + 2, bendCore + (targetSkirt - bendCore) * b);
      }
      if (iz + 2 < rows) {
        const b = computeSkirtBlend(idx, idx + cols * 2);
        const midDistZ = iz + 1 < segs - (iz + 1) ? iz + 1 : segs - (iz + 1);
        const targetSkirt = distX <= midDistZ ? bendSkirtCirc : bendSkirtRadial;
        addConstraint(idx, idx + cols * 2, bendCore + (targetSkirt - bendCore) * b);
      }
    }
  }

  // Outer-hem skip-2 circumferential bend springs (outer 2 stitched hem rings along each border):
  // cylinder-gathered rest length eliminates hoop-skirt flare while suppressing thin-fabric 2-cell
  // Nyquist crimping so excess woven perimeter forms broad, weighty mineral-fiber scalloped flutes.
  if (segs >= 3) {
    const hemBend2Stiff = STIFF_BEND_HEM_SKIP2 * resBendScale;
    for (let iz = 0; iz < rows; iz++) {
      if (iz >= 2 && iz <= segs - 2) continue;
      const rowOffset = iz * cols;
      const edgeRing = iz === 0 || iz === segs ? 1.0 : 0.72;
      const stiff = hemBend2Stiff * edgeRing;
      for (let ix = 0; ix + 3 < cols; ix++) {
        addConstraint(rowOffset + ix, rowOffset + ix + 3, stiff, HEM_SKIP2_REST_SQ_SCALE);
      }
    }
    for (let ix = 0; ix < cols; ix++) {
      if (ix >= 2 && ix <= segs - 2) continue;
      const edgeRing = ix === 0 || ix === segs ? 1.0 : 0.72;
      const stiff = hemBend2Stiff * edgeRing;
      for (let iz = 0; iz + 3 < rows; iz++) {
        addConstraint(iz * cols + ix, (iz + 3) * cols + ix, stiff, HEM_SKIP2_REST_SQ_SCALE);
      }
    }
  }

  // Mutable float state in an unboxed Float64Array prevents V8 closure-context HeapNumber boxing
  const stateF64 = new Float64Array(ST_LEN);
  stateF64[ST_OVERHEAD_Y] = DEFAULT_LIFT_Y;
  stateF64[ST_CENTER_HEIGHT] = DEFAULT_LIFT_Y;
  let clampActive = false;
  let hasContacted = false;
  let substepCount = 0;
  let contactSteps = 0;
  let sleeping = false;
  let sleepStreak = 0;
  let normalsDirty = true;
  let centerHeightDirty = true;

  const resetOverhead = (liftY: number = DEFAULT_LIFT_Y): void => {
    const safeLiftY = Number.isFinite(liftY) ? liftY : DEFAULT_LIFT_Y;
    const startY = Math.max(SKILLET_RIM_Y + 0.02, safeLiftY);
    stateF64.fill(0);
    stateF64[ST_OVERHEAD_Y] = startY;
    stateF64[ST_CENTER_HEIGHT] = startY;
    clampActive = false;
    hasContacted = false;
    substepCount = 0;
    contactSteps = 0;
    sleeping = false;
    sleepStreak = 0;
    normalsDirty = true;
    centerHeightDirty = true;

    for (let i = 0; i < count; i++) {
      const x = homeX[i];
      const z = homeZ[i];
      const y = startY + initArchY[i];

      posX[i] = x;
      posY[i] = y;
      posZ[i] = z;
      prevX[i] = x;
      prevY[i] = y;
      prevZ[i] = z;
      invMass[i] = baseInvMass[i];
      contactMask[i] = 0;
    }
  };

  const centerRowStart = (rows >> 1) * cols;
  let clampStartIdx = centerRowStart + (cols >> 1);
  let clampEndIdx = clampStartIdx;
  for (let ix = 0; ix < cols; ix++) {
    const idx = centerRowStart + ix;
    if (
      Math.hypot(homeX[idx] - CLOTH_CENTER_X, homeZ[idx] - CLOTH_CENTER_Z) <=
      SPREADER_CLAMP_HALF_X
    ) {
      if (idx < clampStartIdx) clampStartIdx = idx;
      if (idx > clampEndIdx) clampEndIdx = idx;
    }
  }

  const stepSubstep = (): void => {
    const releaseProgress = stateF64[ST_RELEASE_P];
    substepCount++;
    const holdSpreaderClamp = releaseProgress < SPREADER_RELEASE_END;

    // Smooth heavy-weave damping ramp after initial contact -> calm stillness once flame suffocates
    let dampH = AIR_DAMPING_FREEFALL;
    let dampV = AIR_DAMPING_FREEFALL;
    let settleEase = 0;
    let calmEase = 0;
    if (hasContacted) {
      contactSteps++;
      const settleT =
        contactSteps >= SETTLE_DAMP_RAMP_STEPS ? 1 : contactSteps / SETTLE_DAMP_RAMP_STEPS;
      settleEase = settleT * settleT * (3 - 2 * settleT);
      dampH = AIR_DAMPING_FREEFALL + (AIR_DAMPING_HORIZ_SETTLE - AIR_DAMPING_FREEFALL) * settleEase;
      dampV = AIR_DAMPING_FREEFALL + (AIR_DAMPING_VERT_SETTLE - AIR_DAMPING_FREEFALL) * settleEase;
      if (contactSteps > THERMAL_DURATION_STEPS) {
        const ct = (contactSteps - THERMAL_DURATION_STEPS) / CALM_RAMP_STEPS;
        const calmT = ct >= 1 ? 1 : ct;
        calmEase = calmT * calmT * (3 - 2 * calmT);
        dampH += (AIR_DAMPING_CALM - dampH) * calmEase;
        dampV += (AIR_DAMPING_CALM - dampV) * calmEase;
      }
    }

    // 1. Module-scope Float64 Verlet integration with aerodynamic parachute billow & ground-effect cushion
    if (!holdSpreaderClamp && clampActive) {
      for (let i = clampStartIdx; i <= clampEndIdx; i++) {
        invMass[i] = baseInvMass[i];
      }
      clampActive = false;
    }

    stateF64[ST_DAMP_H] = dampH;
    stateF64[ST_DAMP_V] = dampV;
    stateF64[ST_SETTLE_EASE] = settleEase;
    stateF64[ST_CALM_EASE] = calmEase;
    stateF64[ST_RIM_HUG_W] =
      hasContacted && !holdSpreaderClamp && settleEase < 1
        ? SKIRT_RIM_HUG_STRENGTH * (1 - settleEase)
        : 0;

    integrateVerletKernel(
      posX,
      posY,
      posZ,
      prevX,
      prevY,
      prevZ,
      domeFactor,
      aeroDirX,
      aeroDirZ,
      gravStepY,
      rimHugMask,
      contactMask,
      count,
      stateF64,
      cfg,
    );
    let minPosY = stateF64[ST_MIN_POS_Y];
    let maxPosZ = stateF64[ST_MAX_POS_Z];

    // 1b. Brief dual-servo spreader bar clamp (pinned only on the ~7-vertex central strip during initial peel;
    //     C1-continuous quadratic gravity-matched drop from exact initial crown camber preserves exact downward
    //     Verlet velocity across clamp release so weighted corners & crown unfurl seamlessly in 0.25× slow motion)
    if (holdSpreaderClamp) {
      clampActive = true;
      const releaseT = releaseProgress / SPREADER_RELEASE_END;
      const dropOffset = releaseT * releaseT * 0.015;
      const startY = stateF64[ST_OVERHEAD_Y];
      for (let i = clampStartIdx; i <= clampEndIdx; i++) {
        const x = homeX[i];
        const y = startY + initArchY[i] - dropOffset;
        const z = homeZ[i];
        const dyStep = prevY[i] - y;
        const clampedDy =
          dyStep <= 0 ? 0 : dyStep > SPREADER_MAX_CLAMP_STEP_DY ? SPREADER_MAX_CLAMP_STEP_DY : dyStep;
        invMass[i] = 0;
        posX[i] = x;
        posY[i] = y;
        posZ[i] = z;
        prevX[i] = x;
        prevY[i] = y + clampedDy;
        prevZ[i] = z;
        if (y < minPosY) minPosY = y;
        if (z > maxPosZ) maxPosZ = z;
      }
    }

    // 1c. Subtle convective thermal-updraft flutter on approach & initial contact,
    //     damping smoothly to exact zero as the flame suffocates beneath the fiberglass blanket
    let hasThermal = false;
    if (minPosY < THERMAL_START_Y && contactSteps < THERMAL_DURATION_STEPS) {
      let thermalEnv: number;
      if (!hasContacted) {
        thermalEnv = 0.40;
      } else {
        const u = contactSteps / THERMAL_DURATION_STEPS;
        const tail = 1 - u;
        const smoothTail = tail * tail * (3 - 2 * tail);
        const contactBoost = 0.40 + 0.60 * (contactSteps < 12 ? contactSteps / 12 : 1);
        thermalEnv = contactBoost * smoothTail * Math.exp(-u * 1.55);
      }
      if (thermalEnv > 1e-4) {
        hasThermal = true;
        stateF64[ST_THERMAL_ENV] = thermalEnv;
        stateF64[ST_T_SEC] = substepCount * FIXED_DT;
        applyThermalUpdraftKernel(
          posX,
          posY,
          posZ,
          invMass,
          edgeMask,
          aeroDirX,
          aeroDirZ,
          cosPA,
          sinPA,
          cosPB,
          sinPB,
          count,
          holdSpreaderClamp ? 1 : 0,
          stateF64,
          cfg,
        );
      }
    }

    const needsCollision = minPosY < colliderMaxY || maxPosZ > BACKSPLASH_MAX_Z;
    if (needsCollision) {
      hasContacted = true;
    }

    // 2. 6 symmetric Gauss-Seidel iterations via module-scope Float64 Jakobsen kernels:
    //    - 6 alternating structural passes (3 forward + 3 reverse, inextensible woven warp/weft, low rim strain)
    //    - 2 symmetric shear+bend passes (iter 0 forward, iter 3 reverse) tuned for heavy EN 1869 fiberglass
    //    - 3 analytic collision projections (iters 1, 3, 5) skipped completely while airborne
    if (holdSpreaderClamp) {
      for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
        const endC = iter === 0 || iter === 3 ? constraintCount : structEnd;
        const rev = (iter & 1) === 1;
        solveConstraintsPinned(posX, posY, posZ, invMass, cA, cB, cRestSq, cStiff, endC, rev);
        if (needsCollision && (rev || iter === SOLVER_ITERATIONS - 1)) {
          projectCollisionsKernel(posX, posY, posZ, invMass, contactMask, count, 1, cfg);
        }
      }
    } else {
      for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
        const endC = iter === 0 || iter === 3 ? constraintCount : structEnd;
        if ((iter & 1) === 0) {
          solveConstraintsForward(posX, posY, posZ, cA, cB, cRestSq, cWeightA, cWeightB, endC);
          if (needsCollision && iter === SOLVER_ITERATIONS - 1) {
            projectCollisionsKernel(posX, posY, posZ, invMass, contactMask, count, 0, cfg);
          }
        } else {
          solveConstraintsReverse(posX, posY, posZ, cA, cB, cRestSq, cWeightA, cWeightB, endC);
          if (needsCollision) {
            projectCollisionsKernel(posX, posY, posZ, invMass, contactMask, count, 0, cfg);
          }
        }
      }
    }

    // 3. Normal-aware contact friction (smooth initial rollover -> firm settled Coulomb grip) & deterministic sleep
    if (needsCollision) {
      const allowFreeSleep = !hasThermal && contactSteps >= THERMAL_DURATION_STEPS;
      const flags =
        (holdSpreaderClamp ? 1 : 0) |
        (hasThermal ? 2 : 0) |
        (allowFreeSleep ? 4 : 0);
      applyContactFrictionKernel(
        posX,
        posY,
        posZ,
        prevX,
        prevY,
        prevZ,
        invMass,
        contactMask,
        count,
        flags,
        stateF64,
        cfg,
      );

      if (
        !holdSpreaderClamp &&
        allowFreeSleep &&
        calmEase >= 1 &&
        stateF64[ST_MAX_DISP_SQ] < WHOLE_SLEEP_DISP_SQ
      ) {
        sleepStreak++;
        if (sleepStreak >= SLEEP_CONFIRM_SUBSTEPS) {
          prevX.set(posX);
          prevY.set(posY);
          prevZ.set(posZ);
          stateF64[ST_ACCUM] = 0;
          sleeping = true;
        }
      } else {
        sleepStreak = 0;
      }
    }

    normalsDirty = true;
    centerHeightDirty = true;
  };

  const step = (dt: number, releaseProgress: number): void => {
    if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(releaseProgress) || releaseProgress <= 0.0001) {
      return;
    }
    const p = releaseProgress > 1 ? 1 : releaseProgress;
    if (sleeping) {
      if (p >= SPREADER_RELEASE_END) {
        return;
      }
      sleeping = false;
      sleepStreak = 0;
    }
    const clampedDt = dt > MAX_FRAME_DT ? MAX_FRAME_DT : dt;
    let accum = stateF64[ST_ACCUM] + clampedDt;

    stateF64[ST_RELEASE_P] = p;
    let substeps = 0;
    while (accum + 1e-9 >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      if (sleeping && p >= SPREADER_RELEASE_END) {
        accum = 0;
        break;
      }
      stepSubstep();
      accum -= FIXED_DT;
      if (accum < 1e-9) accum = 0;
      substeps++;
    }
    if (substeps === MAX_SUBSTEPS && accum > FIXED_DT) {
      accum = FIXED_DT;
    }
    stateF64[ST_ACCUM] = accum;
  };

  const centerFallbackIdx = (rows >> 1) * cols + (cols >> 1);

  const getCenterHeight = (): number => {
    if (!centerHeightDirty) {
      return stateF64[ST_CENTER_HEIGHT];
    }
    let minY = Infinity;
    for (let i = 0; i < count; i++) {
      const px = posX[i];
      const pz = posZ[i];
      if (px * px + pz * pz < CENTER_PROBE_RADIUS_SQ) {
        const py = posY[i];
        if (py < minY) {
          minY = py;
        }
      }
    }
    const result = minY === Infinity ? posY[centerFallbackIdx] : minY;
    stateF64[ST_CENTER_HEIGHT] = result;
    centerHeightDirty = false;
    return result;
  };

  const writeToGeometry = (geo: THREE.PlaneGeometry): void => {
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr) return;
    const arr = posAttr.array as Float32Array;
    const n = count < posAttr.count ? count : posAttr.count;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      arr[i3] = posX[i];
      arr[i3 + 1] = posY[i];
      arr[i3 + 2] = posZ[i];
    }
    posAttr.needsUpdate = true;

    // Fast cached curvature-adaptive rim-wrap normals (zero heap allocations, instant memcpy once settled)
    const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    if (normAttr && normAttr.count >= count) {
      if (normalsDirty) {
        computeRimSmoothNormals(
          posX,
          posY,
          posZ,
          rawNorm,
          cachedNorm,
          shoulderIdx,
          shoulderWt,
          rows,
          cols,
          segs,
          cfg,
        );
        normalsDirty = false;
      }
      const nArr = normAttr.array as Float32Array;
      if (normAttr.count === count) {
        nArr.set(cachedNorm);
      } else {
        const n3 = count * 3;
        for (let k = 0; k < n3; k++) {
          nArr[k] = cachedNorm[k];
        }
      }
      normAttr.needsUpdate = true;
    } else {
      geo.computeVertexNormals();
    }
  };

  resetOverhead(DEFAULT_LIFT_Y);

  return {
    resetOverhead,
    step,
    writeToGeometry,
    getCenterHeight,
  };
}
