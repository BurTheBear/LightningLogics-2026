"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { cn } from "@/lib/utils";

export type TwinCameraPreset = "hero" | "chase" | "overhead";

export interface TwinObstacleDetection {
  label: string;
  confidence?: number;
  bbox_xyxy?: [number, number, number, number];
  center_xy?: [number, number];
  area_ratio?: number;
  bearing_deg?: number;
  distance_cm?: number;
  standoff_cm?: number;
}

export interface PyroBotTwinStatus {
  frame_size?: [number, number];
  safety?: {
    manual_stop?: boolean;
    stm32_bridge_connected?: boolean;
    blanket_mode?: string;
  };
  navigation?: {
    action?: string;
    motor_left_pct?: number;
    motor_right_pct?: number;
    bearing_deg?: number;
    standoff_cm?: number | null;
    person_clear?: boolean;
    ready_to_deploy?: boolean;
    is_dangerous_fire?: boolean;
  };
  obstacle_detections?: TwinObstacleDetection[];
}

export interface PyroBotTwin3DProps {
  status: PyroBotTwinStatus | null;
  cameraPreset?: TwinCameraPreset;
  className?: string;
}

const COLORS = {
  bg: 0x02070a,
  floor: 0x040b10,
  brand: 0x0297de,
  brandBright: 0x45c8ff,
  ember: 0xfc734d,
  amber: 0xf59e0b,
  estop: 0xe5484d,
  emerald: 0x22d3a8,
  gunmetal: 0x1a2630,
  titanium: 0x627786,
  silver: 0xd8e3ec,
  brass: 0xd6ad50,
  freenoveYellow: 0xf4c41c,
  batteryBlue: 0x1d70d8,
  safetyYellow: 0xf5c400,
  estopCrimson: 0xd91c24,
} as const;

// True-to-life 1 world unit = 10 cm (10× meters from buildRobot.ts).
// Rover faces -Z (forward), +X is rover right, -X is rover left, +Y is up.
const DEPLOY_RING_Z = -3.15;
const DEPLOY_RING_RADIUS = 1.15;
const MAX_WHEEL_RAD_PER_SEC = 14.0;
const WHEEL_RADIUS = 0.325;

interface CameraPresetSpec {
  azimuth: number;
  polar: number;
  radius: number;
  target: { x: number; y: number; z: number };
}

const CAMERA_PRESETS: Record<TwinCameraPreset, CameraPresetSpec> = {
  hero: {
    azimuth: 2.22,
    polar: 1.04,
    radius: 8.35,
    target: { x: 0.0, y: 0.78, z: 0.35 },
  },
  chase: {
    azimuth: 0.0,
    polar: 1.06,
    radius: 7.45,
    target: { x: 0.0, y: 0.92, z: -0.65 },
  },
  overhead: {
    azimuth: 0.0,
    polar: 0.14,
    radius: 11.4,
    target: { x: 0.0, y: 0.0, z: -0.4 },
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function normalizeAngleDelta(from: number, to: number): number {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* -------------------------------------------------------------------------- */
/*  Procedural PBR Textures (Woven Carbon, Contact AO, UNO Q PCB, Blanket)    */
/* -------------------------------------------------------------------------- */

function createCarbonTextures() {
  const size = 256;
  const cell = 16;

  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d");

  if (dCtx && bCtx && rCtx) {
    dCtx.fillStyle = "#0b1117";
    dCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = "#505050";
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#787878";
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const alt = ((x / cell + y / cell) & 1) === 0;

        // Diffuse 2x2 twill carbon weave
        const dg = alt
          ? dCtx.createLinearGradient(x, y, x + cell, y + cell)
          : dCtx.createLinearGradient(x + cell, y, x, y + cell);
        dg.addColorStop(0, "#1d2a34");
        dg.addColorStop(0.5, "#111a21");
        dg.addColorStop(1, "#090f14");
        dCtx.fillStyle = dg;
        dCtx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

        // Height / bump weave ridges
        const bg = alt
          ? bCtx.createLinearGradient(x, y, x + cell, y)
          : bCtx.createLinearGradient(x, y, x, y + cell);
        bg.addColorStop(0, "#4a4a4a");
        bg.addColorStop(0.5, "#dcdcdc");
        bg.addColorStop(1, "#4a4a4a");
        bCtx.fillStyle = bg;
        bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

        // Directional roughness variation across weave strands
        rCtx.fillStyle = alt ? "#484848" : "#707070";
        rCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  for (const tex of [map, bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 7);
    tex.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;

  return { map, bumpMap, roughnessMap };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    g.addColorStop(0, "rgba(0, 0, 0, 0.88)");
    g.addColorStop(0.48, "rgba(0, 0, 0, 0.55)");
    g.addColorStop(0.78, "rgba(0, 0, 0, 0.16)");
    g.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUnoQPcbTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 432;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Authentic matte dark-navy / Arduino teal-slate UNO Q solder mask
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#0a2f3d");
    bg.addColorStop(0.5, "#08222e");
    bg.addColorStop(1, "#051923");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Precision copper/teal differential traces
    ctx.strokeStyle = "rgba(74, 206, 224, 0.25)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const y = 52 + i * 21;
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.lineTo(188, y);
      ctx.lineTo(212, y + (i % 2 === 0 ? 10 : -10));
      ctx.lineTo(466, y + (i % 2 === 0 ? 10 : -10));
      ctx.stroke();
    }

    // Gold-plated ENIG header pads along north/south UNO rails
    for (let i = 0; i < 16; i++) {
      const x = 62 + i * 24;
      for (const vy of [26, h - 26]) {
        ctx.fillStyle = "#e0be70";
        ctx.beginPath();
        ctx.arc(x, vy, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#04161e";
        ctx.beginPath();
        ctx.arc(x, vy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp silkscreen perimeter & labels
    ctx.strokeStyle = "rgba(226, 244, 255, 0.68)";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = "rgba(236, 249, 255, 0.94)";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "left";
    ctx.fillText("ARDUINO UNO Q", 26, 60);
    ctx.font = "600 15px monospace";
    ctx.fillStyle = "rgba(164, 226, 242, 0.85)";
    ctx.fillText("DRAGONWING QRB2210 · STM32U585", 26, h - 46);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createUnoQMatrixTexture(): THREE.CanvasTexture {
  const w = 260;
  const h = 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#050b11";
    ctx.fillRect(0, 0, w, h);
    const cols = 13;
    const rows = 8;
    const dx = w / cols;
    const dy = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Subtle crisp telemetry wave across the 8×13 UNO Q LED matrix
        const wave = Math.sin(c * 0.55) * 2.2 + 3.5;
        const lit = Math.abs(r - wave) < 1.35 || (r === 0 || r === rows - 1 ? c % 3 === 0 : false);
        ctx.fillStyle = lit ? "#ffffff" : "#15232e";
        ctx.beginPath();
        ctx.arc((c + 0.5) * dx, (r + 0.5) * dy, lit ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFireBlanketTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Authentic EN 1869 woven E-glass silver-ivory herringbone fiberglass sheet
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "#e2e9ee");
    grad.addColorStop(0.5, "#c9d4dc");
    grad.addColorStop(1, "#e7eef2");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine herringbone fiberglass weave
    ctx.strokeStyle = "rgba(32, 46, 58, 0.13)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < size; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Quilted diagonal thermal stitching
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 2.2;
    for (let i = -size; i < size * 2; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }

    // Mitered cantaloupe (#FC734D) stitched heat-resistant overlock perimeter hem
    ctx.strokeStyle = "#fc734d";
    ctx.lineWidth = 28;
    ctx.strokeRect(14, 14, size - 28, size - 28);

    ctx.strokeStyle = "#162129";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([9, 7]);
    ctx.strokeRect(36, 36, size - 72, size - 72);
    ctx.setLineDash([]);

    // Crimson heat-resistant corner pull tabs
    ctx.fillStyle = "#d91c24";
    const tab = 38;
    ctx.fillRect(8, 8, tab, tab);
    ctx.fillRect(size - 8 - tab, 8, tab, tab);
    ctx.fillRect(8, size - 8 - tab, tab, tab);
    ctx.fillRect(size - 8 - tab, size - 8 - tab, tab, tab);

    // Crisp EN 1869 AEGIS-DRAG passive fire-blanket badge
    ctx.fillStyle = "rgba(12, 22, 29, 0.92)";
    ctx.fillRect(size / 2 - 154, size / 2 - 50, 308, 100);
    ctx.strokeStyle = "#fc734d";
    ctx.lineWidth = 3;
    ctx.strokeRect(size / 2 - 154, size / 2 - 50, 308, 100);

    ctx.fillStyle = "#fc734d";
    ctx.font = "bold 23px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText('AEGIS-DRAG · 14"×14"', size / 2, size / 2 - 20);
    ctx.fillStyle = "#e6f2f8";
    ctx.font = "600 15px monospace";
    ctx.fillText("PASSIVE EN 1869 FIBERGLASS", size / 2, size / 2 + 6);
    ctx.fillStyle = "#45c8ff";
    ctx.font = "600 12px monospace";
    ctx.fillText("ZERO ARM MOTORS · FLOOR SLED", size / 2, size / 2 + 30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createEstopCollarTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f5c400";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#161a1f";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#12161b";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EMERGENCY", 128, 34);
    ctx.fillText("STOP", 128, 224);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorLabelTexture(text: string, accentHex = "#0297de"): THREE.CanvasTexture {
  const w = 512;
  const h = 96;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.58;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(26, h / 2);
    ctx.lineTo(92, h / 2);
    ctx.moveTo(w - 92, h / 2);
    ctx.lineTo(w - 26, h / 2);
    ctx.stroke();

    ctx.globalAlpha = 0.94;
    ctx.fillStyle = "#ddf2fc";
    ctx.font = "600 26px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Procedural Studio Softbox Environment Map (PMREM IBL)                     */
/* -------------------------------------------------------------------------- */

function buildStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030a0f);

  const makePanel = (
    color: number,
    intensity: number,
    w: number,
    h: number,
    pos: [number, number, number],
    rot: [number, number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  // Overhead Cartier-style softbox light strip
  makePanel(0xe2f4ff, 2.5, 16, 4.4, [0, 9.6, -1], [Math.PI / 2, 0, 0]);
  // Secondary zenith accent strip for crisp beveled edge reflections
  makePanel(0xffffff, 1.8, 12, 1.6, [0, 8.2, 4.5], [Math.PI / 2.3, 0, 0]);
  // Cool electric-blue #0297DE rim strip
  makePanel(COLORS.brand, 3.0, 12, 3.4, [-9.2, 4.0, -5], [0, Math.PI / 2.4, 0]);
  // Crisp warm-silver studio kicker
  makePanel(0xd0e8f8, 2.1, 10, 3.2, [9.5, 4.5, 4], [0, -Math.PI / 2.2, 0]);
  // Subtle cantaloupe ember horizon accent
  makePanel(COLORS.ember, 0.9, 8, 2.0, [2, 2.2, -10], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.04);

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) obj.material.dispose();
    }
  });
  pmrem.dispose();
  return rt;
}

/* -------------------------------------------------------------------------- */
/*  Anti-Aliased GLSL Studio Stage (Gradient Dome + Obsidian Radar Floor)     */
/* -------------------------------------------------------------------------- */

function createStudioStage() {
  const group = new THREE.Group();

  const skyUniforms = {
    uTopColor: { value: new THREE.Color(COLORS.bg) },
    uHorizonColor: { value: new THREE.Color(0x061722) },
    uFireHeat: { value: 0.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform float uFireHeat;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 1.65 + 0.14, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.72, h));
        float frontGlow = pow(max(0.0, -dir.z), 3.0) * (1.0 - smoothstep(0.0, 0.55, abs(dir.y)));
        col += vec3(0.01, 0.11, 0.18) * frontGlow * 0.72;
        col += vec3(0.35, 0.10, 0.03) * frontGlow * uFireHeat * 0.58;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(42, 32, 20), skyMat);
  group.add(skyDome);

  // Sleek obsidian clearcoat studio floor receiving soft shadows & specular bounce
  const floorGeo = new THREE.CircleGeometry(24, 96);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: COLORS.floor,
    metalness: 0.38,
    roughness: 0.38,
    clearcoat: 0.56,
    clearcoatRoughness: 0.24,
    reflectivity: 0.72,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Anti-aliased GLSL polar + architectural hairline radar floor shader
  const gridUniforms = {
    uTime: { value: 0 },
    uMinorColor: { value: new THREE.Color(0x0b2331) },
    uMajorColor: { value: new THREE.Color(0x164c69) },
    uAccentColor: { value: new THREE.Color(COLORS.brand) },
    uFireHeat: { value: 0.0 },
  };
  const gridMat = new THREE.ShaderMaterial({
    uniforms: gridUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uMinorColor;
      uniform vec3 uMajorColor;
      uniform vec3 uAccentColor;
      uniform float uFireHeat;
      varying vec3 vPos;

      float gridLine(vec2 coord, float width) {
        vec2 g = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(0.0001));
        float line = min(g.x, g.y);
        return 1.0 - min(line / width, 1.0);
      }

      void main() {
        float dist = length(vPos.xz - vec2(0.0, -1.2));
        float fade = 1.0 - smoothstep(4.6, 16.5, dist);
        if (fade <= 0.001) discard;

        float minor = gridLine(vPos.xz * 2.0, 0.92) * 0.36;
        float major = gridLine(vPos.xz * 0.5, 1.2) * 0.80;

        // Forward centerline hairline
        float axisZ = 1.0 - smoothstep(0.0, max(fwidth(vPos.x) * 1.4, 0.012), abs(vPos.x));
        axisZ *= step(vPos.z, 1.6) * step(-11.5, vPos.z) * 0.44;

        // Concentric polar range rings + radial spokes
        float r = length(vPos.xz);
        float fwR = max(fwidth(r) * 1.45, 0.016);
        float ring3 = 1.0 - smoothstep(0.0, fwR, abs(r - 3.15));
        float ring6 = 1.0 - smoothstep(0.0, fwR, abs(r - 6.2));
        float ring9 = 1.0 - smoothstep(0.0, fwR, abs(r - 9.2));
        float rings = ring3 * 0.34 + ring6 * 0.22 + ring9 * 0.14;

        // Soft expanding radar scan sweep ring
        float pulseRadius = mod(uTime * 1.45, 10.8);
        float pulse = exp(-abs(r - pulseRadius) * 4.0) * 0.25 * step(vPos.z, 0.7);

        vec3 col = uMinorColor * minor + uMajorColor * major;
        vec3 accent = mix(uAccentColor, vec3(0.99, 0.45, 0.30), uFireHeat * 0.58);
        col += accent * (axisZ + rings + pulse);

        float alpha = clamp((minor + major + axisZ + rings + pulse) * fade, 0.0, 0.84);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const gridPlane = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), gridMat);
  gridPlane.rotation.x = -Math.PI / 2;
  gridPlane.position.y = 0.005;
  group.add(gridPlane);

  return { group, skyUniforms, gridUniforms };
}

/* -------------------------------------------------------------------------- */
/*  Accurate Physical Freenove 4WD + PyroBot Hardware Builder (10× metric)    */
/* -------------------------------------------------------------------------- */

interface RoverMaterials {
  acrylicDeck: THREE.MeshPhysicalMaterial;
  acrylicEdge: THREE.MeshStandardMaterial;
  gunmetal: THREE.MeshStandardMaterial;
  darkArmor: THREE.MeshStandardMaterial;
  titanium: THREE.MeshStandardMaterial;
  machinedSilver: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  freenoveYellow: THREE.MeshStandardMaterial;
  whiteNylon: THREE.MeshStandardMaterial;
  batteryBlue: THREE.MeshStandardMaterial;
  shieldPcb: THREE.MeshStandardMaterial;
  safetyYellow: THREE.MeshStandardMaterial;
  estopCollar: THREE.MeshStandardMaterial;
  estopCrimson: THREE.MeshPhysicalMaterial;
  wireRed: THREE.MeshStandardMaterial;
  wireBlack: THREE.MeshStandardMaterial;
  brandAnodized: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  tread: THREE.MeshStandardMaterial;
  pcb: THREE.MeshStandardMaterial;
  unoMatrix: THREE.MeshStandardMaterial;
  lensGlass: THREE.MeshPhysicalMaterial;
  ledBar: THREE.MeshStandardMaterial;
  statusLed: THREE.MeshStandardMaterial;
  blanket: THREE.MeshStandardMaterial;
}

/**
 * Exact laser-cut Freenove 4WD acrylic deck silhouette from hero-site buildRobot.ts,
 * scaled 10× (1 world unit = 10 cm) and mapped so -Z is forward.
 */
function createFreenoveDeckGeometry(isUpper: boolean): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // After rotateX(-PI/2), shape (x, y) maps to world (x, 0, -y).
  // buildRobot.ts uses +Z forward -> passing [x * 10, z_robot * 10] puts front at -Z!
  const pt = (x: number, zRobot: number): [number, number] => [x * 10, zRobot * 10];

  const pts: [number, number][] = isUpper
    ? [
        pt(-0.056, -0.134),
        pt(0.056, -0.134),
        pt(0.074, -0.114),
        pt(0.074, -0.042),
        pt(0.068, -0.025),
        pt(0.068, 0.042),
        pt(0.074, 0.062),
        pt(0.074, 0.118),
        pt(0.058, 0.142),
        pt(-0.058, 0.142),
        pt(-0.074, 0.118),
        pt(-0.074, 0.062),
        pt(-0.068, 0.042),
        pt(-0.068, -0.025),
        pt(-0.074, -0.042),
        pt(-0.074, -0.114),
      ]
    : [
        pt(-0.058, -0.138),
        pt(0.058, -0.138),
        pt(0.076, -0.116),
        pt(0.076, -0.104),
        pt(0.058, -0.098),
        pt(0.058, -0.046),
        pt(0.076, -0.036),
        pt(0.076, 0.034),
        pt(0.058, 0.044),
        pt(0.058, 0.098),
        pt(0.084, 0.118),
        pt(0.084, 0.142),
        pt(0.064, 0.158),
        pt(-0.064, 0.158),
        pt(-0.084, 0.142),
        pt(-0.084, 0.118),
        pt(-0.058, 0.098),
        pt(-0.058, 0.044),
        pt(-0.076, 0.034),
        pt(-0.076, -0.036),
        pt(-0.058, -0.046),
        pt(-0.058, -0.098),
        pt(-0.076, -0.104),
        pt(-0.076, -0.116),
      ];

  const cornerRadius = 0.052;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const vpx = prev[0] - curr[0];
    const vpy = prev[1] - curr[1];
    const dp = Math.hypot(vpx, vpy);
    const vnx = next[0] - curr[0];
    const vny = next[1] - curr[1];
    const dn = Math.hypot(vnx, vny);
    const r = Math.min(cornerRadius, dp * 0.36, dn * 0.36);
    const ax = curr[0] + (vpx / dp) * r;
    const ay = curr[1] + (vpy / dp) * r;
    const bx = curr[0] + (vnx / dn) * r;
    const by = curr[1] + (vny / dn) * r;
    if (i === 0) shape.moveTo(ax, ay);
    else shape.lineTo(ax, ay);
    shape.quadraticCurveTo(curr[0], curr[1], bx, by);
  }
  shape.closePath();

  const addSlot = (cx: number, czRobot: number, w: number, d: number) => {
    const hw = w * 5;
    const hd = d * 5;
    const sx = cx * 10;
    const sy = czRobot * 10;
    const hole = new THREE.Path();
    hole.moveTo(sx - hw, sy - hd);
    hole.lineTo(sx + hw, sy - hd);
    hole.lineTo(sx + hw, sy + hd);
    hole.lineTo(sx - hw, sy + hd);
    hole.closePath();
    shape.holes.push(hole);
  };

  if (isUpper) {
    addSlot(0, -0.018, 0.032, 0.018);
    addSlot(0, 0.084, 0.028, 0.008);
    for (const sx of [-0.056, 0.056]) {
      addSlot(sx, 0.054, 0.0052, 0.028);
      addSlot(sx, -0.046, 0.0052, 0.028);
    }
  } else {
    addSlot(0, -0.018, 0.032, 0.018);
    addSlot(0, 0.118, 0.034, 0.01);
    for (const mz of [0.072, -0.074]) {
      for (const side of [-1, 1]) {
        addSlot(side * 0.05, mz, 0.0042, 0.018);
        addSlot(side * 0.038, mz, 0.0042, 0.018);
      }
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.046,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.0105,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Realistic Freenove Ø65mm rubber off-road traction wheel with 5-spoke yellow deep-dish rim & chevron lugs */
function createWheelAssembly(isLeft: boolean, mats: RoverMaterials): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireRadius = WHEEL_RADIUS;
  const tireWidth = 0.32;
  const sideSign = isLeft ? -1 : 1;

  // Rounded rubber off-road tire carcass
  const tireGeo = new THREE.CylinderGeometry(tireRadius - 0.014, tireRadius - 0.014, tireWidth, 32);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.rubber);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheelGroup.add(tire);

  const shoulderGeo = new THREE.TorusGeometry(tireRadius - 0.035, 0.032, 10, 32);
  shoulderGeo.rotateY(Math.PI / 2);
  const shOuter = new THREE.Mesh(shoulderGeo, mats.rubber);
  shOuter.position.x = sideSign * (tireWidth * 0.44);
  const shInner = shOuter.clone();
  shInner.position.x = -shOuter.position.x;
  wheelGroup.add(shOuter, shInner);

  // 24 staggered chevron rubber tread lugs batched into ONE InstancedMesh per wheel
  const lugCount = 24;
  const lugGeo = new THREE.BoxGeometry(0.124, 0.028, 0.052);
  const lugsInst = new THREE.InstancedMesh(lugGeo, mats.tread, lugCount * 2);
  const dummy = new THREE.Object3D();
  const lugOrbit = tireRadius - 0.012;
  let idx = 0;
  for (let i = 0; i < lugCount; i++) {
    const aL = (i / lugCount) * Math.PI * 2;
    const aR = aL + Math.PI / lugCount;

    dummy.position.set(-0.074, Math.cos(aL) * lugOrbit, Math.sin(aL) * lugOrbit);
    dummy.rotation.set(aL, 0.26, 0);
    dummy.updateMatrix();
    lugsInst.setMatrixAt(idx++, dummy.matrix);

    dummy.position.set(0.074, Math.cos(aR) * lugOrbit, Math.sin(aR) * lugOrbit);
    dummy.rotation.set(aR, -0.26, 0);
    dummy.updateMatrix();
    lugsInst.setMatrixAt(idx++, dummy.matrix);
  }
  lugsInst.instanceMatrix.needsUpdate = true;
  lugsInst.castShadow = true;
  wheelGroup.add(lugsInst);

  // Bright Freenove yellow deep-dish rim barrel + outer beveled flange
  const rimBarrelGeo = new THREE.CylinderGeometry(0.222, 0.222, tireWidth * 0.96, 28, 1, true);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(rimBarrelGeo, mats.freenoveYellow));

  const rimLipGeo = new THREE.TorusGeometry(0.214, 0.016, 10, 28);
  rimLipGeo.rotateY(Math.PI / 2);
  const outerLip = new THREE.Mesh(rimLipGeo, mats.freenoveYellow);
  outerLip.position.x = sideSign * (tireWidth * 0.47);
  const innerLip = outerLip.clone();
  innerLip.position.x = -outerLip.position.x;
  wheelGroup.add(outerLip, innerLip);

  // Shaded recessed dark inner dish creating deep open-window contrast behind the 5 spokes
  const innerDishGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.025, 24);
  innerDishGeo.rotateZ(Math.PI / 2);
  const innerDish = new THREE.Mesh(innerDishGeo, mats.darkArmor);
  innerDish.position.x = -sideSign * 0.075;
  wheelGroup.add(innerDish);

  // 5 flared-root Freenove yellow star spokes
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.036, 0.068);
  spokeShape.lineTo(0.036, 0.068);
  spokeShape.lineTo(0.029, 0.136);
  spokeShape.lineTo(0.025, 0.208);
  spokeShape.lineTo(-0.025, 0.208);
  spokeShape.lineTo(-0.029, 0.136);
  spokeShape.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  spokeGeo.translate(0, 0, -0.022);
  spokeGeo.rotateY(Math.PI / 2);

  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeo, mats.freenoveYellow);
    spoke.position.x = sideSign * 0.02;
    spoke.rotation.x = (i * Math.PI * 2) / 5;
    wheelGroup.add(spoke);
  }

  // Yellow central hub boss + white nylon D-shaft tip + machined stainless hex axle locknut
  const hubBossGeo = new THREE.CylinderGeometry(0.074, 0.078, 0.168, 20);
  hubBossGeo.rotateZ(Math.PI / 2);
  const hubBoss = new THREE.Mesh(hubBossGeo, mats.freenoveYellow);
  hubBoss.position.x = sideSign * 0.022;
  wheelGroup.add(hubBoss);

  const dShaftTipGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.19, 12);
  dShaftTipGeo.rotateZ(Math.PI / 2);
  const dShaftTip = new THREE.Mesh(dShaftTipGeo, mats.whiteNylon);
  dShaftTip.position.x = sideSign * 0.028;
  wheelGroup.add(dShaftTip);

  const hexNutGeo = new THREE.CylinderGeometry(0.035, 0.036, 0.032, 6);
  hexNutGeo.rotateZ(Math.PI / 2);
  const hexNut = new THREE.Mesh(hexNutGeo, mats.machinedSilver);
  hexNut.position.x = sideSign * 0.125;
  wheelGroup.add(hexNut);

  return wheelGroup;
}

function createPyroBotRover() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const carbonTex = createCarbonTextures();
  const contactTex = createContactShadowTexture();
  const pcbTex = createUnoQPcbTexture();
  const matrixTex = createUnoQMatrixTexture();
  const blanketTex = createFireBlanketTexture();
  const estopCollarTex = createEstopCollarTexture();

  const mats: RoverMaterials = {
    acrylicDeck: new THREE.MeshPhysicalMaterial({
      color: 0x101822,
      map: carbonTex.map,
      bumpMap: carbonTex.bumpMap,
      bumpScale: 0.006,
      roughnessMap: carbonTex.roughnessMap,
      metalness: 0.18,
      roughness: 0.24,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      reflectivity: 0.9,
    }),
    acrylicEdge: new THREE.MeshStandardMaterial({
      color: 0x647d9c,
      emissive: new THREE.Color(0x1e3048),
      emissiveIntensity: 0.24,
      metalness: 0.35,
      roughness: 0.12,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      color: COLORS.gunmetal,
      metalness: 0.84,
      roughness: 0.3,
    }),
    darkArmor: new THREE.MeshStandardMaterial({
      color: 0x0d151d,
      metalness: 0.72,
      roughness: 0.36,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: COLORS.titanium,
      metalness: 0.88,
      roughness: 0.24,
    }),
    machinedSilver: new THREE.MeshStandardMaterial({
      color: COLORS.silver,
      metalness: 0.95,
      roughness: 0.16,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: COLORS.brass,
      metalness: 0.92,
      roughness: 0.22,
    }),
    freenoveYellow: new THREE.MeshStandardMaterial({
      color: COLORS.freenoveYellow,
      metalness: 0.12,
      roughness: 0.34,
    }),
    whiteNylon: new THREE.MeshStandardMaterial({
      color: 0xeaf0f5,
      metalness: 0.04,
      roughness: 0.48,
    }),
    batteryBlue: new THREE.MeshStandardMaterial({
      color: COLORS.batteryBlue,
      metalness: 0.38,
      roughness: 0.28,
    }),
    shieldPcb: new THREE.MeshStandardMaterial({
      color: 0x0a2e24,
      metalness: 0.24,
      roughness: 0.44,
    }),
    safetyYellow: new THREE.MeshStandardMaterial({
      color: COLORS.safetyYellow,
      metalness: 0.14,
      roughness: 0.32,
    }),
    estopCollar: new THREE.MeshStandardMaterial({
      map: estopCollarTex,
      metalness: 0.12,
      roughness: 0.35,
    }),
    estopCrimson: new THREE.MeshPhysicalMaterial({
      color: COLORS.estopCrimson,
      metalness: 0.12,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    }),
    wireRed: new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.55 }),
    wireBlack: new THREE.MeshStandardMaterial({ color: 0x161c22, roughness: 0.6 }),
    brandAnodized: new THREE.MeshStandardMaterial({
      color: COLORS.brand,
      metalness: 0.8,
      roughness: 0.24,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x0d1217,
      metalness: 0.06,
      roughness: 0.88,
    }),
    tread: new THREE.MeshStandardMaterial({
      color: 0x151d24,
      metalness: 0.05,
      roughness: 0.92,
    }),
    pcb: new THREE.MeshStandardMaterial({
      map: pcbTex,
      metalness: 0.24,
      roughness: 0.4,
    }),
    unoMatrix: new THREE.MeshStandardMaterial({
      color: COLORS.brand,
      emissive: new THREE.Color(COLORS.brand),
      emissiveMap: matrixTex,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    }),
    lensGlass: new THREE.MeshPhysicalMaterial({
      color: 0x072036,
      metalness: 0.16,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      reflectivity: 1.0,
    }),
    ledBar: new THREE.MeshStandardMaterial({
      color: COLORS.brand,
      emissive: new THREE.Color(COLORS.brand),
      emissiveIntensity: 3.1,
      roughness: 0.16,
      metalness: 0.1,
    }),
    statusLed: new THREE.MeshStandardMaterial({
      color: COLORS.emerald,
      emissive: new THREE.Color(COLORS.emerald),
      emissiveIntensity: 2.6,
      roughness: 0.2,
    }),
    blanket: new THREE.MeshStandardMaterial({
      map: blanketTex,
      metalness: 0.2,
      roughness: 0.56,
      side: THREE.DoubleSide,
    }),
  };

  // Grounded contact AO shadow disc under the Freenove 4WD wheelbase
  const aoDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 3.85),
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.set(0, 0.009, 0.02);
  root.add(aoDisc);

  /* ---- 1. Two-Deck Laser-Cut Smoked Acrylic Freenove 4WD Chassis ---- */
  const lowerDeck = new THREE.Mesh(createFreenoveDeckGeometry(false), [mats.acrylicDeck, mats.acrylicEdge]);
  lowerDeck.position.y = 0.62;
  lowerDeck.castShadow = true;
  lowerDeck.receiveShadow = true;
  bodyGroup.add(lowerDeck);

  const upperDeck = new THREE.Mesh(createFreenoveDeckGeometry(true), [mats.acrylicDeck, mats.acrylicEdge]);
  upperDeck.position.y = 1.28;
  upperDeck.castShadow = true;
  upperDeck.receiveShadow = true;
  bodyGroup.add(upperDeck);

  // Under-chassis dark anodized motor cross-cradles clamping TT motors to lower deck
  for (const cz of [-0.64, 0.66]) {
    const crossWeb = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.24), mats.darkArmor);
    crossWeb.position.set(0, 0.52, cz);
    bodyGroup.add(crossWeb);
  }

  /* ---- 2. 6× Knurled Brass Hex Standoffs + M3 Stainless Washers & Cap Screws ---- */
  const standoffCoords: [number, number][] = [
    [-0.62, -0.95],
    [0.62, -0.95],
    [-0.66, 0.05],
    [0.66, 0.05],
    [-0.58, 1.06],
    [0.58, 1.06],
  ];
  const hexPillarGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.604, 6);
  const knurlBandGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.145, 16);
  const washerGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.012, 16);
  const m3CapGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.022, 12);

  for (const [sx, sz] of standoffCoords) {
    const pillar = new THREE.Mesh(hexPillarGeo, mats.brass);
    pillar.position.set(sx, 0.973, sz);
    pillar.castShadow = true;
    bodyGroup.add(pillar);

    const knurl = new THREE.Mesh(knurlBandGeo, mats.brass);
    knurl.position.set(sx, 0.973, sz);
    bodyGroup.add(knurl);

    for (const wy of [0.68, 1.266]) {
      const w = new THREE.Mesh(washerGeo, mats.machinedSilver);
      w.position.set(sx, wy, sz);
      bodyGroup.add(w);
    }

    const cap = new THREE.Mesh(m3CapGeo, mats.machinedSilver);
    cap.position.set(sx, 1.34, sz);
    bodyGroup.add(cap);
  }

  /* ---- 3. 4× Iconic Yellow TT Geared DC Motors Inside Chassis ---- */
  const motorSpecs: { x: number; z: number; side: -1 | 1; front: number }[] = [
    { x: -0.66, z: -0.72, side: -1, front: 1 },
    { x: 0.66, z: -0.72, side: 1, front: 1 },
    { x: -0.66, z: 0.74, side: -1, front: -1 },
    { x: 0.66, z: 0.74, side: 1, front: -1 },
  ];
  const ttBoxGeo = new THREE.BoxGeometry(0.224, 0.228, 0.56);
  const ttCanGeo = new THREE.CylinderGeometry(0.098, 0.098, 0.28, 20);
  ttCanGeo.rotateX(Math.PI / 2);
  const ttAxleGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.46, 12);
  ttAxleGeo.rotateZ(Math.PI / 2);
  const ttBracketGeo = new THREE.BoxGeometry(0.042, 0.41, 0.24);
  const ttWireGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.19, 8);

  for (const m of motorSpecs) {
    const mg = new THREE.Group();
    mg.position.set(m.x, WHEEL_RADIUS, m.z);

    // Yellow TT gearbox body extending inward toward chassis center
    const box = new THREE.Mesh(ttBoxGeo, mats.freenoveYellow);
    box.position.set(0, 0, m.front * 0.12);
    box.castShadow = true;
    mg.add(box);

    // Cylindrical brushed DC motor can + dark endbell
    const can = new THREE.Mesh(ttCanGeo, mats.gunmetal);
    can.position.set(0, 0, m.front * 0.48);
    mg.add(can);

    // White nylon double-flat D-shaft coupling gearbox to wheel hub
    const axle = new THREE.Mesh(ttAxleGeo, mats.whiteNylon);
    axle.position.set(m.side * 0.21, 0, 0);
    mg.add(axle);

    // Vertical dark anodized T-bracket bolting gearbox up to lower acrylic deck
    const bracket = new THREE.Mesh(ttBracketGeo, mats.darkArmor);
    bracket.position.set(-m.side * 0.13, 0.145, 0);
    mg.add(bracket);

    // Red & black motor wire stubs
    const wr = new THREE.Mesh(ttWireGeo, mats.wireRed);
    wr.position.set(-m.side * 0.055, 0.13, m.front * 0.58);
    const wb = new THREE.Mesh(ttWireGeo, mats.wireBlack);
    wb.position.set(-m.side * 0.01, 0.13, m.front * 0.58);
    mg.add(wr, wb);

    bodyGroup.add(mg);
  }

  /* ---- 4. Mid-Bay Electronics: Freenove Expansion Shield + Dual 18650 Battery Pack ---- */
  // Freenove 4WD motor driver shield seated on lower deck (front-mid bay)
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.72, -0.14);
  bodyGroup.add(shieldGroup);

  const shieldPcb = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.032, 0.94), mats.shieldPcb);
  shieldPcb.castShadow = true;
  shieldGroup.add(shieldPcb);

  const driverSink = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.22), mats.machinedSilver);
  driverSink.position.set(0.16, 0.09, -0.12);
  shieldGroup.add(driverSink);

  for (const tx of [-0.36, 0.36]) {
    const termBlock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.32), mats.brandAnodized);
    termBlock.position.set(tx, 0.065, -0.04);
    shieldGroup.add(termBlock);
  }

  // Dual 18650 blue-wrapped Li-ion battery pack seated on rear lower deck (z = +0.72)
  const batGroup = new THREE.Group();
  batGroup.position.set(0, 0.68, 0.72);
  bodyGroup.add(batGroup);

  const batTray = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 0.5), mats.darkArmor);
  batTray.position.y = 0.04;
  batGroup.add(batTray);

  for (const ex of [-0.42, 0.42]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.49), mats.darkArmor);
    wall.position.set(ex, 0.12, 0);
    batGroup.add(wall);
  }

  const cellGeo = new THREE.CylinderGeometry(0.102, 0.102, 0.74, 24);
  cellGeo.rotateZ(Math.PI / 2);
  const posCapGeo = new THREE.CylinderGeometry(0.052, 0.054, 0.032, 16);
  posCapGeo.rotateZ(Math.PI / 2);

  for (const [cz, pol] of [
    [-0.125, 1],
    [0.125, -1],
  ] as const) {
    const cell = new THREE.Mesh(cellGeo, mats.batteryBlue);
    cell.position.set(0, 0.145, cz);
    cell.castShadow = true;
    batGroup.add(cell);

    const cap = new THREE.Mesh(posCapGeo, mats.machinedSilver);
    cap.position.set(pol * 0.385, 0.145, cz);
    batGroup.add(cap);
  }

  // White JST-XH 2-pin battery plug
  const jstPlug = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.068, 0.086), mats.whiteNylon);
  jstPlug.position.set(0.185, 0.1, -0.34);
  batGroup.add(jstPlug);

  /* ---- 5. Front 8-LED Addressable RGB Light Bar (Flush with Lower Front Bumper) ---- */
  const rgbShroud = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.135, 0.065), mats.darkArmor);
  rgbShroud.position.set(0, 0.64, -1.56);
  bodyGroup.add(rgbShroud);

  for (const ex of [-0.6, 0.6]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.075), mats.machinedSilver);
    clip.position.set(ex, 0.64, -1.57);
    bodyGroup.add(clip);
  }

  // 8 individual WS2812B LED dies behind a continuous luminous diffuser bar
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.075, 0.032), mats.ledBar);
  ledStrip.position.set(0, 0.64, -1.592);
  bodyGroup.add(ledStrip);

  const ledHaloMat = new THREE.MeshBasicMaterial({
    color: COLORS.brand,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ledHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.22), ledHaloMat);
  ledHalo.position.set(0, 0.64, -1.62);
  ledHalo.rotation.y = Math.PI;
  bodyGroup.add(ledHalo);

  const headlight = new THREE.PointLight(COLORS.brand, 1.45, 4.4, 1.8);
  headlight.position.set(0, 0.66, -1.85);
  bodyGroup.add(headlight);

  /* ---- 6. Elevated Logitech C925e Webcam Mast + Fixed HC-SR04 Ultrasonic + 65° FOV Wedge ---- */
  // Twin CNC brushed-aluminum mast struts rising cleanly from front upper deck (zero pan servo)
  const mastGroup = new THREE.Group();
  mastGroup.position.set(0, 1.33, -1.16);
  bodyGroup.add(mastGroup);

  const mastBasePlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.24), mats.gunmetal);
  mastBasePlate.position.set(0, 0.02, 0);
  mastGroup.add(mastBasePlate);

  for (const mx of [-0.26, 0.26]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.56, 0.11), mats.machinedSilver);
    strut.position.set(mx, 0.3, -0.02);
    strut.rotation.x = 0.08;
    strut.castShadow = true;
    mastGroup.add(strut);

    const clampFoot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.16), mats.darkArmor);
    clampFoot.position.set(mx, 0.05, 0);
    mastGroup.add(clampFoot);
  }

  const mastCrossbar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.048, 0.14), mats.titanium);
  mastCrossbar.position.set(0, 0.52, -0.04);
  mastGroup.add(mastCrossbar);

  const camGroup = new THREE.Group();
  camGroup.position.set(0, 0.65, -0.06);
  camGroup.rotation.x = 0.07; // slight downward kitchen-floor pitch
  mastGroup.add(camGroup);

  // Logitech C925e panoramic matte-dark webcam bar + brushed aluminum top accent
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.23, 0.24), mats.darkArmor);
  camBody.castShadow = true;
  camGroup.add(camBody);

  const camTopPlate = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.026, 0.2), mats.titanium);
  camTopPlate.position.y = 0.12;
  camGroup.add(camTopPlate);

  // Recessed multi-element central HD optical lens + machined silver bezel + status ring
  const lensRingMat = new THREE.MeshStandardMaterial({
    color: COLORS.brand,
    emissive: new THREE.Color(COLORS.brand),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const camBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.098, 0.075, 28), mats.machinedSilver);
  camBezel.rotation.x = Math.PI / 2;
  camBezel.position.set(0, 0, -0.145);
  camGroup.add(camBezel);

  const camBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 24), mats.darkArmor);
  camBarrel.rotation.x = Math.PI / 2;
  camBarrel.position.set(0, 0, -0.155);
  camGroup.add(camBarrel);

  const camGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.066, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    mats.lensGlass,
  );
  camGlass.rotation.x = -Math.PI / 2;
  camGlass.position.set(0, 0, -0.148);
  camGroup.add(camGlass);

  const camStatusRing = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.01, 10, 28), lensRingMat);
  camStatusRing.position.set(0, 0, -0.178);
  camGroup.add(camStatusRing);

  // Twin side stereo microphone grilles + active LED
  for (const mx of [-0.31, 0.31]) {
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.02), mats.gunmetal);
    grille.position.set(mx, 0, -0.118);
    camGroup.add(grille);
  }
  const camActiveLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), mats.statusLed);
  camActiveLed.position.set(0.4, 0.06, -0.125);
  camGroup.add(camActiveLed);

  // Fixed HC-SR04 twin-barrel ultrasonic rangefinder mounted rigidly on lower front nose (zero servo)
  const usGroup = new THREE.Group();
  usGroup.position.set(0, 0.9, -1.48);
  bodyGroup.add(usGroup);

  const usPcb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.03), mats.brandAnodized);
  usGroup.add(usPcb);
  const usBarrelGeo = new THREE.CylinderGeometry(0.084, 0.084, 0.14, 20);
  usBarrelGeo.rotateX(Math.PI / 2);
  for (const ux of [-0.16, 0.16]) {
    const barrel = new THREE.Mesh(usBarrelGeo, mats.machinedSilver);
    barrel.position.set(ux, 0, -0.075);
    usGroup.add(barrel);
  }

  // Translucent 65° FOV floor projection wedge + precision edge hairlines
  const halfFov = THREE.MathUtils.degToRad(32.5);
  const fovLen = 6.2;
  const originZ = -1.55;

  const fovUniforms = {
    uColor: { value: new THREE.Color(COLORS.brand) },
    uTime: { value: 0 },
  };
  const wedgeGeo = new THREE.BufferGeometry();
  const wedgeVerts = new Float32Array([
    0, 0.014, originZ,
    -Math.sin(halfFov) * fovLen, 0.014, originZ - Math.cos(halfFov) * fovLen,
    Math.sin(halfFov) * fovLen, 0.014, originZ - Math.cos(halfFov) * fovLen,
  ]);
  const wedgeUvs = new Float32Array([0.5, 0.0, 0.0, 1.0, 1.0, 1.0]);
  wedgeGeo.setAttribute("position", new THREE.BufferAttribute(wedgeVerts, 3));
  wedgeGeo.setAttribute("uv", new THREE.BufferAttribute(wedgeUvs, 2));
  const wedgeMat = new THREE.ShaderMaterial({
    uniforms: fovUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float distFade = (1.0 - smoothstep(0.05, 1.0, vUv.y)) * smoothstep(0.0, 0.08, vUv.y);
        float scan = 0.85 + 0.15 * sin(vUv.y * 18.0 - uTime * 2.4);
        float alpha = distFade * 0.11 * scan;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  root.add(new THREE.Mesh(wedgeGeo, wedgeMat));

  const fovPts = [
    new THREE.Vector3(0, 0.018, originZ),
    new THREE.Vector3(-Math.sin(halfFov) * fovLen, 0.018, originZ - Math.cos(halfFov) * fovLen),
    new THREE.Vector3(0, 0.018, originZ),
    new THREE.Vector3(Math.sin(halfFov) * fovLen, 0.018, originZ - Math.cos(halfFov) * fovLen),
  ];
  root.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(fovPts),
      new THREE.LineBasicMaterial({ color: COLORS.brand, transparent: true, opacity: 0.26 }),
    ),
  );

  /* ---- 7. Top-Mounted Qualcomm Arduino UNO Q Board + STM32 Headers ---- */
  const unoGroup = new THREE.Group();
  unoGroup.position.set(0, 1.43, 0.28);
  bodyGroup.add(unoGroup);

  // Recessed anodized riser frame + 4 corner standoffs elevating UNO Q off upper acrylic deck
  const unoRiserGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.11, 10);
  for (const sx of [-0.37, 0.37]) {
    for (const sz of [-0.31, 0.31]) {
      const r = new THREE.Mesh(unoRiserGeo, mats.brass);
      r.position.set(sx, -0.055, sz);
      unoGroup.add(r);
    }
  }

  // Authentic 86mm × 72mm Arduino UNO Q dark-navy/teal PCB
  const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.032, 0.72), mats.pcb);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  unoGroup.add(pcbMesh);

  // ENIG gold perimeter micro-rails along PCB edges
  for (const ez of [-0.348, 0.348]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.004, 0.006), mats.brass);
    rail.position.set(0, 0.018, ez);
    unoGroup.add(rail);
  }

  // Qualcomm Dragonwing QRB2210 SoC heat-spreader shield + 4 flanking CNC heatsink fins
  const qrbX = 0.14;
  const qrbZ = 0.02;
  const qrbShield = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.042, 0.18), mats.machinedSilver);
  qrbShield.position.set(qrbX, 0.037, qrbZ);
  qrbShield.castShadow = true;
  unoGroup.add(qrbShield);

  for (const fz of [-0.065, -0.045, 0.045, 0.065]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.012), mats.gunmetal);
    fin.position.set(qrbX, 0.072, qrbZ + fz);
    unoGroup.add(fin);
  }

  // Companion STM32U585 RT-MCU chip
  const stmChip = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.018, 0.1), mats.darkArmor);
  stmChip.position.set(0.155, 0.025, -0.15);
  unoGroup.add(stmChip);

  // Glowing 8×13 UNO Q LED Matrix bezel & emissive dot array
  const matBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.17), mats.darkArmor);
  matBezel.position.set(-0.2, 0.035, -0.04);
  unoGroup.add(matBezel);

  const matPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.295, 0.145), mats.unoMatrix);
  matPanel.rotation.x = -Math.PI / 2;
  matPanel.position.set(-0.2, 0.06, -0.04);
  unoGroup.add(matPanel);

  // Stamped metallic Wi-Fi/BLE RF shield can + USB-C port shell
  const rfCan = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.028, 0.115), mats.machinedSilver);
  rfCan.position.set(-0.16, 0.03, 0.185);
  unoGroup.add(rfCan);

  const usbc = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.048, 0.1), mats.machinedSilver);
  usbc.position.set(-0.4, 0.04, 0.06);
  unoGroup.add(usbc);

  // Dual UNO / STM32 female GPIO headers with visible gold pins along north & south edges
  const pinGeo = new THREE.BoxGeometry(0.012, 0.04, 0.012);
  for (const hz of [-0.31, 0.31]) {
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.068, 0.048), mats.darkArmor);
    hdr.position.set(0.02, 0.05, hz);
    unoGroup.add(hdr);

    for (let p = 0; p < 12; p++) {
      const pin = new THREE.Mesh(pinGeo, mats.brass);
      pin.position.set(-0.26 + p * 0.052, 0.09, hz);
      unoGroup.add(pin);
    }
  }

  const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 12), mats.statusLed);
  statusLed.position.set(0.34, 0.035, -0.18);
  unoGroup.add(statusLed);

  /* ---- 8. Rear Industrial Red Mushroom E-STOP Switch (z = +1.05) ---- */
  const estopBase = new THREE.Group();
  estopBase.position.set(-0.08, 1.33, 1.05);
  bodyGroup.add(estopBase);

  const estopBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.46), mats.safetyYellow);
  estopBox.position.y = 0.095;
  estopBox.castShadow = true;
  estopBase.add(estopBox);

  const estopCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.235, 0.242, 0.028, 32),
    [mats.safetyYellow, mats.estopCollar, mats.safetyYellow],
  );
  estopCollar.position.y = 0.195;
  estopBase.add(estopCollar);

  const estopNut = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.04, 24), mats.darkArmor);
  estopNut.position.y = 0.22;
  estopBase.add(estopNut);

  const estopCapGroup = new THREE.Group();
  estopCapGroup.position.set(0, 0.26, 0);
  estopBase.add(estopCapGroup);

  const estopStem = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 20), mats.machinedSilver);
  estopStem.position.y = 0.02;
  estopCapGroup.add(estopStem);

  const estopMushroom = new THREE.Mesh(
    new THREE.SphereGeometry(0.185, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mats.estopCrimson,
  );
  estopMushroom.scale.set(1, 0.62, 1);
  estopMushroom.position.y = 0.075;
  estopMushroom.castShadow = true;
  estopCapGroup.add(estopMushroom);

  /* ---- 9. 4× Freenove Rubber Traction Wheels ---- */
  const leftWheels: THREE.Group[] = [];
  const rightWheels: THREE.Group[] = [];
  const wheelPositions: { x: number; y: number; z: number; left: boolean }[] = [
    { x: -1.06, y: WHEEL_RADIUS, z: -0.72, left: true },
    { x: -1.06, y: WHEEL_RADIUS, z: 0.74, left: true },
    { x: 1.06, y: WHEEL_RADIUS, z: -0.72, left: false },
    { x: 1.06, y: WHEEL_RADIUS, z: 0.74, left: false },
  ];
  for (const wp of wheelPositions) {
    const w = createWheelAssembly(wp.left, mats);
    w.position.set(wp.x, wp.y, wp.z);
    root.add(w);
    if (wp.left) leftWheels.push(w);
    else rightWheels.push(w);
  }

  /* ---- 10. Top-Deck 2"×3" USB-C Power Bank Bay (Front-Center Upper Deck) ---- */
  // True physical 3" × 2" footprint (0.76 × 0.51 units at 1 unit = 10 cm), zero servo draw
  const powerBankGroup = new THREE.Group();
  powerBankGroup.position.set(0, 1.33, -0.52);
  bodyGroup.add(powerBankGroup);

  // CNC anodized cradle tray + corner retaining tabs
  const pbTray = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.04, 0.57), mats.gunmetal);
  pbTray.position.y = 0.02;
  powerBankGroup.add(pbTray);

  for (const cx of [-0.4, 0.4]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.54), mats.titanium);
    tab.position.set(cx, 0.09, 0);
    powerBankGroup.add(tab);
  }

  // Brushed obsidian aluminum 2"×3" USB-C power bank body
  const pbBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.21, 0.51), mats.darkArmor);
  pbBody.position.y = 0.145;
  pbBody.castShadow = true;
  pbBody.receiveShadow = true;
  powerBankGroup.add(pbBody);

  const pbTopInlay = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.016, 0.43), mats.titanium);
  pbTopInlay.position.y = 0.255;
  powerBankGroup.add(pbTopInlay);

  // Twin matte retention straps + silver buckles securing power bank to deck
  for (const sx of [-0.21, 0.21]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.54), mats.rubber);
    strap.position.set(sx, 0.145, 0);
    powerBankGroup.add(strap);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.026, 0.08), mats.machinedSilver);
    buckle.position.set(sx, 0.27, 0);
    powerBankGroup.add(buckle);
  }

  // 4-dot glowing charge-level indicator strip
  for (let i = 0; i < 4; i++) {
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.01, 0.026), mats.statusLed);
    dot.position.set(-0.075 + i * 0.05, 0.266, -0.14);
    powerBankGroup.add(dot);
  }

  // Braided USB-C power cable curving cleanly from power bank to Arduino UNO Q USB-C port
  const usbcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 1.48, -0.34),
    new THREE.Vector3(-0.56, 1.5, -0.14),
    new THREE.Vector3(-0.58, 1.48, 0.18),
    new THREE.Vector3(-0.42, 1.47, 0.34),
  ]);
  const usbcCable = new THREE.Mesh(new THREE.TubeGeometry(usbcCurve, 16, 0.02, 8, false), mats.wireBlack);
  usbcCable.castShadow = true;
  bodyGroup.add(usbcCable);

  /* ---- 11. AEGIS-DRAG Passive Rear Trailing Fire-Blanket Sled (ZERO Arm Motors!) ---- */
  // Rigid brushed-aluminum rear tow A-frame bolted to upper & lower decks (no servos, no arm actuators)
  const hitchGroup = new THREE.Group();
  bodyGroup.add(hitchGroup);

  const towBarY = 0.62;
  const towBarZ = 1.56;
  const sledWidth = 2.18;

  // Twin angled CNC rear tow struts from upper deck rear rail down to the passive spreader bar
  for (const sx of [-0.56, 0.56]) {
    const strutCurve = new THREE.LineCurve3(
      new THREE.Vector3(sx, 1.29, 1.16),
      new THREE.Vector3(sx * 1.12, towBarY, towBarZ),
    );
    const strut = new THREE.Mesh(new THREE.TubeGeometry(strutCurve, 4, 0.036, 10, false), mats.machinedSilver);
    strut.castShadow = true;
    hitchGroup.add(strut);

    // Lower deck stabilizer brace
    const lowerCurve = new THREE.LineCurve3(
      new THREE.Vector3(sx, 0.64, 1.32),
      new THREE.Vector3(sx * 1.12, towBarY, towBarZ),
    );
    const lowerBrace = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 4, 0.028, 8, false), mats.gunmetal);
    hitchGroup.add(lowerBrace);

    // Upper deck anchor bracket
    const anchor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.14), mats.gunmetal);
    anchor.position.set(sx, 1.32, 1.16);
    hitchGroup.add(anchor);
  }

  // Passive CNC rear spreader tow bar + clamp rail + stainless hex fasteners
  const towSpreaderBar = new THREE.Mesh(new THREE.BoxGeometry(sledWidth, 0.064, 0.1), mats.machinedSilver);
  towSpreaderBar.position.set(0, towBarY, towBarZ);
  towSpreaderBar.castShadow = true;
  hitchGroup.add(towSpreaderBar);

  const towClampPlate = new THREE.Mesh(new THREE.BoxGeometry(sledWidth - 0.04, 0.024, 0.088), mats.titanium);
  towClampPlate.position.set(0, towBarY + 0.048, towBarZ);
  hitchGroup.add(towClampPlate);

  const sledBoltGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.032, 6);
  for (let b = -3; b <= 3; b++) {
    const bolt = new THREE.Mesh(sledBoltGeo, mats.machinedSilver);
    bolt.position.set(b * 0.32, towBarY + 0.064, towBarZ);
    hitchGroup.add(bolt);
  }

  for (const side of [-1, 1]) {
    const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.085, 0.12), mats.gunmetal);
    endCap.position.set(side * (sledWidth * 0.5 + 0.015), towBarY, towBarZ);
    hitchGroup.add(endCap);
  }

  // 14"×14" EN 1869 passive floor-dragging fiberglass fire blanket draping gracefully to the studio floor
  const blanketW = sledWidth - 0.06;
  const blanketLen = 2.28;
  const blanketGeo = new THREE.PlaneGeometry(blanketW, blanketLen, 14, 16);
  blanketGeo.rotateX(-Math.PI / 2);
  // Shift plane so leading edge sits at local z = 0 (tow bar) and trails to local z = +blanketLen
  blanketGeo.translate(0, 0, blanketLen * 0.5);

  const posInit = blanketGeo.attributes.position as THREE.BufferAttribute;
  const blanketBaseX = new Float32Array(posInit.count);
  const blanketBaseY = new Float32Array(posInit.count);
  const blanketBaseZ = new Float32Array(posInit.count);
  const floorHeightRel = 0.026 - towBarY;

  for (let i = 0; i < posInit.count; i++) {
    const vx = posInit.getX(i);
    const vz = posInit.getZ(i);
    const u = clamp(vz / blanketLen, 0, 1); // 0 at tow bar, 1 at trailing hem
    // Smooth catenary drape over first 38% onto floor, then flat passive floor glide
    const drapeT = clamp(u / 0.38, 0, 1);
    const smoothDrape = drapeT * drapeT * (3 - 2 * drapeT);
    const vy = THREE.MathUtils.lerp(0.012, floorHeightRel, smoothDrape) - Math.sin(drapeT * Math.PI) * 0.055;
    posInit.setY(i, vy);
    blanketBaseX[i] = vx;
    blanketBaseY[i] = vy;
    blanketBaseZ[i] = vz;
  }
  blanketGeo.computeVertexNormals();

  const sledGroup = new THREE.Group();
  sledGroup.position.set(0, towBarY, towBarZ);
  root.add(sledGroup);

  const blanketMesh = new THREE.Mesh(blanketGeo, mats.blanket);
  blanketMesh.castShadow = true;
  blanketMesh.receiveShadow = true;
  sledGroup.add(blanketMesh);

  // Weighted rear drag-hem skid rail keeping the trailing edge flat and crisp on the kitchen floor
  const rearSkidRail = new THREE.Mesh(new THREE.BoxGeometry(blanketW, 0.022, 0.062), mats.titanium);
  rearSkidRail.position.set(0, floorHeightRel + 0.012, blanketLen);
  rearSkidRail.castShadow = true;
  sledGroup.add(rearSkidRail);

  return {
    root,
    bodyGroup,
    leftWheels,
    rightWheels,
    estopCapGroup,
    sledGroup,
    rearSkidRail,
    blanketGeo,
    blanketBaseX,
    blanketBaseY,
    blanketBaseZ,
    blanketLen,
    ledMat: mats.ledBar,
    ledHaloMat,
    lensRingMat,
    unoMatrixMat: mats.unoMatrix,
    headlight,
    statusLedMat: mats.statusLed,
    fovUniforms,
  };
}

/* -------------------------------------------------------------------------- */
/*  30.5 cm (1.0 ft) Optimal Deploy Target Ring                               */
/* -------------------------------------------------------------------------- */

function createDeployTargetRing() {
  const group = new THREE.Group();
  group.position.set(0, 0.012, DEPLOY_RING_Z);

  const ringUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(COLORS.brand) },
    uReady: { value: 0 },
    uOpacity: { value: 0.74 },
  };

  const ringMat = new THREE.ShaderMaterial({
    uniforms: ringUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uReady;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        float outerBand = smoothstep(0.032, 0.0, abs(r - 0.90));
        float dashes = smoothstep(-0.15, 0.15, sin(ang * 16.0 - uTime * (0.7 + uReady * 1.8)));
        float outer = outerBand * (0.45 + 0.55 * dashes);

        float inner = smoothstep(0.018, 0.0, abs(r - 0.68)) * 0.55;
        float card = pow(abs(cos(ang * 2.0)), 28.0) * smoothstep(0.54, 0.58, r) * (1.0 - smoothstep(0.95, 0.99, r));
        float coreFill = (1.0 - smoothstep(0.0, 0.68, r)) * (0.06 + 0.16 * uReady * (0.7 + 0.3 * sin(uTime * 5.0)));

        float alpha = clamp((outer + inner + card * 0.85 + coreFill) * uOpacity, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.06 + uReady * 0.45), alpha);
      }
    `,
  });

  const ringPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(DEPLOY_RING_RADIUS * 2.3, DEPLOY_RING_RADIUS * 2.3),
    ringMat,
  );
  ringPlane.rotation.x = -Math.PI / 2;
  group.add(ringPlane);

  const labelTex = createFloorLabelTexture("30.5 CM / 1.0 FT STANDOFF");
  const labelMat = new THREE.MeshBasicMaterial({
    map: labelTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.44), labelMat);
  labelMesh.rotation.x = -Math.PI / 2;
  labelMesh.position.set(0, 0.004, -DEPLOY_RING_RADIUS - 0.32);
  group.add(labelMesh);

  return { group, ringUniforms };
}

/* -------------------------------------------------------------------------- */
/*  Multi-Layer Custom GLSL Volumetric Flame + Rising Ember Particles         */
/* -------------------------------------------------------------------------- */

function createFireBeacon() {
  const group = new THREE.Group();
  group.visible = false;

  const flameUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };

  const makeFlameMaterial = (
    innerCol: number,
    outerCol: number,
    speed: number,
    turbulence: number,
    opacity: number,
  ) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: flameUniforms.uTime,
        uIntensity: flameUniforms.uIntensity,
        uInnerColor: { value: new THREE.Color(innerCol) },
        uOuterColor: { value: new THREE.Color(outerCol) },
        uSpeed: { value: speed },
        uTurb: { value: turbulence },
        uOpacity: { value: opacity },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uTurb;
        varying vec2 vUv;
        varying float vHeight;
        varying vec3 vNormal;
        varying vec3 vViewDir;

        void main() {
          vUv = uv;
          vec3 p = position;
          float h = clamp((p.y + 0.65) / 1.55, 0.0, 1.0);
          vHeight = h;

          float taper = mix(1.05, 0.06, pow(h, 1.25));
          p.xz *= taper;

          float t = uTime * uSpeed;
          float waveX = sin(h * 7.0 - t * 3.8 + p.z * 3.5) * 0.14 * h * uTurb;
          float waveZ = cos(h * 6.5 - t * 3.4 + p.x * 3.5) * 0.14 * h * uTurb;
          float flutter = sin(h * 13.0 - t * 7.2) * 0.045 * h * h * uTurb;
          p.x += waveX + flutter;
          p.z += waveZ - flutter;
          p.y += sin(t * 5.2 + p.x * 4.0) * 0.06 * h;

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uInnerColor;
        uniform vec3 uOuterColor;
        uniform float uSpeed;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vHeight;
        varying vec3 vNormal;
        varying vec3 vViewDir;

        void main() {
          float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 1.45);
          float streak = 0.5 + 0.5 * sin(vUv.x * 18.84 + vHeight * 7.5 - uTime * uSpeed * 4.5);
          float tipFade = 1.0 - smoothstep(0.62, 1.0, vHeight);
          float baseFade = smoothstep(0.0, 0.16, vHeight);

          vec3 col = mix(uInnerColor, uOuterColor, smoothstep(0.12, 0.85, vHeight + fresnel * 0.35));
          col *= 0.88 + 0.32 * streak;

          float alpha = tipFade * baseFade * (0.45 + 0.55 * (1.0 - fresnel * 0.5)) * uOpacity * uIntensity;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

  const baseFlameGeo = new THREE.SphereGeometry(0.56, 28, 24);
  baseFlameGeo.scale(1.0, 1.65, 1.0);

  const coreMesh = new THREE.Mesh(baseFlameGeo, makeFlameMaterial(0xfff7dd, 0xffa63b, 1.55, 0.72, 0.92));
  coreMesh.scale.set(0.56, 0.68, 0.56);
  coreMesh.position.y = 0.42;
  group.add(coreMesh);

  const midMesh = new THREE.Mesh(baseFlameGeo, makeFlameMaterial(0xffb84d, COLORS.ember, 1.25, 1.05, 0.72));
  midMesh.scale.set(0.92, 1.02, 0.92);
  midMesh.position.y = 0.62;
  group.add(midMesh);

  const outerMesh = new THREE.Mesh(baseFlameGeo, makeFlameMaterial(COLORS.ember, 0xc82208, 0.95, 1.35, 0.42));
  outerMesh.scale.set(1.24, 1.3, 1.24);
  outerMesh.position.y = 0.74;
  group.add(outerMesh);

  const poolMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: flameUniforms.uTime,
      uIntensity: flameUniforms.uIntensity,
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float r = length((vUv - 0.5) * 2.0);
        float glow = exp(-r * r * 3.6);
        float wave = smoothstep(0.06, 0.0, abs(r - mod(uTime * 0.55, 0.95))) * (1.0 - r) * 0.65;
        vec3 col = mix(vec3(1.0, 0.35, 0.12), vec3(1.0, 0.86, 0.52), glow);
        float alpha = clamp((glow * 0.68 + wave) * uIntensity, 0.0, 0.95);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), poolMat);
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.y = 0.018;
  group.add(poolMesh);

  const sparkCount = 56;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeeds = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    sparkSeeds[i * 3 + 0] = Math.random() * Math.PI * 2;
    sparkSeeds[i * 3 + 1] = 0.15 + Math.random() * 0.68;
    sparkSeeds[i * 3 + 2] = Math.random();
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffb36b,
    size: 0.11,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.Points(sparkGeo, sparkMat));

  const fireLight = new THREE.PointLight(0xff6b35, 0, 12.5, 1.5);
  fireLight.position.set(0, 1.15, 0);
  group.add(fireLight);

  function updateSparks(t: number, intensity: number) {
    const attr = sparkGeo.attributes.position as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    for (let i = 0; i < sparkCount; i++) {
      const a = sparkSeeds[i * 3 + 0];
      const rad = sparkSeeds[i * 3 + 1];
      const phase = (sparkSeeds[i * 3 + 2] + t * 0.52) % 1.0;
      const swirl = a + phase * 3.4;
      const r = rad * (1.0 - phase * 0.45) * (0.7 + 0.3 * Math.sin(t * 2.5 + a));
      pos[i * 3 + 0] = Math.cos(swirl) * r;
      pos[i * 3 + 1] = 0.15 + phase * 2.4;
      pos[i * 3 + 2] = Math.sin(swirl) * r;
    }
    attr.needsUpdate = true;
    sparkMat.opacity = 0.88 * intensity;
  }

  return { group, flameUniforms, fireLight, updateSparks };
}

/* -------------------------------------------------------------------------- */
/*  Luminous Animated GLSL Directional Guidance Trajectory Ribbon             */
/* -------------------------------------------------------------------------- */

function createGuidanceSystem() {
  const group = new THREE.Group();
  group.position.y = 0.022;

  const SEGMENTS = 44;
  const ribbonGeo = new THREE.BufferGeometry();
  const positions = new Float32Array((SEGMENTS + 1) * 2 * 3);
  const uvs = new Float32Array((SEGMENTS + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= SEGMENTS; i++) {
    const u = i / SEGMENTS;
    uvs[i * 4 + 0] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < SEGMENTS) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  ribbonGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  ribbonGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  ribbonGeo.setIndex(indices);

  const ribbonUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(COLORS.brand) },
    uOpacity: { value: 0.0 },
  };
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: ribbonUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float edgeMask = 1.0 - smoothstep(0.68, 1.0, across);
        float borderRail = smoothstep(0.14, 0.0, abs(across - 0.82)) * 0.55;

        float chevCoord = fract(vUv.x * 7.5 - uTime * 2.2 - across * 0.42);
        float chevron = smoothstep(0.0, 0.16, chevCoord) * (1.0 - smoothstep(0.22, 0.52, chevCoord));

        float endFade = smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
        float lum = (0.18 + chevron * 0.95) * edgeMask + borderRail;
        float alpha = clamp(lum * endFade * uOpacity, 0.0, 0.95);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.1 + chevron * 0.5), alpha);
      }
    `,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  group.add(ribbonMesh);

  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.42);
  arrowShape.lineTo(0.34, -0.22);
  arrowShape.lineTo(0.0, -0.08);
  arrowShape.lineTo(-0.34, -0.22);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({
    color: COLORS.brand,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const arrowHead = new THREE.Mesh(arrowGeo, arrowMat);
  group.add(arrowHead);

  const haloRingGeo = new THREE.RingGeometry(1.78, 1.92, 64);
  haloRingGeo.rotateX(-Math.PI / 2);
  const haloRingMat = new THREE.MeshBasicMaterial({
    color: COLORS.estop,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
  group.add(haloRing);

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const guidanceCurve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();

  function updateCurve(action: string, firePos: THREE.Vector3, isDangerousFire: boolean, t: number) {
    let showRibbon = false;
    let ribbonWidth = 0.44;
    let accentHex: number = COLORS.brand;
    let showHalo = false;
    let haloHex: number = COLORS.amber;

    const fx = firePos.x;
    const fz = firePos.z;
    const stopDist = Math.min(-2.4, fz + 0.95);

    if (action === "ESTOP_HALT") {
      showHalo = true;
      haloHex = COLORS.estop;
    } else if (action === "HOLD_PERSON_NEARBY") {
      showHalo = true;
      haloHex = COLORS.amber;
    } else if (action === "STOP_AND_DEPLOY_BLANKET") {
      showRibbon = true;
      ribbonWidth = 0.56;
      accentHex = COLORS.ember;
      p0.set(0, 0, -1.55);
      p1.set(0, 0, -2.05);
      p2.set(fx * 0.5, 0, Math.min(-2.55, (fz - 1.55) * 0.5));
      p3.set(fx * 0.9, 0, Math.min(-2.85, fz + 0.25));
      showHalo = true;
      haloHex = COLORS.ember;
    } else if (action === "MOVE_FORWARD") {
      showRibbon = true;
      accentHex = isDangerousFire ? COLORS.ember : COLORS.brand;
      p0.set(0, 0, -1.58);
      p1.set(0, 0, -2.5);
      p2.set(fx * 0.35, 0, stopDist * 0.72);
      p3.set(fx * 0.75, 0, stopDist);
    } else if (action === "APPROACH_LEFT") {
      showRibbon = true;
      accentHex = COLORS.ember;
      const tx = Math.min(-0.65, fx);
      p0.set(0, 0, -1.58);
      p1.set(-0.35, 0, -2.45);
      p2.set(tx * 0.72, 0, stopDist * 0.78);
      p3.set(tx, 0, stopDist);
    } else if (action === "APPROACH_RIGHT") {
      showRibbon = true;
      accentHex = COLORS.ember;
      const tx = Math.max(0.65, fx);
      p0.set(0, 0, -1.58);
      p1.set(0.35, 0, -2.45);
      p2.set(tx * 0.72, 0, stopDist * 0.78);
      p3.set(tx, 0, stopDist);
    } else if (action === "TURN_LEFT" || action === "INSPECT_SMOKE_LEFT") {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = action === "TURN_LEFT" ? COLORS.ember : COLORS.brand;
      p0.set(0.22, 0, -1.85);
      p1.set(-0.85, 0, -2.05);
      p2.set(-1.95, 0, -1.65);
      p3.set(-2.35, 0, -0.78);
    } else if (action === "TURN_RIGHT" || action === "INSPECT_SMOKE_RIGHT") {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = action === "TURN_RIGHT" ? COLORS.ember : COLORS.brand;
      p0.set(-0.22, 0, -1.85);
      p1.set(0.85, 0, -2.05);
      p2.set(1.95, 0, -1.65);
      p3.set(2.35, 0, -0.78);
    } else if (action === "AVOID_LEFT") {
      showRibbon = true;
      ribbonWidth = 0.48;
      accentHex = COLORS.amber;
      p0.set(0, 0, -1.58);
      p1.set(-2.15, 0, -2.05);
      p2.set(-2.35, 0, stopDist * 0.76);
      p3.set(Math.min(-0.3, fx), 0, stopDist);
    } else if (action === "AVOID_RIGHT") {
      showRibbon = true;
      ribbonWidth = 0.48;
      accentHex = COLORS.amber;
      p0.set(0, 0, -1.58);
      p1.set(2.15, 0, -2.05);
      p2.set(2.35, 0, stopDist * 0.76);
      p3.set(Math.max(0.3, fx), 0, stopDist);
    } else if (action === "BACK_UP_SLIGHTLY") {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = COLORS.amber;
      p0.set(0, 0, 1.55);
      p1.set(0, 0, 2.05);
      p2.set(0, 0, 2.65);
      p3.set(0, 0, 3.25);
    }

    if (showRibbon) {
      const posAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
      const halfW = ribbonWidth * 0.5;

      for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS;
        guidanceCurve.getPoint(u, tmpPt);
        guidanceCurve.getTangent(u, tmpTan);
        const nx = -tmpTan.z;
        const nz = tmpTan.x;
        const nLen = Math.hypot(nx, nz) || 1;
        const px = (nx / nLen) * halfW;
        const pz = (nz / nLen) * halfW;

        posAttr.setXYZ(i * 2, tmpPt.x - px, 0, tmpPt.z - pz);
        posAttr.setXYZ(i * 2 + 1, tmpPt.x + px, 0, tmpPt.z + pz);
      }
      posAttr.needsUpdate = true;

      guidanceCurve.getPoint(1.0, tmpPt);
      guidanceCurve.getTangent(1.0, tmpTan);
      arrowHead.position.set(tmpPt.x, 0.006, tmpPt.z);
      arrowHead.rotation.y = Math.atan2(-tmpTan.x, -tmpTan.z);

      ribbonUniforms.uColor.value.setHex(accentHex);
      arrowMat.color.setHex(accentHex);
      ribbonUniforms.uOpacity.value = 0.92;
      arrowMat.opacity = 0.92 * (0.75 + 0.25 * Math.sin(t * 5.0));
      ribbonMesh.visible = true;
      arrowHead.visible = true;
    } else {
      ribbonMesh.visible = false;
      arrowHead.visible = false;
      ribbonUniforms.uOpacity.value = 0;
      arrowMat.opacity = 0;
    }

    if (showHalo) {
      haloRing.visible = true;
      haloRingMat.color.setHex(haloHex);
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.0);
      haloRingMat.opacity = 0.35 + 0.45 * pulse;
      const sc = 1.0 + 0.04 * pulse;
      haloRing.scale.set(sc, 1, sc);
    } else {
      haloRing.visible = false;
    }
  }

  return { group, ribbonUniforms, updateCurve };
}

/* -------------------------------------------------------------------------- */
/*  Translucent Glowing Obstacle & Person Warning Pillars Pool                */
/* -------------------------------------------------------------------------- */

interface ObstacleSlot {
  group: THREE.Group;
  body: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  wire: THREE.LineSegments;
  wireMat: THREE.LineBasicMaterial;
  topRing: THREE.Mesh;
  topMat: THREE.MeshBasicMaterial;
  baseRing: THREE.Mesh;
  baseMat: THREE.MeshBasicMaterial;
  active: boolean;
  alpha: number;
  targetPos: THREE.Vector3;
  targetHeight: number;
  targetRadius: number;
  isPerson: boolean;
}

function createObstaclePillarPool(maxCount = 8) {
  const group = new THREE.Group();
  const pillars: ObstacleSlot[] = [];

  const cylGeo = new THREE.CylinderGeometry(0.42, 0.48, 1.0, 12, 1, true);
  cylGeo.translate(0, 0.5, 0);
  const topCapGeo = new THREE.RingGeometry(0.32, 0.43, 24);
  topCapGeo.rotateX(-Math.PI / 2);
  const baseRingGeo = new THREE.RingGeometry(0.5, 0.62, 28);
  baseRingGeo.rotateX(-Math.PI / 2);
  const edgeSourceGeo = new THREE.CylinderGeometry(0.43, 0.49, 1.0, 8);
  const edgeGeo = new THREE.EdgesGeometry(edgeSourceGeo);
  edgeSourceGeo.dispose();
  edgeGeo.translate(0, 0.5, 0);

  for (let i = 0; i < maxCount; i++) {
    const pGroup = new THREE.Group();
    pGroup.visible = false;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: COLORS.brand,
      emissive: new THREE.Color(COLORS.brand),
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.24,
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const body = new THREE.Mesh(cylGeo, bodyMat);
    pGroup.add(body);

    const wireMat = new THREE.LineBasicMaterial({
      color: COLORS.brand,
      transparent: true,
      opacity: 0.65,
    });
    const wire = new THREE.LineSegments(edgeGeo, wireMat);
    pGroup.add(wire);

    const topMat = new THREE.MeshBasicMaterial({
      color: COLORS.brand,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const topRing = new THREE.Mesh(topCapGeo, topMat);
    topRing.position.y = 1.0;
    pGroup.add(topRing);

    const baseMat = new THREE.MeshBasicMaterial({
      color: COLORS.brand,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const baseRing = new THREE.Mesh(baseRingGeo, baseMat);
    baseRing.position.y = 0.016;
    pGroup.add(baseRing);

    group.add(pGroup);
    pillars.push({
      group: pGroup,
      body,
      bodyMat,
      wire,
      wireMat,
      topRing,
      topMat,
      baseRing,
      baseMat,
      active: false,
      alpha: 0,
      targetPos: new THREE.Vector3(0, 0, -4),
      targetHeight: 1.5,
      targetRadius: 0.9,
      isPerson: false,
    });
  }

  function mapDetectionToWorld(
    det: TwinObstacleDetection,
    index: number,
    knownFrameW?: number,
  ) {
    const isPerson = det.label === "person";
    let bearingDeg: number | null = typeof det.bearing_deg === "number" ? det.bearing_deg : null;
    let distCm: number | null =
      typeof det.distance_cm === "number"
        ? det.distance_cm
        : typeof det.standoff_cm === "number"
          ? det.standoff_cm
          : null;

    const bbox = Array.isArray(det.bbox_xyxy) && det.bbox_xyxy.length === 4 ? det.bbox_xyxy : null;
    const center = Array.isArray(det.center_xy) && det.center_xy.length === 2 ? det.center_xy : null;
    const areaRatio = typeof det.area_ratio === "number" && det.area_ratio > 0 ? det.area_ratio : 0.08;

    if (bearingDeg === null && (center || bbox)) {
      const cx = center ? center[0] : bbox ? (bbox[0] + bbox[2]) * 0.5 : 320;
      let frameW = knownFrameW && knownFrameW > 1 ? knownFrameW : 640;

      if (bbox) {
        const bw = Math.max(1, bbox[2] - bbox[0]);
        const bh = Math.max(1, bbox[3] - bbox[1]);
        if (bbox[2] <= 1.05 && bbox[3] <= 1.05) {
          frameW = 1.0;
        } else if (!knownFrameW) {
          const estArea = (bw * bh) / clamp(areaRatio, 0.002, 0.98);
          if (estArea > 1400000) frameW = 1920;
          else if (estArea > 550000) frameW = 1280;
          else frameW = Math.max(640, bbox[2] * 1.05);
        }
      } else if (cx <= 1.0) {
        frameW = 1.0;
      }

      const dxNorm = clamp((cx / frameW - 0.5) * 2.0, -1.0, 1.0);
      bearingDeg = dxNorm * 32.5;
    }

    if (bearingDeg === null) {
      bearingDeg = (index % 2 === 0 ? -1 : 1) * (18 + index * 8);
    }

    if (distCm === null) {
      const prox = clamp(Math.sqrt(clamp(areaRatio, 0.01, 0.55)), 0.1, 0.74);
      distCm = isPerson ? clamp(165 - prox * 165, 36, 155) : clamp(150 - prox * 150, 32, 145);
    }

    const rad = THREE.MathUtils.degToRad(clamp(bearingDeg, -42, 42));
    const distUnits = clamp(-DEPLOY_RING_Z + ((distCm - 30.5) / 100) * 4.2, 2.35, 7.2);
    const x = clamp(Math.sin(rad) * distUnits, -5.2, 5.2);
    const z = -Math.cos(rad) * distUnits;

    const radiusScale = clamp(0.75 + Math.sqrt(areaRatio) * 1.15, 0.72, 1.45);
    const height = isPerson ? 2.35 : 1.38;
    return { x, z, height, radiusScale, isPerson };
  }

  function syncDetections(detections: TwinObstacleDetection[] | undefined, frameW?: number) {
    const list = Array.isArray(detections) ? detections.slice(0, maxCount) : [];
    for (let i = 0; i < maxCount; i++) {
      const slot = pillars[i];
      if (i < list.length) {
        const mapped = mapDetectionToWorld(list[i], i, frameW);
        slot.active = true;
        slot.isPerson = mapped.isPerson;
        slot.targetPos.set(mapped.x, 0, mapped.z);
        slot.targetHeight = mapped.height;
        slot.targetRadius = mapped.radiusScale;
      } else {
        slot.active = false;
      }
    }
  }

  function tick(dt: number, t: number) {
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      p.alpha = damp(p.alpha, p.active ? 1.0 : 0.0, 8.0, dt);
      if (p.alpha < 0.01) {
        p.group.visible = false;
        continue;
      }
      p.group.visible = true;
      p.group.position.x = damp(p.group.position.x, p.targetPos.x, 9.0, dt);
      p.group.position.z = damp(p.group.position.z, p.targetPos.z, 9.0, dt);

      const h = p.targetHeight * (0.65 + 0.35 * p.alpha);
      const r = p.targetRadius;
      p.body.scale.set(r, h, r);
      p.wire.scale.set(r, h, r);
      p.topRing.position.y = h;
      p.topRing.scale.set(r, 1, r);
      const pulse = 0.85 + 0.15 * Math.sin(t * 4.5 + i * 1.3);
      p.baseRing.scale.set(r * (1.0 + 0.06 * pulse), 1, r * (1.0 + 0.06 * pulse));

      const hex = p.isPerson ? COLORS.amber : COLORS.brand;
      p.bodyMat.color.setHex(hex);
      p.bodyMat.emissive.setHex(hex);
      p.wireMat.color.setHex(hex);
      p.topMat.color.setHex(hex);
      p.baseMat.color.setHex(hex);

      p.bodyMat.opacity = 0.22 * p.alpha * pulse;
      p.wireMat.opacity = 0.68 * p.alpha;
      p.topMat.opacity = 0.85 * p.alpha;
      p.baseMat.opacity = 0.82 * p.alpha * pulse;
    }
  }

  return { group, syncDetections, tick };
}

/* -------------------------------------------------------------------------- */
/*  Volumetric Photonic Ember / Studio Dust Particle Field (GPU-Efficient)    */
/* -------------------------------------------------------------------------- */

function createPhotonicMoteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.24, "rgba(255, 255, 255, 0.72)");
    grad.addColorStop(0.56, "rgba(255, 255, 255, 0.18)");
    grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createPhotonicEmberField(count = 90) {
  let seed = 0x5f3759df;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const baseX = new Float32Array(count);
  const baseY = new Float32Array(count);
  const baseZ = new Float32Array(count);
  const emberAngle = new Float32Array(count);
  const emberRadius = new Float32Array(count);
  const risePhase = new Float32Array(count);
  const speed = new Float32Array(count);
  const driftPhase = new Float32Array(count);
  const toneMix = new Float32Array(count);

  const coolBlue = new THREE.Color(COLORS.brand); // #0297DE
  const coolSilver = new THREE.Color(0xd8e8f5);
  const hotCantaloupe = new THREE.Color(COLORS.ember); // #FC734D
  const hotAmber = new THREE.Color(0xffb45e); // #FFB45E
  const coolCol = new THREE.Color();
  const hotCol = new THREE.Color();
  const curCol = new THREE.Color();

  for (let i = 0; i < count; i++) {
    // Spread serene micro-motes across the Apple Studio key-light volume
    const x = (rand() - 0.5) * 10.6;
    const y = 0.28 + rand() * 4.9;
    const z = -6.2 + rand() * 9.2;
    baseX[i] = x;
    baseY[i] = y;
    baseZ[i] = z;

    emberAngle[i] = rand() * Math.PI * 2;
    emberRadius[i] = 0.24 + rand() * 1.65;
    risePhase[i] = rand();
    speed[i] = 0.55 + rand() * 0.85;
    driftPhase[i] = rand() * Math.PI * 2;
    toneMix[i] = rand();

    positions[i * 3 + 0] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    coolCol.copy(coolBlue).lerp(coolSilver, toneMix[i] * 0.65);
    colors[i * 3 + 0] = coolCol.r;
    colors[i * 3 + 1] = coolCol.g;
    colors[i * 3 + 2] = coolCol.b;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("color", colAttr);

  const texture = createPhotonicMoteTexture();
  const material = new THREE.PointsMaterial({
    map: texture,
    vertexColors: true,
    size: 0.22,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  function tick(dt: number, t: number, fireHeat: number, firePos: THREE.Vector3, reducedMotion: boolean) {
    const heat = clamp(fireHeat, 0, 1);
    const heatEase = heat * heat * (3 - 2 * heat);
    const motionScale = reducedMotion ? 0.15 : 1.0;

    // Anchor target standoff/ember plume smoothly around fire position or deploy ring
    const plumeX = THREE.MathUtils.lerp(0, firePos.x, heatEase);
    const plumeZ = THREE.MathUtils.lerp(DEPLOY_RING_Z, firePos.z, heatEase);

    for (let i = 0; i < count; i++) {
      const sp = speed[i];
      const ph = driftPhase[i];
      const tm = toneMix[i];

      // Advance vertical rise faster when fire is active
      risePhase[i] = (risePhase[i] + dt * motionScale * (0.045 + heatEase * 0.34) * sp) % 1.0;
      const h = risePhase[i];

      // Serene key-light studio micro-mote drift
      const idleX = baseX[i] + Math.sin(t * 0.34 * sp + ph) * 0.36;
      const idleY = 0.26 + ((baseY[i] + t * 0.08 * sp * motionScale) % 5.05);
      const idleZ = baseZ[i] + Math.cos(t * 0.29 * sp + ph) * 0.32;

      // Briskly rising Cantaloupe & Amber embers spiraling around target standoff zone
      const swirl = emberAngle[i] + h * 3.4 + t * (0.55 + sp * 0.35) * motionScale;
      const rad = emberRadius[i] * (0.62 + 0.55 * (1.0 - h * 0.45)) * (0.85 + 0.15 * Math.sin(t * 2.1 + ph));
      const hotX = plumeX + Math.cos(swirl) * rad;
      const hotY = 0.14 + h * 4.35;
      const hotZ = plumeZ + Math.sin(swirl) * rad;

      positions[i * 3 + 0] = THREE.MathUtils.lerp(idleX, hotX, heatEase);
      positions[i * 3 + 1] = THREE.MathUtils.lerp(idleY, hotY, heatEase);
      positions[i * 3 + 2] = THREE.MathUtils.lerp(idleZ, hotZ, heatEase);

      // Smooth Pyro Blue/Silver -> Cantaloupe/Amber color transition + soft envelope shimmer
      coolCol.copy(coolBlue).lerp(coolSilver, tm * 0.65);
      hotCol.copy(hotCantaloupe).lerp(hotAmber, tm * 0.78);
      curCol.copy(coolCol).lerp(hotCol, heat);

      const edgeFade = Math.sin(h * Math.PI);
      const hotEnvelope = 0.35 + 0.65 * Math.pow(Math.max(0, edgeFade), 0.55);
      const shimmer = reducedMotion
        ? 0.85
        : 0.68 + 0.32 * Math.sin(t * (1.7 + heat * 3.6) + ph * 2.0);
      const lum = THREE.MathUtils.lerp(shimmer * 0.88, shimmer * hotEnvelope * 1.18, heatEase);

      colors[i * 3 + 0] = curCol.r * lum;
      colors[i * 3 + 1] = curCol.g * lum;
      colors[i * 3 + 2] = curCol.b * lum;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    material.size = 0.20 + heat * 0.085;
    material.opacity = 0.64 + heat * 0.28;
  }

  return { points, geometry, material, texture, tick };
}

/* -------------------------------------------------------------------------- */
/*  Imperative Three.js Controller                                            */
/* -------------------------------------------------------------------------- */

interface TwinController {
  update: (state: PyroBotTwinStatus | null) => void;
  setCameraPreset: (preset: TwinCameraPreset) => void;
  dispose: () => void;
}

function createTwinController(container: HTMLDivElement): TwinController | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "default",
    });
  } catch {
    return null;
  }

  const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  // Cap DPR at 1.5 to preserve <=70% GPU budget across multi-canvas studio views
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(COLORS.bg, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.bg);
  scene.fog = new THREE.FogExp2(COLORS.bg, 0.035);

  let envRT = buildStudioEnvironment(renderer);
  scene.environment = envRT.texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);

  const orbit: {
    azimuth: number;
    polar: number;
    radius: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    desiredAzimuth: number;
    desiredPolar: number;
    desiredRadius: number;
    desiredTargetX: number;
    desiredTargetY: number;
    desiredTargetZ: number;
    activePreset: TwinCameraPreset;
    dragging: boolean;
    lastX: number;
    lastY: number;
    pointerId: number | null;
    userTouched: boolean;
    idleSeconds: number;
    tween: gsap.core.Tween | null;
  } = {
    azimuth: CAMERA_PRESETS.hero.azimuth,
    polar: CAMERA_PRESETS.hero.polar,
    radius: CAMERA_PRESETS.hero.radius,
    targetX: CAMERA_PRESETS.hero.target.x,
    targetY: CAMERA_PRESETS.hero.target.y,
    targetZ: CAMERA_PRESETS.hero.target.z,
    desiredAzimuth: CAMERA_PRESETS.hero.azimuth,
    desiredPolar: CAMERA_PRESETS.hero.polar,
    desiredRadius: CAMERA_PRESETS.hero.radius,
    desiredTargetX: CAMERA_PRESETS.hero.target.x,
    desiredTargetY: CAMERA_PRESETS.hero.target.y,
    desiredTargetZ: CAMERA_PRESETS.hero.target.z,
    activePreset: "hero",
    dragging: false,
    lastX: 0,
    lastY: 0,
    pointerId: null,
    userTouched: false,
    idleSeconds: 2.4,
    tween: null,
  };

  /* ---- Studio Lighting Rig ---- */
  const hemiLight = new THREE.HemisphereLight(0x2c5c78, 0x03080c, 0.88);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xe6f5ff, 2.25);
  keyLight.position.set(5.5, 9.2, 4.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -8.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6fd4ff, 1.55);
  rimLight.position.set(-6.5, 4.8, -7.2);
  scene.add(rimLight);

  const cyanAccentLight = new THREE.PointLight(COLORS.brand, 2.5, 14, 1.6);
  cyanAccentLight.position.set(-3.6, 2.2, 2.2);
  scene.add(cyanAccentLight);

  /* ---- Stage, Rover, Deploy Ring, Fire, Guidance, Obstacles ---- */
  const stage = createStudioStage();
  scene.add(stage.group);

  const rover = createPyroBotRover();
  scene.add(rover.root);

  const targetRing = createDeployTargetRing();
  scene.add(targetRing.group);

  const fireBeacon = createFireBeacon();
  scene.add(fireBeacon.group);

  const guidance = createGuidanceSystem();
  scene.add(guidance.group);

  const obstaclePool = createObstaclePillarPool(8);
  scene.add(obstaclePool.group);

  const photonicField = createPhotonicEmberField(90);
  scene.add(photonicField.points);

  const live = {
    motorLeftPct: 0,
    motorRightPct: 0,
    smoothLeftPct: 0,
    smoothRightPct: 0,
    isDangerousFire: false,
    fireIntensity: 0,
    fireTargetPos: new THREE.Vector3(0, 0, DEPLOY_RING_Z),
    fireCurrentPos: new THREE.Vector3(0, 0, DEPLOY_RING_Z),
    action: "PATROL_CLEAR",
    readyToDeploy: false,
    manualStop: false,
    personClear: true,
    stm32Connected: false,
  };

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || container.clientWidth || 640));
    const h = Math.max(1, Math.floor(rect.height || container.clientHeight || 420));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", resize);

  function killCameraTween() {
    if (orbit.tween) {
      orbit.tween.kill();
      orbit.tween = null;
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    killCameraTween();
    orbit.dragging = true;
    orbit.userTouched = true;
    orbit.idleSeconds = 0;
    orbit.pointerId = e.pointerId;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    canvas.style.cursor = "grabbing";
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;

    orbit.desiredAzimuth -= dx * 0.0068;
    orbit.desiredPolar = clamp(orbit.desiredPolar - dy * 0.0058, 0.14, 1.44);
  }

  function onPointerUp(e: PointerEvent) {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    orbit.dragging = false;
    orbit.pointerId = null;
    canvas.style.cursor = "grab";
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    e.stopPropagation();
    killCameraTween();
    orbit.userTouched = true;
    orbit.idleSeconds = 0;
    orbit.desiredRadius = clamp(orbit.desiredRadius + e.deltaY * 0.0065, 4.2, 14.5);
  }

  function onDoubleClick() {
    setCameraPreset(orbit.activePreset);
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);

  function setCameraPreset(presetName: TwinCameraPreset) {
    const p = CAMERA_PRESETS[presetName] ?? CAMERA_PRESETS.hero;
    orbit.activePreset = presetName;
    orbit.userTouched = false;

    const shortestAzimuth = orbit.desiredAzimuth + normalizeAngleDelta(orbit.desiredAzimuth, p.azimuth);
    killCameraTween();

    if (reducedMotion) {
      orbit.desiredAzimuth = shortestAzimuth;
      orbit.desiredPolar = p.polar;
      orbit.desiredRadius = p.radius;
      orbit.desiredTargetX = p.target.x;
      orbit.desiredTargetY = p.target.y;
      orbit.desiredTargetZ = p.target.z;
      return;
    }

    orbit.tween = gsap.to(orbit, {
      desiredAzimuth: shortestAzimuth,
      desiredPolar: p.polar,
      desiredRadius: p.radius,
      desiredTargetX: p.target.x,
      desiredTargetY: p.target.y,
      desiredTargetZ: p.target.z,
      duration: 1.0,
      ease: "power3.inOut",
      onComplete: () => {
        orbit.tween = null;
      },
    });
  }

  function update(state: PyroBotTwinStatus | null) {
    if (!state) {
      live.motorLeftPct = 0;
      live.motorRightPct = 0;
      live.isDangerousFire = false;
      live.readyToDeploy = false;
      live.manualStop = false;
      live.personClear = true;
      live.stm32Connected = false;
      live.action = "PATROL_CLEAR";
      obstaclePool.syncDetections([]);
      return;
    }
    const nav = state.navigation;
    const safety = state.safety;

    live.motorLeftPct = clamp(Number(nav?.motor_left_pct) || 0, -100, 100);
    live.motorRightPct = clamp(Number(nav?.motor_right_pct) || 0, -100, 100);

    live.isDangerousFire = Boolean(nav?.is_dangerous_fire);
    live.action = String(nav?.action || "PATROL_CLEAR");
    live.readyToDeploy = Boolean(nav?.ready_to_deploy) || live.action === "STOP_AND_DEPLOY_BLANKET";
    live.manualStop = Boolean(safety?.manual_stop) || live.action === "ESTOP_HALT";
    live.personClear = nav?.person_clear !== false;
    live.stm32Connected = Boolean(safety?.stm32_bridge_connected);

    if (live.isDangerousFire) {
      const bearingDeg = clamp(Number(nav?.bearing_deg) || 0, -44, 44);
      const bearingRad = THREE.MathUtils.degToRad(bearingDeg);
      const standoffCm = clamp(nav?.standoff_cm != null ? Number(nav.standoff_cm) : 65, 18, 175);
      const distUnits = clamp(-DEPLOY_RING_Z + ((standoffCm - 30.5) / 100) * 4.3, 2.05, 7.6);
      const fx = clamp(Math.sin(bearingRad) * distUnits, -5.4, 5.4);
      const fz = -Math.cos(bearingRad) * distUnits;
      live.fireTargetPos.set(fx, 0, fz);
    }

    obstaclePool.syncDetections(state.obstacle_detections, state.frame_size?.[0]);
  }

  let rafId = 0;
  let disposed = false;
  let isInView = true;
  let isTabVisible = typeof document !== "undefined" ? document.visibilityState !== "hidden" : true;
  let contextLost = false;
  let lastNow = performance.now();
  let lastRenderMs = 0;
  let elapsed = 0;
  let sledSway = 0;
  const MIN_FRAME_MS = 22; // ~45 FPS max to keep laptop CPU/GPU <= 70%

  const lookTarget = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const ledTargetColor = new THREE.Color(COLORS.brand);
  const ledCurrentColor = new THREE.Color(COLORS.brand);

  function shouldRun() {
    return !disposed && isInView && isTabVisible && !contextLost;
  }

  function stopLoop() {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startLoop() {
    if (!shouldRun() || rafId !== 0) return;
    lastNow = performance.now();
    lastRenderMs = 0;
    rafId = window.requestAnimationFrame(animate);
  }

  let intersectionObserver: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined") {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const nextInView = Boolean(entry && (entry.isIntersecting || entry.intersectionRatio > 0));
        if (nextInView === isInView) return;
        isInView = nextInView;
        if (isInView) startLoop();
        else stopLoop();
      },
      { threshold: 0.01, rootMargin: "40px" },
    );
    intersectionObserver.observe(container);
  }

  function onVisibilityChange() {
    isTabVisible = document.visibilityState !== "hidden";
    if (isTabVisible) startLoop();
    else stopLoop();
  }
  document.addEventListener("visibilitychange", onVisibilityChange);

  function onContextLost(e: Event) {
    e.preventDefault();
    contextLost = true;
    stopLoop();
  }
  function onContextRestored() {
    contextLost = false;
    if (disposed) return;
    try {
      envRT.dispose();
      envRT = buildStudioEnvironment(renderer);
      scene.environment = envRT.texture;
    } catch {
      // Keep scene lights active if PMREM rebuild fails transiently
    }
    resize();
    startLoop();
  }
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  function animate(now: number) {
    rafId = 0;
    if (!shouldRun()) return;
    rafId = window.requestAnimationFrame(animate);

    // Smooth ~45 FPS cap to keep multi-canvas studio pages within <=70% CPU/GPU budget
    if (lastRenderMs > 0 && now - lastRenderMs < MIN_FRAME_MS) return;
    lastRenderMs = now;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    elapsed += reducedMotion ? dt * 0.25 : dt;

    /* 1. Wheel Spin & Subtle Suspension Dynamics */
    live.smoothLeftPct = damp(live.smoothLeftPct, live.manualStop ? 0 : live.motorLeftPct, 8.5, dt);
    live.smoothRightPct = damp(live.smoothRightPct, live.manualStop ? 0 : live.motorRightPct, 8.5, dt);

    const leftOmega = (live.smoothLeftPct / 100) * MAX_WHEEL_RAD_PER_SEC;
    const rightOmega = (live.smoothRightPct / 100) * MAX_WHEEL_RAD_PER_SEC;
    for (let i = 0; i < rover.leftWheels.length; i++) {
      rover.leftWheels[i].rotation.x -= leftOmega * dt;
    }
    for (let i = 0; i < rover.rightWheels.length; i++) {
      rover.rightWheels[i].rotation.x -= rightOmega * dt;
    }

    const avgThrust = (live.smoothLeftPct + live.smoothRightPct) * 0.005;
    const diffSteer = (live.smoothLeftPct - live.smoothRightPct) * 0.005;
    rover.bodyGroup.rotation.x = damp(rover.bodyGroup.rotation.x, avgThrust * 0.032, 6.0, dt);
    rover.bodyGroup.rotation.z = damp(rover.bodyGroup.rotation.z, -diffSteer * 0.025, 6.0, dt);
    rover.bodyGroup.position.y = reducedMotion
      ? 0
      : Math.sin(elapsed * 2.2) * 0.004 + Math.abs(avgThrust) * Math.sin(elapsed * 24.0) * 0.004;

    /* 2. AEGIS-DRAG Passive Rear Floor-Dragging Fire Blanket Physics (Zero Arm Motors) */
    const dragSpeed = clamp(Math.abs(avgThrust) + Math.abs(diffSteer) * 0.5, 0, 1);
    sledSway = damp(sledSway, clamp(-diffSteer * 0.24, -0.22, 0.22), 5.5, dt);
    const posAttr = rover.blanketGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const bx = rover.blanketBaseX[i];
      const by = rover.blanketBaseY[i];
      const bz = rover.blanketBaseZ[i];
      const u = clamp(bz / rover.blanketLen, 0, 1);
      const swayOffset = sledSway * u * u;
      const glideWave = reducedMotion
        ? 0
        : Math.sin(elapsed * (3.2 + dragSpeed * 9.5) - bz * 3.4 + bx * 1.1) *
          (0.004 + dragSpeed * 0.022) *
          Math.sin(u * Math.PI);
      posAttr.setX(i, bx + swayOffset);
      posAttr.setY(i, by + glideWave);
    }
    posAttr.needsUpdate = true;
    rover.rearSkidRail.position.x = sledSway;

    /* 3. Smooth Rover LED Light Bar & UNO Q Status Choreography */
    const ledPulse = reducedMotion ? 0.92 : 0.78 + 0.22 * Math.sin(elapsed * 4.2);
    let targetLedHex: number = COLORS.brand;
    let targetLedIntensity = 2.9 * ledPulse;

    if (live.manualStop) {
      targetLedHex = COLORS.estop;
      const blink = reducedMotion ? 1 : Math.sin(elapsed * 12.0) > 0 ? 1 : 0.28;
      targetLedIntensity = 3.3 * blink;
    } else if (!live.personClear) {
      targetLedHex = COLORS.amber;
      targetLedIntensity = 2.7 * ledPulse;
    } else if (live.isDangerousFire || live.readyToDeploy) {
      targetLedHex = COLORS.ember;
      targetLedIntensity = 3.2 * (reducedMotion ? 0.95 : 0.72 + 0.28 * Math.sin(elapsed * 8.5));
    }

    ledTargetColor.setHex(targetLedHex);
    ledCurrentColor.lerp(ledTargetColor, 1 - Math.exp(-8 * dt));

    rover.ledMat.color.copy(ledCurrentColor);
    rover.ledMat.emissive.copy(ledCurrentColor);
    rover.ledMat.emissiveIntensity = targetLedIntensity;
    rover.ledHaloMat.color.copy(ledCurrentColor);
    rover.lensRingMat.color.copy(ledCurrentColor);
    rover.lensRingMat.emissive.copy(ledCurrentColor);
    rover.unoMatrixMat.color.copy(ledCurrentColor);
    rover.unoMatrixMat.emissive.copy(ledCurrentColor);
    rover.unoMatrixMat.emissiveIntensity = 1.9 + 0.45 * ledPulse;
    rover.headlight.color.copy(ledCurrentColor);
    rover.fovUniforms.uColor.value.copy(ledCurrentColor);
    rover.fovUniforms.uTime.value = elapsed;

    // Physically depress the red mushroom E-STOP cap when manual_stop is engaged
    rover.estopCapGroup.position.y = damp(
      rover.estopCapGroup.position.y,
      live.manualStop ? 0.215 : 0.26,
      10.0,
      dt,
    );

    const statusHex = live.manualStop
      ? COLORS.estop
      : !live.personClear
        ? COLORS.amber
        : live.isDangerousFire
          ? COLORS.ember
          : live.stm32Connected
            ? COLORS.emerald
            : COLORS.brandBright;
    rover.statusLedMat.color.setHex(statusHex);
    rover.statusLedMat.emissive.setHex(statusHex);
    rover.statusLedMat.emissiveIntensity = 2.3 * (reducedMotion ? 0.9 : 0.65 + 0.35 * Math.sin(elapsed * 3.8));

    /* 4. Multi-Layer GLSL Volumetric Fire Beacon & Ember Light */
    live.fireIntensity = damp(live.fireIntensity, live.isDangerousFire ? 1.0 : 0.0, 5.5, dt);
    live.fireCurrentPos.x = damp(live.fireCurrentPos.x, live.fireTargetPos.x, 7.5, dt);
    live.fireCurrentPos.z = damp(live.fireCurrentPos.z, live.fireTargetPos.z, 7.5, dt);

    fireBeacon.flameUniforms.uTime.value = elapsed;
    fireBeacon.flameUniforms.uIntensity.value = live.fireIntensity;
    if (live.fireIntensity > 0.01) {
      fireBeacon.group.visible = true;
      fireBeacon.group.position.copy(live.fireCurrentPos);
      const sc = 0.72 + 0.28 * live.fireIntensity;
      fireBeacon.group.scale.set(sc, sc, sc);
      const flicker = reducedMotion
        ? 1.0
        : 1.0 + 0.18 * Math.sin(elapsed * 19.3) + 0.12 * Math.cos(elapsed * 31.7);
      fireBeacon.fireLight.intensity = 5.4 * live.fireIntensity * flicker;
      fireBeacon.updateSparks(elapsed, live.fireIntensity);
    } else {
      fireBeacon.group.visible = false;
      fireBeacon.fireLight.intensity = 0;
    }

    /* 5. Stage Shaders, 32 cm Target Ring, Guidance Ribbon & Obstacles */
    stage.gridUniforms.uTime.value = elapsed;
    stage.gridUniforms.uFireHeat.value = live.fireIntensity;
    stage.skyUniforms.uFireHeat.value = live.fireIntensity;

    targetRing.ringUniforms.uTime.value = elapsed;
    targetRing.ringUniforms.uReady.value = damp(
      targetRing.ringUniforms.uReady.value,
      live.readyToDeploy ? 1.0 : 0.0,
      6.0,
      dt,
    );
    const ringHex = live.manualStop
      ? COLORS.estop
      : live.readyToDeploy || live.isDangerousFire
        ? COLORS.ember
        : COLORS.brand;
    tmpColor.setHex(ringHex);
    targetRing.ringUniforms.uColor.value.lerp(tmpColor, 1 - Math.exp(-6 * dt));

    guidance.ribbonUniforms.uTime.value = elapsed;
    guidance.updateCurve(live.action, live.fireCurrentPos, live.isDangerousFire, elapsed);
    obstaclePool.tick(dt, elapsed);
    photonicField.tick(dt, elapsed, live.fireIntensity, live.fireCurrentPos, reducedMotion);

    /* 6. Damped Orbit Camera + Subtle Idle Cinematic Breathing Drift */
    if (orbit.dragging || orbit.tween) {
      orbit.idleSeconds = 0;
    } else {
      orbit.idleSeconds = Math.min(10, orbit.idleSeconds + dt);
    }
    const breathT = reducedMotion ? 0 : clamp((orbit.idleSeconds - 0.5) / 2.2, 0, 1);
    const breathBlend = breathT * breathT * (3 - 2 * breathT);
    const isOverhead = orbit.activePreset === "overhead";
    const idleAzimuthDrift = breathBlend * Math.sin(elapsed * 0.32) * (isOverhead ? 0.032 : 0.055);
    const idlePolarDrift = breathBlend * Math.sin(elapsed * 0.24 + 1.1) * (isOverhead ? 0.01 : 0.026);
    const idleRadiusDrift = breathBlend * Math.cos(elapsed * 0.19) * 0.055;

    const camLambda = reducedMotion ? 18.0 : 7.5;
    orbit.azimuth = damp(orbit.azimuth, orbit.desiredAzimuth + idleAzimuthDrift, camLambda, dt);
    orbit.polar = damp(orbit.polar, clamp(orbit.desiredPolar + idlePolarDrift, 0.14, 1.44), camLambda, dt);
    orbit.radius = damp(orbit.radius, clamp(orbit.desiredRadius + idleRadiusDrift, 4.2, 14.5), camLambda, dt);
    orbit.targetX = damp(orbit.targetX, orbit.desiredTargetX, camLambda, dt);
    orbit.targetY = damp(orbit.targetY, orbit.desiredTargetY, camLambda, dt);
    orbit.targetZ = damp(orbit.targetZ, orbit.desiredTargetZ, camLambda, dt);

    const sinPhi = Math.sin(orbit.polar);
    camera.position.set(
      orbit.targetX + orbit.radius * sinPhi * Math.sin(orbit.azimuth),
      orbit.targetY + orbit.radius * Math.cos(orbit.polar),
      orbit.targetZ + orbit.radius * sinPhi * Math.cos(orbit.azimuth),
    );
    lookTarget.set(orbit.targetX, orbit.targetY, orbit.targetZ);
    camera.lookAt(lookTarget);

    renderer.render(scene, camera);
  }

  startLoop();

  function dispose() {
    if (disposed) return;
    disposed = true;

    stopLoop();
    killCameraTween();

    if (intersectionObserver) {
      intersectionObserver.disconnect();
      intersectionObserver = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("resize", resize);

    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dblclick", onDoubleClick);

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    scene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.Points
      ) {
        const geo = obj.geometry;
        if (geo && !disposedGeos.has(geo)) {
          disposedGeos.add(geo);
          geo.dispose();
        }
        const matsArr = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of matsArr) {
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          for (const val of Object.values(m)) {
            if (val instanceof THREE.Texture && !disposedTexs.has(val)) {
              disposedTexs.add(val);
              val.dispose();
            }
          }
          m.dispose();
        }
      }
    });

    if (!disposedTexs.has(photonicField.texture)) {
      disposedTexs.add(photonicField.texture);
      photonicField.texture.dispose();
    }
    if (!disposedGeos.has(photonicField.geometry)) {
      disposedGeos.add(photonicField.geometry);
      photonicField.geometry.dispose();
    }
    if (!disposedMats.has(photonicField.material)) {
      disposedMats.add(photonicField.material);
      photonicField.material.dispose();
    }

    envRT.dispose();
    renderer.dispose();
    if (canvas.parentNode === container) {
      container.removeChild(canvas);
    }
  }

  return { update, setCameraPreset, dispose };
}

/* -------------------------------------------------------------------------- */
/*  React Component                                                           */
/* -------------------------------------------------------------------------- */

export function PyroBotTwin3D({ status, cameraPreset = "hero", className }: PyroBotTwin3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TwinController | null>(null);
  const initialStatusRef = useRef<PyroBotTwinStatus | null>(status);
  const initialPresetRef = useRef<TwinCameraPreset>(cameraPreset);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const ctrl = createTwinController(mount);
    if (!ctrl) {
      mount.innerHTML =
        '<div style="display:flex;height:100%;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:monospace;font-size:12px;color:#94a3b8;">WebGL viewport unavailable in this browser session.</div>';
      return () => {
        mount.innerHTML = "";
      };
    }
    controllerRef.current = ctrl;
    if (initialStatusRef.current) {
      ctrl.update(initialStatusRef.current);
    }
    if (initialPresetRef.current !== "hero") {
      ctrl.setCameraPreset(initialPresetRef.current);
    }
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    initialStatusRef.current = status;
    controllerRef.current?.update(status);
  }, [status]);

  const didMountPresetRef = useRef(false);
  useEffect(() => {
    initialPresetRef.current = cameraPreset;
    if (!didMountPresetRef.current) {
      didMountPresetRef.current = true;
      return;
    }
    controllerRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  return (
    <div
      className={cn(
        "relative h-[420px] w-full overflow-hidden rounded-2xl border border-white/[0.12] bg-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_18px_42px_-24px_rgba(0,0,0,0.92)]",
        className,
      )}
    >
      <div ref={mountRef} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-ember/35 bg-[#02070a]/75 px-3 py-1 font-mono text-[10.5px] font-semibold text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] backdrop-blur-xl">
        <span className="size-1.5 rounded-full bg-ember" />
        <span>AEGIS-DRAG Passive Fire Blanket · Zero Arm Motors</span>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#02070a]/70 px-3 py-1 font-mono text-[10.5px] text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl">
        <span>Drag to orbit</span>
        <span className="text-ink-3">·</span>
        <span>Scroll to zoom</span>
        <span className="text-ink-3">·</span>
        <span>Double-click reset</span>
      </div>
    </div>
  );
}
