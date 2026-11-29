import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync, inflateRawSync, inflateSync } from "node:zlib";
import * as THREE from "three";

// Allow Node's native TypeScript ESM loader to resolve extensionless relative imports.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !specifier.endsWith(".ts")
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

type PrebakedIblKind = "studio" | "kitchen";

interface DecodedPmremHalfFloat {
  data: Uint16Array;
  width: number;
  height: number;
  cubeSize: number;
}

interface PrebakedIblModule {
  encodePmremRgbeBuffer: (
    rgbaFloat32: Float32Array,
    width: number,
    height: number,
    cubeSize: number,
  ) => Uint8Array;
  decodePmremRgbeToHalfFloat: (
    buffer: ArrayBuffer,
  ) => DecodedPmremHalfFloat | Promise<DecodedPmremHalfFloat>;
  decodePmremRgbeToHalfFloatAsync?: (
    buffer: ArrayBuffer,
  ) => Promise<DecodedPmremHalfFloat>;
  createCubeUvTextureFromHalfFloat: (
    decoded: DecodedPmremHalfFloat,
  ) => THREE.DataTexture;
  createInstantPlaceholderCubeUvTexture: () => THREE.DataTexture;
  prefetchPrebakedIbl: (
    kind: PrebakedIblKind,
    isMobile?: boolean,
  ) => Promise<THREE.DataTexture | null>;
  getCachedPrebakedIbl: (kind: PrebakedIblKind) => THREE.DataTexture | null;
  disposePrebakedIblCache: () => void;
}

interface PyroIblHeader {
  magic: string;
  width: number;
  height: number;
  cubeSize: number;
  flags: number;
}

const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));
const PREBAKED_IBL_TS_PATH = path.join(ROOT_DIR, "src", "scene", "prebakedIbl.ts");
const ENVIRONMENT_TS_PATH = path.join(ROOT_DIR, "src", "scene", "environment.ts");
const PUBLIC_ENV_DIR = path.join(ROOT_DIR, "public", "env");

const PYROIBL_MAGIC = "PYROIBL1";
const PYROIBL_HEADER_BYTES = 16;

const PREBAKED_ASSETS = [
  {
    name: "studio-ibl-pmrem.rgbe",
    kind: "studio" as PrebakedIblKind,
    isMobile: false,
    maxRawBytes: 350 * 1024,
    maxCubeSize: 256,
  },
  {
    name: "studio-ibl-mobile-pmrem.rgbe",
    kind: "studio" as PrebakedIblKind,
    isMobile: true,
    maxRawBytes: 120 * 1024,
    maxCubeSize: 64,
  },
  {
    name: "kitchen-ibl-pmrem.rgbe",
    kind: "kitchen" as PrebakedIblKind,
    isMobile: false,
    maxRawBytes: 350 * 1024,
    maxCubeSize: 256,
  },
] as const;

let cachedPrebakedIblModule: Promise<PrebakedIblModule> | null = null;

async function loadPrebakedIblModule(): Promise<PrebakedIblModule> {
  if (!cachedPrebakedIblModule) {
    assert.ok(
      existsSync(PREBAKED_IBL_TS_PATH),
      `Missing required decoder module: ${PREBAKED_IBL_TS_PATH}`,
    );
    cachedPrebakedIblModule = import("../src/scene/prebakedIbl.ts") as Promise<PrebakedIblModule>;
  }
  return cachedPrebakedIblModule;
}

function readUtf8(filePath: string): string {
  return readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function parsePyroIblHeader(bytes: Uint8Array): PyroIblHeader {
  assert.ok(
    bytes.byteLength >= PYROIBL_HEADER_BYTES,
    `PYROIBL1 buffer too short: expected >= ${PYROIBL_HEADER_BYTES} bytes, got ${bytes.byteLength}`,
  );
  const magic = Buffer.from(bytes.subarray(0, 8)).toString("ascii");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    magic,
    width: view.getUint16(8, true),
    height: view.getUint16(10, true),
    cubeSize: view.getUint16(12, true),
    flags: view.getUint16(14, true),
  };
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function decompressPyroIblPayload(payload: Uint8Array): Uint8Array {
  // Gzip magic bytes: 0x1f 0x8b
  if (payload.byteLength >= 2 && payload[0] === 0x1f && payload[1] === 0x8b) {
    return new Uint8Array(gunzipSync(payload));
  }
  // Zlib header (deflate with 2-byte header)
  try {
    return new Uint8Array(inflateSync(payload));
  } catch {
    return new Uint8Array(inflateRawSync(payload));
  }
}

async function decodePyroIblBytes(
  mod: PrebakedIblModule,
  bytes: Uint8Array,
): Promise<{ header: PyroIblHeader; decoded: DecodedPmremHalfFloat }> {
  const header = parsePyroIblHeader(bytes);
  assert.equal(
    header.magic,
    PYROIBL_MAGIC,
    `Expected PYROIBL1 magic header, got "${header.magic}"`,
  );

  const exactBuf = toExactArrayBuffer(bytes);
  if (header.flags === 0) {
    const decoded = await Promise.resolve(mod.decodePmremRgbeToHalfFloat(exactBuf));
    return { header, decoded };
  }

  // Compressed PYROIBL1 payload: prefer module's own async/sync decoder if it supports flags != 0.
  if (typeof mod.decodePmremRgbeToHalfFloatAsync === "function") {
    const decoded = await mod.decodePmremRgbeToHalfFloatAsync(exactBuf);
    return { header, decoded };
  }

  try {
    const decoded = await Promise.resolve(mod.decodePmremRgbeToHalfFloat(exactBuf));
    return { header, decoded };
  } catch {
    // Synchronous decoder expects raw RGBE payload while prefetchPrebakedIbl inflates via DecompressionStream:
    // inflate payload here, rewrite flags=0, and run decodePmremRgbeToHalfFloat on the raw RGBE buffer.
    const rawPayload = decompressPyroIblPayload(bytes.subarray(PYROIBL_HEADER_BYTES));
    const expectedPayloadBytes = header.width * header.height * 4;
    assert.equal(
      rawPayload.byteLength,
      expectedPayloadBytes,
      `Decompressed RGBE payload size mismatch: expected ${expectedPayloadBytes} bytes, got ${rawPayload.byteLength}`,
    );
    const uncompressed = new Uint8Array(PYROIBL_HEADER_BYTES + rawPayload.byteLength);
    uncompressed.set(bytes.subarray(0, PYROIBL_HEADER_BYTES), 0);
    new DataView(uncompressed.buffer).setUint16(14, 0, true);
    uncompressed.set(rawPayload, PYROIBL_HEADER_BYTES);
    const decoded = await Promise.resolve(
      mod.decodePmremRgbeToHalfFloat(toExactArrayBuffer(uncompressed)),
    );
    return { header, decoded };
  }
}

function stripJsComments(source: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;

  while (i < source.length) {
    const ch = source[i];
    const next = i + 1 < source.length ? source[i + 1] : "";

    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i + 1 < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function extractFunctionBody(source: string, signatureRe: RegExp): string {
  const match = signatureRe.exec(source);
  if (!match) {
    assert.fail(`Could not find function matching ${signatureRe}`);
  }

  // Locate the opening brace of the function body (skipping parameter destructuring/type annotations).
  let parenDepth = 0;
  let i = match.index + match[0].length - 1;
  while (i < source.length && source[i] !== "(") i += 1;
  assert.ok(i < source.length, `Missing parameter list for ${signatureRe}`);
  for (; i < source.length; i += 1) {
    if (source[i] === "(") parenDepth += 1;
    else if (source[i] === ")") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        i += 1;
        break;
      }
    }
  }

  // Advance past return type annotation to the opening `{` of the function body.
  let angleOrBraceDepth = 0;
  let bodyOpenIdx = -1;
  for (; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "<") angleOrBraceDepth += 1;
    else if (ch === ">") angleOrBraceDepth = Math.max(0, angleOrBraceDepth - 1);
    else if (ch === "{" && angleOrBraceDepth === 0) {
      // Distinguish inline return object type `{ ... }` from body block by checking for `=>` or statement boundary.
      const between = source.slice(match.index, i);
      if (/\)\s*(?::\s*[^{=]+)?$/.test(between) || /=>\s*$/.test(between)) {
        bodyOpenIdx = i;
        break;
      }
      angleOrBraceDepth += 1;
    } else if (ch === "}" && angleOrBraceDepth > 0) {
      angleOrBraceDepth -= 1;
    }
  }

  if (bodyOpenIdx === -1) {
    assert.fail(`Could not locate opening brace for ${signatureRe}`);
  }

  let depth = 0;
  let quote: string | null = null;
  for (let j = bodyOpenIdx; j < source.length; j += 1) {
    const ch = source[j];
    if (quote) {
      if (ch === "\\" && j + 1 < source.length) {
        j += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(bodyOpenIdx + 1, j);
      }
    }
  }

  throw new Error(`Unclosed function body for ${signatureRe}`);
}

function findUnconditionalTopLevelCalls(body: string, fnName: string): string[] {
  const unconditionalStatements: string[] = [];
  let braceDepth = 0;
  let quote: string | null = null;
  let stmtStart = 0;
  const token = `${fnName}(`;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (ch === "\\" && i + 1 < body.length) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      if (braceDepth === 0) stmtStart = i + 1;
      continue;
    }
    if (ch === ";" && braceDepth === 0) {
      stmtStart = i + 1;
      continue;
    }

    if (
      braceDepth === 0 &&
      body.startsWith(token, i) &&
      (i === 0 || !/[A-Za-z0-9_$]/.test(body[i - 1]))
    ) {
      const prefix = body.slice(stmtStart, i);
      const isGuarded =
        /\bif\s*\(/.test(prefix) ||
        /\?/.test(prefix) ||
        /\|\|/.test(prefix) ||
        /\?\?/.test(prefix) ||
        /&&/.test(prefix);

      if (!isGuarded) {
        const stmtEnd = body.indexOf(";", i);
        const snippet = body
          .slice(stmtStart, stmtEnd === -1 ? Math.min(body.length, i + 80) : stmtEnd + 1)
          .trim();
        unconditionalStatements.push(snippet);
      }
    }
  }

  return unconditionalStatements;
}

describe("Pre-baked IBL RGBE codec (encodePmremRgbeBuffer -> decodePmremRgbeToHalfFloat)", () => {
  it("1a. Encodes a valid 16-byte PYROIBL1 header and preserves width, height, and cubeSize on round-trip", async () => {
    const mod = await loadPrebakedIblModule();

    const width = 4;
    const height = 2;
    const cubeSize = 64;
    const rgba = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p += 1) {
      rgba[p * 4 + 0] = 0.25;
      rgba[p * 4 + 1] = 0.5;
      rgba[p * 4 + 2] = 0.75;
      rgba[p * 4 + 3] = 1.0;
    }

    const encoded = mod.encodePmremRgbeBuffer(rgba, width, height, cubeSize);
    assert.ok(encoded instanceof Uint8Array, "encodePmremRgbeBuffer must return a Uint8Array");
    assert.ok(
      encoded.byteLength >= PYROIBL_HEADER_BYTES,
      `Encoded buffer must include the 16-byte PYROIBL1 header, got ${encoded.byteLength} bytes`,
    );

    const header = parsePyroIblHeader(encoded);
    assert.equal(header.magic, PYROIBL_MAGIC);
    assert.equal(header.width, width);
    assert.equal(header.height, height);
    assert.equal(header.cubeSize, cubeSize);

    const { decoded } = await decodePyroIblBytes(mod, encoded);
    assert.equal(decoded.width, width);
    assert.equal(decoded.height, height);
    assert.equal(decoded.cubeSize, cubeSize);
    assert.ok(
      decoded.data instanceof Uint16Array,
      "decodePmremRgbeToHalfFloat must return HalfFloat data as Uint16Array",
    );
    assert.equal(decoded.data.length, width * height * 4);
  });

  it("1b. Round-trips black (0), low (0.01), mid (0.5), and HDR peak (> 5.0) RGB values within RGBE quantization tolerance", async () => {
    const mod = await loadPrebakedIblModule();

    // Dedicated pixels across luminance bands because RGBE shares a single 8-bit exponent per RGB triplet.
    const testPixels: ReadonlyArray<readonly [number, number, number, string]> = [
      [0.0, 0.0, 0.0, "pure black"],
      [0.01, 0.012, 0.008, "low 0.01 shadow floor"],
      [0.015, 0.01, 0.02, "low 0.01 cool bounce"],
      [0.5, 0.48, 0.52, "mid 0.5 neutral studio"],
      [0.5, 0.32, 0.18, "mid 0.5 warm brass"],
      [5.5, 5.2, 6.1, "HDR peak > 5.0 softbox"],
      [9.25, 7.8, 12.4, "HDR peak > 9.0 specular lobe"],
      [18.0, 11.5, 6.25, "HDR peak 18.0 warm flame/key"],
    ];

    const width = testPixels.length;
    const height = 1;
    const cubeSize = 64;
    const rgba = new Float32Array(width * height * 4);

    for (let i = 0; i < testPixels.length; i += 1) {
      rgba[i * 4 + 0] = testPixels[i][0];
      rgba[i * 4 + 1] = testPixels[i][1];
      rgba[i * 4 + 2] = testPixels[i][2];
      rgba[i * 4 + 3] = 1.0;
    }

    const encoded = mod.encodePmremRgbeBuffer(rgba, width, height, cubeSize);
    const { decoded } = await decodePyroIblBytes(mod, encoded);
    assert.equal(decoded.data.length, width * height * 4);

    for (let i = 0; i < testPixels.length; i += 1) {
      const [expR, expG, expB, label] = testPixels[i];
      const maxC = Math.max(expR, expG, expB);
      const gotR = THREE.DataUtils.fromHalfFloat(decoded.data[i * 4 + 0]);
      const gotG = THREE.DataUtils.fromHalfFloat(decoded.data[i * 4 + 1]);
      const gotB = THREE.DataUtils.fromHalfFloat(decoded.data[i * 4 + 2]);
      const gotA = THREE.DataUtils.fromHalfFloat(decoded.data[i * 4 + 3]);

      for (const [chName, got, exp] of [
        ["R", gotR, expR],
        ["G", gotG, expG],
        ["B", gotB, expB],
      ] as const) {
        assert.ok(
          Number.isFinite(got) && got >= 0,
          `Pixel "${label}" ${chName} decoded to non-finite/negative value: ${got}`,
        );
        if (maxC === 0) {
          assert.equal(got, 0, `Pure black pixel ${chName} must decode to 0, got ${got}`);
        } else {
          // Radiance RGBE has 8-bit shared mantissa (~1/128 max relative step on peak channel,
          // and 1/256 * maxC on minor channels) + IEEE-754 fp16 rounding (~0.1%).
          const tolerance = Math.max(exp * 0.025, maxC / 128 + 1e-4);
          assert.ok(
            Math.abs(got - exp) <= tolerance,
            `Pixel "${label}" ${chName} round-trip out of RGBE tolerance: expected ${exp}, got ${got} (diff=${Math.abs(got - exp).toFixed(6)}, tol=${tolerance.toFixed(6)})`,
          );
        }
      }

      assert.ok(
        Math.abs(gotA - 1.0) <= 1e-3,
        `Pixel "${label}" alpha must decode to 1.0, got ${gotA}`,
      );
    }

    // Confirm HDR values > 5.0 are genuinely preserved without LDR [0, 1] clamping.
    const hdrPeakDecoded = THREE.DataUtils.fromHalfFloat(decoded.data[7 * 4 + 0]);
    assert.ok(
      hdrPeakDecoded > 15.0,
      `Expected HDR peak 18.0 to survive un-clamped (> 15.0), got ${hdrPeakDecoded}`,
    );
  });

  it("1c. Rejects truncated buffers and invalid magic headers", async () => {
    const mod = await loadPrebakedIblModule();

    const tooShort = new ArrayBuffer(8);
    await assert.rejects(
      async () => Promise.resolve(mod.decodePmremRgbeToHalfFloat(tooShort)),
      "Expected truncated < 16-byte buffer to throw",
    );

    const badMagic = new Uint8Array(32);
    badMagic.set(Buffer.from("NOTVALID", "ascii"), 0);
    new DataView(badMagic.buffer).setUint16(8, 2, true);
    new DataView(badMagic.buffer).setUint16(10, 2, true);
    new DataView(badMagic.buffer).setUint16(12, 64, true);
    new DataView(badMagic.buffer).setUint16(14, 0, true);

    await assert.rejects(
      async () => Promise.resolve(mod.decodePmremRgbeToHalfFloat(toExactArrayBuffer(badMagic))),
      "Expected invalid magic header to throw",
    );

    const truncatedPayload = new Uint8Array(PYROIBL_HEADER_BYTES + 4);
    truncatedPayload.set(Buffer.from(PYROIBL_MAGIC, "ascii"), 0);
    const view = new DataView(truncatedPayload.buffer);
    view.setUint16(8, 8, true);
    view.setUint16(10, 8, true);
    view.setUint16(12, 64, true);
    view.setUint16(14, 0, true);

    await assert.rejects(
      async () =>
        Promise.resolve(mod.decodePmremRgbeToHalfFloat(toExactArrayBuffer(truncatedPayload))),
      "Expected truncated RGBE pixel payload to throw",
    );
  });

  it("1d. Decodes gzip-flagged (flags=0x0001) PYROIBL1 payloads accurately when gzip-compressed", async () => {
    const mod = await loadPrebakedIblModule();

    const width = 4;
    const height = 2;
    const cubeSize = 64;
    const rgba = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p += 1) {
      rgba[p * 4 + 0] = p === 0 ? 0.01 : p === 1 ? 0.5 : 6.75;
      rgba[p * 4 + 1] = p === 0 ? 0.012 : p === 1 ? 0.45 : 4.25;
      rgba[p * 4 + 2] = p === 0 ? 0.009 : p === 1 ? 0.55 : 8.5;
      rgba[p * 4 + 3] = 1.0;
    }

    const rawEncoded = mod.encodePmremRgbeBuffer(rgba, width, height, cubeSize);
    const rawHeader = parsePyroIblHeader(rawEncoded);
    const rawRgbePayload =
      rawHeader.flags === 0
        ? rawEncoded.subarray(PYROIBL_HEADER_BYTES)
        : decompressPyroIblPayload(rawEncoded.subarray(PYROIBL_HEADER_BYTES));

    const gzPayload = new Uint8Array(gzipSync(rawRgbePayload));
    const gzBuffer = new Uint8Array(PYROIBL_HEADER_BYTES + gzPayload.byteLength);
    gzBuffer.set(rawEncoded.subarray(0, PYROIBL_HEADER_BYTES), 0);
    new DataView(gzBuffer.buffer).setUint16(14, 0x0001, true);
    gzBuffer.set(gzPayload, PYROIBL_HEADER_BYTES);

    const { header, decoded } = await decodePyroIblBytes(mod, gzBuffer);
    assert.equal(header.flags, 0x0001);
    assert.equal(decoded.width, width);
    assert.equal(decoded.height, height);
    assert.equal(decoded.cubeSize, cubeSize);

    const peakB = THREE.DataUtils.fromHalfFloat(decoded.data[2 * 4 + 2]);
    assert.ok(
      Math.abs(peakB - 8.5) <= 0.25,
      `Expected gzip-compressed HDR channel 8.5 to round-trip accurately, got ${peakB}`,
    );
  });
});

describe("Three.js CubeUV DataTexture & instant placeholder invariants", () => {
  it("2a. createCubeUvTextureFromHalfFloat configures exact Three.js CubeUV PMREM metadata", async () => {
    const mod = await loadPrebakedIblModule();

    const cubeSize = 64;
    const width = 3 * Math.max(cubeSize, 16 * 7); // 336
    const height = 4 * cubeSize; // 256
    const data = new Uint16Array(width * height * 4);
    const halfOne = THREE.DataUtils.toHalfFloat(1.0);
    const halfHalf = THREE.DataUtils.toHalfFloat(0.5);
    for (let i = 0; i < width * height; i += 1) {
      data[i * 4 + 0] = halfHalf;
      data[i * 4 + 1] = halfHalf;
      data[i * 4 + 2] = halfHalf;
      data[i * 4 + 3] = halfOne;
    }

    const tex = mod.createCubeUvTextureFromHalfFloat({ data, width, height, cubeSize });
    try {
      assert.ok(tex instanceof THREE.DataTexture, "Must return a THREE.DataTexture instance");
      assert.equal(tex.mapping, THREE.CubeUVReflectionMapping, "mapping must be CubeUVReflectionMapping");
      assert.equal(tex.type, THREE.HalfFloatType, "type must be HalfFloatType");
      assert.equal(tex.format, THREE.RGBAFormat, "format must be RGBAFormat");
      assert.equal(
        tex.colorSpace,
        THREE.LinearSRGBColorSpace,
        "colorSpace must be LinearSRGBColorSpace",
      );
      assert.equal(tex.minFilter, THREE.LinearFilter, "minFilter must be LinearFilter");
      assert.equal(tex.magFilter, THREE.LinearFilter, "magFilter must be LinearFilter");
      assert.equal(tex.generateMipmaps, false, "generateMipmaps must be false");
      assert.equal(tex.flipY, false, "flipY must be false");
      assert.equal(tex.image.width, width, "image.width must match decoded width");
      assert.equal(tex.image.height, height, "image.height must match decoded height");
      const texData = tex.image.data;
      assert.ok(
        texData instanceof Uint16Array,
        "image.data must be a HalfFloat Uint16Array",
      );
      assert.equal(
        texData.length,
        data.length,
        "image.data length must match decoded Uint16Array length",
      );
      assert.equal(texData[0], data[0], "image.data pixel 0 R must match decoded buffer");
      assert.equal(texData[3], data[3], "image.data pixel 0 A must match decoded buffer");
      assert.ok(tex.version > 0, "needsUpdate = true must have been set (version > 0)");
    } finally {
      tex.dispose();
    }
  });

  it("2b. createInstantPlaceholderCubeUvTexture() returns a valid CubeUV DataTexture synchronously", async () => {
    const mod = await loadPrebakedIblModule();

    const tex = mod.createInstantPlaceholderCubeUvTexture();
    try {
      assert.ok(
        !(tex instanceof Promise) && typeof (tex as unknown as { then?: unknown }).then !== "function",
        "createInstantPlaceholderCubeUvTexture() must be synchronous, not return a Promise",
      );
      assert.ok(tex instanceof THREE.DataTexture, "Placeholder must be a THREE.DataTexture");
      assert.equal(tex.mapping, THREE.CubeUVReflectionMapping);
      assert.equal(tex.type, THREE.HalfFloatType);
      assert.equal(tex.format, THREE.RGBAFormat);
      assert.equal(tex.colorSpace, THREE.LinearSRGBColorSpace);
      assert.equal(tex.minFilter, THREE.LinearFilter);
      assert.equal(tex.magFilter, THREE.LinearFilter);
      assert.equal(tex.generateMipmaps, false);
      assert.equal(tex.flipY, false);
      assert.ok(tex.version > 0, "Placeholder must mark needsUpdate = true");

      // Three.js WebGLPrograms computes maxMip = Math.log2(envMap.image.height) - 2,
      // requiring a valid power-of-2 CubeUV height >= 16 and non-empty RGBA half-float backing store.
      const imgWidth = tex.image.width;
      const imgHeight = tex.image.height;
      assert.ok(imgWidth > 0, `Placeholder image.width must be > 0, got ${imgWidth}`);
      assert.ok(
        imgHeight >= 16 && isPowerOfTwo(imgHeight),
        `Placeholder image.height must be a power of 2 >= 16 for Three.js CubeUV maxMip, got ${imgHeight}`,
      );
      const placeholderData = tex.image.data;
      assert.ok(
        placeholderData instanceof Uint16Array,
        "Placeholder image.data must be a HalfFloat Uint16Array",
      );
      assert.equal(
        placeholderData.length,
        imgWidth * imgHeight * 4,
        "Placeholder image.data length must equal width * height * 4",
      );

      // Spot-check that all placeholder values are finite and non-negative.
      const step = Math.max(1, Math.floor(placeholderData.length / 256));
      for (let i = 0; i < placeholderData.length; i += step) {
        const val = THREE.DataUtils.fromHalfFloat(placeholderData[i]);
        assert.ok(
          Number.isFinite(val) && val >= 0,
          `Placeholder pixel sample at index ${i} is invalid: ${val}`,
        );
      }
    } finally {
      tex.dispose();
    }
  });
});

describe("Pre-baked static IBL assets under public/env/", () => {
  it("3a. All 3 pre-baked assets exist, carry valid PYROIBL1 headers & CubeUV dimensions, and meet byte budgets", () => {
    for (const asset of PREBAKED_ASSETS) {
      const assetPath = path.join(PUBLIC_ENV_DIR, asset.name);
      assert.ok(
        existsSync(assetPath),
        `Missing pre-baked IBL asset on disk: ${assetPath}`,
      );

      const sizeBytes = statSync(assetPath).size;
      assert.ok(
        sizeBytes > PYROIBL_HEADER_BYTES,
        `${asset.name} is unexpectedly small (${sizeBytes} bytes)`,
      );
      assert.ok(
        sizeBytes <= asset.maxRawBytes,
        `${asset.name} exceeds raw size budget: ${sizeBytes} bytes > ${asset.maxRawBytes} bytes (${Math.round(asset.maxRawBytes / 1024)} KB)`,
      );

      const rawBytes = readFileSync(assetPath);
      const header = parsePyroIblHeader(rawBytes);
      assert.equal(
        header.magic,
        PYROIBL_MAGIC,
        `${asset.name} must start with PYROIBL1 magic header, got "${header.magic}"`,
      );
      assert.ok(
        isPowerOfTwo(header.cubeSize) && header.cubeSize >= 16 && header.cubeSize <= asset.maxCubeSize,
        `${asset.name} cubeSize must be a power of 2 in [16, ${asset.maxCubeSize}], got ${header.cubeSize}`,
      );

      const expectedWidth = 3 * Math.max(header.cubeSize, 16 * 7);
      const expectedHeight = 4 * header.cubeSize;
      assert.equal(
        header.width,
        expectedWidth,
        `${asset.name} width must match Three.js PMREM CubeUV width (${expectedWidth} for cubeSize=${header.cubeSize}), got ${header.width}`,
      );
      assert.equal(
        header.height,
        expectedHeight,
        `${asset.name} height must match Three.js PMREM CubeUV height (${expectedHeight} for cubeSize=${header.cubeSize}), got ${header.height}`,
      );
    }
  });

  it("3b. All 3 pre-baked assets decode cleanly with zero NaN/Inf, HDR peak > 1.5, and valid CubeUV textures", async () => {
    const mod = await loadPrebakedIblModule();

    for (const asset of PREBAKED_ASSETS) {
      const assetPath = path.join(PUBLIC_ENV_DIR, asset.name);
      assert.ok(existsSync(assetPath), `Missing pre-baked IBL asset: ${assetPath}`);

      const rawBytes = readFileSync(assetPath);
      const { header, decoded } = await decodePyroIblBytes(mod, rawBytes);

      assert.equal(decoded.width, header.width, `${asset.name} decoded width mismatch`);
      assert.equal(decoded.height, header.height, `${asset.name} decoded height mismatch`);
      assert.equal(decoded.cubeSize, header.cubeSize, `${asset.name} decoded cubeSize mismatch`);
      assert.equal(
        decoded.data.length,
        header.width * header.height * 4,
        `${asset.name} decoded RGBA half-float length mismatch`,
      );

      let peakRgb = 0;
      let nonZeroPixels = 0;
      const totalPixels = header.width * header.height;

      for (let p = 0; p < totalPixels; p += 1) {
        const base = p * 4;
        const r = THREE.DataUtils.fromHalfFloat(decoded.data[base + 0]);
        const g = THREE.DataUtils.fromHalfFloat(decoded.data[base + 1]);
        const b = THREE.DataUtils.fromHalfFloat(decoded.data[base + 2]);
        const a = THREE.DataUtils.fromHalfFloat(decoded.data[base + 3]);

        assert.ok(
          Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) && Number.isFinite(a),
          `${asset.name} contains non-finite value at pixel ${p}: (${r}, ${g}, ${b}, ${a})`,
        );
        assert.ok(
          r >= 0 && g >= 0 && b >= 0,
          `${asset.name} contains negative radiance at pixel ${p}: (${r}, ${g}, ${b})`,
        );

        const maxCh = Math.max(r, g, b);
        if (maxCh > peakRgb) peakRgb = maxCh;
        if (maxCh > 1e-4) nonZeroPixels += 1;
      }

      assert.ok(
        peakRgb > 1.5,
        `${asset.name} must preserve HDR softbox/key peaks (> 1.5), got peak=${peakRgb.toFixed(4)}`,
      );
      assert.ok(
        nonZeroPixels > totalPixels * 0.05,
        `${asset.name} appears mostly blank (${nonZeroPixels}/${totalPixels} non-zero pixels)`,
      );

      const tex = mod.createCubeUvTextureFromHalfFloat(decoded);
      try {
        assert.equal(tex.mapping, THREE.CubeUVReflectionMapping);
        assert.equal(tex.type, THREE.HalfFloatType);
        assert.equal(tex.colorSpace, THREE.LinearSRGBColorSpace);
        assert.equal(tex.image.width, header.width);
        assert.equal(tex.image.height, header.height);
      } finally {
        tex.dispose();
      }
    }
  });

  it("3c. prefetchPrebakedIbl caches decoded CubeUV textures from disk bytes, disposes cleanly, and returns null on fetch failure", async () => {
    const mod = await loadPrebakedIblModule();
    const originalFetch = globalThis.fetch;

    mod.disposePrebakedIblCache();
    assert.equal(mod.getCachedPrebakedIbl("studio"), null);
    assert.equal(mod.getCachedPrebakedIbl("kitchen"), null);

    try {
      const requestedUrls: string[] = [];
      globalThis.fetch = (async (input: string | URL | Request): Promise<Response> => {
        const rawUrl =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        requestedUrls.push(rawUrl);

        const cleanPath = rawUrl.split("?")[0].split("#")[0];
        const fileName = path.basename(cleanPath);
        const diskPath = path.join(PUBLIC_ENV_DIR, fileName);
        if (!existsSync(diskPath)) {
          return new Response(null, { status: 404, statusText: "Not Found" });
        }
        const bytes = readFileSync(diskPath);
        return new Response(bytes, {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
        });
      }) as typeof globalThis.fetch;

      const studioTex = await mod.prefetchPrebakedIbl("studio", false);
      if (!(studioTex instanceof THREE.DataTexture)) {
        assert.fail("prefetchPrebakedIbl('studio', false) must resolve to a THREE.DataTexture");
      }
      assert.equal(studioTex.mapping, THREE.CubeUVReflectionMapping);
      assert.strictEqual(
        mod.getCachedPrebakedIbl("studio"),
        studioTex,
        "getCachedPrebakedIbl('studio') must return the cached studio texture",
      );
      assert.ok(
        requestedUrls.some((u) => u.includes("studio-ibl-pmrem.rgbe")),
        `Expected desktop studio prefetch to fetch studio-ibl-pmrem.rgbe, got: ${requestedUrls.join(", ")}`,
      );

      const kitchenTex = await mod.prefetchPrebakedIbl("kitchen", false);
      assert.ok(
        kitchenTex instanceof THREE.DataTexture,
        "prefetchPrebakedIbl('kitchen') must resolve to a THREE.DataTexture",
      );
      assert.strictEqual(mod.getCachedPrebakedIbl("kitchen"), kitchenTex);
      assert.ok(
        requestedUrls.some((u) => u.includes("kitchen-ibl-pmrem.rgbe")),
        `Expected kitchen prefetch to fetch kitchen-ibl-pmrem.rgbe, got: ${requestedUrls.join(", ")}`,
      );

      mod.disposePrebakedIblCache();
      assert.equal(mod.getCachedPrebakedIbl("studio"), null);
      assert.equal(mod.getCachedPrebakedIbl("kitchen"), null);

      // Verify mobile studio prefetch requests the compact mobile variant.
      requestedUrls.length = 0;
      const mobileStudioTex = await mod.prefetchPrebakedIbl("studio", true);
      assert.ok(
        mobileStudioTex instanceof THREE.DataTexture,
        "prefetchPrebakedIbl('studio', true) must resolve to a THREE.DataTexture",
      );
      assert.ok(
        requestedUrls.some((u) => u.includes("studio-ibl-mobile-pmrem.rgbe")),
        `Expected mobile studio prefetch to fetch studio-ibl-mobile-pmrem.rgbe, got: ${requestedUrls.join(", ")}`,
      );

      mod.disposePrebakedIblCache();

      // Verify graceful null fallback when network/HTTP fails (never throws unhandled rejection).
      globalThis.fetch = (async () =>
        new Response(null, { status: 404, statusText: "Not Found" })) as typeof globalThis.fetch;

      const failedResult = await mod.prefetchPrebakedIbl("studio", false);
      assert.equal(
        failedResult,
        null,
        "prefetchPrebakedIbl must resolve to null on HTTP 404 without throwing",
      );
    } finally {
      mod.disposePrebakedIblCache();
      globalThis.fetch = originalFetch;
    }
  });
});

describe("src/scene/environment.ts pre-baked Studio & Kitchen IBL integration invariants", () => {
  it("4a. Imports prebakedIbl helpers and wires prebakedStudioTex option into createStudioEnvironment", () => {
    const envSource = readUtf8(ENVIRONMENT_TS_PATH);
    const code = stripJsComments(envSource);

    assert.match(
      code,
      /from\s+["']\.\/prebakedIbl(?:\.ts)?["']/,
      "src/scene/environment.ts must import pre-baked IBL utilities from ./prebakedIbl",
    );
    assert.match(
      code,
      /\bcreateInstantPlaceholderCubeUvTexture\b/,
      "src/scene/environment.ts must use createInstantPlaceholderCubeUvTexture so scene.environment is never null on Frame 0",
    );
    assert.match(
      code,
      /\bgetCachedPrebakedIbl\b/,
      "src/scene/environment.ts must check getCachedPrebakedIbl('studio') on startup",
    );
    assert.match(
      code,
      /\bprefetchPrebakedIbl\b/,
      "src/scene/environment.ts must reference prefetchPrebakedIbl for async studio/kitchen swap",
    );
    assert.match(
      code,
      /\bprebakedStudioTex\s*\?:/,
      "src/scene/environment.ts must declare optional prebakedStudioTex option for createStudioEnvironment",
    );
    const createEnvBody = extractFunctionBody(
      code,
      /export\s+function\s+createStudioEnvironment\s*\(/,
    );
    assert.match(
      createEnvBody,
      /\bprebakedStudioTex\b/,
      "createStudioEnvironment must read prebakedStudioTex from its options parameter",
    );
  });

  it("4b. Does NOT unconditionally invoke buildStudioPMREM() synchronously in createStudioEnvironment while retaining buildStudioPMREM() as fallback", () => {
    const envSource = readUtf8(ENVIRONMENT_TS_PATH);
    const code = stripJsComments(envSource);

    // buildStudioPMREM must remain defined as the automatic fallback path.
    assert.match(
      code,
      /\bfunction\s+buildStudioPMREM\s*\(/,
      "src/scene/environment.ts must retain buildStudioPMREM(renderer) definition as graceful fallback",
    );

    const createEnvBody = extractFunctionBody(
      code,
      /export\s+function\s+createStudioEnvironment\s*\(/,
    );

    // Must still reference buildStudioPMREM inside createStudioEnvironment (fallback when fetch/decode/GPU half-float fails).
    assert.match(
      createEnvBody,
      /\bbuildStudioPMREM\s*\(/,
      "createStudioEnvironment must retain buildStudioPMREM(...) inside a guarded fallback path",
    );

    // Must NEVER call buildStudioPMREM(...) unconditionally at top level of createStudioEnvironment.
    const unconditionalCalls = findUnconditionalTopLevelCalls(createEnvBody, "buildStudioPMREM");
    assert.deepEqual(
      unconditionalCalls,
      [],
      `createStudioEnvironment must NOT unconditionally call buildStudioPMREM() synchronously on happy path; found:\n${unconditionalCalls.join("\n")}`,
    );
  });

  it("4c. ensureKitchenEnvReadyAsync checks prefetchPrebakedIbl('kitchen') first while retaining runtime Kitchen PMREM fallback", () => {
    const envSource = readUtf8(ENVIRONMENT_TS_PATH);
    const code = stripJsComments(envSource);

    assert.match(
      code,
      /\bfunction\s+buildKitchenPMREM\s*\(/,
      "src/scene/environment.ts must retain buildKitchenPMREM(renderer) as graceful fallback",
    );

    const kitchenAsyncBody = extractFunctionBody(
      code,
      /(?:\bconst\s+ensureKitchenEnvReadyAsync\s*=\s*async\s*\(|\basync\s+function\s+ensureKitchenEnvReadyAsync\s*\()/,
    );

    assert.match(
      kitchenAsyncBody,
      /\b(?:getCachedPrebakedIbl|prefetchPrebakedIbl)\s*\(\s*["']kitchen["']/,
      "ensureKitchenEnvReadyAsync must check pre-baked kitchen IBL via getCachedPrebakedIbl/prefetchPrebakedIbl('kitchen') before runtime PMREM baking",
    );
    assert.match(
      kitchenAsyncBody,
      /\b(?:fromScene|buildKitchenPMREM)\s*\(/,
      "ensureKitchenEnvReadyAsync must retain slice-baked/runtime Kitchen PMREM fallback when pre-baked kitchen asset is unavailable",
    );
  });
});
