import { describe, expect, it } from 'vitest';
import { Schematic } from '@lab/schema';
import { checkSchematic, simulatePower, findRails } from '../src';
import example from '../../../examples/blanket-launcher/schematic.json';

const asBuilt = Schematic.parse(example.asBuilt);
const revised = Schematic.parse(example.revised);

describe('schematic analyzer', () => {
  it('finds the rails', () => {
    const rails = findRails(asBuilt);
    expect(rails.find((r) => r.net === '5V_NANO')?.sourceKind).toBe('mcu-regulator');
    expect(rails.find((r) => r.net === 'VBAT')?.sourceKind).toBe('battery');
  });
  it('flags the as-built wiring problems', () => {
    const r = checkSchematic(asBuilt, { latchLoad: 120, latchFriction: 0.25, latchPinRadius: 0.003 });
    const ids = r.issues.map((i) => i.id);
    expect(ids).toContain('overcurrent-5V_NANO');
    expect(ids).toContain('servo-timer-D10');
    expect(ids).toContain('bulkcap-5V_NANO');
    expect(ids).toContain('no-fuse');
    expect(ids).toContain('motor-overvolt-M1');
    expect(ids).toContain('sim-servo-torque');
    expect(r.issues.filter((i) => i.severity === 'error').length).toBeGreaterThanOrEqual(2);
  });
  it('the revision clears every error', () => {
    const r = checkSchematic(revised);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.issues.map((i) => i.id)).not.toContain('no-fuse');
  });
  it('detects split grounds, wrong I2C pins, LED without resistor and A6 outputs', () => {
    const bad = Schematic.parse({
      ...example.asBuilt,
      components: [...example.asBuilt.components, { ref: 'LED2', type: 'led', part: 'LED', ratings: {}, pins: ['A', 'K'] }],
      nets: example.asBuilt.nets
        .map((n) => (n.name === 'SDA' ? { ...n, nodes: ['U1.A2', 'U4.SDA'] } : n.name === 'SERVO_SIG' ? { ...n, nodes: ['U1.A6', 'SV1.SIG'] } : n.name === 'GND' ? { ...n, nodes: n.nodes.filter((x) => x !== 'U2.GND') } : n))
        .concat([{ name: 'GND2', nodes: ['U2.GND'] }, { name: 'LED2', nodes: ['U1.D3', 'LED2.A'] }, { name: 'GND3', nodes: ['LED2.K'] }]),
    });
    const ids = checkSchematic(bad).issues.map((i) => i.id);
    expect(ids).toContain('gnd-split');
    expect(ids).toContain('i2c-sda-U4');
    expect(ids).toContain('analog-only-A6');
    expect(ids).toContain('led-r-LED2');
  });
  it('the power transient shows the Nano browning out only in the as-built wiring', () => {
    const a = simulatePower(asBuilt);
    const b = simulatePower(revised);
    const ma = a.mcuSupply[0]!, mb = b.mcuSupply[0]!;
    expect(ma.minV).toBeLessThan(ma.vSafe);
    expect(mb.minV).toBeGreaterThan(4.5);
    const vbat = b.rails.find((r) => r.net === 'VBAT')!;
    expect(vbat.minV).toBeLessThan(7.4);
    expect(vbat.minV).toBeGreaterThan(6.5);
  });
});
