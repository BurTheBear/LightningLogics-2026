import type { GoalSpec } from '@lab/schema';

/**
 * Deterministic keyword parser used when Claude is unavailable and no recorded response exists.
 * It is deliberately simple and is labelled "rule" in the UI.
 */
export function goalsByRule(text: string): GoalSpec {
  const t = text.toLowerCase();
  const objectives: GoalSpec['objectives'] = [];
  const constraints: GoalSpec['constraints'] = [];
  const num = (re: RegExp) => {
    const m = re.exec(t);
    return m ? parseFloat(m[1]!) : null;
  };
  const dist = num(/(\d+(?:\.\d+)?)\s*(?:m|metres|meters)\b/);
  if (/accura|on target|hit|land/.test(t) || dist !== null) objectives.push({ metric: 'targetError', direction: 'min', weight: 4 });
  if (/far|range|distance|further/.test(t) && !/on target/.test(t)) objectives.push({ metric: 'range', direction: 'max', weight: 2 });
  if (/tip|stable|stability|flip|rock/.test(t)) objectives.push({ metric: 'maxTilt', direction: 'min', weight: 3 });
  if (/light|less (?:plastic|filament)|cheap|mass|weight/.test(t)) objectives.push({ metric: 'filamentGrams', direction: 'min', weight: 2 });
  if (/strong|break|crack|robust|durab/.test(t)) objectives.push({ metric: 'minSafetyFactor', direction: 'max', weight: 3 });
  if (/reliab|every time|consisten|repeat/.test(t)) objectives.push({ metric: 'pSuccess', direction: 'max', weight: 3 });
  if (/open|cover|spread|flat/.test(t)) objectives.push({ metric: 'coverage', direction: 'max', weight: 2 });
  const grams = num(/(?:under|below|less than|max(?:imum)?)\s*(\d+)\s*g\b/);
  if (grams !== null) constraints.push({ metric: 'filamentGrams', op: '<=', value: grams, note: `≤ ${grams} g filament` });
  if (/(?:never|don'?t|no) tip/.test(t)) constraints.push({ metric: 'tipped', op: '<=', value: 0, note: 'must not tip' });
  if (objectives.length === 0) objectives.push({ metric: 'targetError', direction: 'min', weight: 3 });
  return {
    summary: `Keyword rules: ${objectives.map((o) => `${o.direction} ${o.metric}`).join(', ')}${constraints.length ? `; ${constraints.map((c) => c.note).join(', ')}` : ''}.`,
    objectives,
    constraints,
    allowConceptChange: !/keep (?:the )?(?:same|current) (?:mechanism|concept|design)/.test(t),
  };
}
