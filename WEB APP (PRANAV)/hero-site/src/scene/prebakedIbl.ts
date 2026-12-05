import * as THREE from "three";

// ============================================================================
// Pre-Baked CubeUV PMREM IBL Decoder & Cache (PYROIBL1 Binary RGBE Format)
// ============================================================================
// Binary layout (16-byte little-endian header + RGBE payload):
//   Bytes  0..7 : ASCII magic "PYROIBL1"
//   Bytes  8..9 : uint16 LE width    (= 3 * max(cubeSize, 112))
//   Bytes 10..11: uint16 LE height   (= 4 * cubeSize)
//   Bytes 12..13: uint16 LE cubeSize (power of 2 >= 16: 16, 32, 64, 128, 256)
//   Bytes 14..15: uint16 LE flags    (bit 0 = gzip payload, bit 1 = deflate payload)
//   Bytes 16..N : width * height * 4 raw Ward RGBE bytes (or compressed stream)
//
// Matches Three.js r0.174 PMREMGenerator + WebGLProgram.generateCubeUVSize()
// bit-for-bit so MeshStandardMaterial samples pre-filtered radiance directly
// with zero runtime PMREMGenerator.fromScene() blocking.

export type PrebakedIblKind = "studio" | "kitchen";

export interface PrebakedIblMeta {
  width: number;
  height: number;
  cubeSize: number;
  format: "rgbe" | "rgbe-gz";
}

export interface DecodedPrebakedIbl {
  data: Uint16Array;
  width: number;
  height: number;
  cubeSize: number;
}

export const PYRO_IBL_HEADER_BYTES = 16;
export const PYRO_IBL_FLAG_GZIP = 0x0001;
export const PYRO_IBL_FLAG_DEFLATE = 0x0002;

const MAGIC_BYTES = new Uint8Array([0x50, 0x59, 0x52, 0x4f, 0x49, 0x42, 0x4c, 0x31]); // "PYROIBL1"
const HALF_FLOAT_ONE = 0x3c00;
const HALF_FLOAT_MAX_FINITE = 0x7bff;
const MAX_HALF_FLOAT_VALUE = 65504;
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

// Precomputed 256-byte LUTs for zero-float, zero-branch RGBE -> IEEE-754 float16 conversion.
// For any byte c in [1..255], BYTE_MSB[c] = floor(log2(c)) in [0..7] and
// BYTE_MANT10[c] = (c << (10 - msb)) & 0x3ff embeds all 8 mantissa bits losslessly.
const BYTE_MSB = new Uint8Array(256);
const BYTE_MANT10 = new Uint16Array(256);
for (let c = 1; c < 256; c++) {
  let msb = 0;
  let v = c;
  while (v > 1) {
    v >>>= 1;
    msb += 1;
  }
  BYTE_MSB[c] = msb;
  BYTE_MANT10[c] = (c << (10 - msb)) & 0x03ff;
}

const _f32Scratch = new Float32Array(1);
const _u32Scratch = new Uint32Array(_f32Scratch.buffer);

/**
 * Exact IEEE-754 binary32 -> binary16 (round-to-nearest-even) without console warnings.
 * Clamps finite values outside [-65504, 65504] to the maximum finite half-float.
 */
export function float32ToHalfFloat(val: number): number {
  if (!Number.isFinite(val)) {
    if (Number.isNaN(val)) return 0x7e00;
    return val > 0 ? HALF_FLOAT_MAX_FINITE : 0xfbff;
  }
  if (val > MAX_HALF_FLOAT_VALUE) val = MAX_HALF_FLOAT_VALUE;
  else if (val < -MAX_HALF_FLOAT_VALUE) val = -MAX_HALF_FLOAT_VALUE;

  _f32Scratch[0] = val;
  const x = _u32Scratch[0];
  const sign = (x >>> 16) & 0x8000;
  let exp = ((x >>> 23) & 0xff) - 127;
  let mant = x & 0x007fffff;

  if (exp < -24) {
    if (exp === -25 && mant > 0) {
      return sign | 1;
    }
    return sign;
  }

  if (exp < -14) {
    const totalShift = 13 + (-14 - exp);
    const fullMant = 0x00800000 | mant;
    const halfBit = 1 << (totalShift - 1);
    const remainder = fullMant & ((1 << totalShift) - 1);
    let rounded = fullMant >>> totalShift;
    if (remainder > halfBit || (remainder === halfBit && (rounded & 1) !== 0)) {
      rounded += 1;
    }
    return sign | rounded;
  }

  const remainder = mant & 0x1fff;
  mant >>>= 13;
  if (remainder > 0x1000 || (remainder === 0x1000 && (mant & 1) !== 0)) {
    mant += 1;
    if (mant === 0x400) {
      mant = 0;
      exp += 1;
    }
  }
  if (exp > 15) {
    return sign | HALF_FLOAT_MAX_FINITE;
  }
  return sign | ((exp + 15) << 10) | mant;
}

/**
 * Exact IEEE-754 binary16 -> binary32 decoder.
 */
export function halfFloatToFloat32(half: number): number {
  const h = half & 0xffff;
  const sign = (h & 0x8000) << 16;
  const exp = (h >>> 10) & 0x1f;
  const mant = h & 0x03ff;

  if (exp === 0) {
    if (mant === 0) {
      _u32Scratch[0] = sign;
      return _f32Scratch[0];
    }
    let m = mant;
    let e = -14;
    while ((m & 0x0400) === 0) {
      m <<= 1;
      e -= 1;
    }
    m &= 0x03ff;
    _u32Scratch[0] = sign | ((e + 127) << 23) | (m << 13);
    return _f32Scratch[0];
  }

  if (exp === 31) {
    _u32Scratch[0] = sign | 0x7f800000 | (mant << 13);
    return _f32Scratch[0];
  }

  _u32Scratch[0] = sign | ((exp - 15 + 127) << 23) | (mant << 13);
  return _f32Scratch[0];
}

/**
 * Exact Three.js r0.174 PMREMGenerator CubeUV atlas dimensions for a given cubeSize.
 * Mirrors PMREMGenerator._setSize() + _allocateTargets() and WebGLProgram.generateCubeUVSize().
 */
export function computePmremCubeUvDimensions(cubeSize: number): {
  width: number;
  height: number;
  cubeSize: number;
  maxMip: number;
} {
  const safeSize = Number.isFinite(cubeSize) ? Math.max(16, Math.floor(cubeSize)) : 64;
  const maxMip = Math.floor(Math.log2(safeSize));
  const normalizedCubeSize = 1 << maxMip;
  const width = 3 * Math.max(normalizedCubeSize, 16 * 7);
  const height = 4 * normalizedCubeSize;
  return { width, height, cubeSize: normalizedCubeSize, maxMip };
}

/**
 * Validates that (width, height, cubeSize) satisfy Three.js r0.174 CubeUV shader constants:
 *   CUBEUV_MAX_MIP      = log2(height) - 2
 *   CUBEUV_TEXEL_HEIGHT = 1 / height
 *   CUBEUV_TEXEL_WIDTH  = 1 / (3 * max(2^maxMip, 112))
 */
export function isValidPmremCubeUvDimensions(
  width: number,
  height: number,
  cubeSize: number,
): boolean {
  if (!Number.isInteger(cubeSize) || cubeSize < 16 || (cubeSize & (cubeSize - 1)) !== 0) {
    return false;
  }
  const expected = computePmremCubeUvDimensions(cubeSize);
  return width === expected.width && height === expected.height;
}

function toUint8View(buffer: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (buffer instanceof Uint8Array) return buffer;
  if (ArrayBuffer.isView(buffer)) {
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }
  return new Uint8Array(buffer);
}

function hasPyroIblMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PYRO_IBL_HEADER_BYTES) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== MAGIC_BYTES[i]) return false;
  }
  return true;
}

function isRawGzipMagic(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export function parsePrebakedIblHeader(
  buffer: ArrayBuffer | ArrayBufferView,
): PrebakedIblMeta & { flags: number; headerBytes: number } {
  const bytes = toUint8View(buffer);
  if (!hasPyroIblMagic(bytes)) {
    throw new Error("Invalid PYROIBL1 header magic");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(8, true);
  const height = view.getUint16(10, true);
  const cubeSize = view.getUint16(12, true);
  const flags = view.getUint16(14, true);

  if (width === 0 || height === 0 || cubeSize === 0) {
    throw new Error(`Invalid PYROIBL1 dimensions: ${width}x${height} (cubeSize=${cubeSize})`);
  }

  return {
    width,
    height,
    cubeSize,
    flags,
    headerBytes: PYRO_IBL_HEADER_BYTES,
    format: (flags & PYRO_IBL_FLAG_GZIP) !== 0 ? "rgbe-gz" : "rgbe",
  };
}

function writeHeader(
  target: Uint8Array,
  width: number,
  height: number,
  cubeSize: number,
  flags: number,
): void {
  target.set(MAGIC_BYTES, 0);
  const view = new DataView(target.buffer, target.byteOffset, PYRO_IBL_HEADER_BYTES);
  view.setUint16(8, width, true);
  view.setUint16(10, height, true);
  view.setUint16(12, cubeSize, true);
  view.setUint16(14, flags, true);
}

function encodeRgbePixels(rgbaFloat32: Float32Array, out: Uint8Array, outOffset: number, pixelCount: number): void {
  for (let p = 0; p < pixelCount; p++) {
    const src = p * 4;
    const dst = outOffset + src;

    const rawR = rgbaFloat32[src];
    const rawG = rgbaFloat32[src + 1];
    const rawB = rgbaFloat32[src + 2];

    const r = Number.isFinite(rawR) && rawR > 0 ? (rawR > MAX_HALF_FLOAT_VALUE ? MAX_HALF_FLOAT_VALUE : rawR) : 0;
    const g = Number.isFinite(rawG) && rawG > 0 ? (rawG > MAX_HALF_FLOAT_VALUE ? MAX_HALF_FLOAT_VALUE : rawG) : 0;
    const b = Number.isFinite(rawB) && rawB > 0 ? (rawB > MAX_HALF_FLOAT_VALUE ? MAX_HALF_FLOAT_VALUE : rawB) : 0;

    const maxVal = r >= g ? (r >= b ? r : b) : g >= b ? g : b;
    if (maxVal < 1e-32) {
      out[dst] = 0;
      out[dst + 1] = 0;
      out[dst + 2] = 0;
      out[dst + 3] = 0;
      continue;
    }

    let exp = Math.floor(Math.log2(maxVal)) + 1;
    let scale = Math.pow(2, 8 - exp);
    let rByte = Math.round(r * scale);
    let gByte = Math.round(g * scale);
    let bByte = Math.round(b * scale);

    if (rByte >= 256 || gByte >= 256 || bByte >= 256) {
      exp += 1;
      scale *= 0.5;
      rByte = Math.round(r * scale);
      gByte = Math.round(g * scale);
      bByte = Math.round(b * scale);
    }

    const biasedExp = exp + 128;
    if (biasedExp <= 0) {
      out[dst] = 0;
      out[dst + 1] = 0;
      out[dst + 2] = 0;
      out[dst + 3] = 0;
    } else if (biasedExp > 255) {
      out[dst] = 255;
      out[dst + 1] = 255;
      out[dst + 2] = 255;
      out[dst + 3] = 255;
    } else {
      out[dst] = rByte > 255 ? 255 : rByte;
      out[dst + 1] = gByte > 255 ? 255 : gByte;
      out[dst + 2] = bByte > 255 ? 255 : bByte;
      out[dst + 3] = biasedExp;
    }
  }
}

/**
 * Encodes linear HDR RGBA Float32 pixels into a PYROIBL1 uncompressed Ward RGBE binary buffer.
 */
export function encodePmremRgbeBuffer(
  rgbaFloat32: Float32Array,
  width: number,
  height: number,
  cubeSize: number,
): Uint8Array {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    !Number.isInteger(cubeSize) ||
    width <= 0 ||
    height <= 0 ||
    cubeSize <= 0 ||
    width > 0xffff ||
    height > 0xffff ||
    cubeSize > 0xffff
  ) {
    throw new Error(`Invalid PYROIBL1 encode dimensions: ${width}x${height} (cubeSize=${cubeSize})`);
  }
  const pixelCount = width * height;
  if (rgbaFloat32.length < pixelCount * 4) {
    throw new Error(
      `Insufficient RGBA Float32 data: expected at least ${pixelCount * 4} floats, got ${rgbaFloat32.length}`,
    );
  }

  const out = new Uint8Array(PYRO_IBL_HEADER_BYTES + pixelCount * 4);
  writeHeader(out, width, height, cubeSize, 0);
  encodeRgbePixels(rgbaFloat32, out, PYRO_IBL_HEADER_BYTES, pixelCount);
  return out;
}

async function runTransformStream(
  input: Uint8Array,
  transform: ReadableWritablePair<Uint8Array, Uint8Array>,
): Promise<Uint8Array> {
  if (typeof ReadableStream !== "function") {
    throw new Error("ReadableStream is unavailable in this runtime");
  }
  const payload =
    input.buffer instanceof ArrayBuffer &&
    input.byteOffset === 0 &&
    input.byteLength === input.buffer.byteLength
      ? input
      : input.slice();

  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(payload);
      controller.close();
    },
  });

  const reader = source.pipeThrough(transform).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (chunks.length === 1) return chunks[0];
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Encodes linear HDR RGBA Float32 pixels into a PYROIBL1 buffer with gzip-compressed RGBE payload
 * (flags bit 0 = 1) using native CompressionStream("gzip") when smaller than raw RGBE.
 */
export async function encodePmremRgbeBufferGzip(
  rgbaFloat32: Float32Array,
  width: number,
  height: number,
  cubeSize: number,
): Promise<Uint8Array> {
  const rawBuffer = encodePmremRgbeBuffer(rgbaFloat32, width, height, cubeSize);
  if (typeof CompressionStream !== "function") {
    return rawBuffer;
  }
  const rawPayload = rawBuffer.subarray(PYRO_IBL_HEADER_BYTES);
  const compressed = await runTransformStream(
    rawPayload,
    new CompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
  );
  if (compressed.byteLength >= rawPayload.byteLength) {
    return rawBuffer;
  }
  const out = new Uint8Array(PYRO_IBL_HEADER_BYTES + compressed.byteLength);
  writeHeader(out, width, height, cubeSize, PYRO_IBL_FLAG_GZIP);
  out.set(compressed, PYRO_IBL_HEADER_BYTES);
  return out;
}

function rgbeChannelToHalfFloat(c: number, e: number): number {
  if (c === 0 || e === 0) return 0;
  const msb = BYTE_MSB[c];
  const e16 = e - 121 + msb;
  if (e16 >= 31) return HALF_FLOAT_MAX_FINITE;
  if (e16 >= 1) return (e16 << 10) | BYTE_MANT10[c];

  // Subnormal float16: value = c * 2^(e - 136) = (c * 2^(e - 112)) * 2^-24
  if (e >= 112) {
    return c << (e - 112);
  }
  const rshift = 112 - e;
  if (rshift >= 9) return 0;
  const halfBit = 1 << (rshift - 1);
  const rem = c & ((1 << rshift) - 1);
  let q = c >>> rshift;
  if (rem > halfBit || (rem === halfBit && (q & 1) !== 0)) {
    q += 1;
  }
  return q;
}

function decodeRgbePayloadToHalfFloat(
  rgbe: Uint8Array,
  width: number,
  height: number,
  cubeSize: number,
): DecodedPrebakedIbl {
  const pixelCount = width * height;
  const expectedBytes = pixelCount * 4;
  if (rgbe.byteLength !== expectedBytes) {
    throw new Error(
      `PYROIBL1 RGBE payload length mismatch: expected ${expectedBytes} bytes, got ${rgbe.byteLength}`,
    );
  }

  const data = new Uint16Array(expectedBytes);
  const msbTable = BYTE_MSB;
  const mantTable = BYTE_MANT10;

  for (let i = 0; i < expectedBytes; i += 4) {
    const e = rgbe[i + 3];
    if (e === 0) {
      data[i + 3] = HALF_FLOAT_ONE;
      continue;
    }

    const r = rgbe[i];
    const g = rgbe[i + 1];
    const b = rgbe[i + 2];

    if (e >= 122 && e <= 144) {
      // Branch-minimal integer fast path: every c in [1..255] maps to an exact normal float16.
      const eBase = e - 121;
      data[i] = r === 0 ? 0 : ((eBase + msbTable[r]) << 10) | mantTable[r];
      data[i + 1] = g === 0 ? 0 : ((eBase + msbTable[g]) << 10) | mantTable[g];
      data[i + 2] = b === 0 ? 0 : ((eBase + msbTable[b]) << 10) | mantTable[b];
      data[i + 3] = HALF_FLOAT_ONE;
    } else {
      data[i] = rgbeChannelToHalfFloat(r, e);
      data[i + 1] = rgbeChannelToHalfFloat(g, e);
      data[i + 2] = rgbeChannelToHalfFloat(b, e);
      data[i + 3] = HALF_FLOAT_ONE;
    }
  }

  return { data, width, height, cubeSize };
}

/**
 * Synchronously decodes an uncompressed PYROIBL1 RGBE buffer into RGBA16F (HalfFloat Uint16Array).
 * For gzip-compressed PYROIBL1 buffers (flags bit 0 set), use decodePmremRgbeToHalfFloatAsync().
 */
export function decodePmremRgbeToHalfFloat(
  buffer: ArrayBuffer | Uint8Array,
): DecodedPrebakedIbl {
  const bytes = toUint8View(buffer);
  const meta = parsePrebakedIblHeader(bytes);
  if ((meta.flags & (PYRO_IBL_FLAG_GZIP | PYRO_IBL_FLAG_DEFLATE)) !== 0) {
    throw new Error(
      "Compressed PYROIBL1 payload requires decodePmremRgbeToHalfFloatAsync()",
    );
  }
  const payload = bytes.subarray(meta.headerBytes);
  return decodeRgbePayloadToHalfFloat(payload, meta.width, meta.height, meta.cubeSize);
}

async function decompressPayloadAuto(
  payload: Uint8Array,
  flags: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "function") {
    throw new Error("DecompressionStream is unavailable in this runtime");
  }

  // Prefer gzip when payload carries gzip magic (0x1f 0x8b) or gzip flag without deflate flag.
  if (isRawGzipMagic(payload) || (flags & PYRO_IBL_FLAG_GZIP) !== 0) {
    try {
      return await runTransformStream(
        payload,
        new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
      );
    } catch (gzipErr) {
      if (isRawGzipMagic(payload)) {
        throw gzipErr;
      }
      // Fall through to deflate/deflate-raw if flags bit 0 was set with a deflate stream
    }
  }

  try {
    return await runTransformStream(
      payload,
      new DecompressionStream("deflate") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
    );
  } catch {
    return await runTransformStream(
      payload,
      new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<
        Uint8Array,
        Uint8Array
      >,
    );
  }
}

/**
 * Asynchronously decodes either raw or gzip/deflate-compressed PYROIBL1 buffers using
 * native DecompressionStream with zero external dependencies.
 */
export async function decodePmremRgbeToHalfFloatAsync(
  buffer: ArrayBuffer | Uint8Array,
): Promise<DecodedPrebakedIbl> {
  let bytes = toUint8View(buffer);

  // Also tolerate a whole-file gzip wrapper around a PYROIBL1 container.
  if (!hasPyroIblMagic(bytes) && isRawGzipMagic(bytes)) {
    if (typeof DecompressionStream !== "function") {
      throw new Error('DecompressionStream("gzip") is unavailable');
    }
    bytes = await runTransformStream(
      bytes,
      new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
    );
  }

  const meta = parsePrebakedIblHeader(bytes);
  const rawPayload = bytes.subarray(meta.headerBytes);

  if ((meta.flags & (PYRO_IBL_FLAG_GZIP | PYRO_IBL_FLAG_DEFLATE)) !== 0) {
    const inflated = await decompressPayloadAuto(rawPayload, meta.flags);
    return decodeRgbePayloadToHalfFloat(inflated, meta.width, meta.height, meta.cubeSize);
  }

  return decodeRgbePayloadToHalfFloat(rawPayload, meta.width, meta.height, meta.cubeSize);
}

/**
 * Wraps decoded RGBA16F PMREM CubeUV atlas pixels in a THREE.DataTexture configured to match
 * Three.js r0.174 PMREMGenerator output properties bit-for-bit.
 */
export function createCubeUvTextureFromHalfFloat(
  decoded: DecodedPrebakedIbl,
): THREE.DataTexture {
  const { data, width, height, cubeSize } = decoded;
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    throw new Error(
      `Invalid HalfFloat CubeUV texture dimensions: ${width}x${height} (len=${data.length})`,
    );
  }

  const tex = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  tex.mapping = THREE.CubeUVReflectionMapping;
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.HalfFloatType;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.unpackAlignment = 1;
  tex.name = "PMREM.cubeUv";
  tex.userData = {
    isPrebakedIbl: true,
    prebakedCubeSize: cubeSize,
  };
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a tiny synchronous CubeUV HalfFloat DataTexture (default cubeSize=64 -> 336x256,
 * matching mobile studio PMREM height=256 so Frame 0 compiles MeshStandardMaterial with
 * USE_ENVMAP + ENVMAP_TYPE_CUBE_UV once). Pass cubeSize=256 on desktop if mounting before
 * desktop studio IBL resolves so envMapCubeUVHeight stays identical with zero recompile.
 */
export function createInstantPlaceholderCubeUvTexture(cubeSize = 64): THREE.DataTexture {
  const dims = computePmremCubeUvDimensions(cubeSize);
  const pixelCount = dims.width * dims.height;
  const data = new Uint16Array(pixelCount * 4);

  // Subtle dark obsidian studio ambient (~#050608 base + faint fill) so metals never flash
  // pure white or dead black if rendered for a single frame before prebaked IBL resolves.
  const rHalf = float32ToHalfFloat(0.036);
  const gHalf = float32ToHalfFloat(0.039);
  const bHalf = float32ToHalfFloat(0.046);
  const aHalf = HALF_FLOAT_ONE;

  // Fill 2 channels per write (~0.05ms for cubeSize=64), respecting host endianness.
  const rgWord = IS_LITTLE_ENDIAN ? (gHalf << 16) | rHalf : (rHalf << 16) | gHalf;
  const baWord = IS_LITTLE_ENDIAN ? (aHalf << 16) | bHalf : (bHalf << 16) | aHalf;
  const u32 = new Uint32Array(data.buffer, data.byteOffset, pixelCount * 2);
  for (let i = 0; i < u32.length; i += 2) {
    u32[i] = rgWord;
    u32[i + 1] = baWord;
  }

  const tex = createCubeUvTextureFromHalfFloat({
    data,
    width: dims.width,
    height: dims.height,
    cubeSize: dims.cubeSize,
  });
  tex.name = "PMREM.cubeUv.placeholder";
  tex.userData = {
    isPrebakedIbl: true,
    isPlaceholder: true,
    prebakedCubeSize: dims.cubeSize,
  };
  return tex;
}

/**
 * Checks whether the WebGLRenderer supports RGBA16F HalfFloat textures with linear filtering
 * (core guaranteed in WebGL2 / OpenGL ES 3.0) without issuing ReadPixels or GL allocations.
 */
export function supportsHalfFloatCubeUv(
  renderer: THREE.WebGLRenderer | null | undefined,
): boolean {
  if (!renderer || typeof renderer.getContext !== "function") {
    return false;
  }
  const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext | null;
  if (!gl) return false;

  const caps = (
    renderer as THREE.WebGLRenderer & {
      capabilities?: { isWebGL2?: boolean; maxTextureSize?: number };
    }
  ).capabilities;

  if (typeof caps?.maxTextureSize === "number" && caps.maxTextureSize < 1024) {
    return false;
  }

  const gl2 = gl as Partial<WebGL2RenderingContext>;
  const isWebGL2 =
    caps?.isWebGL2 === true ||
    (typeof gl2.RGBA16F === "number" && typeof gl2.HALF_FLOAT === "number");

  if (isWebGL2) {
    // In WebGL2 / GLES 3.0, RGBA16F is core and mandatorily texture-filterable (LinearFilter).
    return typeof gl2.RGBA16F === "number" && typeof gl2.HALF_FLOAT === "number";
  }

  // Defensive WebGL1 fallback check
  return Boolean(
    gl.getExtension("OES_texture_half_float") &&
      gl.getExtension("OES_texture_half_float_linear"),
  );
}

// ============================================================================
// Prefetch & In-Memory Cache
// ============================================================================

function detectDefaultMobileIbl(): boolean {
  if (typeof window === "undefined") return false;
  if (window.innerWidth <= 960) return true;
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          connection?: { saveData?: boolean };
        })
      : undefined;
  return nav?.connection?.saveData === true;
}

export function resolvePrebakedIblUrl(kind: PrebakedIblKind, isMobile?: boolean): string {
  const useMobile = kind === "studio" && (isMobile ?? detectDefaultMobileIbl());
  const fileName =
    kind === "kitchen"
      ? "kitchen-ibl-pmrem.rgbe"
      : useMobile
        ? "studio-ibl-mobile-pmrem.rgbe"
        : "studio-ibl-pmrem.rgbe";

  const envBase =
    typeof import.meta !== "undefined"
      ? (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL
      : undefined;
  const rawBase = envBase && envBase.length > 0 ? envBase : "./";
  const normalizedBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  return `${normalizedBase}env/${fileName}`;
}

interface InFlightEntry {
  url: string;
  promise: Promise<THREE.DataTexture | null>;
}

const cachedTextures = new Map<PrebakedIblKind, THREE.DataTexture>();
const inFlightRequests = new Map<PrebakedIblKind, InFlightEntry>();
let cacheGeneration = 0;

export function getCachedPrebakedIbl(kind: PrebakedIblKind): THREE.DataTexture | null {
  return cachedTextures.get(kind) ?? null;
}

export function prefetchPrebakedIbl(
  kind: PrebakedIblKind,
  isMobile?: boolean,
  prefetchedBuffer?: Promise<ArrayBuffer | null>,
): Promise<THREE.DataTexture | null> {
  const cached = cachedTextures.get(kind);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existing = inFlightRequests.get(kind);
  const url = resolvePrebakedIblUrl(kind, isMobile);
  if (existing && (isMobile === undefined || existing.url === url)) {
    return existing.promise;
  }

  if (!prefetchedBuffer && typeof fetch !== "function") {
    return Promise.resolve(null);
  }

  const requestGen = cacheGeneration;
  let requestEntry: InFlightEntry | null = null;
  const promise = (async (): Promise<THREE.DataTexture | null> => {
    try {
      let arrayBuffer: ArrayBuffer | null = null;
      if (prefetchedBuffer) {
        arrayBuffer = await prefetchedBuffer;
      }
      if (!arrayBuffer && typeof fetch === "function") {
        const response = await fetch(url, { credentials: "same-origin" });
        if (!response || !response.ok) {
          return null;
        }
        arrayBuffer = await response.arrayBuffer();
      }
      if (!arrayBuffer) {
        return null;
      }
      if (requestGen !== cacheGeneration) {
        return null;
      }

      const decoded = await decodePmremRgbeToHalfFloatAsync(arrayBuffer);
      if (requestGen !== cacheGeneration) {
        return null;
      }

      if (!isValidPmremCubeUvDimensions(decoded.width, decoded.height, decoded.cubeSize)) {
        return null;
      }

      const texture = createCubeUvTextureFromHalfFloat(decoded);
      texture.name = `PMREM.cubeUv.${kind}`;
      texture.userData = {
        isPrebakedIbl: true,
        prebakedKind: kind,
        prebakedCubeSize: decoded.cubeSize,
        prebakedUrl: url,
      };

      if (requestGen !== cacheGeneration) {
        texture.dispose();
        return null;
      }

      const prev = cachedTextures.get(kind);
      if (prev && prev !== texture) {
        prev.dispose();
      }
      cachedTextures.set(kind, texture);
      return texture;
    } catch {
      return null;
    } finally {
      if (requestEntry && inFlightRequests.get(kind) === requestEntry) {
        inFlightRequests.delete(kind);
      }
    }
  })();

  requestEntry = { url, promise };
  inFlightRequests.set(kind, requestEntry);
  return promise;
}

export function disposePrebakedIblCache(): void {
  cacheGeneration += 1;
  inFlightRequests.clear();
  const toDispose = Array.from(new Set(cachedTextures.values()));
  cachedTextures.clear();
  for (const texture of toDispose) {
    texture.dispose();
  }
}
