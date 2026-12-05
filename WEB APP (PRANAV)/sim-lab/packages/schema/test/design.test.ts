import { describe, expect, it } from 'vitest';
import { defaultParams, designFromYaml, designToYaml, diffDesigns, normalizeDesign, DesignFile, formatParam } from '../src';

describe('design.yaml', () => {
  it('round-trips through YAML and clamps to bounds', () => {
    const d = normalizeDesign(DesignFile.parse({ id: 'v1', name: 'Band arm', concept: 'band-arm', params: { ...defaultParams('band-arm'), bandCount: 99 } }));
    expect(d.params.bandCount).toBe(12);
    const back = designFromYaml(designToYaml(d));
    expect(back.concept).toBe('band-arm');
    expect(back.params.armLength).toBeCloseTo(d.params.armLength!, 4);
  });
  it('diffs parameters and concept', () => {
    const a = normalizeDesign(DesignFile.parse({ id: 'a', name: 'a', concept: 'band-arm', params: {} }));
    const b = { ...a, params: { ...a.params, bandK: 200 } };
    expect(diffDesigns(a, b).params.map((p) => p.key)).toEqual(['bandK']);
    expect(formatParam('bandK', 200)).toBe('0.200 N/mm');
  });
});
