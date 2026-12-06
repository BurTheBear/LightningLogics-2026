import { useEffect, useRef } from 'react';
import { useLab } from './store';

/**
 * Let a view respond to presentation-mode commands. A command issued before the view mounts is
 * picked up on mount, so the script can switch tab and send the command in one go.
 */
export function useDemo(handlers: Record<string, () => unknown>) {
  const cmd = useLab((s) => s.demo);
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!cmd || cmd.done) return;
    const h = ref.current[cmd.name];
    if (!h) return;
    useLab.getState().demoDone(cmd.n);
    void h();
  }, [cmd]);
}

/** Resolve when `cond` holds (checked every 100 ms) or after `timeoutMs`. */
export function until(cond: () => boolean, timeoutMs: number, signal?: { cancelled: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (signal?.cancelled) return resolve(false);
      if (cond()) return resolve(true);
      if (performance.now() - t0 > timeoutMs) return resolve(false);
      setTimeout(tick, 100);
    };
    tick();
  });
}
