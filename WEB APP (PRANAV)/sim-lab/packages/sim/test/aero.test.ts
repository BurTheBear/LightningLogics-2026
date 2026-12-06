import { describe, expect, it } from 'vitest';
import { aeroProfile, airDensity, boxMesh, optimalAngle, sphereFlow, terminalVelocity, trajectory, sphereMesh } from '../src';

describe('aerodynamics', () => {
  it('matches the closed-form vacuum range', () => {
    const v = 5, th = Math.PI / 4;
    const t = trajectory({ speed: v, angle: th, height: 0, mass: 1, cd: 0, area: 0 });
    expect(t.range).toBeCloseTo((v * v * Math.sin(2 * th)) / 9.81, 4);
    expect(Math.abs(t.dragWork)).toBeLessThan(1e-4); // impact interpolation only
  });
  it('drag shortens the throw and a tailwind lengthens it', () => {
    const base = { speed: 6, angle: 0.7, height: 0.3, mass: 0.35, cd: 1.05, area: 0.01 };
    const still = trajectory(base), vac = trajectory({ ...base, cd: 0 }), tail = trajectory({ ...base, wind: { x: 3, z: 0 } });
    expect(still.range).toBeLessThan(vac.range);
    expect(tail.range).toBeGreaterThan(still.range);
    expect(still.dragWork).toBeGreaterThan(0);
    const side = trajectory({ ...base, wind: { x: 0, z: 2 } });
    expect(side.lateral).toBeGreaterThan(0);
  });
  it('reaches terminal velocity when dropped', () => {
    const vt = terminalVelocity(0.05, 1.0, 0.02);
    const t = trajectory({ speed: 0, angle: 0, height: 200, mass: 0.05, cd: 1.0, area: 0.02 });
    expect(t.impactSpeed).toBeCloseTo(vt, 2);
  });
  it('optimal angle is 45° in vacuum and lower with drag', () => {
    const vac = optimalAngle({ speed: 5, height: 0, mass: 1, cd: 0, area: 0 });
    expect(vac.angle).toBeCloseTo(Math.PI / 4, 2);
    const drag = optimalAngle({ speed: 12, height: 0, mass: 0.05, cd: 1.1, area: 0.02 });
    expect(drag.angle).toBeLessThan(Math.PI / 4);
  });
  it('profiles frontal areas and guesses a coefficient', () => {
    const plate = aeroProfile(boxMesh(0.4, 0.004, 0.4));
    expect(plate.areaY).toBeCloseTo(0.16, 3);
    expect(plate.cdGuess).toBeCloseTo(1.17, 2);
    const ball = aeroProfile(sphereMesh(0.05, 32, 24));
    expect(ball.cdGuess).toBeCloseTo(0.47, 2);
  });
  it('potential flow has no normal velocity on the sphere and stagnates at the nose', () => {
    const R = 0.1;
    const [u] = sphereFlow(-R * 1.0001, 0, 0, R);
    expect(Math.abs(u)).toBeLessThan(1e-3);
    const top = sphereFlow(0, R * 1.0001, 0, R);
    expect(top[0]).toBeCloseTo(1.5, 2);
  });
  it('air density follows ISA', () => {
    expect(airDensity(0, 15)).toBeCloseTo(1.225, 2);
    expect(airDensity(1600, 15)).toBeLessThan(1.06);
  });
});
