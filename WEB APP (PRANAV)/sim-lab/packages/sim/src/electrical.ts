import type { Schematic, SchematicComponent, SchematicIssue } from '@lab/schema';

/**
 * Electrical rule checker + lumped power-rail transient model for small robot wiring
 * (Arduino-class MCU, hobby servos, brushed motors, LiPo packs, buck regulators).
 * Component conventions (ratings keys, pin names) are documented in README.
 */

// ---------------------------------------------------------------- MCU pin capabilities

export interface McuProfile {
  name: string;
  pwm: string[];
  /** pins whose PWM is lost when the Servo library is used (Timer1 on ATmega328P) */
  servoTimerPins: string[];
  interrupts: string[];
  analogOnly: string[];
  i2c: { sda: string; scl: string };
  serial: string[];
  /** max continuous current per I/O pin (A) */
  pinCurrent: number;
  /** current the 5 V pin can source when the board is fed from VIN (A) */
  fiveVoltPinMax: number;
  /** minimum safe supply for the clock speed (V) */
  vSafe: number;
  brownout: number;
}

export const MCU_PROFILES: Record<string, McuProfile> = {
  nano: {
    name: 'Arduino Nano (ATmega328P, 16 MHz)',
    pwm: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    servoTimerPins: ['D9', 'D10'],
    interrupts: ['D2', 'D3'],
    analogOnly: ['A6', 'A7'],
    i2c: { sda: 'A4', scl: 'A5' },
    serial: ['D0', 'D1'],
    pinCurrent: 0.02,
    fiveVoltPinMax: 0.45,
    vSafe: 3.8,
    brownout: 2.7,
  },
  uno: {
    name: 'Arduino Uno R3 (ATmega328P, 16 MHz)',
    pwm: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    servoTimerPins: ['D9', 'D10'],
    interrupts: ['D2', 'D3'],
    analogOnly: [],
    i2c: { sda: 'A4', scl: 'A5' },
    serial: ['D0', 'D1'],
    pinCurrent: 0.02,
    fiveVoltPinMax: 0.8,
    vSafe: 3.8,
    brownout: 2.7,
  },
};

export function mcuProfile(c: SchematicComponent): McuProfile {
  const p = c.part.toLowerCase();
  return p.includes('uno') ? MCU_PROFILES.uno! : MCU_PROFILES.nano!;
}

// ---------------------------------------------------------------- netlist helpers

export interface Netlist {
  nets: Map<string, string[]>;
  pinNet: Map<string, string>;
  comp: Map<string, SchematicComponent>;
}

export function buildNetlist(s: Schematic): Netlist {
  const nets = new Map<string, string[]>();
  const pinNet = new Map<string, string>();
  for (const n of s.nets) {
    nets.set(n.name, [...n.nodes]);
    for (const node of n.nodes) pinNet.set(node, n.name);
  }
  return { nets, pinNet, comp: new Map(s.components.map((c) => [c.ref, c])) };
}

const node = (ref: string, pin: string) => `${ref}.${pin}`;
const refOf = (n: string) => n.split('.')[0]!;
const pinOf = (n: string) => n.split('.').slice(1).join('.');

/** Pins that pass current straight through (fuses, closed switches, ammeters) merge their nets for power analysis. */
function powerGroups(s: Schematic, nl: Netlist): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const n of nl.nets.keys()) parent.set(n, n);
  for (const c of s.components) {
    if (c.type !== 'fuse' && c.type !== 'switch') continue;
    if (c.type === 'switch' && (c.ratings.limit ?? 0) > 0) continue; // limit switches are signals
    const [a, b] = c.pins.map((p) => nl.pinNet.get(node(c.ref, p)));
    if (a && b) parent.set(find(a), find(b));
  }
  const out = new Map<string, string>();
  for (const n of nl.nets.keys()) out.set(n, find(n));
  return out;
}

export interface Rail {
  net: string;
  group: string;
  voltage: number;
  /** what drives this rail */
  source: string;
  sourceKind: 'battery' | 'regulator' | 'mcu-regulator' | 'mcu-3v3';
  /** current limit of the source (A) */
  iMax: number;
  /** effective source resistance (Ω) */
  rOut: number;
}

/** Find supply rails and their nominal voltage from batteries, regulators and the MCU's on-board regulator. */
export function findRails(s: Schematic, nl = buildNetlist(s)): Rail[] {
  const groups = powerGroups(s, nl);
  const rails: Rail[] = [];
  const netsInGroup = (g: string) => [...groups.entries()].filter(([, v]) => v === g).map(([k]) => k);
  for (const c of s.components) {
    if (c.type === 'battery') {
      const n = nl.pinNet.get(node(c.ref, '+'));
      if (!n) continue;
      const cap = c.ratings.capacity ?? 1;
      for (const net of netsInGroup(groups.get(n)!)) rails.push({ net, group: groups.get(n)!, voltage: c.ratings.voltage ?? 7.4, source: c.ref, sourceKind: 'battery', iMax: cap * (c.ratings.cRating ?? 20), rOut: c.ratings.rInternal ?? 0.05 });
    }
  }
  for (const c of s.components) {
    if (c.type === 'regulator') {
      const n = nl.pinNet.get(node(c.ref, 'VOUT'));
      if (n) rails.push({ net: n, group: groups.get(n)!, voltage: c.ratings.vout ?? 5, source: c.ref, sourceKind: 'regulator', iMax: c.ratings.iMax ?? 1, rOut: c.ratings.rOut ?? 0.05 });
    }
    if (c.type === 'mcu') {
      const vin = nl.pinNet.get(node(c.ref, 'VIN'));
      const fiveV = nl.pinNet.get(node(c.ref, '5V'));
      const p = mcuProfile(c);
      const fiveDriven = fiveV && rails.some((r) => r.net === fiveV);
      if (vin && rails.some((r) => r.net === vin) && fiveV && !fiveDriven) rails.push({ net: fiveV, group: groups.get(fiveV)!, voltage: 5, source: c.ref, sourceKind: 'mcu-regulator', iMax: p.fiveVoltPinMax, rOut: 0.35 });
      const v33 = nl.pinNet.get(node(c.ref, '3V3'));
      if (v33 && !rails.some((r) => r.net === v33)) rails.push({ net: v33, group: groups.get(v33)!, voltage: 3.3, source: c.ref, sourceKind: 'mcu-3v3', iMax: 0.05, rOut: 1 });
    }
  }
  return rails;
}

const POWER_PIN = /^(V\+|VCC|VM|VIN|5V|3V3|VDD|\+)$/;
const GROUND_PIN = /^(GND|-|VSS|GND\d?)$/;

/** Supply pin(s) of a component (for voltage/current checks). */
function supplyPins(c: SchematicComponent): string[] {
  if (c.type === 'battery' || c.type === 'capacitor' || c.type === 'fuse' || c.type === 'switch' || c.type === 'resistor' || c.type === 'diode' || c.type === 'led') return [];
  if (c.type === 'dc-motor') return [];
  if (c.type === 'regulator') return ['VIN'];
  if (c.type === 'mcu') return ['VIN'];
  return c.pins.filter((p) => POWER_PIN.test(p));
}

// ---------------------------------------------------------------- loads

export interface LoadCurrent {
  ref: string;
  rail: string;
  idle: number;
  run: number;
  peak: number;
  note: string;
}

/** Current each component draws from each rail (idle / running / peak). Motors are charged to the driver's VM rail. */
export function loadCurrents(s: Schematic, nl = buildNetlist(s), rails = findRails(s, nl)): LoadCurrent[] {
  const out: LoadCurrent[] = [];
  const railOf = (ref: string, pin: string) => {
    const n = nl.pinNet.get(node(ref, pin));
    return rails.find((r) => r.net === n);
  };
  for (const c of s.components) {
    const R = c.ratings;
    if (c.type === 'servo') {
      const r = railOf(c.ref, 'V+');
      if (r) out.push({ ref: c.ref, rail: r.net, idle: R.idleCurrent ?? 0.01, run: R.runCurrent ?? 0.25, peak: R.stallCurrent ?? 0.7, note: 'stall current while pushing the latch pin' });
    } else if (c.type === 'mcu') {
      const r = railOf(c.ref, 'VIN') ?? railOf(c.ref, '5V');
      if (r) out.push({ ref: c.ref, rail: r.net, idle: R.current ?? 0.03, run: R.current ?? 0.03, peak: (R.current ?? 0.03) + 0.02, note: 'logic + LEDs' });
    } else if (c.type === 'motor-driver') {
      const vm = railOf(c.ref, 'VM');
      const logic = railOf(c.ref, 'VCC');
      if (logic) out.push({ ref: c.ref, rail: logic.net, idle: 0.002, run: 0.002, peak: 0.003, note: 'driver logic' });
      if (vm) {
        // sum motors on the outputs
        let run = 0, peak = 0;
        const outs = c.pins.filter((p) => /^(AO|BO|OUT|M)\d?/.test(p));
        const motors = new Set<string>();
        for (const p of outs) {
          const n = nl.pinNet.get(node(c.ref, p));
          for (const nd of nl.nets.get(n ?? '') ?? []) {
            const m = nl.comp.get(refOf(nd));
            if (m?.type === 'dc-motor') motors.add(m.ref);
          }
        }
        for (const m of motors) {
          const mc = nl.comp.get(m)!;
          const stall = mc.ratings.stallCurrent ?? (vm.voltage / (mc.ratings.resistance ?? 5));
          const vRatio = vm.voltage / (mc.ratings.voltage ?? vm.voltage);
          run += (mc.ratings.runCurrent ?? stall * 0.25) * vRatio;
          peak += Math.min(stall * vRatio, c.ratings.iPeak ?? Infinity);
        }
        out.push({ ref: c.ref, rail: vm.net, idle: 0, run, peak, note: `${motors.size} motor(s): ${[...motors].join(', ')}` });
      }
    } else if (c.type === 'regulator') {
      // regulator input current is computed in the transient model from its output load
    } else if (c.type !== 'battery' && c.type !== 'dc-motor') {
      for (const p of supplyPins(c)) {
        const r = railOf(c.ref, p);
        if (r) out.push({ ref: c.ref, rail: r.net, idle: R.current ?? 0.005, run: R.current ?? 0.005, peak: R.current ?? 0.005, note: c.part });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- rule checker

export interface CheckContext {
  /** peak latch force from the simulation (N), to size the release servo */
  latchLoad?: number;
  latchFriction?: number;
  latchPinRadius?: number;
  /** design servo stall torque used by the twin (N·m) */
  servoStallDesign?: number;
  /** peak motor current demanded by a flywheel/cam motor in the simulation (A) */
  motorPeakCurrent?: number;
  designLabel?: string;
}

export interface CheckReport {
  issues: SchematicIssue[];
  passed: string[];
  rails: Rail[];
  loads: LoadCurrent[];
}

export function checkSchematic(s: Schematic, ctx: CheckContext = {}): CheckReport {
  const nl = buildNetlist(s);
  const rails = findRails(s, nl);
  const loads = loadCurrents(s, nl, rails);
  const issues: SchematicIssue[] = [];
  const passed: string[] = [];
  const add = (i: Omit<SchematicIssue, 'source'> & { source?: SchematicIssue['source'] }) => issues.push({ source: 'rule', ...i });
  const netOf = (ref: string, pin: string) => nl.pinNet.get(node(ref, pin));
  const railByNet = (n?: string) => rails.find((r) => r.net === n);

  // 0. unknown nodes
  for (const [name, nodes] of nl.nets) {
    for (const nd of nodes) {
      const c = nl.comp.get(refOf(nd));
      if (!c) add({ id: `unknown-${nd}`, severity: 'error', title: `Net ${name} references unknown part ${refOf(nd)}`, detail: `Node "${nd}" does not match any component.`, refs: [], fix: 'Fix the reference designator or add the part.' });
      else if (!c.pins.includes(pinOf(nd))) add({ id: `unknown-pin-${nd}`, severity: 'error', title: `${c.ref} has no pin "${pinOf(nd)}"`, detail: `Pins of ${c.part}: ${c.pins.join(', ')}.`, refs: [c.ref], fix: 'Correct the pin name.' });
    }
  }

  // 1. single ground
  const gndNets = new Set<string>();
  const floatingGnd: string[] = [];
  for (const c of s.components.filter((x) => !['dc-motor', 'capacitor', 'led', 'diode', 'resistor', 'fuse', 'switch'].includes(x.type))) for (const p of c.pins.filter((p) => GROUND_PIN.test(p))) {
    const n = netOf(c.ref, p);
    if (n) gndNets.add(n); else floatingGnd.push(`${c.ref}.${p}`);
  }
  if (floatingGnd.length) add({ id: 'gnd-floating', severity: 'error', title: 'Unconnected ground pins', detail: `${floatingGnd.join(', ')} are not connected. Signals referenced to a floating ground are undefined.`, refs: [...new Set(floatingGnd.map(refOf))], fix: 'Tie every module ground to the common ground net.' });
  if (gndNets.size > 1) add({ id: 'gnd-split', severity: 'error', title: 'Grounds are not common', detail: `Ground pins sit on ${gndNets.size} separate nets (${[...gndNets].join(', ')}). The MCU's signals to the drivers have no shared reference.`, refs: [], fix: 'Join all ground nets at one star point near the battery negative.' });
  if (gndNets.size === 1 && !floatingGnd.length) passed.push('All grounds share one net.');

  // 2. supply voltage within ratings
  let vOk = 0;
  for (const c of s.components) {
    for (const p of supplyPins(c)) {
      const n = netOf(c.ref, p);
      const r = railByNet(n);
      if (!n) {
        if (c.type !== 'mcu') add({ id: `nopower-${c.ref}`, severity: 'error', title: `${c.ref} (${c.part}) has no supply on ${p}`, detail: `Pin ${p} is unconnected.`, refs: [c.ref], fix: `Connect ${p} to an appropriate rail.` });
        continue;
      }
      if (!r) continue;
      const isVM = p === 'VM' || c.type === 'regulator' || (c.type === 'mcu' && p === 'VIN');
      const vmin = isVM ? c.ratings.vinMin ?? c.ratings.vmotorMin ?? c.ratings.vmin : c.ratings.vmin ?? c.ratings.vlogicMin;
      const vmax = isVM ? c.ratings.vinMax ?? c.ratings.vmotorMax ?? c.ratings.vmax : c.ratings.vmax ?? c.ratings.vlogicMax;
      const full = r.sourceKind === 'battery' ? (r.voltage / 3.7) * 4.2 : r.voltage;
      if (vmax !== undefined && full > vmax + 1e-6) add({ id: `overvolt-${c.ref}-${p}`, severity: 'error', title: `${c.ref} ${p} over-voltage`, detail: `${c.part} is rated ${vmax} V max on ${p}, but ${r.net} reaches ${full.toFixed(1)} V${r.sourceKind === 'battery' ? ' on a full charge' : ''}.`, refs: [c.ref, r.source], fix: 'Feed it from a regulated rail within its rating.' });
      else if (vmin !== undefined && r.voltage < vmin - 1e-6) add({ id: `undervolt-${c.ref}-${p}`, severity: 'error', title: `${c.ref} ${p} under-voltage`, detail: `${c.part} needs ≥ ${vmin} V on ${p}; ${r.net} is ${r.voltage.toFixed(1)} V.`, refs: [c.ref], fix: 'Raise the supply or choose a lower-voltage part.' });
      else vOk++;
    }
  }
  // motors vs their rated voltage
  for (const c of s.components.filter((x) => x.type === 'dc-motor')) {
    const drv = c.pins.map((p) => netOf(c.ref, p)).flatMap((n) => nl.nets.get(n ?? '') ?? []).map((nd) => nl.comp.get(refOf(nd))).find((x) => x?.type === 'motor-driver');
    const vm = drv ? railByNet(netOf(drv.ref, 'VM')) : undefined;
    if (vm && c.ratings.voltage && vm.voltage > c.ratings.voltage * 1.15) {
      const full = vm.sourceKind === 'battery' ? (vm.voltage / 3.7) * 4.2 : vm.voltage;
      add({ id: `motor-overvolt-${c.ref}`, severity: 'warning', title: `${c.ref} driven above its rated voltage`, detail: `${c.part} is rated ${c.ratings.voltage} V; the driver supply is ${vm.voltage.toFixed(1)} V (${full.toFixed(1)} V full). Expect ~${((full / c.ratings.voltage) ** 2).toFixed(1)}× rated stall heating and faster brush wear.`, refs: [c.ref, drv!.ref], fix: `Cap PWM duty at ${Math.round((c.ratings.voltage / full) * 100)}% in firmware, or use motors rated for ${Math.ceil(full)} V.` });
    }
    if (!drv) {
      const transistor = c.pins.map((p) => netOf(c.ref, p)).flatMap((n) => nl.nets.get(n ?? '') ?? []).some((nd) => /mosfet|transistor|relay/i.test(nl.comp.get(refOf(nd))?.part ?? ''));
      const diode = c.pins.map((p) => netOf(c.ref, p)).flatMap((n) => nl.nets.get(n ?? '') ?? []).some((nd) => nl.comp.get(refOf(nd))?.type === 'diode');
      if (transistor && !diode) add({ id: `flyback-${c.ref}`, severity: 'error', title: `${c.ref} has no flyback diode`, detail: 'A brushed motor switched by a single transistor produces an inductive kick that will destroy the switch.', refs: [c.ref], fix: 'Add a fast diode (e.g. 1N5819) reverse-biased across the motor.' });
    }
  }
  if (vOk) passed.push(`${vOk} supply pin(s) within their voltage ratings.`);

  // 3. rail current budgets
  for (const r of rails) {
    const onRail = loads.filter((l) => l.rail === r.net);
    // regulators also draw their output load from their input rail
    const downstream = rails.filter((x) => x.sourceKind !== 'battery' && x.source !== r.source && nl.comp.get(x.source) && railByNet(netOf(x.source, x.sourceKind === 'regulator' ? 'VIN' : 'VIN'))?.net === r.net);
    const peakDown = downstream.reduce((a, d) => a + (loads.filter((l) => l.rail === d.net).reduce((s2, l) => s2 + l.peak, 0) * d.voltage) / Math.max(1, r.voltage * 0.88), 0);
    const peak = onRail.reduce((a, l) => a + l.peak, 0) + peakDown;
    const run = onRail.reduce((a, l) => a + l.run, 0);
    if (!onRail.length && !downstream.length) continue;
    const src = nl.comp.get(r.source)!;
    if (peak > r.iMax * 1.0001) {
      const sev = r.sourceKind === 'mcu-regulator' || peak > r.iMax * 1.5 ? 'error' : 'warning';
      add({
        id: `overcurrent-${r.net}`,
        severity: sev,
        title: `${r.net} can't supply the peak load`,
        detail: `Peak demand ${peak.toFixed(2)} A (${onRail.filter((l) => l.peak >= 0.01).map((l) => `${l.ref} ${l.peak.toFixed(2)} A`).join(', ')}${peakDown ? `, downstream ${peakDown.toFixed(2)} A` : ''}) exceeds ${r.sourceKind === 'mcu-regulator' ? `the ${src.part}'s on-board 5 V regulator (~${r.iMax} A from VIN)` : `${src.ref} (${r.iMax.toFixed(1)} A)`}. The rail will sag when this happens.`,
        refs: [r.source, ...onRail.map((l) => l.ref)],
        fix: r.sourceKind === 'mcu-regulator' ? 'Power the servo/motors from a dedicated 5–6 V buck regulator (≥ 3 A) and keep only signals on the MCU.' : 'Use a higher-current source or stagger the loads.',
      });
    } else passed.push(`${r.net}: peak ${peak.toFixed(2)} A within ${r.iMax.toFixed(1)} A (${src.ref}). Running ${run.toFixed(2)} A.`);
    // bulk capacitance for pulsed loads
    const pulsed = onRail.filter((l) => l.peak > 0.3);
    if (pulsed.length && r.sourceKind !== 'battery') {
      const caps = (nl.nets.get(r.net) ?? []).map((nd) => nl.comp.get(refOf(nd))).filter((c) => c?.type === 'capacitor');
      const C = caps.reduce((a, c) => a + (c!.ratings.capacitance ?? 0), 0);
      if (C < 220e-6) add({ id: `bulkcap-${r.net}`, severity: 'warning', title: `No bulk capacitor on ${r.net}`, detail: `${pulsed.map((l) => l.ref).join(', ')} draw current pulses up to ${pulsed.reduce((a, l) => a + l.peak, 0).toFixed(2)} A; ${C ? `${(C * 1e6).toFixed(0)} µF is` : 'nothing is'} there to absorb them.`, refs: pulsed.map((l) => l.ref), fix: 'Add 470–1000 µF electrolytic (≥ 10 V) across the rail right at the servo/driver connector.' });
    }
  }

  // 4. MCU pin usage
  for (const mcu of s.components.filter((c) => c.type === 'mcu')) {
    const prof = mcuProfile(mcu);
    const usesServo = s.components.some((c) => c.type === 'servo' && (() => { const n = netOf(c.ref, 'SIG'); return (nl.nets.get(n ?? '') ?? []).some((nd) => refOf(nd) === mcu.ref); })());
    for (const pin of mcu.pins) {
      const n = netOf(mcu.ref, pin);
      if (!n) continue;
      const others = (nl.nets.get(n) ?? []).filter((nd) => refOf(nd) !== mcu.ref).map((nd) => ({ c: nl.comp.get(refOf(nd))!, p: pinOf(nd) })).filter((x) => x.c);
      if (!/^[DA]\d+$/.test(pin)) continue;
      const needsPwm = others.some((o) => o.c.type === 'motor-driver' && /^PWM|EN/.test(o.p)) || others.some((o) => o.c.type === 'led' && (o.c.ratings.dimmable ?? 0) > 0);
      const isOutput = others.some((o) => ['servo', 'motor-driver', 'led'].includes(o.c.type) || (o.c.type === 'other' && /GATE|IN/.test(o.p)));
      if (needsPwm && !prof.pwm.includes(pin)) add({ id: `pwm-${pin}`, severity: 'error', title: `${pin} is not a PWM pin`, detail: `${others.map((o) => `${o.c.ref}.${o.p}`).join(', ')} needs PWM speed control, but ${pin} on the ${prof.name} cannot output PWM.`, refs: [mcu.ref, ...others.map((o) => o.c.ref)], fix: `Move it to one of ${prof.pwm.filter((p) => !(usesServo && prof.servoTimerPins.includes(p))).join(', ')}.` });
      else if (needsPwm && usesServo && prof.servoTimerPins.includes(pin)) add({ id: `servo-timer-${pin}`, severity: 'error', title: `PWM on ${pin} stops working once the servo is attached`, detail: `The Arduino Servo library takes over Timer1, which disables analogWrite() on ${prof.servoTimerPins.join(' and ')}. ${others.map((o) => `${o.c.ref}.${o.p}`).join(', ')} would be stuck fully on or off.`, refs: [mcu.ref, ...others.map((o) => o.c.ref)], fix: `Move ${others.map((o) => `${o.c.ref}.${o.p}`).join(', ')} to ${prof.pwm.filter((p) => !prof.servoTimerPins.includes(p) && !netOf(mcu.ref, p)).join(' or ') || 'D5/D6'}.` });
      if (isOutput && prof.analogOnly.includes(pin)) add({ id: `analog-only-${pin}`, severity: 'error', title: `${pin} is input-only`, detail: `On the ${prof.name}, ${prof.analogOnly.join('/')} are analog inputs with no digital output driver.`, refs: [mcu.ref], fix: 'Use a D-pin or A0–A5.' });
      if (prof.serial.includes(pin) && others.length) add({ id: `serial-${pin}`, severity: 'warning', title: `${pin} is shared with USB serial`, detail: 'Uploads and Serial Monitor will fight with whatever is connected here.', refs: [mcu.ref, ...others.map((o) => o.c.ref)], fix: 'Avoid D0/D1 for peripherals.' });
      for (const o of others) {
        if (o.p === 'SDA' && pin !== prof.i2c.sda) add({ id: `i2c-sda-${o.c.ref}`, severity: 'error', title: `${o.c.ref} SDA on ${pin}`, detail: `Hardware I²C SDA is ${prof.i2c.sda} on the ${prof.name}.`, refs: [o.c.ref, mcu.ref], fix: `Move SDA to ${prof.i2c.sda}.` });
        if (o.p === 'SCL' && pin !== prof.i2c.scl) add({ id: `i2c-scl-${o.c.ref}`, severity: 'error', title: `${o.c.ref} SCL on ${pin}`, detail: `Hardware I²C SCL is ${prof.i2c.scl}.`, refs: [o.c.ref, mcu.ref], fix: `Move SCL to ${prof.i2c.scl}.` });
        if ((o.c.type === 'encoder' && /^[AB]$/.test(o.p) && o.p === 'A') && !prof.interrupts.includes(pin)) add({ id: `encoder-int-${o.c.ref}`, severity: 'warning', title: `${o.c.ref} channel A not on an interrupt pin`, detail: `Counting edges by polling will miss ticks at speed. External interrupts are ${prof.interrupts.join(', ')}.`, refs: [o.c.ref], fix: `Move channel A to ${prof.interrupts.join(' or ')}.` });
        if (o.c.ratings.logicV && o.c.ratings.logicV < 4 && !(o.c.ratings.tolerant5v ?? 0)) add({ id: `level-${o.c.ref}-${o.p}`, severity: 'warning', title: `${o.c.ref}.${o.p} is ${o.c.ratings.logicV} V logic on a 5 V pin`, detail: `${o.c.part} is not 5 V tolerant; the MCU drives ${pin} to 5 V.`, refs: [o.c.ref], fix: 'Add a level shifter or use the module’s on-board shifter.' });
      }
      const drivers = others.filter((o) => o.c.type !== 'resistor' && o.c.type !== 'capacitor' && ['servo', 'motor-driver', 'led', 'sensor', 'imu', 'encoder', 'switch'].includes(o.c.type));
      if (drivers.length > 1 && drivers.some((d) => d.c.type === 'servo' || d.c.type === 'motor-driver') && drivers.length !== others.length) {
        // fine: shared pull-ups etc.
      }
    }
    // pin current: LEDs without resistors
    for (const led of s.components.filter((c) => c.type === 'led')) {
      const n = netOf(led.ref, 'A') ?? netOf(led.ref, '+');
      const direct = (nl.nets.get(n ?? '') ?? []).some((nd) => refOf(nd) === mcu.ref);
      if (direct) add({ id: `led-r-${led.ref}`, severity: 'error', title: `${led.ref} has no series resistor`, detail: `The LED anode connects straight to an MCU pin; current is limited only by the pin (${prof.pinCurrent * 1000} mA max), risking the I/O port.`, refs: [led.ref, mcu.ref], fix: 'Add 220–470 Ω in series.' });
    }
    passed.push(`Pin map checked against the ${prof.name}.`);
  }

  // 5. Protection: fuse and switch
  const batt = s.components.find((c) => c.type === 'battery');
  if (batt) {
    const plus = netOf(batt.ref, '+');
    const fuse = s.components.find((c) => c.type === 'fuse' && c.pins.some((p) => netOf(c.ref, p) === plus));
    const totalPeak = rails.filter((r) => r.sourceKind === 'battery').reduce((a, r) => a + loads.filter((l) => l.rail === r.net).reduce((s2, l) => s2 + l.peak, 0), 0);
    if (!fuse) add({ id: 'no-fuse', severity: 'warning', title: 'No fuse on the battery', detail: `A LiPo can deliver ${(batt.ratings.capacity ?? 1) * (batt.ratings.cRating ?? 20)} A into a short — enough to melt wiring on a moving robot.`, refs: [batt.ref], fix: `Add a ${Math.max(3, Math.ceil(totalPeak * 1.25))} A blade or polyfuse right at the battery positive.` });
    else if ((fuse.ratings.current ?? 0) < totalPeak) add({ id: 'fuse-small', severity: 'warning', title: `${fuse.ref} may blow on motor start`, detail: `Simultaneous peak ${totalPeak.toFixed(1)} A vs ${fuse.ratings.current} A fuse (slow-blow tolerates brief peaks).`, refs: [fuse.ref], fix: 'Use a slow-blow fuse or raise the rating.' });
    else passed.push(`Battery fused (${fuse.ratings.current} A).`);
    // battery capacity vs peak
    const cap = (batt.ratings.capacity ?? 1) * (batt.ratings.cRating ?? 20);
    if (totalPeak > cap) add({ id: 'battery-c', severity: 'error', title: 'Battery C-rating too low', detail: `Peak ${totalPeak.toFixed(1)} A exceeds ${cap.toFixed(0)} A.`, refs: [batt.ref], fix: 'Use a higher-C pack.' });
    // regulator dropout at end of discharge
    for (const reg of s.components.filter((c) => c.type === 'regulator')) {
      const inNet = netOf(reg.ref, 'VIN');
      const r = railByNet(inNet);
      if (r?.sourceKind === 'battery') {
        const cells = batt.ratings.cells ?? Math.round((batt.ratings.voltage ?? 7.4) / 3.7);
        const vEmpty = cells * 3.3;
        const need = (reg.ratings.vout ?? 5) + (reg.ratings.dropout ?? 1);
        if (vEmpty < need) add({ id: `dropout-${reg.ref}`, severity: 'warning', title: `${reg.ref} drops out before the pack is empty`, detail: `At 3.3 V/cell the pack is ${vEmpty.toFixed(1)} V but ${reg.part} needs ${need.toFixed(1)} V for a clean ${reg.ratings.vout} V.`, refs: [reg.ref, batt.ref], fix: 'Use a low-dropout buck or add a low-voltage cutoff in firmware.' });
      }
    }
  }

  // 6. simulation-linked checks
  const servo = s.components.find((c) => c.type === 'servo');
  if (servo && ctx.latchLoad !== undefined && ctx.latchLoad > 0) {
    const need = ctx.latchLoad * (ctx.latchFriction ?? 0.25) * (ctx.latchPinRadius ?? 0.003);
    const have = servo.ratings.stallTorque ?? 0.18;
    const ratio = have / Math.max(need, 1e-9);
    add({
      id: 'sim-servo-torque',
      severity: ratio < 1 ? 'error' : ratio < 2 ? 'warning' : 'info',
      title: ratio < 1 ? `${servo.ref} can't pull the latch pin` : `${servo.ref} latch-pull margin ${ratio.toFixed(1)}×`,
      detail: `Simulated peak latch load ${ctx.latchLoad.toFixed(0)} N${ctx.designLabel ? ` (${ctx.designLabel})` : ''} × μ ${(ctx.latchFriction ?? 0.25).toFixed(2)} × pin radius ${((ctx.latchPinRadius ?? 0.003) * 1000).toFixed(1)} mm needs ${(need * 1000).toFixed(0)} mN·m; ${servo.part} stalls at ${(have * 1000).toFixed(0)} mN·m. ${ratio < 2 ? 'It will sit at stall current while it fights the pin.' : ''}`,
      refs: [servo.ref],
      fix: ratio < 2 ? 'Add a roller on the latch pin, shorten the latch lever, or use a metal-gear servo (≥ 2× margin).' : 'No change needed.',
      source: 'simulated',
    });
  }
  if (ctx.motorPeakCurrent && ctx.motorPeakCurrent > 0) {
    const drv = s.components.find((c) => c.type === 'motor-driver' && (c.ratings.iPeak ?? 0) > 0);
    if (drv && ctx.motorPeakCurrent > (drv.ratings.iPeak ?? Infinity)) add({ id: 'sim-motor-current', severity: 'error', title: `${drv.ref} under-rated for the simulated motor`, detail: `The twin's motor draws ${ctx.motorPeakCurrent.toFixed(1)} A at start; ${drv.part} peaks at ${drv.ratings.iPeak} A.`, refs: [drv.ref], fix: 'Use a higher-current driver (e.g. BTS7960, 43 A).', source: 'simulated' });
  }

  const order = { error: 0, warning: 1, info: 2 } as const;
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { issues, passed, rails, loads };
}

// ---------------------------------------------------------------- power transient

export interface TransientEvent {
  t: number;
  ref: string;
  /** current level after this time ('idle' | 'run' | 'peak') */
  level: 'idle' | 'run' | 'peak';
  label?: string;
}

export interface TransientResult {
  t: number[];
  rails: { net: string; v: number[]; i: number[]; nominal: number; minV: number }[];
  mcuSupply: { ref: string; net: string; v: number[]; vSafe: number; brownout: number; minV: number; resets: boolean; unsafeMs: number }[];
  events: TransientEvent[];
}

/** Default firing sequence: drive to position, stop, release the latch (servo stalls against the pin), drive away. */
export function firingSequence(s: Schematic, releaseHoldS = 0.15): TransientEvent[] {
  const ev: TransientEvent[] = [];
  const servo = s.components.find((c) => c.type === 'servo');
  const drivers = s.components.filter((c) => c.type === 'motor-driver');
  for (const d of drivers) ev.push({ t: 0.1, ref: d.ref, level: 'peak', label: 'motors start' }, { t: 0.25, ref: d.ref, level: 'run' }, { t: 0.6, ref: d.ref, level: 'idle', label: 'stop at mark' });
  if (servo) ev.push({ t: 0.8, ref: servo.ref, level: 'peak', label: 'latch release (servo stall)' }, { t: 0.8 + releaseHoldS, ref: servo.ref, level: 'run' }, { t: 1.05 + releaseHoldS, ref: servo.ref, level: 'idle' });
  return ev.sort((a, b) => a.t - b.t);
}

/**
 * Lumped transient: each rail is an ideal source + output resistance with a current limit (fold-back),
 * an RC with the rail's bulk capacitance, and loads that step between idle/run/peak.
 */
export function simulatePower(s: Schematic, events: TransientEvent[] = firingSequence(s), duration = 1.4, dt = 2e-4): TransientResult {
  const nl = buildNetlist(s);
  const rails = findRails(s, nl);
  const loads = loadCurrents(s, nl, rails);
  const level = new Map<string, 'idle' | 'run' | 'peak'>(loads.map((l) => [l.ref, 'idle']));
  const capOn = (net: string) => (nl.nets.get(net) ?? []).map((nd) => nl.comp.get(refOf(nd))).filter((c) => c?.type === 'capacitor').reduce((a, c) => a + (c!.ratings.capacitance ?? 0), 0) + 10e-6;
  // one node per power group (nets joined through fuses/switches); keep the most-loaded net's name
  const loadCount = (n: string) => loads.filter((l) => l.rail === n).length + rails.filter((x) => x.sourceKind !== 'battery' && nl.pinNet.get(node(x.source, 'VIN')) === n).length;
  const byGroup = new Map<string, Rail>();
  for (const r of rails) { const cur = byGroup.get(r.group); if (!cur || loadCount(r.net) > loadCount(cur.net)) byGroup.set(r.group, r); }
  const canon = new Map(rails.map((r) => [r.net, byGroup.get(r.group)!.net]));
  for (const l of loads) l.rail = canon.get(l.rail) ?? l.rail;
  const order = [...byGroup.values()].sort((a, b) => (a.sourceKind === 'battery' ? 0 : 1) - (b.sourceKind === 'battery' ? 0 : 1));
  const state = new Map(order.map((r) => [r.net, r.voltage]));
  const out: TransientResult = { t: [], rails: order.map((r) => ({ net: r.net, v: [], i: [], nominal: r.voltage, minV: Infinity })), mcuSupply: [], events };
  const mcus = s.components.filter((c) => c.type === 'mcu');
  const mcuNet = (m: SchematicComponent) => {
    const five = nl.pinNet.get(node(m.ref, '5V'));
    if (five && rails.some((r) => r.net === five)) return canon.get(five) ?? five;
    const vin = nl.pinNet.get(node(m.ref, 'VIN')) ?? '';
    return canon.get(vin) ?? vin;
  };
  for (const m of mcus) { const p = mcuProfile(m); out.mcuSupply.push({ ref: m.ref, net: mcuNet(m), v: [], vSafe: p.vSafe, brownout: p.brownout, minV: Infinity, resets: false, unsafeMs: 0 }); }
  let ei = 0;
  const stride = Math.max(1, Math.round(1e-3 / dt));
  for (let k = 0, t = 0; t <= duration; k++, t += dt) {
    while (ei < events.length && events[ei]!.t <= t) { level.set(events[ei]!.ref, events[ei]!.level); ei++; }
    // current per rail (downstream regulators reflected upstream)
    const iRail = new Map<string, number>();
    for (const l of loads) {
      const lv = level.get(l.ref) ?? 'idle';
      iRail.set(l.rail, (iRail.get(l.rail) ?? 0) + (lv === 'peak' ? l.peak : lv === 'run' ? l.run : l.idle));
    }
    for (let pass = 0; pass < 2; pass++) for (const r of order) {
      if (r.sourceKind === 'battery') continue;
      const src = nl.comp.get(r.source)!;
      const inRaw = nl.pinNet.get(node(src.ref, 'VIN'));
      if (!inRaw) continue;
      const inNet = canon.get(inRaw) ?? inRaw;
      const vin = state.get(inNet) ?? 0;
      const pout = (iRail.get(r.net) ?? 0) * (state.get(r.net) ?? r.voltage);
      const iin = r.sourceKind === 'regulator' ? pout / Math.max(1, vin * 0.88) : iRail.get(r.net) ?? 0; // buck vs linear
      if (pass === 1) iRail.set(inNet, (iRail.get(inNet) ?? 0) + iin);
    }
    for (const r of order) {
      const I = iRail.get(r.net) ?? 0;
      let target: number;
      if (r.sourceKind === 'battery') target = r.voltage - I * r.rOut;
      else {
        const src = nl.comp.get(r.source)!;
        const vinRaw = nl.pinNet.get(node(src.ref, 'VIN')) ?? '';
        const vin = state.get(canon.get(vinRaw) ?? vinRaw) ?? 0;
        const dropout = r.sourceKind === 'mcu-regulator' ? 1.1 : src.ratings.dropout ?? 1;
        const vMax = Math.min(r.voltage, vin - dropout);
        // current limit: fold-back when I exceeds iMax
        const over = Math.max(0, I - r.iMax);
        target = vMax - I * r.rOut - over * (r.sourceKind === 'mcu-regulator' ? 6 : 2.5);
      }
      const C = capOn(r.net);
      const tau = Math.max(dt, C * (r.rOut + 0.02));
      const v = state.get(r.net)!;
      state.set(r.net, Math.max(0, v + (target - v) * Math.min(1, dt / tau)));
    }
    if (k % stride === 0) {
      out.t.push(t);
      out.rails.forEach((rr) => { const v = state.get(rr.net)!; rr.v.push(v); rr.i.push(iRail.get(rr.net) ?? 0); rr.minV = Math.min(rr.minV, v); });
      for (const m of out.mcuSupply) {
        const r = order.find((x) => x.net === m.net);
        let v = state.get(m.net) ?? 0;
        if (r?.sourceKind === 'battery') v = Math.min(5, v - 1.1); // on-board regulator from VIN
        m.v.push(v);
        m.minV = Math.min(m.minV, v);
        if (v < m.vSafe) m.unsafeMs += 1e3 * dt * stride;
        if (v < m.brownout) m.resets = true;
      }
    }
  }
  return out;
}
