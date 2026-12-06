import type { ControlProgram, Mechanism, Schematic } from '@lab/schema';

/**
 * One state table drives both the generated Arduino sketch and the in-browser virtual device, so
 * what you test against the simulated device is what the board will run.
 */
export type DeviceAction =
  | { kind: 'servo'; deg: 'hold' | 'release' }
  | { kind: 'motor'; channel: 'A' | 'B'; duty: number }
  | { kind: 'valve'; on: boolean }
  | { kind: 'cutter'; ms: number };

export interface CompiledState {
  name: string;
  cName: string;
  actions: DeviceAction[];
  transitions: { to: string; afterMs: number; note?: string }[];
  /** Added by the compiler (idle/safe) rather than taken from the design. */
  builtin: boolean;
}
export interface PinMap {
  servo: string | null;
  pwmA: string | null;
  ain1: string | null;
  ain2: string | null;
  pwmB: string | null;
  bin1: string | null;
  bin2: string | null;
  armCocked: string | null;
  led: string | null;
  imu: boolean;
  valve: string | null;
  cutter: string | null;
}
export interface FirmwareConfig {
  servoHoldDeg: number;
  servoReleaseDeg: number;
  tiltAbortDeg: number;
  telemetryMs: number;
  /** Terminal states return to idle after this long so the arm can be re-cocked. */
  returnToIdleMs: number;
  requireCocked: boolean;
}
export const DEFAULT_FW: FirmwareConfig = { servoHoldDeg: 20, servoReleaseDeg: 110, tiltAbortDeg: 35, telemetryMs: 20, returnToIdleMs: 3000, requireCocked: true };

export interface CompiledProgram {
  states: CompiledState[];
  initial: string;
  pins: PinMap;
  warnings: string[];
  config: FirmwareConfig;
}

const cIdent = (s: string) => 'ST_' + s.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Read MCU pin assignments out of a netlist (which MCU pin reaches which driver / servo / switch input). */
export function pinMapFromSchematic(s: Schematic | null): { pins: PinMap; notes: string[] } {
  const pins: PinMap = { servo: null, pwmA: null, ain1: null, ain2: null, pwmB: null, bin1: null, bin2: null, armCocked: null, led: null, imu: false, valve: null, cutter: null };
  const notes: string[] = [];
  if (!s) {
    notes.push('No schematic: using default pins (servo D9, TB6612 on D5/D7/D8 and D6/D12/A0, limit switch D4, LED D13).');
    return { pins: { ...pins, servo: 'D9', pwmA: 'D5', ain1: 'D7', ain2: 'D8', pwmB: 'D6', bin1: 'D12', bin2: 'A0', armCocked: 'D4', led: 'D13', imu: true }, notes };
  }
  const mcu = s.components.find((c) => c.type === 'mcu');
  if (!mcu) {
    notes.push('Schematic has no microcontroller.');
    return { pins, notes };
  }
  const typeOf = (ref: string) => s.components.find((c) => c.ref === ref)?.type;
  const split = (n: string) => n.split('.') as [string, string];
  for (const net of s.nets) {
    const mcuPins = net.nodes.filter((n) => split(n)[0] === mcu.ref).map((n) => split(n)[1]).filter((p) => /^[DA]\d+$/.test(p));
    if (!mcuPins.length) continue;
    const pin = mcuPins[0]!;
    for (const node of net.nodes) {
      const [ref, p] = split(node);
      if (ref === mcu.ref) continue;
      const t = typeOf(ref);
      if (t === 'servo' && /SIG|PWM|IN/i.test(p)) pins.servo = pin;
      else if (t === 'motor-driver') {
        const k = ({ PWMA: 'pwmA', AIN1: 'ain1', AIN2: 'ain2', PWMB: 'pwmB', BIN1: 'bin1', BIN2: 'bin2' } as const)[p as 'PWMA'];
        if (k) pins[k] = pin;
      } else if (t === 'switch') pins.armCocked = pin;
      else if (t === 'resistor') {
        // MCU → resistor → LED anode
        const other = s.nets.find((n2) => n2 !== net && n2.nodes.includes(`${ref}.${p === '1' ? '2' : '1'}`));
        if (other?.nodes.some((n) => typeOf(split(n)[0]) === 'led')) pins.led = pin;
      } else if (t === 'imu' && /SDA|SCL/i.test(p)) pins.imu = true;
    }
  }
  if (pins.imu && !(s.nets.some((n) => n.nodes.includes(`${mcu.ref}.A4`)) && s.nets.some((n) => n.nodes.includes(`${mcu.ref}.A5`)))) notes.push('IMU is not on A4/A5 — the Nano’s hardware I²C pins.');
  const stby = s.nets.find((n) => n.nodes.some((x) => /\.STBY$/.test(x)));
  if (stby && /5V|VCC/i.test(stby.name)) notes.push('TB6612 STBY is tied high in the schematic, so the driver is always enabled.');
  return { pins, notes };
}

/** Compile a design's control program to a device state table (adds idle + safe states). */
export function compileControl(mech: Mechanism, schematic: Schematic | null, config: FirmwareConfig = DEFAULT_FW): CompiledProgram {
  const { pins, notes } = pinMapFromSchematic(schematic);
  const warnings = [...notes];
  const prog: ControlProgram = mech.control;
  const motorChannels = new Map<string, 'A' | 'B'>();
  const latchTargets = new Set<string>();
  const used = new Set(Object.values(pins).filter((v): v is string => typeof v === 'string'));
  const freePin = () => ['D10', 'D11', 'D3', 'D2', 'A1', 'A2', 'A3'].find((p) => !used.has(p) && (used.add(p), true)) ?? null;

  const states: CompiledState[] = [];
  const names = new Set(prog.states.map((s) => s.name));
  const idle = names.has('idle') ? 'idle*' : 'idle';
  const safe = names.has('safe') ? 'safe*' : 'safe';
  states.push({ name: idle, cName: 'ST_IDLE', builtin: true, actions: [{ kind: 'servo', deg: 'hold' }, { kind: 'motor', channel: 'A', duty: 0 }, { kind: 'motor', channel: 'B', duty: 0 }], transitions: [] });

  for (const s of prog.states) {
    const actions: DeviceAction[] = [];
    for (const a of s.actions) {
      if (a.type === 'motor') {
        if (!motorChannels.has(a.target)) {
          const ch = motorChannels.size === 0 ? 'A' : 'B';
          motorChannels.set(a.target, ch);
          warnings.push(`Launcher motor “${a.target}” is mapped to driver channel ${ch}, which the car schematic uses for a wheel motor — give it its own driver channel before building.`);
        }
        actions.push({ kind: 'motor', channel: motorChannels.get(a.target)!, duty: a.duty });
      } else if (a.type === 'latch') {
        latchTargets.add(a.target);
        actions.push({ kind: 'servo', deg: a.action === 'release' ? 'release' : 'hold' });
      } else if (a.type === 'piston') {
        if (!pins.valve) {
          pins.valve = freePin();
          warnings.push(`Valve driver for “${a.target}” is not in the schematic — assigned ${pins.valve} (needs a logic-level MOSFET + flyback diode).`);
        }
        actions.push({ kind: 'valve', on: true });
      } else if (a.type === 'cord') {
        if (!pins.cutter) {
          pins.cutter = freePin();
          warnings.push(`Nichrome cutter is not in the schematic — assigned ${pins.cutter} (needs a MOSFET; ~1.5 A pulse).`);
        }
        actions.push({ kind: 'cutter', ms: 400 });
      }
    }
    const transitions: CompiledState['transitions'] = [];
    for (const t of s.transitions) {
      if (t.when) {
        if (!s.transitions.some((u) => u.after !== undefined && u.to === t.to)) transitions.push({ to: t.to, afterMs: 4000, note: `sensor “${t.when.signal}” is not wired — 4 s safety timeout instead` });
        else warnings.push(`State “${s.name}”: sensor “${t.when.signal}” is not wired on the board, so only its time-out is used.`);
        continue;
      }
      transitions.push({ to: t.to, afterMs: Math.round((t.after ?? 0) * 1000) });
    }
    if (!transitions.length) transitions.push({ to: idle, afterMs: config.returnToIdleMs, note: 'end of program → back to idle so the arm can be re-cocked' });
    states.push({ name: s.name, cName: cIdent(s.name), actions, transitions, builtin: false });
  }
  states.push({ name: safe, cName: 'ST_SAFE', builtin: true, actions: [{ kind: 'motor', channel: 'A', duty: 0 }, { kind: 'motor', channel: 'B', duty: 0 }, { kind: 'valve', on: false }], transitions: [] });
  // unique C identifiers
  const seen = new Set<string>();
  for (const s of states) {
    while (seen.has(s.cName)) s.cName += '_P';
    seen.add(s.cName);
  }
  if (latchTargets.size > 1) warnings.push(`${latchTargets.size} latches share the one servo output (${[...latchTargets].join(', ')}).`);
  if (latchTargets.size && !pins.servo) warnings.push('The program releases a latch but no servo signal pin was found in the schematic.');
  if (config.requireCocked && !pins.armCocked) warnings.push('No arm-cocked limit switch in the schematic — ARM will not check that the arm is latched.');
  return { states, initial: prog.initial, pins, warnings, config };
}

const ard = (p: string | null) => (p ? (p.startsWith('D') ? p.slice(1) : p) : '255');

/** Emit a complete Arduino sketch for an ATmega328P (Nano) with a TB6612, MG90S latch servo and MPU-6050. */
export function generateFirmware(c: CompiledProgram, meta: { title: string; designId: string; label: string }): string {
  const P = c.pins;
  const cfg = c.config;
  const idx = (name: string) => c.states.findIndex((s) => s.name === name);
  const initial = c.states[idx(c.initial)]!;
  const L: string[] = [];
  const act = (a: DeviceAction) =>
    a.kind === 'servo' ? `setServo(${a.deg === 'hold' ? 'SERVO_HOLD_DEG' : 'SERVO_RELEASE_DEG'});`
      : a.kind === 'motor' ? `motor${a.channel}(${a.duty.toFixed(2)});`
        : a.kind === 'valve' ? `setValve(${a.on ? 'true' : 'false'});`
          : `pulseCutter(${a.ms});`;
  L.push(
    `/*`,
    ` * ${meta.title}`,
    ` * Generated by Iteration Lab from ${meta.label} (${meta.designId}). Pins come from the wiring schematic.`,
    ` * Board: Arduino Nano (ATmega328P). Driver: TB6612FNG. Latch: MG90S servo. Tilt: MPU-6050 (raw I2C, no library).`,
    ` *`,
    ` * NOT yet run on real hardware. First power-up: arm UNCOCKED, band removed, check the servo`,
    ` * hold/release angles with "SERVO <deg>" before ever loading the band.`,
    ` *`,
    ` * Serial 115200, one command per line:`,
    ` *   PING            -> PONG`,
    ` *   ARM             -> starts the launch program (refused unless the arm-cocked switch is closed)`,
    ` *   ABORT           -> safe state: motors off, valve closed, servo left where it is`,
    ` *   RESET           -> back to idle (servo to hold)`,
    ` *   SERVO <deg>     -> move the latch servo (idle only)`,
    ` *   DRIVE <l> <r> <ms> -> drive the wheels, duty -1..1 (idle only)`,
    ` * Telemetry every ${cfg.telemetryMs} ms:  T,<ms>,<state>,<tiltDeg>,<cocked>,<servoDeg>,<dutyA>,<dutyB>`,
    ` * State changes:          E,<ms>,<state>`,
    ` */`,
    `#include <Servo.h>`,
    `#include <Wire.h>`,
    ``,
    `// ---- pins (from the schematic) ----`,
    `const uint8_t PIN_SERVO = ${ard(P.servo)};`,
    `const uint8_t PIN_PWMA = ${ard(P.pwmA)}, PIN_AIN1 = ${ard(P.ain1)}, PIN_AIN2 = ${ard(P.ain2)};`,
    `const uint8_t PIN_PWMB = ${ard(P.pwmB)}, PIN_BIN1 = ${ard(P.bin1)}, PIN_BIN2 = ${ard(P.bin2)};`,
    `const uint8_t PIN_ARM_COCKED = ${ard(P.armCocked)};  // limit switch to GND, internal pull-up: LOW = cocked`,
    `const uint8_t PIN_LED = ${ard(P.led)};`,
    `const uint8_t PIN_VALVE = ${ard(P.valve)};   // 255 = not fitted`,
    `const uint8_t PIN_CUTTER = ${ard(P.cutter)};  // 255 = not fitted`,
    ``,
    `// ---- tuning ----`,
    `const int SERVO_HOLD_DEG = ${cfg.servoHoldDeg};`,
    `const int SERVO_RELEASE_DEG = ${cfg.servoReleaseDeg};`,
    `const float TILT_ABORT_DEG = ${cfg.tiltAbortDeg.toFixed(1)};`,
    `const uint32_t TELEMETRY_MS = ${cfg.telemetryMs};`,
    `const bool REQUIRE_COCKED = ${cfg.requireCocked && P.armCocked ? 'true' : 'false'};`,
    ``,
    `enum State : uint8_t { ${c.states.map((s) => s.cName).join(', ')} };`,
    `const char* const STATE_NAMES[] = { ${c.states.map((s) => `"${s.name}"`).join(', ')} };`,
    ``,
    `Servo latch;`,
    `State state = ST_IDLE;`,
    `uint32_t stateStart = 0, lastTelemetry = 0, driveUntil = 0, cutterUntil = 0;`,
    `int servoDeg = SERVO_HOLD_DEG;`,
    `float dutyA = 0, dutyB = 0, tiltDeg = 0;`,
    `bool imuOk = false;`,
    `char line[48];`,
    `uint8_t lineLen = 0;`,
    ``,
    `void setMotor(uint8_t pwm, uint8_t in1, uint8_t in2, float duty) {`,
    `  if (pwm == 255) return;`,
    `  duty = constrain(duty, -1.0, 1.0);`,
    `  digitalWrite(in1, duty > 0 ? HIGH : LOW);`,
    `  digitalWrite(in2, duty < 0 ? HIGH : LOW);`,
    `  analogWrite(pwm, (int)(fabs(duty) * 255));`,
    `}`,
    `void motorA(float d) { dutyA = d; setMotor(PIN_PWMA, PIN_AIN1, PIN_AIN2, d); }`,
    `void motorB(float d) { dutyB = d; setMotor(PIN_PWMB, PIN_BIN1, PIN_BIN2, d); }`,
    `void setServo(int deg) { servoDeg = constrain(deg, 0, 180); latch.write(servoDeg); }`,
    `void setValve(bool on) { if (PIN_VALVE != 255) digitalWrite(PIN_VALVE, on ? HIGH : LOW); }`,
    `void pulseCutter(uint16_t ms) { if (PIN_CUTTER == 255) return; digitalWrite(PIN_CUTTER, HIGH); cutterUntil = millis() + ms; }`,
    `bool armCocked() { return PIN_ARM_COCKED != 255 && digitalRead(PIN_ARM_COCKED) == LOW; }`,
    ``,
    `void imuInit() {`,
    `  Wire.begin();`,
    `  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0);  // wake MPU-6050`,
    `  imuOk = Wire.endTransmission() == 0;`,
    `}`,
    `float readTilt() {`,
    `  if (!imuOk) return 0;`,
    `  Wire.beginTransmission(0x68); Wire.write(0x3B);`,
    `  if (Wire.endTransmission(false) != 0) return tiltDeg;`,
    `  if (Wire.requestFrom(0x68, 6) < 6) return tiltDeg;`,
    `  int16_t ax = (Wire.read() << 8) | Wire.read();`,
    `  int16_t ay = (Wire.read() << 8) | Wire.read();`,
    `  int16_t az = (Wire.read() << 8) | Wire.read();`,
    `  float n = sqrt((float)ax * ax + (float)ay * ay + (float)az * az);`,
    `  if (n < 1) return tiltDeg;`,
    `  return acos(constrain(az / n, -1.0, 1.0)) * 57.2958;  // angle from vertical; board mounted flat, Z up`,
    `}`,
    ``,
    `void enter(State s) {`,
    `  state = s;`,
    `  stateStart = millis();`,
    `  Serial.print(F("E,")); Serial.print(stateStart); Serial.print(','); Serial.println(STATE_NAMES[s]);`,
    `  digitalWrite(PIN_LED, s == ST_IDLE ? LOW : HIGH);`,
    `  switch (s) {`,
  );
  for (const s of c.states) {
    const body = s.actions.map(act).join(' ');
    L.push(`    case ${s.cName}: ${body}${body ? ' ' : ''}break;${s.cName === 'ST_SAFE' ? '  // servo deliberately not moved: never re-latch onto a moving arm' : ''}`);
  }
  L.push(`  }`, `}`, ``, `void runTransitions() {`, `  uint32_t dt = millis() - stateStart;`, `  switch (state) {`);
  for (const s of c.states) {
    if (!s.transitions.length) continue;
    L.push(`    case ${s.cName}:`);
    for (const t of s.transitions) L.push(`      if (dt >= ${t.afterMs}UL) { enter(${c.states[idx(t.to)]!.cName}); return; }${t.note ? `  // ${t.note}` : ''}`);
    L.push(`      break;`);
  }
  L.push(
    `    default: break;`,
    `  }`,
    `}`,
    ``,
    `void handle(char* cmd) {`,
    `  if (!strcmp(cmd, "PING")) { Serial.println(F("PONG")); return; }`,
    `  if (!strcmp(cmd, "ABORT")) { enter(ST_SAFE); return; }`,
    `  if (!strcmp(cmd, "RESET")) { enter(ST_IDLE); return; }`,
    `  if (!strcmp(cmd, "ARM")) {`,
    `    if (state != ST_IDLE) { Serial.println(F("ERR,not idle")); return; }`,
    `    if (REQUIRE_COCKED && !armCocked()) { Serial.println(F("ERR,arm not cocked")); return; }`,
    `    if (fabs(tiltDeg) > TILT_ABORT_DEG) { Serial.println(F("ERR,tilted")); return; }`,
    `    enter(${initial.cName});`,
    `    return;`,
    `  }`,
    `  if (!strncmp(cmd, "SERVO ", 6)) {`,
    `    if (state != ST_IDLE) { Serial.println(F("ERR,not idle")); return; }`,
    `    setServo(atoi(cmd + 6)); Serial.println(F("OK")); return;`,
    `  }`,
    `  if (!strncmp(cmd, "DRIVE ", 6)) {`,
    `    if (state != ST_IDLE) { Serial.println(F("ERR,not idle")); return; }`,
    `    char* p = cmd + 6;`,
    `    float l = atof(strtok(p, " ")); char* r = strtok(NULL, " "); char* ms = strtok(NULL, " ");`,
    `    if (!r || !ms) { Serial.println(F("ERR,usage DRIVE l r ms")); return; }`,
    `    motorA(l); motorB(atof(r)); driveUntil = millis() + min(atol(ms), 5000L);`,
    `    Serial.println(F("OK")); return;`,
    `  }`,
    `  Serial.println(F("ERR,unknown command"));`,
    `}`,
    ``,
    `void setup() {`,
    `  Serial.begin(115200);`,
    `  pinMode(PIN_LED, OUTPUT);`,
    `  if (PIN_ARM_COCKED != 255) pinMode(PIN_ARM_COCKED, INPUT_PULLUP);`,
    `  uint8_t outs[] = { PIN_PWMA, PIN_AIN1, PIN_AIN2, PIN_PWMB, PIN_BIN1, PIN_BIN2, PIN_VALVE, PIN_CUTTER };`,
    `  for (uint8_t i = 0; i < sizeof(outs); i++) if (outs[i] != 255) { pinMode(outs[i], OUTPUT); digitalWrite(outs[i], LOW); }`,
    `  latch.attach(PIN_SERVO);`,
    `  imuInit();`,
    `  enter(ST_IDLE);`,
    `  Serial.println(imuOk ? F("READY,imu") : F("READY,no-imu"));`,
    `}`,
    ``,
    `void loop() {`,
    `  while (Serial.available()) {`,
    `    char ch = Serial.read();`,
    `    if (ch == '\\n' || ch == '\\r') { if (lineLen) { line[lineLen] = 0; handle(line); lineLen = 0; } }`,
    `    else if (lineLen < sizeof(line) - 1) line[lineLen++] = ch;`,
    `  }`,
    `  tiltDeg = readTilt();`,
    `  if (state != ST_IDLE && state != ST_SAFE && tiltDeg > TILT_ABORT_DEG) { Serial.println(F("ERR,tilt abort")); enter(ST_SAFE); }`,
    `  if (driveUntil && (int32_t)(millis() - driveUntil) >= 0) { driveUntil = 0; motorA(0); motorB(0); }`,
    `  if (cutterUntil && (int32_t)(millis() - cutterUntil) >= 0) { cutterUntil = 0; digitalWrite(PIN_CUTTER, LOW); }`,
    `  runTransitions();`,
    `  if (millis() - lastTelemetry >= TELEMETRY_MS) {`,
    `    lastTelemetry = millis();`,
    `    Serial.print(F("T,")); Serial.print(lastTelemetry); Serial.print(','); Serial.print(STATE_NAMES[state]); Serial.print(',');`,
    `    Serial.print(tiltDeg, 1); Serial.print(','); Serial.print(armCocked() ? 1 : 0); Serial.print(','); Serial.print(servoDeg); Serial.print(',');`,
    `    Serial.print(dutyA, 2); Serial.print(','); Serial.println(dutyB, 2);`,
    `  }`,
    `}`,
    ``,
  );
  return L.join('\n');
}

// ------------------------------------------------------------------ protocol + virtual device
export type DeviceLine =
  | { kind: 'telemetry'; ms: number; state: string; tilt: number; cocked: boolean; servo: number; dutyA: number; dutyB: number }
  | { kind: 'event'; ms: number; state: string }
  | { kind: 'ready'; imu: boolean }
  | { kind: 'reply'; ok: boolean; text: string };

export function parseDeviceLine(raw: string): DeviceLine | null {
  const line = raw.trim();
  if (!line) return null;
  const f = line.split(',');
  if (f[0] === 'T' && f.length >= 8) {
    const n = f.map(Number);
    if ([1, 3, 4, 5, 6, 7].some((i) => !Number.isFinite(n[i]))) return null;
    return { kind: 'telemetry', ms: n[1]!, state: f[2]!, tilt: n[3]!, cocked: n[4] === 1, servo: n[5]!, dutyA: n[6]!, dutyB: n[7]! };
  }
  if (f[0] === 'E' && f.length >= 3 && Number.isFinite(Number(f[1]))) return { kind: 'event', ms: Number(f[1]), state: f[2]! };
  if (f[0] === 'READY') return { kind: 'ready', imu: f[1] === 'imu' };
  if (f[0] === 'ERR') return { kind: 'reply', ok: false, text: f.slice(1).join(',') };
  return { kind: 'reply', ok: true, text: line };
}

/**
 * The same state table and serial protocol as the generated sketch, running in the browser. Its IMU
 * reads whatever tilt the caller supplies (the twin's simulated chassis tilt after fire).
 */
export class VirtualDevice {
  ms = 0;
  state: string;
  stateStart = 0;
  servo: number;
  dutyA = 0;
  dutyB = 0;
  valve = false;
  cutterUntil = 0;
  driveUntil = 0;
  cocked = true;
  tilt = 0;
  private lastTelemetry = -1e9;
  private idle: string;
  private safe: string;

  constructor(private prog: CompiledProgram, private emit: (line: string) => void, private tiltSource?: (ms: number, state: string, sinceStateMs: number) => number) {
    this.idle = prog.states.find((s) => s.cName === 'ST_IDLE')!.name;
    this.safe = prog.states.find((s) => s.cName === 'ST_SAFE')!.name;
    this.servo = prog.config.servoHoldDeg;
    this.state = this.idle;
    this.enter(this.idle);
    this.emit('READY,imu');
  }

  private enter(name: string) {
    this.state = name;
    this.stateStart = this.ms;
    this.emit(`E,${Math.round(this.ms)},${name}`);
    const s = this.prog.states.find((x) => x.name === name)!;
    for (const a of s.actions) {
      if (a.kind === 'servo') this.servo = a.deg === 'hold' ? this.prog.config.servoHoldDeg : this.prog.config.servoReleaseDeg;
      else if (a.kind === 'motor') a.channel === 'A' ? (this.dutyA = a.duty) : (this.dutyB = a.duty);
      else if (a.kind === 'valve') this.valve = a.on;
      else this.cutterUntil = this.ms + a.ms;
    }
  }

  command(raw: string) {
    const cmd = raw.trim();
    const c = this.prog.config;
    const isIdle = this.state === this.idle;
    if (cmd === 'PING') return this.emit('PONG');
    if (cmd === 'ABORT') return this.enter(this.safe);
    if (cmd === 'RESET') return this.enter(this.idle);
    if (cmd === 'ARM') {
      if (!isIdle) return this.emit('ERR,not idle');
      if (c.requireCocked && this.prog.pins.armCocked && !this.cocked) return this.emit('ERR,arm not cocked');
      if (Math.abs(this.tilt) > c.tiltAbortDeg) return this.emit('ERR,tilted');
      return this.enter(this.prog.initial);
    }
    if (cmd.startsWith('SERVO ')) {
      if (!isIdle) return this.emit('ERR,not idle');
      this.servo = Math.max(0, Math.min(180, parseInt(cmd.slice(6), 10) || 0));
      return this.emit('OK');
    }
    if (cmd.startsWith('DRIVE ')) {
      if (!isIdle) return this.emit('ERR,not idle');
      const [l, r, ms] = cmd.slice(6).trim().split(/\s+/).map(Number);
      if (r === undefined || ms === undefined || !Number.isFinite(ms)) return this.emit('ERR,usage DRIVE l r ms');
      this.dutyA = Math.max(-1, Math.min(1, l ?? 0));
      this.dutyB = Math.max(-1, Math.min(1, r));
      this.driveUntil = this.ms + Math.min(ms, 5000);
      return this.emit('OK');
    }
    this.emit('ERR,unknown command');
  }

  /** Advance device time to `ms` in 1 ms loop iterations (like the board's loop()). */
  advance(toMs: number) {
    while (this.ms < toMs) {
      this.ms = Math.min(toMs, this.ms + 1);
      this.tilt = this.tiltSource ? this.tiltSource(this.ms, this.state, this.ms - this.stateStart) : 0;
      const c = this.prog.config;
      if (this.state !== this.idle && this.state !== this.safe && this.tilt > c.tiltAbortDeg) {
        this.emit('ERR,tilt abort');
        this.enter(this.safe);
      }
      if (this.driveUntil && this.ms >= this.driveUntil) {
        this.driveUntil = 0;
        this.dutyA = 0;
        this.dutyB = 0;
      }
      if (this.cutterUntil && this.ms >= this.cutterUntil) this.cutterUntil = 0;
      const s = this.prog.states.find((x) => x.name === this.state)!;
      for (const t of s.transitions)
        if (this.ms - this.stateStart >= t.afterMs) {
          this.enter(t.to);
          break;
        }
      if (this.ms - this.lastTelemetry >= c.telemetryMs) {
        this.lastTelemetry = this.ms;
        this.emit(`T,${Math.round(this.ms)},${this.state},${this.tilt.toFixed(1)},${this.cocked ? 1 : 0},${this.servo},${this.dutyA.toFixed(2)},${this.dutyB.toFixed(2)}`);
      }
    }
  }
}
