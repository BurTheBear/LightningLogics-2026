import type { Mesh } from './mesh';
import { makeMesh, weld } from './mesh';

/** Parse binary or ASCII STL. Units are whatever the file uses (usually mm). */
export function parseSTL(buf: ArrayBuffer): Mesh {
  const bytes = new Uint8Array(buf);
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(512, bytes.length)));
  const dv = new DataView(buf);
  const binaryCount = bytes.length >= 84 ? dv.getUint32(80, true) : -1;
  const isBinary = binaryCount >= 0 && 84 + binaryCount * 50 === bytes.length;
  if (!isBinary && head.trimStart().startsWith('solid')) {
    const text = new TextDecoder().decode(bytes);
    const pos: number[] = [];
    const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) pos.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (pos.length === 0 || pos.length % 9 !== 0) throw new Error('ASCII STL has no complete facets');
    return weld(makeMesh(pos, Array.from({ length: pos.length / 3 }, (_, i) => i)));
  }
  if (binaryCount < 0 || 84 + binaryCount * 50 > bytes.length) throw new Error('Not a valid STL file');
  const pos = new Float32Array(binaryCount * 9);
  for (let t = 0; t < binaryCount; t++) {
    const o = 84 + t * 50 + 12;
    for (let k = 0; k < 9; k++) pos[t * 9 + k] = dv.getFloat32(o + k * 4, true);
  }
  const idx = new Uint32Array(binaryCount * 3).map((_, i) => i);
  return weld({ positions: pos, indices: idx });
}

/** Parse Wavefront OBJ (v / f, polygons fan-triangulated). */
export function parseOBJ(text: string): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'v') pos.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    else if (parts[0] === 'f') {
      const vs = parts.slice(1).map((p) => {
        const i = parseInt(p.split('/')[0]!, 10);
        return i < 0 ? pos.length / 3 + i : i - 1;
      });
      for (let k = 1; k + 1 < vs.length; k++) idx.push(vs[0]!, vs[k]!, vs[k + 1]!);
    }
  }
  if (idx.length === 0) throw new Error('OBJ has no faces');
  return makeMesh(pos, idx);
}

// ---------- ZIP (for 3MF) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Minimal store-only ZIP writer. */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, f.data.length, true);
    lh.setUint32(22, f.data.length, true);
    lh.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(lh.buffer), name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, f.data.length, true);
    ch.setUint32(24, f.data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of all) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('Not a ZIP archive');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let e = 0; e < n; e++) {
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(lho + 26, true), lxlen = dv.getUint16(lho + 28, true);
    const start = lho + 30 + lnlen + lxlen;
    const raw = bytes.subarray(start, start + csize);
    out.set(name, method === 0 ? raw : method === 8 ? await inflateRaw(raw) : new Uint8Array());
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/** Parse a 3MF package (all objects merged; build transforms applied for translation). */
export async function parse3MF(buf: ArrayBuffer): Promise<Mesh> {
  const files = await unzip(buf);
  const model = [...files.entries()].find(([k]) => k.toLowerCase().endsWith('.model'));
  if (!model) throw new Error('3MF has no 3D model part');
  const xml = new TextDecoder().decode(model[1]);
  const pos: number[] = [];
  const idx: number[] = [];
  const objRe = /<object[\s\S]*?<\/object>/g;
  let om: RegExpExecArray | null;
  while ((om = objRe.exec(xml))) {
    const base = pos.length / 3;
    for (const v of om[0].matchAll(/<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"/g)) pos.push(Number(v[1]), Number(v[2]), Number(v[3]));
    for (const t of om[0].matchAll(/<triangle\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"/g)) idx.push(base + Number(t[1]), base + Number(t[2]), base + Number(t[3]));
  }
  if (idx.length === 0) throw new Error('3MF contains no triangles');
  return makeMesh(pos, idx);
}

export async function parseCAD(name: string, buf: ArrayBuffer): Promise<Mesh> {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'stl') return parseSTL(buf);
  if (ext === 'obj') return parseOBJ(new TextDecoder().decode(buf));
  if (ext === '3mf') return parse3MF(buf);
  throw new Error(`Unsupported CAD format ".${ext}". Export STL, OBJ or 3MF from your CAD tool (STEP needs a B-rep kernel and is not supported).`);
}

/** Binary STL writer (mesh in metres → file in mm). */
export function writeSTL(m: Mesh, name = 'iteration-lab', scale = 1000): Uint8Array {
  const n = m.indices.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const hdr = new TextEncoder().encode(name.slice(0, 79));
  new Uint8Array(buf).set(hdr, 0);
  dv.setUint32(80, n, true);
  const P = m.positions;
  for (let t = 0; t < n; t++) {
    const o = 84 + t * 50;
    const v = [m.indices[3 * t]!, m.indices[3 * t + 1]!, m.indices[3 * t + 2]!].map((i) => [P[3 * i]! * scale, P[3 * i + 1]! * scale, P[3 * i + 2]! * scale]) as number[][];
    const u = [v[1]![0]! - v[0]![0]!, v[1]![1]! - v[0]![1]!, v[1]![2]! - v[0]![2]!];
    const w = [v[2]![0]! - v[0]![0]!, v[2]![1]! - v[0]![1]!, v[2]![2]! - v[0]![2]!];
    const nn = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const l = Math.hypot(nn[0]!, nn[1]!, nn[2]!) || 1;
    for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, nn[k]! / l, true);
    for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + a * 12 + k * 4, v[a]![k]!, true);
  }
  return new Uint8Array(buf);
}

/** 3MF writer: one object per item, millimetres. */
export function write3MF(items: { name: string; mesh: Mesh }[], scale = 1000): Uint8Array {
  const objs = items
    .map((it, n) => {
      const P = it.mesh.positions;
      const vs: string[] = [];
      for (let i = 0; i < P.length; i += 3) vs.push(`<vertex x="${(P[i]! * scale).toFixed(4)}" y="${(P[i + 1]! * scale).toFixed(4)}" z="${(P[i + 2]! * scale).toFixed(4)}"/>`);
      const ts: string[] = [];
      for (let t = 0; t < it.mesh.indices.length; t += 3) ts.push(`<triangle v1="${it.mesh.indices[t]}" v2="${it.mesh.indices[t + 1]}" v3="${it.mesh.indices[t + 2]}"/>`);
      return `<object id="${n + 1}" name="${it.name.replace(/[<&"]/g, '')}" type="model"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`;
    })
    .join('');
  const build = items.map((_, n) => `<item objectid="${n + 1}"/>`).join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objs}</resources><build>${build}</build></model>`;
  const enc = new TextEncoder();
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: enc.encode(model) },
  ]);
}
