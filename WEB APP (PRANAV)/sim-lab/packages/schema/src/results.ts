import { z } from 'zod';
import { Source } from './mechanism';

export interface MetricDef {
  key: string;
  label: string;
  unit: string;
  display: { unit: string; factor: number; digits: number };
  better: 'max' | 'min' | 'none';
}

const M = (key: string, label: string, unit: string, dUnit: string, factor: number, digits: number, better: MetricDef['better']): MetricDef => ({
  key, label, unit, display: { unit: dUnit, factor, digits }, better,
});

export const METRICS: MetricDef[] = [
  M('range', 'Range', 'm', 'mm', 1000, 0, 'max'),
  M('targetError', 'Miss distance', 'm', 'mm', 1000, 0, 'min'),
  M('lateral', 'Lateral drift', 'm', 'mm', 1000, 0, 'min'),
  M('launchSpeed', 'Launch speed', 'm/s', 'm/s', 1, 2, 'max'),
  M('launchAngle', 'Launch angle', 'rad', '°', 180 / Math.PI, 1, 'none'),
  M('peakHeight', 'Apex height', 'm', 'mm', 1000, 0, 'none'),
  M('flightTime', 'Flight time', 's', 's', 1, 2, 'none'),
  M('coverage', 'Blanket opened', '', '%', 100, 0, 'max'),
  M('maxTilt', 'Max chassis tilt', 'rad', '°', 180 / Math.PI, 1, 'min'),
  M('hopTime', 'Wheel lift-off time', 's', 'ms', 1000, 0, 'min'),
  M('tipped', 'Tipped over', '', '', 1, 0, 'min'),
  M('minSafetyFactor', 'Min safety factor', '', '×', 1, 2, 'max'),
  M('peakPinForce', 'Peak pivot load', 'N', 'N', 1, 0, 'min'),
  M('storedEnergy', 'Stored energy', 'J', 'J', 1, 2, 'none'),
  M('payloadEnergy', 'Energy to blanket', 'J', 'J', 1, 2, 'max'),
  M('efficiency', 'Launch efficiency', '', '%', 100, 0, 'max'),
  M('releaseTime', 'Release time', 's', 's', 1, 3, 'none'),
  M('stalled', 'Stalled / jammed', '', '', 1, 0, 'min'),
  M('energyDrift', 'Energy ledger drift', '', '%', 100, 2, 'min'),
  M('dragLoss', 'Aero drag loss', 'J', 'J', 1, 2, 'min'),
  M('filamentGrams', 'Filament', 'kg', 'g', 1000, 0, 'min'),
  M('printHours', 'Print time', 'h', 'h', 1, 1, 'min'),
  M('cost', 'Material cost', 'USD', '$', 1, 2, 'min'),
  M('success', 'Hit target', '', '', 1, 0, 'max'),
  M('score', 'Score', '', '', 100, 0, 'max'),
];

export const METRIC_BY_KEY: Record<string, MetricDef> = Object.fromEntries(METRICS.map((m) => [m.key, m]));

export function formatMetric(key: string, value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—';
  const d = METRIC_BY_KEY[key];
  if (!d) return value.toFixed(2);
  if (key === 'tipped' || key === 'stalled' || key === 'success') return value >= 0.5 ? 'yes' : 'no';
  const v = value * d.display.factor;
  if (d.display.unit === '$') return `$${v.toFixed(d.display.digits)}`;
  const tight = d.display.unit === '°' || d.display.unit === '%' || d.display.unit === '×';
  return `${v.toFixed(d.display.digits)}${d.display.unit ? (tight ? '' : ' ') + d.display.unit : ''}`;
}

export type Metrics = Record<string, number>;

export interface SourcedValue {
  value: number;
  source: Source;
  unit: string;
}

export const MonteCarloSummary = z.object({
  n: z.number().int(),
  pSuccess: z.number(),
  pStall: z.number(),
  pTip: z.number(),
  pPartFailure: z.number(),
  meanRange: z.number(),
  stdRange: z.number(),
  landing: z.array(z.tuple([z.number(), z.number()])),
  ellipse: z.object({ cx: z.number(), cz: z.number(), a: z.number(), b: z.number(), angle: z.number() }),
  worst: z.record(z.string(), z.number()),
  seed: z.number().int(),
});
export type MonteCarloSummary = z.infer<typeof MonteCarloSummary>;

export type SimEventKind =
  | 'latch-release' | 'latch-slip' | 'latch-engage' | 'latch-jam' | 'arm-stop' | 'payload-release' | 'payload-land'
  | 'chassis-lift' | 'tip' | 'stall' | 'cord-cut' | 'piston-fire' | 'part-overload' | 'cam-drop';

export interface SimEvent {
  t: number;
  kind: SimEventKind;
  label: string;
  partId?: string;
  value?: number;
  unit?: string;
}

export interface PartStress {
  partId: string;
  name: string;
  /** Peak stress estimate, Pa. */
  stress: number;
  allowable: number;
  safetyFactor: number;
  mode: string;
}

export interface CheckStatus {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  detail: string;
}
