import { describe, expect, it } from 'vitest';
import {
  FireSweepSim,
  ROBOT_COLLIDERS,
  buildCollidersFromParts,
  CANDLE_H,
  TARGET_STANDOFF_M,
  type SweepMode,
} from './fireSweepPhysics';

const SPEEDS = [0.10, 0.25, 0.45] as const;
const MODES: readonly SweepMode[] = ['drag', 'release'];

describe('FireSweepSim CAD-exact XPBD physics solver', () => {
  it('initializes with 0.0 mm robot/candle/floor penetration and strictly ahead of webcam mast', () => {
    for (const mode of MODES) {
      const sim = new FireSweepSim({ candleX: 0.48, speed: 0.25, mode });
      const pen = sim.countPenetrations();
      expect(pen.count).toBe(0);
      expect(pen.maxPenetrationMm).toBe(0);

      // Verify rear edge starts cleanly ahead of Front_Webcam_Mast_Spine & Front_Webcam_Perch_Bar (maxX = 0.104 m)
      let minLocalX = Infinity;
      for (let id = 0; id < sim.count; id++) {
        const lx = sim.x[id * 3]! - sim.carX;
        if (lx < minLocalX) minLocalX = lx;
      }
      expect(minLocalX).toBeGreaterThan(0.11);
    }
  });

  for (const mode of MODES) {
    for (const speed of SPEEDS) {
      it(`mode="${mode}" at ${speed.toFixed(2)} m/s has 0 robot/candle/floor penetrations, no NaN/explosion, and smothers flame`, () => {
        const sim = new FireSweepSim({ candleX: 0.48, speed, mode });
        const totalSteps = 1440; // 6.0 s at 240 Hz
        let maxParticlePenMm = 0;
        let maxStretch = 0;

        for (let step = 0; step < totalSteps; step++) {
          sim.step();

          if (step % 12 === 0) {
            const rep = sim.countPenetrations();
            expect(rep.count, `${mode} v=${speed} t=${sim.t.toFixed(2)}s worst=${rep.worstColliderId}`).toBe(0);
            if (rep.maxPenetrationMm > maxParticlePenMm) {
              maxParticlePenMm = rep.maxPenetrationMm;
            }
            const stretch = sim.maxStretchRatio();
            if (stretch > maxStretch) maxStretch = stretch;
          }
        }

        // Zero NaN or runaway particle positions
        for (let i = 0; i < sim.x.length; i++) {
          const val = sim.x[i]!;
          expect(Number.isFinite(val)).toBe(true);
          expect(Math.abs(val)).toBeLessThan(5.0);
        }

        const tel = sim.getTelemetry();
        expect(maxParticlePenMm).toBe(0);
        expect(tel.peakPenetrationMm).toBe(0);
        expect(tel.outAt).not.toBeNull();
        expect(tel.flameIntensity).toBe(0);

        if (mode === 'drag') {
          expect(maxStretch).toBeLessThanOrEqual(0.06);
          expect(Math.abs(tel.cameraToFireM - TARGET_STANDOFF_M)).toBeLessThan(0.005);
        } else {
          // Fork tip release remains stable and bounded while sliding off the fork tips
          expect(maxStretch).toBeLessThan(0.18);
          expect(tel.cameraToFireM).toBeGreaterThan(TARGET_STANDOFF_M + 0.15);
        }
      }, 20_000);
    }
  }

  it('caps frame delta and substeps cleanly in advance()', () => {
    const sim = new FireSweepSim({ candleX: 0.48, speed: 0.25, mode: 'drag' });
    const steps = sim.advance(5.0); // huge tab-switch lag spike
    expect(steps).toBeLessThanOrEqual(6);
    expect(sim.countPenetrations().count).toBe(0);
    expect(sim.getTelemetry().t).toBeLessThan(0.05);
  });

  it('exposes complete CAD colliders and refines cleanly from optional STL mesh data', () => {
    expect(ROBOT_COLLIDERS.length).toBeGreaterThanOrEqual(13);
    const refined = buildCollidersFromParts(undefined);
    expect(refined.length).toBe(ROBOT_COLLIDERS.length);
    const fakeMast = {
      file: 'Front_Webcam_Mast_Spine',
      mesh: { positions: new Float32Array([0.075, 0.064, -0.007, 0.105, 0.152, 0.007]) },
    };
    const withParts = buildCollidersFromParts([fakeMast]);
    const mast = withParts.find((b) => b.id === 'webcam_mast_spine');
    expect(mast).toBeDefined();
    expect(mast!.maxX).toBeCloseTo(0.105, 5);
    expect(CANDLE_H).toBeCloseTo(0.070, 4);
  });
});
