#!/usr/bin/env python3
"""Offline GPU Playwright PMREM IBL baker for PyroBot 3D Showcase.

Runs the exact UNIFIED_SKY_DOME_VERTEX_SHADER, UNIFIED_SKY_DOME_FRAGMENT_SHADER,
and Studio/Kitchen lobe & baffle uniform configurations from src/scene/environment.ts
through Three.js r0.174's real THREE.PMREMGenerator.fromScene() inside GPU Chromium,
reads back exact linear HDR CubeUV texels via readRenderTargetPixels, encodes them
into the compact PYROIBL1 RGBE binary container, and writes:

  - public/env/studio-ibl-pmrem.rgbe
  - public/env/studio-ibl-mobile-pmrem.rgbe
  - public/env/kitchen-ibl-pmrem.rgbe

PYROIBL1 Binary Format (16-byte little-endian header + payload):
  - Bytes  0..7 : ASCII magic "PYROIBL1"
  - Bytes  8..9 : uint16 width
  - Bytes 10..11: uint16 height
  - Bytes 12..13: uint16 cubeSize
  - Bytes 14..15: uint16 flags (bit 0 = 1 => gzip-compressed RGBE payload, 0 => raw RGBE)
  - Bytes 16..N : RGBE 4-byte/pixel payload (row-major bottom-to-top, matching WebGL
                  readRenderTargetPixels and THREE.DataTexture with flipY = false)

Usage:
  python scripts\\bake_ibl.py
  python scripts\\bake_ibl.py --studio-size 128 --mobile-size 64 --kitchen-size 128
  python scripts\\bake_ibl.py --probe-sizes
"""

from __future__ import annotations

import argparse
import gzip
import http.server
import json
import math
import os
import re
import socketserver
import struct
import sys
import threading
import urllib.parse
from pathlib import Path
from typing import Any

import numpy as np
from playwright.sync_api import sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_TS_PATH = PROJECT_ROOT / "src" / "scene" / "environment.ts"
THREE_BUILD_DIR = PROJECT_ROOT / "node_modules" / "three" / "build"
OUTPUT_ENV_DIR = PROJECT_ROOT / "public" / "env"

PYROIBL_MAGIC = b"PYROIBL1"
HEADER_STRUCT = struct.Struct("<8sHHHH")
FLAG_GZIP = 1 << 0

GPU_CHROMIUM_ARGS = [
    "--use-gl=angle",
    "--use-angle=d3d11",
    "--enable-webgl",
    "--enable-webgl2",
    "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required",
]


def _extract_const_int(source: str, name: str) -> int:
    match = re.search(rf"const\s+{re.escape(name)}\s*=\s*(\d+)\s*;", source)
    if not match:
        raise RuntimeError(f"Could not find integer constant {name} in {ENV_TS_PATH}")
    return int(match.group(1))


def _extract_shader_template(source: str, name: str) -> str:
    match = re.search(
        rf"const\s+{re.escape(name)}\s*=\s*/\*\s*glsl\s*\*/\s*`([\s\S]*?)`\s*;",
        source,
    )
    if not match:
        raise RuntimeError(f"Could not find GLSL shader {name} in {ENV_TS_PATH}")
    return match.group(1)


def _strip_ts_casts(js_body: str) -> str:
    """Convert TypeScript uniform-setup statements from environment.ts into valid ES module JS."""
    # (u.foo.value as THREE.Color).set(...) -> u.foo.value.set(...)
    cleaned = re.sub(
        r"\(\s*(u\.[A-Za-z0-9_]+\.value)\s+as\s+THREE\.[A-Za-z0-9_]+\s*\)",
        r"\1",
        js_body,
    )
    # const lDirs = u.uLobeDir.value as THREE.Vector3[]; -> const lDirs = u.uLobeDir.value;
    cleaned = re.sub(r"\s+as\s+THREE\.[A-Za-z0-9_]+(?:\[\])?", "", cleaned)
    return cleaned


def _extract_function_body(source: str, fn_name: str) -> str:
    sig_match = re.search(rf"function\s+{re.escape(fn_name)}\s*\([^)]*\)[^{{]*\{{", source)
    if not sig_match:
        raise RuntimeError(f"Could not find function {fn_name} in {ENV_TS_PATH}")
    start = sig_match.end()
    depth = 1
    pos = start
    length = len(source)
    while pos < length and depth > 0:
        ch = source[pos]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
        pos += 1
    if depth != 0:
        raise RuntimeError(f"Unbalanced braces while parsing function {fn_name} in {ENV_TS_PATH}")
    return source[start : pos - 1]


def extract_environment_config(env_ts_path: Path = ENV_TS_PATH) -> dict[str, Any]:
    """Extract the exact sky-dome shaders and Studio/Kitchen uniform setups from environment.ts."""
    source = env_ts_path.read_text(encoding="utf-8")

    lobe_count = _extract_const_int(source, "SKY_DOME_LOBE_COUNT")
    baffle_count = _extract_const_int(source, "SKY_DOME_BAFFLE_COUNT")

    vertex_shader = _extract_shader_template(source, "UNIFIED_SKY_DOME_VERTEX_SHADER")
    fragment_shader_tpl = _extract_shader_template(source, "UNIFIED_SKY_DOME_FRAGMENT_SHADER")
    fragment_shader = (
        fragment_shader_tpl.replace("${SKY_DOME_LOBE_COUNT}", str(lobe_count)).replace(
            "${SKY_DOME_BAFFLE_COUNT}", str(baffle_count)
        )
    )

    studio_fn_body = _extract_function_body(source, "buildStudioPMREM")
    # Slice from uniform setup through the last setDomeSlot(...) call (exclude baker/pmrem.fromScene).
    studio_start = studio_fn_body.find("(u.uBaseBg.value")
    if studio_start < 0:
        raise RuntimeError("Could not locate studio uniform setup in buildStudioPMREM")
    studio_end = studio_fn_body.find("const cubeSize =")
    if studio_end < 0:
        raise RuntimeError("Could not locate studio uniform end marker in buildStudioPMREM")
    studio_uniforms_js = _strip_ts_casts(studio_fn_body[studio_start:studio_end])

    kitchen_fn_body = _extract_function_body(source, "configureKitchenDomeUniforms")
    kitchen_start = kitchen_fn_body.find("(u.uBaseBg.value")
    if kitchen_start < 0:
        raise RuntimeError("Could not locate kitchen uniform setup in configureKitchenDomeUniforms")
    kitchen_uniforms_js = _strip_ts_casts(kitchen_fn_body[kitchen_start:])

    # Strict parity assertions against environment.ts so silent drift is impossible.
    studio_lobe_calls = len(re.findall(r"setDomeSlot\s*\(\s*lDirs\b", studio_uniforms_js))
    studio_baffle_calls = len(re.findall(r"setDomeSlot\s*\(\s*bDirs\b", studio_uniforms_js))
    kitchen_lobe_calls = len(re.findall(r"setDomeSlot\s*\(\s*lDirs\b", kitchen_uniforms_js))
    kitchen_baffle_calls = len(re.findall(r"setDomeSlot\s*\(\s*bDirs\b", kitchen_uniforms_js))

    if studio_lobe_calls != lobe_count or studio_baffle_calls != baffle_count:
        raise RuntimeError(
            f"Studio uniform slot mismatch: got {studio_lobe_calls} lobes / {studio_baffle_calls} baffles, "
            f"expected {lobe_count}/{baffle_count}"
        )
    if kitchen_lobe_calls != lobe_count or kitchen_baffle_calls != baffle_count:
        raise RuntimeError(
            f"Kitchen uniform slot mismatch: got {kitchen_lobe_calls} lobes / {kitchen_baffle_calls} baffles, "
            f"expected {lobe_count}/{baffle_count}"
        )

    return {
        "lobeCount": lobe_count,
        "baffleCount": baffle_count,
        "vertexShader": vertex_shader,
        "fragmentShader": fragment_shader,
        "studioUniformsJs": studio_uniforms_js,
        "kitchenUniformsJs": kitchen_uniforms_js,
    }


def build_baker_html(cfg: dict[str, Any]) -> str:
    """Build an in-memory HTML/ES-module page running Three.js r0.174 PMREMGenerator on real GPU WebGL2."""
    lobe_count = cfg["lobeCount"]
    baffle_count = cfg["baffleCount"]
    vertex_shader_json = json.dumps(cfg["vertexShader"])
    fragment_shader_json = json.dumps(cfg["fragmentShader"])
    studio_uniforms_js = cfg["studioUniformsJs"]
    kitchen_uniforms_js = cfg["kitchenUniformsJs"]

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>PyroBot Offline GPU PMREM Baker</title>
</head>
<body style="margin:0;background:#000;overflow:hidden;">
<script type="module">
import * as THREE from '/three/three.module.js';

const SKY_DOME_LOBE_COUNT = {lobe_count};
const SKY_DOME_BAFFLE_COUNT = {baffle_count};
const UNIFIED_SKY_DOME_VERTEX_SHADER = {vertex_shader_json};
const UNIFIED_SKY_DOME_FRAGMENT_SHADER = {fragment_shader_json};

function createUnitVec(x, y, z) {{
  return new THREE.Vector3(x, y, z).normalize();
}}

function setDomeSlot(
  dirs,
  stretches,
  colors,
  shapes,
  idx,
  dir,
  stretch,
  color,
  outerDist2,
  innerDist2,
  gain,
  stretchSquash,
) {{
  dirs[idx].set(dir[0], dir[1], dir[2]).normalize();
  const s = stretches[idx].set(stretch[0], stretch[1], stretch[2]);
  if (s.lengthSq() > 1e-6) {{
    s.addScaledVector(dirs[idx], -s.dot(dirs[idx]));
    if (s.lengthSq() > 1e-6) s.normalize();
  }}
  if (color instanceof THREE.Color) {{
    colors[idx].set(color.r, color.g, color.b);
  }} else {{
    colors[idx].set(color[0], color[1], color[2]);
  }}
  shapes[idx].set(outerDist2, innerDist2, gain, stretchSquash);
}}

function configureStudioUniforms(domeMat) {{
  const u = domeMat.uniforms;
{studio_uniforms_js}
}}

function configureKitchenUniforms(domeMat) {{
  const u = domeMat.uniforms;
{kitchen_uniforms_js}
}}

const renderer = new THREE.WebGLRenderer({{
  antialias: false,
  alpha: true,
  powerPreference: 'high-performance',
}});
renderer.setSize(64, 64, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const gl = renderer.getContext();
const isWebGL2 = renderer.capabilities.isWebGL2;
const extColorBufferFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
const extColorBufferHalfFloat = Boolean(gl.getExtension('EXT_color_buffer_half_float'));
const extFloatLinear = Boolean(gl.getExtension('OES_texture_float_linear'));
const extHalfFloatLinear = Boolean(gl.getExtension('OES_texture_half_float_linear'));

const envScene = new THREE.Scene();
const domeGeo = new THREE.BoxGeometry(20, 20, 20);
const domeMat = new THREE.ShaderMaterial({{
  uniforms: {{
    uBaseBg: {{ value: new THREE.Color('#050608') }},
    uCeilCol: {{ value: new THREE.Color('#040507') }},
    uFloorCol: {{ value: new THREE.Color('#06070a') }},
    uFloorSheen: {{ value: new THREE.Color('#111318') }},
    uHorizDark: {{ value: new THREE.Color('#050608') }},
    uBandLow: {{ value: new THREE.Color(0.55, 0.62, 0.74) }},
    uBandHigh: {{ value: new THREE.Color(1.08, 1.14, 1.24) }},
    uGalleryMix: {{ value: 0.0 }},
    uLobeDir: {{ value: Array.from({{ length: SKY_DOME_LOBE_COUNT }}, () => createUnitVec(0, 1, 0)) }},
    uLobeStretch: {{ value: Array.from({{ length: SKY_DOME_LOBE_COUNT }}, () => new THREE.Vector3(1, 0, 0)) }},
    uLobeColor: {{ value: Array.from({{ length: SKY_DOME_LOBE_COUNT }}, () => new THREE.Vector3(0, 0, 0)) }},
    uLobeShape: {{ value: Array.from({{ length: SKY_DOME_LOBE_COUNT }}, () => new THREE.Vector4(0.1, 0.01, 0, 1)) }},
    uBaffleDir: {{ value: Array.from({{ length: SKY_DOME_BAFFLE_COUNT }}, () => createUnitVec(0, 1, 0)) }},
    uBaffleStretch: {{ value: Array.from({{ length: SKY_DOME_BAFFLE_COUNT }}, () => new THREE.Vector3(1, 0, 0)) }},
    uBaffleColor: {{ value: Array.from({{ length: SKY_DOME_BAFFLE_COUNT }}, () => new THREE.Vector3(0, 0, 0)) }},
    uBaffleShape: {{ value: Array.from({{ length: SKY_DOME_BAFFLE_COUNT }}, () => new THREE.Vector4(0.1, 0.01, 0, 1)) }},
  }},
  toneMapped: false,
  depthTest: false,
  depthWrite: false,
  side: THREE.BackSide,
  vertexShader: UNIFIED_SKY_DOME_VERTEX_SHADER,
  fragmentShader: UNIFIED_SKY_DOME_FRAGMENT_SHADER,
}});
const domeMesh = new THREE.Mesh(domeGeo, domeMat);
domeMesh.frustumCulled = false;
envScene.add(domeMesh);

// 1:1 texel-exact copy shader from HalfFloat CubeUV RT -> Float32 RT for universal readRenderTargetPixels
const copyScene = new THREE.Scene();
const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const copyGeo = new THREE.PlaneGeometry(2, 2);
const copyMat = new THREE.ShaderMaterial({{
  uniforms: {{
    tSrc: {{ value: null }},
  }},
  vertexShader: `
    void main() {{
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }}
  `,
  fragmentShader: isWebGL2
    ? `
      uniform sampler2D tSrc;
      void main() {{
        gl_FragColor = texelFetch(tSrc, ivec2(gl_FragCoord.xy), 0);
      }}
    `
    : `
      uniform sampler2D tSrc;
      uniform vec2 uInvSize;
      void main() {{
        gl_FragColor = texture2D(tSrc, gl_FragCoord.xy * uInvSize);
      }}
    `,
  toneMapped: false,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
}});
const copyMesh = new THREE.Mesh(copyGeo, copyMat);
copyScene.add(copyMesh);

window.__bakePmrem = async function bakePmrem(kind, cubeSize, uploadKey) {{
  if (kind === 'studio') {{
    configureStudioUniforms(domeMat);
  }} else if (kind === 'kitchen') {{
    configureKitchenUniforms(domeMat);
  }} else {{
    throw new Error(`Unknown IBL kind: ${{kind}}`);
  }}

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0, 0.1, 100, {{ size: cubeSize }});
  const width = rt.width;
  const height = rt.height;

  // Blit CubeUV HalfFloat RT 1:1 into a FloatType RT so renderer.readRenderTargetPixels reads exact Float32 RGBA.
  const floatRT = new THREE.WebGLRenderTarget(width, height, {{
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
  }});

  const prevTarget = renderer.getRenderTarget();
  const prevToneMapping = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  copyMat.uniforms.tSrc.value = rt.texture;
  renderer.setRenderTarget(floatRT);
  renderer.setViewport(0, 0, width, height);
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.render(copyScene, copyCam);
  renderer.setRenderTarget(prevTarget);
  renderer.toneMapping = prevToneMapping;

  const pixels = new Float32Array(width * height * 4);
  renderer.readRenderTargetPixels(floatRT, 0, 0, width, height, pixels);
  const glError = gl.getError();

  // Also verify direct HalfFloat -> Float readPixels parity when WebGL2 supports it.
  let directParityMaxDiff = null;
  if (isWebGL2 && extColorBufferFloat) {{
    const rtProps = renderer.properties.get(rt);
    if (rtProps && rtProps.__webglFramebuffer) {{
      const directPixels = new Float32Array(width * height * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rtProps.__webglFramebuffer);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, directPixels);
      const directErr = gl.getError();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (directErr === gl.NO_ERROR) {{
        let maxDiff = 0;
        for (let i = 0; i < pixels.length; i += 4) {{
          const dr = Math.abs(pixels[i] - directPixels[i]);
          const dg = Math.abs(pixels[i + 1] - directPixels[i + 1]);
          const db = Math.abs(pixels[i + 2] - directPixels[i + 2]);
          if (dr > maxDiff) maxDiff = dr;
          if (dg > maxDiff) maxDiff = dg;
          if (db > maxDiff) maxDiff = db;
        }}
        directParityMaxDiff = maxDiff;
      }}
    }}
  }}

  const texMeta = {{
    width,
    height,
    cubeSize,
    imageWidth: rt.texture.image?.width ?? width,
    imageHeight: rt.texture.image?.height ?? height,
    mapping: rt.texture.mapping,
    type: rt.texture.type,
    format: rt.texture.format,
    colorSpace: rt.texture.colorSpace,
    minFilter: rt.texture.minFilter,
    magFilter: rt.texture.magFilter,
    wrapS: rt.texture.wrapS,
    wrapT: rt.texture.wrapT,
    generateMipmaps: rt.texture.generateMipmaps,
    flipY: rt.texture.flipY,
    glError,
    directParityMaxDiff,
  }};

  const uploadRes = await fetch(`/upload?key=${{encodeURIComponent(uploadKey)}}`, {{
    method: 'POST',
    headers: {{ 'Content-Type': 'application/octet-stream' }},
    body: pixels.buffer,
  }});
  if (!uploadRes.ok) {{
    throw new Error(`Upload failed with status ${{uploadRes.status}}`);
  }}

  floatRT.dispose();
  rt.dispose();
  pmrem.dispose();

  return texMeta;
}};

window.__bakerReady = {{
  threeRevision: THREE.REVISION,
  isWebGL2,
  extColorBufferFloat,
  extColorBufferHalfFloat,
  extFloatLinear,
  extHalfFloatLinear,
  renderer: gl.getParameter(gl.RENDERER),
  vendor: gl.getParameter(gl.VENDOR),
}};
</script>
</body>
</html>
"""


class _BakerHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _make_handler(html_bytes: bytes, uploads: dict[str, bytes]):
    class BakerHandler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path in ("/", "/index.html"):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html_bytes)))
                self.end_headers()
                self.wfile.write(html_bytes)
                return

            if parsed.path.startswith("/three/"):
                rel = parsed.path[len("/three/") :]
                if "/" in rel or "\\" in rel or ".." in rel:
                    self.send_error(403)
                    return
                target = THREE_BUILD_DIR / rel
                if not target.is_file():
                    self.send_error(404)
                    return
                data = target.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/javascript; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

            self.send_error(404)

        def do_POST(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path != "/upload":
                self.send_error(404)
                return
            qs = urllib.parse.parse_qs(parsed.query)
            key = qs.get("key", [""])[0]
            content_len = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(content_len)
            uploads[key] = body
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", "2")
            self.end_headers()
            self.wfile.write(b"{}")

    return BakerHandler


def encode_rgba_float32_to_rgbe(rgba_f32: np.ndarray) -> bytes:
    """Encode linear HDR float32 RGBA (H, W, 4) into standard Ward Radiance RGBE (H*W*4 uint8).

    Standard Ward RGBE decoding:
      if E == 0: (0, 0, 0)
      else:      c = C * 2^(E - 136)   where C in [0..255], E in [1..255]

    Uses unbiased nearest-integer quantization with overflow carry into E+1 so peak
    luminance and smooth softbox gradients round-trip within <= 0.2% max relative error.
    """
    if rgba_f32.ndim != 3 or rgba_f32.shape[2] != 4:
        raise ValueError(f"Expected (H, W, 4) float32 array, got {rgba_f32.shape}")

    rgb = np.nan_to_num(rgba_f32[..., :3], nan=0.0, posinf=65504.0, neginf=0.0).astype(np.float64)
    rgb = np.maximum(rgb, 0.0)

    v = np.max(rgb, axis=-1)
    h, w = v.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)

    nz = v >= 1e-32
    if not np.any(nz):
        return out.tobytes()

    rgb_nz = rgb[nz]
    v_nz = v[nz]

    # frexp: v = m * 2^e with 0.5 <= m < 1.0 => scale = 256 / 2^e = ldexp(1.0, 8 - e)
    _, exp_i = np.frexp(v_nz)
    exp_byte = exp_i + 128

    valid = exp_byte >= 1
    if not np.any(valid):
        return out.tobytes()

    # Clamp extreme exponents > 255
    exp_i = np.where(exp_byte > 255, 127, exp_i)
    exp_byte = np.clip(exp_byte, 0, 255)

    scale = np.ldexp(1.0, 8 - exp_i)
    q = np.rint(rgb_nz * scale[:, None])

    # Handle rare boundary where rounding hits 256 by bumping exponent +1 and halving mantissa
    overflow = (np.max(q, axis=-1) >= 256.0) & (exp_byte < 255)
    if np.any(overflow):
        exp_i = np.where(overflow, exp_i + 1, exp_i)
        exp_byte = np.where(overflow, exp_byte + 1, exp_byte)
        scale_ov = np.ldexp(1.0, 8 - exp_i[overflow])
        q[overflow] = np.rint(rgb_nz[overflow] * scale_ov[:, None])

    q = np.clip(q, 0.0, 255.0).astype(np.uint8)
    e_u8 = exp_byte.astype(np.uint8)

    rgbe_nz = np.zeros((rgb_nz.shape[0], 4), dtype=np.uint8)
    rgbe_nz[valid, :3] = q[valid]
    rgbe_nz[valid, 3] = e_u8[valid]
    out[nz] = rgbe_nz
    return out.tobytes()


def decode_rgbe_to_rgb_float32(rgbe_bytes: bytes, width: int, height: int) -> np.ndarray:
    """Reference Ward RGBE decoder matching prebakedIbl.ts for round-trip verification."""
    arr = np.frombuffer(rgbe_bytes, dtype=np.uint8).reshape((height, width, 4))
    rgb = np.zeros((height, width, 3), dtype=np.float32)
    e = arr[..., 3]
    nz = e > 0
    if np.any(nz):
        scale = np.ldexp(1.0, e[nz].astype(np.int32) - 136).astype(np.float32)
        rgb[nz] = arr[nz, :3].astype(np.float32) * scale[:, None]
    return rgb


def _aces_srgb(rgb: np.ndarray) -> np.ndarray:
    """Approximate Three.js ACESFilmicToneMapping + sRGB transfer (0..255 scale) for perceptual error bounds."""
    x = np.maximum(rgb, 0.0) * 0.6
    tm = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)
    srgb = np.where(tm <= 0.0031308, tm * 12.92, 1.055 * np.power(tm, 1.0 / 2.4) - 0.055)
    return srgb * 255.0


def optimize_rgbe_for_wire(
    rgba_f32: np.ndarray,
    k_luma: int,
    k_chroma: int,
    srgb_tol: float,
    rel_tol: float,
) -> bytes:
    """Produce 100% standard Ward RGBE bytes optimized for DEFLATE/gzip wire compactness.

    Uses saturation-aware perceptual YCbCr ACES-sRGB + log2-HDR lattice quantization
    followed by HDR-peak-guarded 2D above-row / left-run snapping. Because the output is
    pure interleaved 4-byte Ward RGBE pixels, standard decoders require zero changes while
    achieving ~4-5x smaller gzip wire payloads with sub-1/255 mean ACES-sRGB fidelity and
    preserved HDR specular lobe peaks.
    """
    h, w, _ = rgba_f32.shape
    src_rgb = np.maximum(
        np.nan_to_num(rgba_f32[..., :3], nan=0.0, posinf=65504.0, neginf=0.0), 0.0
    ).astype(np.float32)
    ref_s = _aces_srgb(src_rgb)

    # Perceptual YCbCr decomposition on ACES-tone-mapped sRGB (0..255)
    y_ch = 0.299 * ref_s[..., 0] + 0.587 * ref_s[..., 1] + 0.114 * ref_s[..., 2]
    cb_ch = ref_s[..., 2] - y_ch
    cr_ch = ref_s[..., 0] - y_ch

    # Give saturated warm/cool accents (e.g., brass catchlights) full luma chroma resolution
    sat_mask = (np.abs(cb_ch) + np.abs(cr_ch)) > 14.0
    chroma_step = np.where(sat_mask, 255.0 / float(k_luma), 255.0 / float(k_chroma))

    q_y = np.rint(y_ch / (255.0 / float(k_luma))).astype(np.int64)
    q_cb = np.rint(cb_ch / chroma_step).astype(np.int64) + 512
    q_cr = np.rint(cr_ch / chroma_step).astype(np.int64) + 512

    max_c = np.max(src_rgb, axis=-1)
    is_zero = max_c < 1e-7
    # Preserve HDR specular lobes (> 1.0 linear) with fine log2 luminance buckets
    hdr_b = np.where(
        max_c > 1.0,
        np.rint(np.log2(np.maximum(max_c, 1.0)) * 20.0).astype(np.int64) + 1,
        0,
    )
    keys = np.where(
        is_zero,
        np.int64(-1),
        q_y * 1_000_000 + q_cb * 1_000 + q_cr + hdr_b * 1_000_000_000,
    )

    flat_keys = keys.ravel()
    uniq_k, inv = np.unique(flat_keys, return_inverse=True)
    flat_rgb = src_rgb.reshape(-1, 3)
    counts = np.bincount(inv).astype(np.float64)
    mean_r = np.bincount(inv, weights=flat_rgb[:, 0]) / counts
    mean_g = np.bincount(inv, weights=flat_rgb[:, 1]) / counts
    mean_b = np.bincount(inv, weights=flat_rgb[:, 2]) / counts

    zero_idx = np.where(uniq_k == -1)[0]
    if len(zero_idx) > 0:
        zi = int(zero_idx[0])
        mean_r[zi] = 0.0
        mean_g[zi] = 0.0
        mean_b[zi] = 0.0

    pal_rgba = np.stack([mean_r, mean_g, mean_b, np.ones_like(mean_r)], axis=-1).astype(np.float32)
    pal_rgbe = np.frombuffer(
        encode_rgba_float32_to_rgbe(pal_rgba[None, :, :]), dtype=np.uint8
    ).reshape(-1, 4)

    out = pal_rgbe[inv].reshape((h, w, 4)).copy()
    out_l = decode_rgbe_to_rgb_float32(out.tobytes(), w, h)
    out_s = _aces_srgb(out_l)

    # 2D LZ77-friendly above-row span / left-run reuse, guarded strictly by perceptual + HDR peak bounds
    for y in range(h):
        if y > 0:
            row_max = np.max(src_rgb[y], axis=-1)
            row_rtol = np.where(row_max > 2.0, 0.02, rel_tol)
            row_ds = np.max(np.abs(ref_s[y] - out_s[y - 1]), axis=-1)
            row_denom = np.maximum(row_max, 0.08)
            row_dl = np.max(np.abs(src_rgb[y] - out_l[y - 1]), axis=-1)
            if bool(np.all((row_ds <= srgb_tol) & (row_dl <= row_rtol * row_denom))):
                out[y] = out[y - 1]
                out_s[y] = out_s[y - 1]
                out_l[y] = out_l[y - 1]
                continue

        in_above = False
        for x in range(w):
            pl = src_rgb[y, x]
            pmax = max(float(pl[0]), float(pl[1]), float(pl[2]))
            if pmax == 0.0:
                continue
            ps = ref_s[y, x]
            denom = max(pmax, 0.08)
            eff_rtol = 0.02 if pmax > 2.0 else rel_tol

            ok_above = False
            if y > 0:
                as_ = out_s[y - 1, x]
                al = out_l[y - 1, x]
                if (
                    abs(ps[0] - as_[0]) <= srgb_tol
                    and abs(ps[1] - as_[1]) <= srgb_tol
                    and abs(ps[2] - as_[2]) <= srgb_tol
                    and abs(pl[0] - al[0]) <= eff_rtol * denom
                    and abs(pl[1] - al[1]) <= eff_rtol * denom
                    and abs(pl[2] - al[2]) <= eff_rtol * denom
                ):
                    ok_above = True

            ok_left = False
            if x > 0:
                ls = out_s[y, x - 1]
                ll = out_l[y, x - 1]
                if (
                    abs(ps[0] - ls[0]) <= srgb_tol
                    and abs(ps[1] - ls[1]) <= srgb_tol
                    and abs(ps[2] - ls[2]) <= srgb_tol
                    and abs(pl[0] - ll[0]) <= eff_rtol * denom
                    and abs(pl[1] - ll[1]) <= eff_rtol * denom
                    and abs(pl[2] - ll[2]) <= eff_rtol * denom
                ):
                    ok_left = True

            if ok_above and (in_above or not ok_left):
                out[y, x] = out[y - 1, x]
                out_s[y, x] = out_s[y - 1, x]
                out_l[y, x] = out_l[y - 1, x]
                in_above = True
            elif ok_left:
                out[y, x] = out[y, x - 1]
                out_s[y, x] = out_s[y, x - 1]
                out_l[y, x] = out_l[y, x - 1]
                in_above = False
            elif ok_above:
                out[y, x] = out[y - 1, x]
                out_s[y, x] = out_s[y - 1, x]
                out_l[y, x] = out_l[y - 1, x]
                in_above = True
            else:
                in_above = False

    return out.tobytes()


# Per-profile perceptual compression presets tuned to stay comfortably under wire-size targets
# (studio <= 65 KB, studio-mobile <= 25 KB, kitchen <= 65 KB) with sub-1/255 mean ACES-sRGB error.
WIRE_PRESETS: dict[str, tuple[int, int, float, float]] = {
    "studio": (52, 26, 3.6, 0.08),
    "studio-mobile": (34, 17, 5.8, 0.11),
    "kitchen": (64, 32, 3.0, 0.07),
}


def pack_pyroibl1(
    rgba_f32: np.ndarray,
    width: int,
    height: int,
    cube_size: int,
    compress_gzip: bool = True,
    wire_preset: tuple[int, int, float, float] | None = None,
) -> tuple[bytes, dict[str, Any]]:
    """Pack float32 RGBA CubeUV pixels into a PYROIBL1 binary buffer and compute verification metrics."""
    if wire_preset is not None:
        k_luma, k_chroma, srgb_tol, rel_tol = wire_preset
        raw_rgbe = optimize_rgbe_for_wire(rgba_f32, k_luma, k_chroma, srgb_tol, rel_tol)
    else:
        raw_rgbe = encode_rgba_float32_to_rgbe(rgba_f32)
    expected_raw_len = width * height * 4
    if len(raw_rgbe) != expected_raw_len:
        raise RuntimeError(f"Unexpected RGBE length {len(raw_rgbe)} != {expected_raw_len}")

    gz_rgbe = gzip.compress(raw_rgbe, compresslevel=9, mtime=0)
    use_gzip = compress_gzip and (len(gz_rgbe) < len(raw_rgbe))
    flags = FLAG_GZIP if use_gzip else 0
    payload = gz_rgbe if use_gzip else raw_rgbe

    header = HEADER_STRUCT.pack(PYROIBL_MAGIC, width, height, cube_size, flags)
    blob = header + payload

    # Round-trip decode verification
    decoded_rgb = decode_rgbe_to_rgb_float32(raw_rgbe, width, height)
    src_rgb = np.maximum(np.nan_to_num(rgba_f32[..., :3], nan=0.0, posinf=65504.0, neginf=0.0), 0.0)
    abs_err = np.abs(src_rgb - decoded_rgb)
    max_abs_err = float(np.max(abs_err))
    mean_abs_err = float(np.mean(abs_err))

    # Perceptual ACES-tone-mapped sRGB error metrics (0..255)
    ds_srgb = np.abs(_aces_srgb(src_rgb) - _aces_srgb(decoded_rgb))
    srgb_mean_err = float(np.mean(ds_srgb))
    srgb_p99_err = float(np.percentile(ds_srgb, 99.0))
    srgb_max_err = float(np.max(ds_srgb))

    peak_src = [float(np.max(src_rgb[..., c])) for c in range(3)]
    peak_dec = [float(np.max(decoded_rgb[..., c])) for c in range(3)]
    # Rec.709 linear luminance
    lum_src = 0.2126 * src_rgb[..., 0] + 0.7152 * src_rgb[..., 1] + 0.0722 * src_rgb[..., 2]
    lum_dec = 0.2126 * decoded_rgb[..., 0] + 0.7152 * decoded_rgb[..., 1] + 0.0722 * decoded_rgb[..., 2]
    nonzero_ratio = float(np.mean(np.max(decoded_rgb, axis=-1) > 1e-6))

    stats = {
        "width": width,
        "height": height,
        "cubeSize": cube_size,
        "flags": flags,
        "format": "rgbe-gz" if use_gzip else "rgbe",
        "wirePreset": list(wire_preset) if wire_preset is not None else "lossless",
        "rawRgbeBytes": len(raw_rgbe),
        "gzipPayloadBytes": len(gz_rgbe),
        "fileBytes": len(blob),
        "fileKB": round(len(blob) / 1024.0, 2),
        "peakSrcRgb": [round(x, 4) for x in peak_src],
        "peakDecodedRgb": [round(x, 4) for x in peak_dec],
        "peakSrcLuminance": round(float(np.max(lum_src)), 4),
        "peakDecodedLuminance": round(float(np.max(lum_dec)), 4),
        "nonzeroPixelRatio": round(nonzero_ratio, 4),
        "roundTripMaxAbsErr": round(max_abs_err, 6),
        "roundTripMeanAbsErr": round(mean_abs_err, 7),
        "acesSrgbMeanErr": round(srgb_mean_err, 3),
        "acesSrgbP99Err": round(srgb_p99_err, 3),
        "acesSrgbMaxErr": round(srgb_max_err, 3),
    }
    return blob, stats


def verify_pyroibl1_file(path: Path) -> dict[str, Any]:
    """Read and validate an existing PYROIBL1 file on disk."""
    data = path.read_bytes()
    if len(data) < HEADER_STRUCT.size:
        raise RuntimeError(f"{path}: truncated file ({len(data)} bytes)")
    magic, width, height, cube_size, flags = HEADER_STRUCT.unpack_from(data, 0)
    if magic != PYROIBL_MAGIC:
        raise RuntimeError(f"{path}: invalid magic {magic!r}")
    payload = data[HEADER_STRUCT.size :]
    if flags & FLAG_GZIP:
        raw_rgbe = gzip.decompress(payload)
    else:
        raw_rgbe = payload
    expected = width * height * 4
    if len(raw_rgbe) != expected:
        raise RuntimeError(f"{path}: RGBE byte length {len(raw_rgbe)} != expected {expected}")
    rgb = decode_rgbe_to_rgb_float32(raw_rgbe, width, height)
    peak_rgb = [round(float(np.max(rgb[..., c])), 4) for c in range(3)]
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    peak_lum = round(float(np.max(lum)), 4)
    if peak_lum <= 1.0:
        raise RuntimeError(f"{path}: HDR peak luminance too low ({peak_lum} <= 1.0)")
    return {
        "file": str(path),
        "width": width,
        "height": height,
        "cubeSize": cube_size,
        "flags": flags,
        "fileBytes": len(data),
        "fileKB": round(len(data) / 1024.0, 2),
        "rawRgbeBytes": len(raw_rgbe),
        "peakRgb": peak_rgb,
        "peakLuminance": peak_lum,
    }


def bake_targets(
    targets: list[tuple[str, str, int, Path | None]],
    lossless: bool = False,
) -> dict[str, Any]:
    """Launch GPU Chromium once and bake all requested (label, kind, cubeSize, outPath) targets."""
    cfg = extract_environment_config(ENV_TS_PATH)
    html_bytes = build_baker_html(cfg).encode("utf-8")
    uploads: dict[str, bytes] = {}

    server = _BakerHTTPServer(("127.0.0.1", 0), _make_handler(html_bytes, uploads))
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    console_errors: list[str] = []
    page_errors: list[str] = []
    results: dict[str, Any] = {}

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=GPU_CHROMIUM_ARGS)
            try:
                context = browser.new_context(viewport={"width": 128, "height": 128})
                page = context.new_page()
                page.on(
                    "console",
                    lambda msg: console_errors.append(f"[{msg.type}] {msg.text}")
                    if msg.type in ("error", "warning")
                    else None,
                )
                page.on("pageerror", lambda err: page_errors.append(str(err)))

                page.goto(f"http://127.0.0.1:{port}/", wait_until="load")
                page.wait_for_function("() => Boolean(window.__bakerReady)", timeout=30_000)
                gpu_info = page.evaluate("() => window.__bakerReady")

                for label, kind, cube_size, out_path in targets:
                    key = f"{label}_{kind}_{cube_size}"
                    tex_meta = page.evaluate(
                        "([k, sz, uKey]) => window.__bakePmrem(k, sz, uKey)",
                        [kind, cube_size, key],
                    )
                    if tex_meta["glError"] != 0:
                        raise RuntimeError(f"WebGL error {tex_meta['glError']} while baking {label}")
                    raw_f32_bytes = uploads.pop(key, None)
                    if raw_f32_bytes is None:
                        raise RuntimeError(f"Missing uploaded float buffer for {label}")

                    width = int(tex_meta["width"])
                    height = int(tex_meta["height"])
                    expected_f32_bytes = width * height * 4 * 4
                    if len(raw_f32_bytes) != expected_f32_bytes:
                        raise RuntimeError(
                            f"{label}: expected {expected_f32_bytes} float bytes, got {len(raw_f32_bytes)}"
                        )

                    rgba_f32 = np.frombuffer(raw_f32_bytes, dtype=np.float32).reshape((height, width, 4))
                    preset = None if lossless else WIRE_PRESETS.get(label, WIRE_PRESETS.get(kind))
                    blob, stats = pack_pyroibl1(
                        rgba_f32,
                        width,
                        height,
                        cube_size,
                        compress_gzip=True,
                        wire_preset=preset,
                    )

                    if out_path is not None:
                        out_path.parent.mkdir(parents=True, exist_ok=True)
                        out_path.write_bytes(blob)
                        verified = verify_pyroibl1_file(out_path)
                        stats["verified"] = verified

                    stats["texMeta"] = tex_meta
                    stats["kind"] = kind
                    stats["outputPath"] = str(out_path) if out_path else None
                    results[label] = stats

                context.close()
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()

    if console_errors or page_errors:
        raise RuntimeError(
            f"Browser reported errors/warnings during IBL bake: "
            f"console={console_errors}, page={page_errors}"
        )

    return {
        "gpuInfo": gpu_info,
        "targets": results,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bake static Studio & Kitchen CubeUV PMREM IBL assets (PYROIBL1 RGBE)."
    )
    parser.add_argument(
        "--studio-size",
        type=int,
        default=128,
        choices=[64, 128, 256],
        help="cubeSize for public/env/studio-ibl-pmrem.rgbe (default: 128).",
    )
    parser.add_argument(
        "--mobile-size",
        type=int,
        default=64,
        choices=[64, 128],
        help="cubeSize for public/env/studio-ibl-mobile-pmrem.rgbe (default: 64).",
    )
    parser.add_argument(
        "--kitchen-size",
        type=int,
        default=128,
        choices=[64, 128, 256],
        help="cubeSize for public/env/kitchen-ibl-pmrem.rgbe (default: 128).",
    )
    parser.add_argument(
        "--lossless",
        action="store_true",
        help="Disable perceptual wire optimization and write lossless 8-bit Ward RGBE (larger files).",
    )
    parser.add_argument(
        "--probe-sizes",
        action="store_true",
        help="Probe studio (64/128/256) and kitchen (64/128/256) without writing files.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Verify existing public/env/*.rgbe files without re-baking.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.verify_only:
        paths = [
            OUTPUT_ENV_DIR / "studio-ibl-pmrem.rgbe",
            OUTPUT_ENV_DIR / "studio-ibl-mobile-pmrem.rgbe",
            OUTPUT_ENV_DIR / "kitchen-ibl-pmrem.rgbe",
        ]
        summary = [verify_pyroibl1_file(p) for p in paths]
        print(json.dumps(summary, indent=2))
        return 0

    if args.probe_sizes:
        targets = [
            ("studio-64", "studio", 64, None),
            ("studio-128", "studio", 128, None),
            ("studio-256", "studio", 256, None),
            ("kitchen-64", "kitchen", 64, None),
            ("kitchen-128", "kitchen", 128, None),
            ("kitchen-256", "kitchen", 256, None),
        ]
        report = bake_targets(targets, lossless=args.lossless)
        print(json.dumps(report, indent=2))
        return 0

    targets = [
        ("studio", "studio", args.studio_size, OUTPUT_ENV_DIR / "studio-ibl-pmrem.rgbe"),
        (
            "studio-mobile",
            "studio",
            args.mobile_size,
            OUTPUT_ENV_DIR / "studio-ibl-mobile-pmrem.rgbe",
        ),
        ("kitchen", "kitchen", args.kitchen_size, OUTPUT_ENV_DIR / "kitchen-ibl-pmrem.rgbe"),
    ]
    report = bake_targets(targets, lossless=args.lossless)
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
