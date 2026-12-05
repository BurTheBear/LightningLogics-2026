import { VirtualDevice, type CompiledProgram, type SimResult } from '@lab/sim';

/** A line-oriented connection to the robot: the real board over USB, or the in-browser twin. */
export interface DeviceLink {
  kind: 'virtual' | 'serial';
  send(cmd: string): Promise<void>;
  close(): Promise<void>;
  /** Virtual device only. */
  device?: VirtualDevice;
}

// Minimal Web Serial typings (not in lib.dom yet).
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}
interface SerialLike {
  requestPort(o?: { filters?: { usbVendorId: number }[] }): Promise<SerialPortLike>;
}
export const hasWebSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator;

export async function openSerial(onLine: (l: string) => void, onClose: (why: string) => void): Promise<DeviceLink> {
  const serial = (navigator as unknown as { serial?: SerialLike }).serial;
  if (!serial) throw new Error('This browser has no Web Serial (use Chrome or Edge on desktop).');
  const port = await serial.requestPort();
  await port.open({ baudRate: 115200 });
  const enc = new TextEncoder();
  const reader = port.readable!.getReader();
  let closed = false;
  void (async () => {
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.search(/\r?\n/)) >= 0) {
          onLine(buf.slice(0, i));
          buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1));
        }
        if (buf.length > 4096) buf = '';
      }
    } catch (e) {
      if (!closed) onClose(e instanceof Error ? e.message : String(e));
    } finally {
      reader.releaseLock();
    }
  })();
  return {
    kind: 'serial',
    async send(cmd) {
      const w = port.writable!.getWriter();
      try {
        await w.write(enc.encode(cmd.trim() + '\n'));
      } finally {
        w.releaseLock();
      }
    },
    async close() {
      closed = true;
      await reader.cancel().catch(() => undefined);
      await port.close().catch(() => undefined);
      onClose('closed');
    },
  };
}

/** Chassis tilt (deg from vertical) in the twin's simulation at time t. */
export function chassisTiltAt(r: SimResult, t: number): number {
  const tr = r.trace;
  if (!tr) return 0;
  const bi = tr.bodyIds.indexOf('chassis');
  if (bi < 0) return 0;
  const f = Math.max(0, Math.min(tr.frames - 1, Math.round(t / tr.dt)));
  const k = (f * tr.bodyIds.length + bi) * 7;
  const [x, y, z, w] = [tr.poses[k + 3]!, tr.poses[k + 4]!, tr.poses[k + 5]!, tr.poses[k + 6]!];
  // body up (0,1,0) rotated: y component = 1 - 2(x² + z²)
  const upY = 1 - 2 * (x * x + z * z);
  return (Math.acos(Math.max(-1, Math.min(1, upY))) * 180) / Math.PI;
}

/** The state whose entry releases the payload (servo to release, cutter or valve). */
export function fireStateName(prog: CompiledProgram): string | undefined {
  return prog.states.find((s) => s.actions.some((a) => (a.kind === 'servo' && a.deg === 'release') || a.kind === 'cutter' || (a.kind === 'valve' && a.on)))?.name;
}

/**
 * The generated firmware's state table running in real time in the browser. Its IMU reads the
 * twin's simulated chassis tilt, aligned so the device's "fire" state is the simulation's release.
 */
export function openVirtual(prog: CompiledProgram, result: SimResult | null, fireSimT: number, onLine: (l: string) => void): DeviceLink {
  const fireName = fireStateName(prog);
  const dev = new VirtualDevice(prog, onLine, (_ms, state, since) => (state === fireName && result ? chassisTiltAt(result, fireSimT + since / 1000) : 0));
  const t0 = performance.now();
  const timer = window.setInterval(() => dev.advance(performance.now() - t0), 20);
  return {
    kind: 'virtual',
    device: dev,
    async send(cmd) {
      dev.advance(performance.now() - t0);
      dev.command(cmd);
    },
    async close() {
      window.clearInterval(timer);
    },
  };
}
