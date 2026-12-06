import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DesignFile, normalizeDesign, defaultParams, Schematic } from '@lab/schema';
import { buildMechanism, planPlates, buildBom, compileControl, generateFirmware, VirtualDevice, parseDeviceLine, pinMapFromSchematic, bounds, meshHealth, weld, write3MF, unzip, P1S } from '../src';
import example from '../../../examples/blanket-launcher/schematic.json';

const ex = JSON.parse(readFileSync(new URL('../../../examples/blanket-launcher/project.json', import.meta.url), 'utf8'));
const designs: DesignFile[] = ex.iterations.map((it: { concept: DesignFile['concept']; params: Record<string, number> }) => normalizeDesign(DesignFile.parse({ ...it, params: { ...defaultParams(it.concept), ...it.params, targetDistance: ex.target.distance } })));
const revised = Schematic.parse(example.revised);

describe('print plates', () => {
  it('fits every printed part of every example on the bed, conserving mass', () => {
    for (const d of designs) {
      const mech = buildMechanism(d);
      const plan = planPlates(mech);
      expect(plan.oversize, d.id).toEqual([]);
      for (const p of plan.plates)
        for (const it of p.items) {
          const b = bounds(it.mesh);
          expect(b.min[0]).toBeGreaterThanOrEqual(-1e-6);
          expect(b.min[1]).toBeGreaterThanOrEqual(-1e-6);
          expect(b.max[0]).toBeLessThanOrEqual(P1S.bed[0] + 1e-6);
          expect(b.max[1]).toBeLessThanOrEqual(P1S.bed[1] + 1e-6);
          expect(Math.abs(b.min[2])).toBeLessThan(1e-6);
          expect(meshHealth(weld(it.mesh)).watertight).toBe(true);
        }
      // no overlaps between footprints on a plate
      for (const p of plan.plates)
        for (let i = 0; i < p.items.length; i++)
          for (let j = i + 1; j < p.items.length; j++) {
            const a = p.items[i]!, b = p.items[j]!;
            const overlap = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.d - 1e-9 && b.y < a.y + a.d - 1e-9;
            expect(overlap, `${a.key} vs ${b.key}`).toBe(false);
          }
      const printed = mech.bodies.flatMap((b) => b.parts).filter((p) => p.printed && p.role !== 'payload');
      expect(new Set(plan.plates.flatMap((p) => p.items.map((i) => i.partId)))).toEqual(new Set(printed.map((p) => p.id)));
    }
  });

  it('splits the 340 mm launch arm and writes a valid 3MF', async () => {
    const plan = planPlates(buildMechanism(designs[0]!));
    const segs = plan.plates.flatMap((p) => p.items).filter((i) => i.partId === 'arm-beam');
    expect(segs.length).toBe(2);
    expect(segs[0]!.segment).toEqual([1, 2]);
    const zip = write3MF(plan.plates[0]!.items.map((i) => ({ name: i.key, mesh: i.mesh })));
    const files = await unzip(zip.buffer as ArrayBuffer);
    expect([...files.keys()]).toContain('3D/3dmodel.model');
  });
});

describe('bill of materials', () => {
  it('lists printed, bought, energy and schematic parts with a total', () => {
    const bom = buildBom(buildMechanism(designs.find((d) => d.id === 'v4')!), revised);
    expect(bom.lines.filter((l) => l.category === 'electronics').map((l) => l.spec)).toEqual(expect.arrayContaining(['U1', 'U2', 'SV1', 'U4']));
    expect(bom.lines.find((l) => l.item === 'Latex band')?.qty).toBeGreaterThan(0);
    // the schematic replaces the mechanism's own electronics placeholders
    expect(bom.lines.some((l) => l.refs.includes('controller'))).toBe(false);
    expect(bom.total).toBeGreaterThan(30);
  });
});

describe('control code', () => {
  it('reads pins from the revised schematic', () => {
    const { pins } = pinMapFromSchematic(revised);
    expect(pins).toMatchObject({ servo: 'D9', pwmA: 'D5', ain1: 'D7', ain2: 'D8', pwmB: 'D6', bin1: 'D12', bin2: 'A0', armCocked: 'D4', led: 'D13', imu: true });
  });

  it('generates a sketch whose states and pins match the program', () => {
    const d = designs.find((x) => x.id === 'v4')!;
    const c = compileControl(buildMechanism(d), revised);
    const code = generateFirmware(c, { title: 't', designId: d.id, label: 'V4' });
    expect(code).toContain('const uint8_t PIN_SERVO = 9;');
    expect(code).toContain('PIN_BIN2 = A0');
    for (const s of c.states) expect(code).toContain(`case ${s.cName}:`);
    expect(code).toContain('enter(ST_ARMED)');
    // balanced braces
    expect(code.split('{').length).toBe(code.split('}').length);
  });

  it('the virtual device follows the same state table and protocol', () => {
    const d = designs.find((x) => x.id === 'v4')!;
    const mech = buildMechanism(d);
    const c = compileControl(mech, revised);
    const out: string[] = [];
    const dev = new VirtualDevice(c, (l) => out.push(l));
    dev.cocked = false;
    dev.command('ARM');
    expect(out.at(-1)).toBe('ERR,arm not cocked');
    dev.cocked = true;
    dev.command('PING');
    expect(out.at(-1)).toBe('PONG');
    dev.command('ARM');
    dev.advance(4000);
    const events = out.map(parseDeviceLine).filter((l) => l?.kind === 'event');
    const armDelay = Math.round((mech.control.states.find((s) => s.name === mech.control.initial)!.transitions[0]!.after ?? 0) * 1000);
    expect(events.map((e) => e!.kind === 'event' && `${e.state}@${e.ms}`)).toEqual(['idle@0', 'armed@0', `fire@${armDelay}`, `idle@${armDelay + 3000}`]);
    const tel = out.map(parseDeviceLine).filter((l) => l?.kind === 'telemetry');
    expect(tel.length).toBeGreaterThan(150);
    expect(tel.some((t) => t!.kind === 'telemetry' && t.servo === c.config.servoReleaseDeg)).toBe(true);
  });

  it('aborts on tilt and parses replies', () => {
    const mech = buildMechanism(designs[0]!);
    const c = compileControl(mech, revised);
    const out: string[] = [];
    const dev = new VirtualDevice(c, (l) => out.push(l), (_ms, state, since) => (state === 'fire' && since > 50 ? 60 : 0));
    dev.command('ARM');
    dev.advance(1000);
    expect(out).toContain('ERR,tilt abort');
    expect(dev.state).toBe('safe');
    expect(parseDeviceLine('ERR,tilted')).toEqual({ kind: 'reply', ok: false, text: 'tilted' });
    expect(parseDeviceLine('T,1,idle,x,0,20,0,0')).toBeNull();
  });
});
