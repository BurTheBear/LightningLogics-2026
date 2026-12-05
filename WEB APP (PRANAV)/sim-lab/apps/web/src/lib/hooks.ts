import { useEffect, useState } from 'react';
import type { SimResult } from '@lab/sim';
import { useLab } from './store';

/** Subscribe to a design's simulation result, starting the run if needed. */
export function useResult(id: string | null | undefined): { result: SimResult | null; loading: boolean; error: string | null } {
  const result = useLab((s) => (id ? s.results[id] ?? null : null));
  const loading = useLab((s) => (id ? !!s.pending[id] : false));
  const design = useLab((s) => s.designs.find((d) => d.id === id));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id || !design) return;
    setError(null);
    useLab.getState().ensureResult(id).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [id, design]);
  return { result, loading: loading || (!result && !error && !!design), error };
}

export function useResults(ids: string[]) {
  const results = useLab((s) => s.results);
  useEffect(() => {
    for (const id of ids) void useLab.getState().ensureResult(id).catch(() => undefined);
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return ids.map((id) => results[id] ?? null);
}

export function useTarget() {
  const goals = useLab((s) => s.goals);
  return { x: goals.target, z: 0, radius: 0.4 };
}
