import { readFileSync } from 'node:fs';
import { DesignFile, normalizeDesign, defaultParams } from '@lab/schema';
const ex = JSON.parse(readFileSync(new URL('../examples/blanket-launcher/project.json', import.meta.url), 'utf8'));
export function exampleDesignsNode(): DesignFile[] {
  return ex.iterations.map((it: any) => normalizeDesign(DesignFile.parse({ ...it, params: { ...defaultParams(it.concept), ...it.params, targetDistance: ex.target.distance } })));
}
