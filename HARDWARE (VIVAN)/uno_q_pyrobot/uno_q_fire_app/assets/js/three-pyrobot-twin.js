import * as THREE from "three";

/**
 * PyroBot 3D Digital Twin — Photorealistic Offline Real-Hardware Module
 *
 * Contract:
 *   export function initRobotTwin(container)
 *   -> { update(state), setCameraPreset(preset), dispose() }
 *
 * 100% offline: uses only core Three.js (`import * as THREE from "three"`)
 * with real built PyroBot hardware geometry (Freenove 4WD dual-deck chassis,
 * Qualcomm Arduino UNO Q with animated blue LED matrix, crimson-red 3D-printed
 * side trusses, twin 39° perforated silver aluminum struts, soaring 3×5 red
 * aerial lattice rack, inclined beige USB-C power bank, ribbed USB-C hub,
 * elevated Logitech C925e webcam with emerald status LED, and signature front
 * bright safety-yellow woven fire blanket canopy), PMREM studio softbox IBL,
 * ACESFilmicToneMapping, anti-aliased GLSL radar floor, volumetric GLSL flame
 * + embers, animated trajectory ribbon, obstacle/person pillars, damped pointer
 * orbit/zoom, and optional window.gsap camera presets.
 */

const COLORS = {
  bg: 0x02070a,
  floor: 0x040b10,
  brand: 0x0297de,
  brandBright: 0x45c8ff,
  unoBlue: 0x16a8ff,
  ember: 0xfc734d,
  amber: 0xf59e0b,
  estop: 0xe5484d,
  emerald: 0x22d3a8,
  camGreenLed: 0x1eff6a,
  gunmetal: 0x1a2630,
  titanium: 0x627786,
  silver: 0xd8e3ec,
  machinedAlum: 0xcfd6de,
  brass: 0xd6ad50,
  freenoveYellow: 0xf4c41c,
  batteryBlue: 0x1d70d8,
  safetyYellow: 0xf5c400,
  estopCrimson: 0xd91c24,
  plaCrimson: 0xc81e24,
  powerBankBeige: 0xddd0bc,
  usbHubCharcoal: 0x1a1e24,
  pdOrange: 0xd85722,
  blanketYellow: 0xf6df34,
};

// True-to-life 1 world unit = 10 cm. Floor = Y = 0.0.
// Rover faces -Z (forward), +X is rover right, -X is rover left, +Y is up.
// Calibrated 0.25 ft (8.2 cm) stop target sits cleanly 8.2 cm ahead of the
// front yellow fire blanket canopy tip (z = -2.85 -> target ring center -3.65).
const DEPLOY_RING_Z = -3.65;
const DEPLOY_RING_RADIUS = 0.82;
const STANDOFF_TARGET_CM = 8.2;
const MAX_WHEEL_RAD_PER_SEC = 14.0;
const WHEEL_RADIUS = 0.325;

const CAMERA_PRESETS = {
  hero: {
    azimuth: 2.08,
    polar: 1.07,
    radius: 9.45,
    target: { x: 0.0, y: 1.24, z: -0.32 },
  },
  chase: {
    azimuth: 0.0,
    polar: 0.96,
    radius: 9.25,
    target: { x: 0.0, y: 1.32, z: -1.15 },
  },
  overhead: {
    azimuth: 0.0,
    polar: 0.14,
    radius: 12.6,
    target: { x: 0.0, y: 0.15, z: -0.75 },
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function normalizeAngleDelta(from, to) {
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

function createContactShadowTexture() {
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

function createUnoQPcbTexture() {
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

function createUnoQMatrixTexture() {
  const w = 130;
  const h = 80;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function draw(phase = 0) {
    if (!ctx) return;
    ctx.fillStyle = "#040a11";
    ctx.fillRect(0, 0, w, h);
    const cols = 13;
    const rows = 8;
    const dx = w / cols;
    const dy = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wave = Math.sin(c * 0.58 - phase * 2.4) * 2.1 + 3.5;
        const dist = Math.abs(r - wave);
        const cornerBeacon = (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
        const pulseBar = r === rows - 1 && Math.floor(phase * 4) % cols === c;
        const lit = dist < 1.25 || cornerBeacon || pulseBar;
        const core = dist < 0.6 || cornerBeacon || pulseBar;
        ctx.fillStyle = core ? "#ffffff" : lit ? "#7dd3fc" : "#11212f";
        ctx.beginPath();
        ctx.arc((c + 0.5) * dx, (r + 0.5) * dy, core ? 3.2 : lit ? 2.5 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    tex.needsUpdate = true;
  }

  draw(0);
  return { texture: tex, draw };
}

function createPlaLayerBumpTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, size, size);
    // Fine horizontal FDM 3D-printed PLA layer lines
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "#9c9c9c" : "#6b6b6b";
      ctx.fillRect(0, y, size, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  return tex;
}

function createPowerBankTexture() {
  const w = 384;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Warm alabaster / beige satin shell (#DDD0BC) matching real inclined power bank
    const bodyGrad = ctx.createLinearGradient(0, 0, w, h);
    bodyGrad.addColorStop(0, "#e5dac8");
    bodyGrad.addColorStop(0.5, "#ddd0bc");
    bodyGrad.addColorStop(1, "#cfc0a8");
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle upper frosted-smoke translucent regulatory band (visible in frame_06)
    const bandGrad = ctx.createLinearGradient(0, 24, 0, 224);
    bandGrad.addColorStop(0, "rgba(182, 168, 150, 0.34)");
    bandGrad.addColorStop(0.65, "rgba(148, 136, 122, 0.42)");
    bandGrad.addColorStop(1, "rgba(218, 205, 186, 0.05)");
    ctx.fillStyle = bandGrad;
    ctx.fillRect(14, 20, w - 28, 210);

    // Subtle burnt-orange accent line & FCC / CE / UKCA icons
    ctx.fillStyle = "rgba(202, 92, 42, 0.72)";
    ctx.fillRect(46, 86, 136, 7);

    ctx.fillStyle = "rgba(148, 72, 42, 0.72)";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("FC", 46, 68);
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("CE", 92, 68);
    ctx.font = "bold 15px sans-serif";
    ctx.fillText("UK", 136, 60);
    ctx.fillText("CA", 136, 74);

    // Fine regulatory spec micro-text rows
    ctx.fillStyle = "rgba(104, 92, 80, 0.42)";
    for (let row = 0; row < 10; row++) {
      const y = 108 + row * 11;
      const lineW = row % 3 === 0 ? 276 : row % 2 === 0 ? 250 : 216;
      ctx.fillRect(46, y, lineW, 3.2);
    }

    // Subtle matte seam perimeter bevel
    ctx.strokeStyle = "rgba(122, 108, 90, 0.25)";
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createUsbHubTextures() {
  const w = 128;
  const h = 256;
  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dCtx = diffCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext("2d");

  if (dCtx && bCtx) {
    dCtx.fillStyle = "#181c22";
    dCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = "#505050";
    bCtx.fillRect(0, 0, w, h);

    // Extruded ribbed-aluminum parallel cooling fins running lengthwise
    for (let x = 8; x < w - 8; x += 8) {
      const dg = dCtx.createLinearGradient(x, 0, x + 8, 0);
      dg.addColorStop(0, "#101419");
      dg.addColorStop(0.45, "#2c333d");
      dg.addColorStop(1, "#12161c");
      dCtx.fillStyle = dg;
      dCtx.fillRect(x, 12, 7, h - 24);

      const bg = bCtx.createLinearGradient(x, 0, x + 8, 0);
      bg.addColorStop(0, "#242424");
      bg.addColorStop(0.5, "#e8e8e8");
      bg.addColorStop(1, "#242424");
      bCtx.fillStyle = bg;
      bCtx.fillRect(x, 12, 7, h - 24);
    }

    // Subtle end bevel caps
    dCtx.fillStyle = "#11151b";
    dCtx.fillRect(0, 0, w, 14);
    dCtx.fillRect(0, h - 14, w, 14);
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bumpMap };
}

function createYellowFireBlanketTextures() {
  const size = 512;
  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = size;
  diffCanvas.height = size;
  const ctx = diffCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  if (ctx && bCtx) {
    // Rich bright safety-yellow woven fiberglass / microfiber base (#F6DF34)
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "#fae746");
    grad.addColorStop(0.45, "#f6df34");
    grad.addColorStop(0.8, "#edd224");
    grad.addColorStop(1, "#f4dd2e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = "#7c7c7c";
    bCtx.fillRect(0, 0, size, size);

    // Fine dual-axis woven fiberglass / microfiber crosshatch threads
    for (let i = 0; i < size; i += 4) {
      const shade = (i / 4) % 2 === 0 ? "rgba(186, 152, 12, 0.14)" : "rgba(255, 250, 175, 0.16)";
      ctx.fillStyle = shade;
      ctx.fillRect(i, 0, 2, size);
      ctx.fillRect(0, i, size, 2);

      bCtx.fillStyle = (i / 4) % 2 === 0 ? "#a4a4a4" : "#5e5e5e";
      bCtx.fillRect(i, 0, 2, size);
      bCtx.fillStyle = (i / 4) % 2 === 0 ? "#969696" : "#686868";
      bCtx.fillRect(0, i, size, 2);
    }

    // Deterministic plush microfiber terry micro-grain (no Math.random jitter)
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let n = 0; n < 4200; n++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const r = 1 + rand() * 2.2;
      const bright = rand() > 0.48;
      ctx.fillStyle = bright ? "rgba(255, 252, 194, 0.16)" : "rgba(176, 142, 14, 0.13)";
      ctx.fillRect(px, py, r, r);
      bCtx.fillStyle = bright ? "rgba(220, 220, 220, 0.28)" : "rgba(65, 65, 65, 0.28)";
      bCtx.fillRect(px, py, r, r);
    }

    // Subtle tonal overlock stitched perimeter hem along cloth borders
    ctx.strokeStyle = "rgba(196, 162, 16, 0.48)";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);
    ctx.strokeStyle = "rgba(155, 125, 10, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(13, 13, size - 26, size - 26);
    ctx.setLineDash([]);
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  for (const tex of [map, bumpMap]) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

function createEstopCollarTexture() {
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

function createFloorLabelTexture(text, accentHex = "#0297de") {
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

function buildStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030a0f);

  const makePanel = (
    color,
    intensity,
    w,
    h,
    pos,
    rot,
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

        // Concentric polar range rings + radial spokes aligned to 0.25 ft (8.2 cm) stop target
        float r = length(vPos.xz);
        float fwR = max(fwidth(r) * 1.45, 0.016);
        float ring3 = 1.0 - smoothstep(0.0, fwR, abs(r - 3.65));
        float ring6 = 1.0 - smoothstep(0.0, fwR, abs(r - 6.6));
        float ring9 = 1.0 - smoothstep(0.0, fwR, abs(r - 9.6));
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

/**
 * Exact laser-cut Freenove 4WD acrylic deck silhouette from hero-site buildRobot.ts,
 * scaled 10× (1 world unit = 10 cm) and mapped so -Z is forward.
 */
function createFreenoveDeckGeometry(isUpper) {
  const shape = new THREE.Shape();
  // After rotateX(-PI/2), shape (x, y) maps to world (x, 0, -y).
  // buildRobot.ts uses +Z forward -> passing [x * 10, z_robot * 10] puts front at -Z!
  const pt = (x, zRobot) => [x * 10, zRobot * 10];

  const pts = isUpper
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

  const addSlot = (cx, czRobot, w, d) => {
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
function createWheelAssembly(isLeft, mats) {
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

/**
 * Signature crimson-red 3D-printed side truss plate silhouette (#C81E24):
 * Spans z = -0.45 to +1.14, bottom y = 0.72, front top y = 1.42, rear top y = 2.28,
 * with the 2 iconic polygonal/rectangular cutouts per side.
 */
function createSideTrussGeometry() {
  const shape = new THREE.Shape();
  // Shape (x, y) maps via rotateY(-PI/2) directly to world (+Z, +Y).
  shape.moveTo(-0.45, 0.72);
  shape.lineTo(1.14, 0.72);
  shape.lineTo(1.14, 2.28);
  shape.lineTo(1.04, 2.28);
  shape.lineTo(-0.40, 1.44);
  shape.lineTo(-0.45, 1.42);
  shape.closePath();

  // Cutout 1: iconic front-mid trapezoidal window below the crossbar structural rail
  const holeFront = new THREE.Path();
  holeFront.moveTo(-0.24, 0.88);
  holeFront.lineTo(-0.24, 1.24);
  holeFront.lineTo(0.36, 1.42);
  holeFront.lineTo(0.36, 0.88);
  holeFront.closePath();
  shape.holes.push(holeFront);

  // Cutout 2: iconic rear tall vertical rectangular/slotted window
  const holeRear = new THREE.Path();
  holeRear.moveTo(0.58, 0.88);
  holeRear.lineTo(0.58, 1.66);
  holeRear.lineTo(0.94, 1.84);
  holeRear.lineTo(0.94, 0.88);
  holeRear.closePath();
  shape.holes.push(holeRear);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.translate(0, 0, -0.026);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Pillow-rounded rectangular slab for power bank & Logitech C925e wide-bar body */
function createRoundedSlabGeometry(width, height, depth, radius) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.48, hh * 0.48);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  s.closePath();

  const bevel = Math.min(0.018, depth * 0.12);
  const innerDepth = Math.max(0.01, depth - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  return geo;
}

/**
 * Signature front bright safety-yellow woven fire blanket canopy:
 * Protrudes forward (-Z: z = -1.02 to -2.85, x = ±0.98, top y = 1.20) beneath
 * the elevated webcam, draping cleanly over the boxy forward canopy, down both
 * vertical side skirts, and cascading forward in soft realistic folds onto the floor.
 */
function createYellowBlanketCanopyGeometry() {
  const segX = 48;
  const segZ = 44;
  const stride = segX + 1;
  const vertCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const baseY = new Float32Array(vertCount);
  const baseZ = new Float32Array(vertCount);
  const flutterWeights = new Float32Array(vertCount);
  const indices = [];

  const sideStart = 0.58;
  const topY = 1.20;
  const floorY = 0.024;

  let ptr = 0;
  for (let iv = 0; iv <= segZ; iv++) {
    const t = iv / segZ; // 0 = rear tuck (-1.02), 0.52 = front brow (-2.08), 1.0 = floor tip (-2.85)
    for (let iu = 0; iu <= segX; iu++) {
      const s = (iu / segX) * 2.0 - 1.0; // -1 (left hem) .. +1 (right hem)
      const absS = Math.abs(s);
      const signS = s < 0 ? -1 : 1;
      const u = clamp((absS - sideStart) / (1.0 - sideStart), 0, 1);

      // Longitudinal profile along canopy top & front floor cascade
      let zBase;
      let yProfile;
      let frontFrac = 0;

      if (t < 0.05) {
        // Clean rear tuck right in front of the webcam pedestal
        const tr = t / 0.05;
        zBase = -1.02 - tr * 0.04;
        yProfile = 1.05 + (topY - 1.05) * Math.sin(tr * Math.PI * 0.5);
      } else if (t <= 0.52) {
        // Gently pillowed boxy top crown
        const tt = (t - 0.05) / 0.47;
        zBase = -1.06 - tt * 1.02; // -> -2.08 at brow
        const crownArch = Math.sin(tt * Math.PI) * 0.012;
        const centerDip = -Math.cos(clamp(absS / sideStart, 0, 1) * Math.PI * 0.5) * 0.008 * Math.sin(tt * Math.PI);
        yProfile = topY + crownArch + centerDip;
      } else {
        // Smooth gravity cascade off the front brow down onto the studio floor
        frontFrac = (t - 0.52) / 0.48;
        zBase = -2.08 - 0.77 * Math.pow(frontFrac, 0.92); // -> -2.85 at floor edge
        yProfile = floorY + (topY - floorY) * Math.pow(1.0 - frontFrac, 1.38);
      }

      // Transverse profile: flat crown across |s| <= sideStart, draping down vertical skirts
      let xAbs;
      if (u <= 0) {
        xAbs = (absS / sideStart) * 0.90;
      } else {
        // Soft rounded shoulder rolling cleanly out to x = ±0.98 with gentle hem flare
        xAbs = 0.90 + 0.08 * Math.sin(u * Math.PI * 0.5) + 0.04 * u * u;
      }

      // Natural outward splay & corner gathering as cloth cascades forward onto the floor
      const floorFlare = 1.0 + 0.11 * Math.pow(frontFrac, 1.15) * (0.4 + 0.6 * u);
      xAbs *= floorFlare;

      // Subtle vertical cloth ripples down the hanging left/right side skirts
      const sideRipple =
        Math.sin(t * 15.0 + (signS > 0 ? 0.4 : 2.1)) * 0.022 * Math.pow(u, 1.25) * (1.0 - 0.35 * frontFrac);
      const x = signS * (xAbs + sideRipple);

      // Vertical side skirt drape attenuating cleanly into the floor cascade
      const sideDropSpan = Math.max(0, yProfile - floorY);
      const skirtDrop = sideDropSpan * 0.80 * Math.pow(u, 1.12) * (1.0 - 0.58 * Math.pow(frontFrac, 0.85));
      let y = yProfile - skirtDrop;

      // Sculptural realistic fabric drapery pleats cascading down the front onto the floor
      const foldMask = Math.sin(frontFrac * Math.PI * 0.86) * (0.042 + 0.036 * frontFrac);
      const pleatWave =
        Math.sin(s * 8.6 + 0.45) * 0.52 +
        Math.cos(s * 14.8 - frontFrac * 2.4) * 0.28 +
        Math.sin(s * 4.4 - 0.55) * 0.24;
      y = Math.max(floorY, y + pleatWave * foldMask);
      const z = zBase - pleatWave * foldMask * 0.72 - Math.pow(frontFrac, 2.0) * (1.0 - absS * 0.35) * 0.04;

      // Slight organic wavy lower hem along side skirts
      const hemWave = Math.sin(t * 19.0 + signS * 1.1) * 0.025 * Math.pow(u, 2.0) * (1.0 - frontFrac);
      y = Math.max(floorY, y + hemWave);

      positions[ptr * 3 + 0] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;
      baseY[ptr] = y;
      baseZ[ptr] = z;

      // Only hanging side skirt hems & forward cascading skirt flutter softly in airflow
      flutterWeights[ptr] = clamp(Math.pow(u, 1.7) * 0.65 + Math.pow(frontFrac, 1.25) * 0.85, 0, 1);

      uvs[ptr * 2 + 0] = iu / segX;
      uvs[ptr * 2 + 1] = t;
      ptr++;
    }
  }

  for (let iv = 0; iv < segZ; iv++) {
    for (let iu = 0; iu < segX; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return { geo, baseY, baseZ, flutterWeights };
}

function createPyroBotRover() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const carbonTex = createCarbonTextures();
  const plaBumpTex = createPlaLayerBumpTexture();
  const contactTex = createContactShadowTexture();
  const pcbTex = createUnoQPcbTexture();
  const unoMatrix = createUnoQMatrixTexture();
  const powerBankTex = createPowerBankTexture();
  const usbHubTex = createUsbHubTextures();
  const yellowBlanketTex = createYellowFireBlanketTextures();
  const estopCollarTex = createEstopCollarTexture();

  const mats = {
    acrylicDeck: new THREE.MeshPhysicalMaterial({
      color: 0x0e1319,
      map: carbonTex.map,
      bumpMap: carbonTex.bumpMap,
      bumpScale: 0.004,
      roughnessMap: carbonTex.roughnessMap,
      metalness: 0.12,
      roughness: 0.34,
      clearcoat: 0.62,
      clearcoatRoughness: 0.16,
      reflectivity: 0.72,
    }),
    acrylicEdge: new THREE.MeshStandardMaterial({
      color: 0x3b4a5c,
      emissive: new THREE.Color(0x101c28),
      emissiveIntensity: 0.18,
      metalness: 0.28,
      roughness: 0.22,
    }),
    // Signature satin crimson-red 3D-printed PLA (#C81E24)
    plaCrimson: new THREE.MeshPhysicalMaterial({
      color: COLORS.plaCrimson,
      bumpMap: plaBumpTex,
      bumpScale: 0.0045,
      metalness: 0.05,
      roughness: 0.42,
      clearcoat: 0.22,
      clearcoatRoughness: 0.46,
    }),
    // Perforated brushed silver machined aluminum struts (#CFD6DE)
    machinedAlum: new THREE.MeshStandardMaterial({
      color: COLORS.machinedAlum,
      metalness: 0.88,
      roughness: 0.24,
    }),
    holeRecess: new THREE.MeshStandardMaterial({
      color: 0x0b1016,
      metalness: 0.3,
      roughness: 0.85,
    }),
    // Warm-alabaster / beige USB-C power bank (#DDD0BC)
    powerBankShell: new THREE.MeshPhysicalMaterial({
      color: COLORS.powerBankBeige,
      metalness: 0.04,
      roughness: 0.38,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
    }),
    powerBankFace: new THREE.MeshPhysicalMaterial({
      map: powerBankTex,
      metalness: 0.04,
      roughness: 0.36,
      clearcoat: 0.32,
      clearcoatRoughness: 0.3,
    }),
    // Black ribbed-aluminum USB-C hub dongle (#1A1E24)
    usbHubBody: new THREE.MeshStandardMaterial({
      color: COLORS.usbHubCharcoal,
      map: usbHubTex.map,
      bumpMap: usbHubTex.bumpMap,
      bumpScale: 0.016,
      metalness: 0.78,
      roughness: 0.32,
    }),
    pdOrangeCable: new THREE.MeshStandardMaterial({
      color: COLORS.pdOrange,
      metalness: 0.06,
      roughness: 0.46,
    }),
    usbBlackCable: new THREE.MeshStandardMaterial({
      color: 0x12161c,
      metalness: 0.08,
      roughness: 0.56,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      color: COLORS.gunmetal,
      metalness: 0.84,
      roughness: 0.3,
    }),
    darkArmor: new THREE.MeshStandardMaterial({
      color: 0x10161d,
      metalness: 0.55,
      roughness: 0.38,
    }),
    webcamMatte: new THREE.MeshStandardMaterial({
      color: 0x15191f,
      metalness: 0.18,
      roughness: 0.46,
    }),
    webcamVisor: new THREE.MeshPhysicalMaterial({
      color: 0x070a0f,
      metalness: 0.14,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.96,
    }),
    camGreenLed: new THREE.MeshStandardMaterial({
      color: COLORS.camGreenLed,
      emissive: new THREE.Color(COLORS.camGreenLed),
      emissiveIntensity: 3.4,
      roughness: 0.15,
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
      color: COLORS.unoBlue,
      emissive: new THREE.Color(COLORS.unoBlue),
      emissiveMap: unoMatrix.texture,
      emissiveIntensity: 2.5,
      roughness: 0.22,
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
      emissiveIntensity: 2.8,
      roughness: 0.16,
      metalness: 0.1,
    }),
    statusLed: new THREE.MeshStandardMaterial({
      color: COLORS.emerald,
      emissive: new THREE.Color(COLORS.emerald),
      emissiveIntensity: 2.6,
      roughness: 0.2,
    }),
    // Signature bright safety-yellow woven fiberglass / microfiber fire blanket (#F6DF34)
    yellowBlanket: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: yellowBlanketTex.map,
      bumpMap: yellowBlanketTex.bumpMap,
      bumpScale: 0.015,
      metalness: 0.02,
      roughness: 0.84,
      sheen: 0.36,
      sheenColor: new THREE.Color(0xfff59d),
      sheenRoughness: 0.72,
      side: THREE.DoubleSide,
    }),
  };

  // Grounded contact AO shadow discs under both the 4WD wheelbase and front yellow blanket canopy
  const aoMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const aoDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.65), aoMat);
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.set(0, 0.009, 0.02);
  root.add(aoDisc);

  const canopyAoDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 2.45),
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  canopyAoDisc.rotation.x = -Math.PI / 2;
  canopyAoDisc.position.set(0, 0.009, -1.96);
  root.add(canopyAoDisc);

  /* ======================================================================== */
  /*  1. Freenove 4WD Black Dual-Deck Acrylic Base (FNK0041)                  */
  /* ======================================================================== */
  const lowerDeck = new THREE.Mesh(createFreenoveDeckGeometry(false), [mats.acrylicDeck, mats.acrylicEdge]);
  lowerDeck.position.y = 0.58;
  lowerDeck.castShadow = true;
  lowerDeck.receiveShadow = true;
  bodyGroup.add(lowerDeck);

  const upperDeck = new THREE.Mesh(createFreenoveDeckGeometry(true), [mats.acrylicDeck, mats.acrylicEdge]);
  upperDeck.position.y = 1.045;
  upperDeck.castShadow = true;
  upperDeck.receiveShadow = true;
  bodyGroup.add(upperDeck);

  // Under-chassis dark anodized motor cross-cradles clamping TT motors to lower deck
  for (const cz of [-0.64, 0.66]) {
    const crossWeb = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.10, 0.24), mats.darkArmor);
    crossWeb.position.set(0, 0.49, cz);
    bodyGroup.add(crossWeb);
  }

  // 6× Knurled Brass Hex Standoffs + M3 Stainless Washers & Cap Screws
  const standoffCoords = [
    [-0.62, -0.95],
    [0.62, -0.95],
    [-0.66, 0.05],
    [0.66, 0.05],
    [-0.58, 1.06],
    [0.58, 1.06],
  ];
  const hexPillarGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.41, 6);
  const knurlBandGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.11, 16);
  const washerGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.011, 16);
  const m3CapGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12);

  for (const [sx, sz] of standoffCoords) {
    const pillar = new THREE.Mesh(hexPillarGeo, mats.brass);
    pillar.position.set(sx, 0.84, sz);
    pillar.castShadow = true;
    bodyGroup.add(pillar);

    const knurl = new THREE.Mesh(knurlBandGeo, mats.brass);
    knurl.position.set(sx, 0.84, sz);
    bodyGroup.add(knurl);

    for (const wy of [0.64, 1.036]) {
      const w = new THREE.Mesh(washerGeo, mats.machinedSilver);
      w.position.set(sx, wy, sz);
      bodyGroup.add(w);
    }

    const cap = new THREE.Mesh(m3CapGeo, mats.machinedSilver);
    cap.position.set(sx, 1.106, sz);
    bodyGroup.add(cap);
  }

  // 4× Iconic Yellow TT Geared DC Motors Inside Chassis
  const motorSpecs = [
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
  const ttBracketGeo = new THREE.BoxGeometry(0.042, 0.34, 0.24);
  const ttWireGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.17, 8);

  for (const m of motorSpecs) {
    const mg = new THREE.Group();
    mg.position.set(m.x, WHEEL_RADIUS, m.z);

    const box = new THREE.Mesh(ttBoxGeo, mats.freenoveYellow);
    box.position.set(0, 0, m.front * 0.12);
    box.castShadow = true;
    mg.add(box);

    const can = new THREE.Mesh(ttCanGeo, mats.gunmetal);
    can.position.set(0, 0, m.front * 0.48);
    mg.add(can);

    const axle = new THREE.Mesh(ttAxleGeo, mats.whiteNylon);
    axle.position.set(m.side * 0.21, 0, 0);
    mg.add(axle);

    const bracket = new THREE.Mesh(ttBracketGeo, mats.darkArmor);
    bracket.position.set(-m.side * 0.13, 0.12, 0);
    mg.add(bracket);

    const wr = new THREE.Mesh(ttWireGeo, mats.wireRed);
    wr.position.set(-m.side * 0.055, 0.11, m.front * 0.58);
    const wb = new THREE.Mesh(ttWireGeo, mats.wireBlack);
    wb.position.set(-m.side * 0.01, 0.11, m.front * 0.58);
    mg.add(wr, wb);

    bodyGroup.add(mg);
  }

  // Lower-Deck Mid-Bay Electronics: Freenove Expansion Shield + Dual 18650 Battery Pack
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.655, -0.14);
  bodyGroup.add(shieldGroup);

  const shieldPcb = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.03, 0.90), mats.shieldPcb);
  shieldPcb.castShadow = true;
  shieldGroup.add(shieldPcb);

  const driverSink = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.20), mats.machinedSilver);
  driverSink.position.set(0.16, 0.075, -0.12);
  shieldGroup.add(driverSink);

  for (const tx of [-0.34, 0.34]) {
    const termBlock = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.30), mats.brandAnodized);
    termBlock.position.set(tx, 0.055, -0.04);
    shieldGroup.add(termBlock);
  }

  // Dual 18650 blue-wrapped Li-ion battery pack nested neatly between decks (rear lower bay)
  const batGroup = new THREE.Group();
  batGroup.position.set(0, 0.64, 0.72);
  bodyGroup.add(batGroup);

  const batTray = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.48), mats.darkArmor);
  batTray.position.y = 0.03;
  batGroup.add(batTray);

  for (const ex of [-0.41, 0.41]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.20, 0.47), mats.darkArmor);
    wall.position.set(ex, 0.10, 0);
    batGroup.add(wall);
  }

  const cellGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.72, 22);
  cellGeo.rotateZ(Math.PI / 2);
  const posCapGeo = new THREE.CylinderGeometry(0.048, 0.05, 0.028, 14);
  posCapGeo.rotateZ(Math.PI / 2);

  for (const [cz, pol] of [
    [-0.12, 1],
    [0.12, -1],
  ]) {
    const cell = new THREE.Mesh(cellGeo, mats.batteryBlue);
    cell.position.set(0, 0.13, cz);
    cell.castShadow = true;
    batGroup.add(cell);

    const cap = new THREE.Mesh(posCapGeo, mats.machinedSilver);
    cap.position.set(pol * 0.375, 0.13, cz);
    batGroup.add(cap);
  }

  // 4× Freenove Yellow 5-Spoke Wheels with Black Grooved Rubber Tires (live spinning)
  const leftWheels = [];
  const rightWheels = [];
  const wheelPositions = [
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

  // Qualcomm Arduino UNO Q PCB with Glowing Animated Blue 8×13 LED Matrix (center upper deck)
  const unoGroup = new THREE.Group();
  unoGroup.position.set(-0.04, 1.155, -0.08);
  bodyGroup.add(unoGroup);

  const unoRiserGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10);
  for (const sx of [-0.29, 0.29]) {
    for (const sz of [-0.24, 0.24]) {
      const r = new THREE.Mesh(unoRiserGeo, mats.brass);
      r.position.set(sx, -0.032, sz);
      unoGroup.add(r);
    }
  }

  const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.028, 0.56), mats.pcb);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  unoGroup.add(pcbMesh);

  for (const ez of [-0.27, 0.27]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.004, 0.006), mats.brass);
    rail.position.set(0, 0.016, ez);
    unoGroup.add(rail);
  }

  // Qualcomm Dragonwing QRB2210 SoC heat-spreader shield + heatsink fins
  const qrbShield = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.15), mats.machinedSilver);
  qrbShield.position.set(0.11, 0.032, 0.02);
  qrbShield.castShadow = true;
  unoGroup.add(qrbShield);

  for (const fz of [-0.052, -0.032, 0.032, 0.052]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.038, 0.01), mats.gunmetal);
    fin.position.set(0.11, 0.06, 0.02 + fz);
    unoGroup.add(fin);
  }

  // Companion STM32U585 RT-MCU chip
  const stmChip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.016, 0.085), mats.darkArmor);
  stmChip.position.set(0.125, 0.022, -0.12);
  unoGroup.add(stmChip);

  // Glowing animated blue 8×13 UNO Q LED Matrix
  const matBezel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.038, 0.14), mats.darkArmor);
  matBezel.position.set(-0.155, 0.03, -0.03);
  unoGroup.add(matBezel);

  const matPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), mats.unoMatrix);
  matPanel.rotation.x = -Math.PI / 2;
  matPanel.position.set(-0.155, 0.051, -0.03);
  unoGroup.add(matPanel);

  // Stamped RF shield can + USB-C port shell
  const rfCan = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.024, 0.095), mats.machinedSilver);
  rfCan.position.set(-0.125, 0.026, 0.145);
  unoGroup.add(rfCan);

  const usbcPort = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.085), mats.machinedSilver);
  usbcPort.position.set(-0.31, 0.034, 0.05);
  unoGroup.add(usbcPort);

  // Dual UNO / STM32 GPIO header rails with gold pins
  const pinGeo = new THREE.BoxGeometry(0.01, 0.034, 0.01);
  for (const hz of [-0.24, 0.24]) {
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.056, 0.042), mats.darkArmor);
    hdr.position.set(0.01, 0.042, hz);
    unoGroup.add(hdr);
    for (let p = 0; p < 10; p++) {
      const pin = new THREE.Mesh(pinGeo, mats.brass);
      pin.position.set(-0.21 + p * 0.047, 0.075, hz);
      unoGroup.add(pin);
    }
  }

  const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), mats.statusLed);
  statusLed.position.set(0.27, 0.032, -0.14);
  unoGroup.add(statusLed);

  // Industrial Red Mushroom E-STOP Switch (compact front-left upper deck bay, clear of truss & pedestal)
  const estopBase = new THREE.Group();
  estopBase.position.set(-0.50, 1.10, -0.68);
  bodyGroup.add(estopBase);

  const estopBox = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.30), mats.safetyYellow);
  estopBox.position.y = 0.06;
  estopBox.castShadow = true;
  estopBase.add(estopBox);

  const estopCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.16, 0.022, 28),
    [mats.safetyYellow, mats.estopCollar, mats.safetyYellow],
  );
  estopCollar.position.y = 0.132;
  estopBase.add(estopCollar);

  const estopNut = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.08, 0.03, 20), mats.darkArmor);
  estopNut.position.y = 0.152;
  estopBase.add(estopNut);

  const estopCapGroup = new THREE.Group();
  estopCapGroup.position.set(0, 0.185, 0);
  estopBase.add(estopCapGroup);

  const estopStem = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.06, 16), mats.machinedSilver);
  estopStem.position.y = 0.015;
  estopCapGroup.add(estopStem);

  const estopMushroom = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mats.estopCrimson,
  );
  estopMushroom.scale.set(1, 0.62, 1);
  estopMushroom.position.y = 0.056;
  estopMushroom.castShadow = true;
  estopCapGroup.add(estopMushroom);

  // Front Telemetry LED Strip (integrated cleanly on the front deck chin below webcam)
  const rgbShroud = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.075, 0.055), mats.darkArmor);
  rgbShroud.position.set(0, 1.245, -0.99);
  bodyGroup.add(rgbShroud);

  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.038, 0.026), mats.ledBar);
  ledStrip.position.set(0, 1.245, -1.015);
  bodyGroup.add(ledStrip);

  const ledHaloMat = new THREE.MeshBasicMaterial({
    color: COLORS.brand,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ledHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.14), ledHaloMat);
  ledHalo.position.set(0, 1.245, -1.03);
  ledHalo.rotation.y = Math.PI;
  bodyGroup.add(ledHalo);

  const headlight = new THREE.PointLight(COLORS.brand, 1.15, 5.2, 1.7);
  headlight.position.set(0, 1.35, -1.35);
  bodyGroup.add(headlight);

  /* ======================================================================== */
  /*  2. Signature Crimson-Red 3D-Printed Side Truss Superstructure (#C81E24) */
  /* ======================================================================== */
  const trussGroup = new THREE.Group();
  bodyGroup.add(trussGroup);

  const sideTrussGeo = createSideTrussGeometry();
  const m3BoltGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.028, 6);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(sideTrussGeo, mats.plaCrimson);
    wall.position.set(side * 0.78, 0, 0);
    wall.castShadow = true;
    wall.receiveShadow = true;
    trussGroup.add(wall);

    // Bolted lower chassis clamp feet bridging side truss wall onto the lower deck
    for (const fz of [-0.26, 0.90]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.072, 0.24), mats.plaCrimson);
      foot.position.set(side * 0.67, 0.685, fz);
      foot.castShadow = true;
      trussGroup.add(foot);

      const footBolt = new THREE.Mesh(m3BoltGeo, mats.machinedSilver);
      footBolt.position.set(side * 0.63, 0.728, fz);
      trussGroup.add(footBolt);
    }

    // Upper-deck horizontal inward mounting flange + stainless M3 fasteners (visible in frame_06)
    const upperFlange = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.052, 1.34), mats.plaCrimson);
    upperFlange.position.set(side * 0.67, 1.115, 0.34);
    upperFlange.castShadow = true;
    trussGroup.add(upperFlange);

    for (const bz of [-0.20, 0.34, 0.88]) {
      const flangeBolt = new THREE.Mesh(m3BoltGeo, mats.machinedSilver);
      flangeBolt.position.set(side * 0.65, 1.148, bz);
      trussGroup.add(flangeBolt);
    }

    // Exterior side mounting fastener caps along lower frame rail
    for (const sz of [-0.34, 0.47, 1.04]) {
      const sideScrew = new THREE.Mesh(m3BoltGeo, mats.machinedSilver);
      sideScrew.rotation.z = Math.PI / 2;
      sideScrew.position.set(side * 0.818, 0.80, sz);
      trussGroup.add(sideScrew);
    }
  }

  // Rear lower crimson-red cross-plate tying the twin side trusses together
  const rearCrossPlate = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.42, 0.056), mats.plaCrimson);
  rearCrossPlate.position.set(0, 0.93, 1.14);
  rearCrossPlate.castShadow = true;
  rearCrossPlate.receiveShadow = true;
  trussGroup.add(rearCrossPlate);

  const rearBottomLip = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.05, 0.14), mats.plaCrimson);
  rearBottomLip.position.set(0, 0.745, 1.07);
  trussGroup.add(rearBottomLip);

  for (const rx of [-0.54, 0.54]) {
    const rearBolt = new THREE.Mesh(m3BoltGeo, mats.machinedSilver);
    rearBolt.rotation.x = Math.PI / 2;
    rearBolt.position.set(rx, 0.93, 1.175);
    trussGroup.add(rearBolt);
  }

  // Red cylindrical horizontal crossbar spanning between side walls at y = 1.58, z = +0.12
  const crossbarRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 1.58, 20),
    mats.plaCrimson,
  );
  crossbarRod.rotation.z = Math.PI / 2;
  crossbarRod.position.set(0, 1.58, 0.12);
  crossbarRod.castShadow = true;
  trussGroup.add(crossbarRod);

  const bossGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.045, 16);
  bossGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const boss = new THREE.Mesh(bossGeo, mats.plaCrimson);
    boss.position.set(side * 0.735, 1.58, 0.12);
    trussGroup.add(boss);
  }

  /* ======================================================================== */
  /*  3 & 4. 39° Guide Sleeves + Twin Perforated Aluminum Struts + 3×5 Rack   */
  /* ======================================================================== */
  // Shared 39° upward-rearward (+Z, +Y) coordinate frame anchored right above the crossbar.
  // With rotation.x = -39°, local +Z points upward-rearward at 39° and local +Y is rack normal.
  const RACK_ANGLE_RAD = THREE.MathUtils.degToRad(39);
  const aerialRackGroup = new THREE.Group();
  aerialRackGroup.position.set(0, 1.66, 0.12);
  aerialRackGroup.rotation.x = -RACK_ANGLE_RAD;
  bodyGroup.add(aerialRackGroup);

  const holeDiskGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.008, 12);
  const strutBoltGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.032, 6);
  const holesInst = new THREE.InstancedMesh(holeDiskGeo, mats.holeRecess, 2 * 12 * 2);
  const holeDummy = new THREE.Object3D();
  let holeIdx = 0;

  for (const side of [-1, 1]) {
    const sx = side * 0.62;

    // Inner red 39° angled hollow box-channel guide sleeve brackets (lower + upper-rear)
    for (const [sCenter, sleeveLen] of [
      [0.06, 0.34],
      [0.58, 0.24],
    ]) {
      const sleeve = new THREE.Group();
      sleeve.position.set(sx, 0, sCenter);

      // Top & bottom retaining walls bridging flush to side truss inner face (x = ±0.75)
      const bridgeOffset = side * 0.032;
      const topWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, sleeveLen), mats.plaCrimson);
      topWall.position.set(bridgeOffset, 0.042, 0);
      topWall.castShadow = true;
      sleeve.add(topWall);

      const botWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, sleeveLen), mats.plaCrimson);
      botWall.position.set(bridgeOffset, -0.042, 0);
      sleeve.add(botWall);

      // Inner vertical cheek wall capturing aluminum bar
      const innerWall = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.116, sleeveLen), mats.plaCrimson);
      innerWall.position.set(-side * 0.082, 0, 0);
      sleeve.add(innerWall);

      // Outer mounting block mating solidly against the side truss inner face
      const outerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.132, sleeveLen), mats.plaCrimson);
      outerBlock.position.set(side * 0.105, 0, 0);
      sleeve.add(outerBlock);

      // Locking M4 fastener through guide sleeve
      const lockBolt = new THREE.Mesh(strutBoltGeo, mats.machinedSilver);
      lockBolt.position.set(0, 0.065, 0);
      sleeve.add(lockBolt);

      aerialRackGroup.add(sleeve);
    }

    // Twin Perforated Silver Machined Aluminum Struts (#CFD6DE)
    const strutLen = 2.50; // s from -0.34 to +2.16
    const strutBar = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.044, strutLen), mats.machinedAlum);
    strutBar.position.set(sx, 0, 0.91);
    strutBar.castShadow = true;
    strutBar.receiveShadow = true;
    aerialRackGroup.add(strutBar);

    // 12 evenly spaced recessed circular perforated hole accents along top & bottom faces (batched)
    for (let h = 0; h < 12; h++) {
      const hs = -0.22 + h * 0.20;
      holeDummy.position.set(sx, 0.0225, hs);
      holeDummy.updateMatrix();
      holesInst.setMatrixAt(holeIdx++, holeDummy.matrix);

      holeDummy.position.set(sx, -0.0225, hs);
      holeDummy.updateMatrix();
      holesInst.setMatrixAt(holeIdx++, holeDummy.matrix);
    }
  }
  holesInst.instanceMatrix.needsUpdate = true;
  aerialRackGroup.add(holesInst);

  // Soaring Angled Crimson-Red 3D-Printed Open-Grid Aerial Lattice Rack (#C81E24)
  // 4 longitudinal red rails × 6 transverse cross-rungs = iconic 3×5 open fire-ladder grid
  const rackY = 0.052;
  const rackStartS = 0.74;
  const rackEndS = 3.34;
  const rackLen = rackEndS - rackStartS; // 2.60
  const rackCenterS = (rackStartS + rackEndS) * 0.5; // 2.04
  const railXs = [-0.96, -0.32, 0.32, 0.96];
  const rungCount = 6;

  const longRailGeo = new THREE.BoxGeometry(0.056, 0.052, rackLen + 0.056);
  for (const rx of railXs) {
    const rail = new THREE.Mesh(longRailGeo, mats.plaCrimson);
    rail.position.set(rx, rackY, rackCenterS);
    rail.castShadow = true;
    rail.receiveShadow = true;
    aerialRackGroup.add(rail);
  }

  const crossRungGeo = new THREE.BoxGeometry(1.976, 0.052, 0.056);
  for (let i = 0; i < rungCount; i++) {
    const rs = rackStartS + (i / (rungCount - 1)) * rackLen;
    const rung = new THREE.Mesh(crossRungGeo, mats.plaCrimson);
    rung.position.set(0, rackY, rs);
    rung.castShadow = true;
    rung.receiveShadow = true;
    aerialRackGroup.add(rung);
  }

  // 2 wide flat red fastener saddle plates bolted directly onto the twin aluminum struts at 39°
  const saddleGeo = new THREE.BoxGeometry(0.36, 0.058, 1.32);
  for (const side of [-1, 1]) {
    const sx = side * 0.62;
    const saddle = new THREE.Mesh(saddleGeo, mats.plaCrimson);
    saddle.position.set(sx, rackY, 1.39);
    saddle.castShadow = true;
    saddle.receiveShadow = true;
    aerialRackGroup.add(saddle);

    // 4 stainless M4 bolts + underside nuts clamping each red saddle plate to the aluminum strut
    for (const bs of [0.88, 1.22, 1.56, 1.90]) {
      const topBolt = new THREE.Mesh(strutBoltGeo, mats.machinedSilver);
      topBolt.position.set(sx, rackY + 0.038, bs);
      aerialRackGroup.add(topBolt);

      const botNut = new THREE.Mesh(strutBoltGeo, mats.machinedSilver);
      botNut.position.set(sx, -0.036, bs);
      aerialRackGroup.add(botNut);
    }
  }

  /* ======================================================================== */
  /*  5. Visible Real Electronics (Beige Power Bank, USB-C Hub, Curved Leads) */
  /* ======================================================================== */
  // Inclined beige / warm-alabaster USB-C power bank (#DDD0BC) in rear bay with FCC/CE print
  const powerBankGroup = new THREE.Group();
  powerBankGroup.position.set(0.0, 1.40, 0.66);
  powerBankGroup.rotation.x = -0.44;
  bodyGroup.add(powerBankGroup);

  const pbShellGeo = createRoundedSlabGeometry(0.76, 0.90, 0.22, 0.09);
  pbShellGeo.rotateX(Math.PI / 2);
  const pbShell = new THREE.Mesh(pbShellGeo, mats.powerBankShell);
  pbShell.castShadow = true;
  pbShell.receiveShadow = true;
  powerBankGroup.add(pbShell);

  // Subtle FCC/CE/UKCA textured top face plate
  const pbFace = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.82), mats.powerBankFace);
  pbFace.rotation.x = -Math.PI / 2;
  pbFace.position.y = 0.112;
  powerBankGroup.add(pbFace);

  // Dark black USB-C power plug & strain-relief collar seated beside front-right corner (frame_06)
  const pbPlug = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.18), mats.darkArmor);
  pbPlug.position.set(0.28, 0.01, -0.50);
  powerBankGroup.add(pbPlug);

  const pbBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.09, 12), mats.usbBlackCable);
  pbBoot.rotation.x = Math.PI / 2;
  pbBoot.position.set(0.28, 0.01, -0.62);
  powerBankGroup.add(pbBoot);

  // Black ribbed-aluminum USB-C hub dongle (#1A1E24) on front-right upper deck
  const usbHubGroup = new THREE.Group();
  usbHubGroup.position.set(0.46, 1.18, -0.42);
  usbHubGroup.rotation.set(-0.16, 0.38, 0.04);
  bodyGroup.add(usbHubGroup);

  const hubBody = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.105, 0.56), mats.usbHubBody);
  hubBody.castShadow = true;
  hubBody.receiveShadow = true;
  usbHubGroup.add(hubBody);

  // Fine extruded longitudinal cooling rib ridges on top face of USB-C hub
  const ribGeo = new THREE.BoxGeometry(0.014, 0.014, 0.48);
  for (let r = -2; r <= 2; r++) {
    const rib = new THREE.Mesh(ribGeo, mats.gunmetal);
    rib.position.set(r * 0.032, 0.056, 0);
    usbHubGroup.add(rib);
  }

  // Dark recessed USB-A / USB-C port slots on outer edge + rear connector boot
  for (const pz of [-0.15, 0.0, 0.15]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.042, 0.092), mats.holeRecess);
    port.position.set(0.098, 0, pz);
    usbHubGroup.add(port);
  }
  const hubPlugBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.10, 12), mats.usbBlackCable);
  hubPlugBoot.rotation.x = Math.PI / 2;
  hubPlugBoot.position.set(0, -0.005, 0.33);
  usbHubGroup.add(hubPlugBoot);

  // Curved Burnt-Orange PD Power Lead & Curved Black USB Leads (CatmullRomCurve3 + TubeGeometry)
  const addCable = (points, radius, material) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, radius, 8, false), material);
    tube.castShadow = true;
    bodyGroup.add(tube);
  };

  // Burnt-orange USB-C PD lead from inclined beige power bank forward under crossbar into hub/UNO Q
  addCable(
    [
      [0.28, 1.17, 0.12],
      [0.36, 1.15, -0.02],
      [0.34, 1.16, -0.14],
      [0.14, 1.18, -0.02],
      [-0.28, 1.18, -0.03],
    ],
    0.017,
    mats.pdOrangeCable,
  );

  // Secondary burnt-orange PD branch from power bank plug to USB-C hub rear
  addCable(
    [
      [0.28, 1.17, 0.12],
      [0.35, 1.16, 0.02],
      [0.38, 1.16, -0.10],
    ],
    0.015,
    mats.pdOrangeCable,
  );

  // Curved black USB video cable from rear of Logitech C925e down to front-right USB-C hub
  addCable(
    [
      [0.14, 1.62, -0.75],
      [0.34, 1.54, -0.72],
      [0.52, 1.38, -0.68],
      [0.56, 1.21, -0.62],
    ],
    0.018,
    mats.usbBlackCable,
  );

  // Curved black USB-C host lead from USB-C hub back to UNO Q board
  addCable(
    [
      [0.34, 1.16, -0.20],
      [0.18, 1.14, -0.34],
      [-0.14, 1.14, -0.36],
      [-0.34, 1.17, -0.12],
    ],
    0.016,
    mats.usbBlackCable,
  );

  // Neatly coiled black spare USB cable loop tucked beside webcam pedestal (seen in frame_06)
  addCable(
    [
      [-0.16, 1.13, -0.68],
      [-0.32, 1.13, -0.54],
      [-0.24, 1.14, -0.40],
      [-0.08, 1.13, -0.46],
      [-0.14, 1.14, -0.62],
    ],
    0.015,
    mats.usbBlackCable,
  );

  /* ======================================================================== */
  /*  6. Front Elevated Logitech C925e Wide-Bar Webcam + HC-SR04 Ultrasonic   */
  /* ======================================================================== */
  // Crimson-red 3D-printed raised pedestal rising cleanly from front upper deck
  const pedGroup = new THREE.Group();
  pedGroup.position.set(0, 1.10, -0.86);
  bodyGroup.add(pedGroup);

  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.055, 0.34), mats.plaCrimson);
  pedBase.position.set(0, 0.028, 0.01);
  pedBase.castShadow = true;
  pedGroup.add(pedBase);

  const pedColumn = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.24), mats.plaCrimson);
  pedColumn.position.set(0, 0.24, 0.0);
  pedColumn.castShadow = true;
  pedGroup.add(pedColumn);

  // Black Logitech folding clip block behind pedestal top (visible in frame_06 & frame_10)
  const clipBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.26), mats.webcamMatte);
  clipBlock.position.set(0, 0.34, 0.14);
  clipBlock.rotation.x = 0.22;
  clipBlock.castShadow = true;
  pedGroup.add(clipBlock);

  // Crimson-red wrap collar hugging the lower bezel & sides of the Logitech C925e bar
  const redCollar = new THREE.Mesh(
    createRoundedSlabGeometry(1.16, 0.125, 0.27, 0.045),
    mats.plaCrimson,
  );
  redCollar.position.set(0, 0.455, -0.02);
  redCollar.castShadow = true;
  pedGroup.add(redCollar);

  // Logitech C925e Wide-Bar Webcam centered forward-facing (-Z) at z = -0.88, y = 1.66
  const camGroup = new THREE.Group();
  camGroup.position.set(0, 1.66, -0.88);
  bodyGroup.add(camGroup);

  const camBody = new THREE.Mesh(
    createRoundedSlabGeometry(1.12, 0.24, 0.24, 0.075),
    mats.webcamMatte,
  );
  camBody.castShadow = true;
  camBody.receiveShadow = true;
  camGroup.add(camBody);

  // Glossy dark glass front visor spanning across the Logitech C925e face
  const camVisor = new THREE.Mesh(
    createRoundedSlabGeometry(1.04, 0.195, 0.024, 0.06),
    mats.webcamVisor,
  );
  camVisor.position.set(0, 0, -0.122);
  camGroup.add(camVisor);

  // Twin side stereo microphone grilles flanking the optical center
  for (const mx of [-0.36, 0.36]) {
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.016), mats.gunmetal);
    grille.position.set(mx, 0, -0.128);
    camGroup.add(grille);
  }

  // Center HD optical lens + machined bezel + subtle telemetry ring
  const lensRingMat = new THREE.MeshStandardMaterial({
    color: COLORS.brand,
    emissive: new THREE.Color(COLORS.brand),
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  const camBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.088, 0.055, 28), mats.gunmetal);
  camBezel.rotation.x = Math.PI / 2;
  camBezel.position.set(0, 0, -0.132);
  camGroup.add(camBezel);

  const camBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.048, 24), mats.darkArmor);
  camBarrel.rotation.x = Math.PI / 2;
  camBarrel.position.set(0, 0, -0.14);
  camGroup.add(camBarrel);

  const camGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    mats.lensGlass,
  );
  camGlass.rotation.x = -Math.PI / 2;
  camGlass.position.set(0, 0, -0.134);
  camGroup.add(camGlass);

  const camStatusRing = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 10, 28), lensRingMat);
  camStatusRing.position.set(0, 0, -0.158);
  camGroup.add(camStatusRing);

  // Glowing emerald-green webcam active status LED (#1EFF6A) matching frame_14 & frame_16
  const camGreenLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), mats.camGreenLed);
  camGreenLed.position.set(0.22, 0.005, -0.138);
  camGroup.add(camGreenLed);

  const camLedHaloMat = new THREE.MeshBasicMaterial({
    color: COLORS.camGreenLed,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const camLedHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), camLedHaloMat);
  camLedHalo.position.set(0.22, 0.005, -0.146);
  camLedHalo.rotation.y = Math.PI;
  camGroup.add(camLedHalo);

  // Front HC-SR04 twin-barrel ultrasonic rangefinder mounted facing -Z on pedestal chin
  const usGroup = new THREE.Group();
  usGroup.position.set(0, 1.355, -0.99);
  bodyGroup.add(usGroup);

  const usPcb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.19, 0.026), mats.brandAnodized);
  usGroup.add(usPcb);
  const usBarrelGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.11, 20);
  usBarrelGeo.rotateX(Math.PI / 2);
  for (const ux of [-0.13, 0.13]) {
    const barrel = new THREE.Mesh(usBarrelGeo, mats.machinedSilver);
    barrel.position.set(ux, 0, -0.062);
    usGroup.add(barrel);
  }

  // Translucent 70.4° camera FOV floor projection wedge + precision edge hairlines
  const halfFov = THREE.MathUtils.degToRad(35.21);
  const fovLen = 7.4;
  const originZ = -0.92;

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
        float distFade = (1.0 - smoothstep(0.08, 1.0, vUv.y)) * smoothstep(0.0, 0.18, vUv.y);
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

  /* ======================================================================== */
  /*  7. SIGNATURE FRONT BRIGHT YELLOW WOVEN FIRE BLANKET CANOPY (#F6DF34)    */
  /* ======================================================================== */
  const canopyGroup = new THREE.Group();
  root.add(canopyGroup);

  // Concealed rigid forward canopy support frame anchored cleanly to front chassis decks
  const frameRailGeo = new THREE.BoxGeometry(0.055, 0.055, 1.02);
  for (const fx of [-0.82, 0.82]) {
    const rail = new THREE.Mesh(frameRailGeo, mats.plaCrimson);
    rail.position.set(fx, 1.12, -1.54);
    canopyGroup.add(rail);

    // Angled support strut from front lower deck up to the forward canopy corner
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.84, 10), mats.gunmetal);
    brace.position.set(fx * 0.82, 0.86, -1.56);
    brace.rotation.x = 0.88;
    canopyGroup.add(brace);
  }
  const frontFrameBar = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.055, 0.055), mats.plaCrimson);
  frontFrameBar.position.set(0, 1.12, -2.02);
  canopyGroup.add(frontFrameBar);

  // Sculpted continuous bright safety-yellow woven fiberglass/microfiber blanket canopy
  const canopyCloth = createYellowBlanketCanopyGeometry();
  const canopyMesh = new THREE.Mesh(canopyCloth.geo, mats.yellowBlanket);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyGroup.add(canopyMesh);

  return {
    root,
    bodyGroup,
    leftWheels,
    rightWheels,
    canopyGroup,
    canopyGeo: canopyCloth.geo,
    canopyBaseY: canopyCloth.baseY,
    canopyBaseZ: canopyCloth.baseZ,
    canopyFlutterWeights: canopyCloth.flutterWeights,
    estopCapGroup,
    ledMat: mats.ledBar,
    ledHaloMat,
    lensRingMat,
    unoMatrixMat: mats.unoMatrix,
    unoMatrixDraw: unoMatrix.draw,
    camGreenLedMat: mats.camGreenLed,
    camLedHaloMat,
    headlight,
    statusLedMat: mats.statusLed,
    fovUniforms,
  };
}

/* -------------------------------------------------------------------------- */
/*  0.25 ft (8.2 cm) Calibrated Stop Target Ring                              */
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

  const labelTex = createFloorLabelTexture("0.25 FT (8.2 CM) STOP TARGET");
  const labelMat = new THREE.MeshBasicMaterial({
    map: labelTex,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 0.48), labelMat);
  labelMesh.rotation.x = -Math.PI / 2;
  labelMesh.position.set(0, 0.004, -DEPLOY_RING_RADIUS - 0.34);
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
    innerCol,
    outerCol,
    speed,
    turbulence,
    opacity,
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

  function updateSparks(t, intensity) {
    const attr = sparkGeo.attributes.position;
    const pos = attr.array;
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
  const indices = [];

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

  const haloRingGeo = new THREE.RingGeometry(2.55, 2.70, 64);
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
  haloRing.position.z = -0.55;
  group.add(haloRing);

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const guidanceCurve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();

  function updateCurve(action, firePos, isDangerousFire, t) {
    let showRibbon = false;
    let ribbonWidth = 0.44;
    let accentHex = COLORS.brand;
    let showHalo = false;
    let haloHex = COLORS.amber;

    const fx = firePos.x;
    const fz = firePos.z;
    const stopDist = Math.min(-3.45, fz + 0.65);

    if (action === "ESTOP_HALT") {
      showHalo = true;
      haloHex = COLORS.estop;
    } else if (action === "HOLD_PERSON_NEARBY" || action === "AI_DARK_LENS_HOLD") {
      showHalo = true;
      haloHex = COLORS.amber;
    } else if (action === "CONFIRMING_FIRE") {
      showRibbon = true;
      ribbonWidth = 0.50;
      accentHex = COLORS.amber;
      p0.set(0, 0, -2.86);
      p1.set(0, 0, -3.12);
      p2.set(fx * 0.5, 0, Math.min(-3.32, (fz - 2.86) * 0.5));
      p3.set(fx * 0.9, 0, Math.min(-3.55, fz + 0.20));
      showHalo = true;
      haloHex = COLORS.ember;
    } else if (action === "FIRE_STANDOFF_HOLD" || action === "DRAG_BLANKET_READY") {
      showRibbon = true;
      ribbonWidth = 0.56;
      accentHex = COLORS.ember;
      p0.set(0, 0, -2.86);
      p1.set(0, 0, -3.12);
      p2.set(fx * 0.5, 0, Math.min(-3.32, (fz - 2.86) * 0.5));
      p3.set(fx * 0.9, 0, Math.min(-3.55, fz + 0.20));
      showHalo = true;
      haloHex = COLORS.ember;
    } else if (
      action === "MOVE_FORWARD" ||
      action === "AI_PATROL_CRUISE" ||
      action === "TRIANGULATED_APPROACH"
    ) {
      showRibbon = true;
      accentHex = isDangerousFire || action === "TRIANGULATED_APPROACH" ? COLORS.ember : COLORS.brand;
      const targetZ = action === "AI_PATROL_CRUISE" ? -4.85 : stopDist;
      const targetX = action === "AI_PATROL_CRUISE" ? 0 : fx * 0.75;
      p0.set(0, 0, -2.88);
      p1.set(0, 0, -3.55);
      p2.set(targetX * 0.45, 0, targetZ * 0.78);
      p3.set(targetX, 0, targetZ);
    } else if (action === "APPROACH_LEFT") {
      showRibbon = true;
      accentHex = COLORS.ember;
      const tx = Math.min(-0.65, fx);
      p0.set(0, 0, -2.88);
      p1.set(-0.35, 0, -3.45);
      p2.set(tx * 0.72, 0, stopDist * 0.82);
      p3.set(tx, 0, stopDist);
    } else if (action === "APPROACH_RIGHT") {
      showRibbon = true;
      accentHex = COLORS.ember;
      const tx = Math.max(0.65, fx);
      p0.set(0, 0, -2.88);
      p1.set(0.35, 0, -3.45);
      p2.set(tx * 0.72, 0, stopDist * 0.82);
      p3.set(tx, 0, stopDist);
    } else if (
      action === "TURN_LEFT" ||
      action === "INSPECT_SMOKE_LEFT" ||
      action === "AI_PIVOT_LEFT" ||
      action === "TRIANGULATED_TURN_LEFT"
    ) {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = action === "TURN_LEFT" || action === "TRIANGULATED_TURN_LEFT" ? COLORS.ember : COLORS.brand;
      p0.set(0.24, 0, -3.05);
      p1.set(-0.95, 0, -3.22);
      p2.set(-2.15, 0, -2.55);
      p3.set(-2.55, 0, -1.55);
    } else if (
      action === "TURN_RIGHT" ||
      action === "INSPECT_SMOKE_RIGHT" ||
      action === "AI_PIVOT_RIGHT" ||
      action === "TRIANGULATED_TURN_RIGHT"
    ) {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = action === "TURN_RIGHT" || action === "TRIANGULATED_TURN_RIGHT" ? COLORS.ember : COLORS.brand;
      p0.set(-0.24, 0, -3.05);
      p1.set(0.95, 0, -3.22);
      p2.set(2.15, 0, -2.55);
      p3.set(2.55, 0, -1.55);
    } else if (action === "AVOID_LEFT" || action === "AI_AVOID_LEFT") {
      showRibbon = true;
      ribbonWidth = 0.48;
      accentHex = COLORS.amber;
      p0.set(0, 0, -2.88);
      p1.set(-2.25, 0, -3.15);
      p2.set(-2.45, 0, stopDist * 0.82);
      p3.set(Math.min(-0.3, fx), 0, stopDist);
    } else if (action === "AVOID_RIGHT" || action === "AI_AVOID_RIGHT") {
      showRibbon = true;
      ribbonWidth = 0.48;
      accentHex = COLORS.amber;
      p0.set(0, 0, -2.88);
      p1.set(2.25, 0, -3.15);
      p2.set(2.45, 0, stopDist * 0.82);
      p3.set(Math.max(0.3, fx), 0, stopDist);
    } else if (action === "BACK_UP_SLIGHTLY" || action === "AI_ESCAPE_REVERSE") {
      showRibbon = true;
      ribbonWidth = 0.42;
      accentHex = COLORS.amber;
      p0.set(0, 0, 1.55);
      p1.set(0, 0, 2.05);
      p2.set(0, 0, 2.65);
      p3.set(0, 0, 3.25);
    }

    if (showRibbon) {
      const posAttr = ribbonGeo.attributes.position;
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

function createObstaclePillarPool(maxCount = 8) {
  const group = new THREE.Group();
  const pillars = [];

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
    det,
    index,
    knownFrameW,
  ) {
    const isPerson = det.label === "person";
    let bearingDeg = typeof det.bearing_deg === "number" ? det.bearing_deg : null;
    let distCm =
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
      } else if (!knownFrameW && cx <= 1.0) {
        frameW = 1.0;
      }

      const dxNorm = clamp((cx / frameW - 0.5) * 2.0, -1.0, 1.0);
      bearingDeg = dxNorm * 35.21;
    }

    if (bearingDeg === null) {
      bearingDeg = (index % 2 === 0 ? -1 : 1) * (18 + index * 8);
    }

    if (distCm === null) {
      const prox = clamp(Math.sqrt(clamp(areaRatio, 0.01, 0.55)), 0.1, 0.74);
      distCm = isPerson
        ? clamp(165 - prox * 165, 36, 155)
        : clamp(150 - prox * 150, STANDOFF_TARGET_CM, 145);
    }

    const rad = THREE.MathUtils.degToRad(clamp(bearingDeg, -42, 42));
    const distUnits = clamp(-DEPLOY_RING_Z + ((distCm - STANDOFF_TARGET_CM) / 100) * 4.2, 3.2, 8.6);
    const x = clamp(Math.sin(rad) * distUnits, -5.2, 5.2);
    const z = -Math.cos(rad) * distUnits;

    const radiusScale = clamp(0.75 + Math.sqrt(areaRatio) * 1.15, 0.72, 1.45);
    const height = isPerson ? 2.35 : 1.38;
    return { x, z, height, radiusScale, isPerson };
  }

  function syncDetections(detections, frameW) {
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

  function tick(dt, t) {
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
/*  Main Export: initRobotTwin(container)                                     */
/* -------------------------------------------------------------------------- */

export function initRobotTwin(container) {
  if (!container) {
    return { update() {}, setCameraPreset() {}, dispose() {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    return { update() {}, setCameraPreset() {}, dispose() {} };
  }

  const reducedMotion = Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );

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

  const envRT = buildStudioEnvironment(renderer);
  scene.environment = envRT.texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);

  const orbit

    = {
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
    tween: null,
  };

  /* ---- Studio Lighting Rig ---- */
  const hemiLight = new THREE.HemisphereLight(0x46738c, 0x050a0e, 0.96);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf5f9ff, 2.38);
  keyLight.position.set(5.5, 9.6, 4.8);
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

  const rimLight = new THREE.DirectionalLight(0x88dcff, 1.55);
  rimLight.position.set(-6.5, 5.2, -7.2);
  scene.add(rimLight);

  const cyanAccentLight = new THREE.PointLight(COLORS.brand, 2.3, 14, 1.6);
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
    standoffLocked: false,
    manualStop: false,
    personClear: true,
    stm32Connected: false,
  };

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || container.clientWidth || 640));
    const h = Math.max(1, Math.floor(rect.height || container.clientHeight || 420));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();

  let resizeObserver = null;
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

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    killCameraTween();
    orbit.dragging = true;
    orbit.userTouched = true;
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

  function onPointerMove(e) {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;

    orbit.desiredAzimuth -= dx * 0.0068;
    orbit.desiredPolar = clamp(orbit.desiredPolar - dy * 0.0058, 0.14, 1.44);
  }

  function onPointerUp(e) {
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

  function onWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    killCameraTween();
    orbit.userTouched = true;
    orbit.desiredRadius = clamp(orbit.desiredRadius + e.deltaY * 0.0065, 4.2, 16.5);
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

  function setCameraPreset(presetName) {
    const key = Object.prototype.hasOwnProperty.call(CAMERA_PRESETS, presetName)
      ? presetName
      : "hero";
    const p = CAMERA_PRESETS[key];
    orbit.activePreset = key;
    orbit.userTouched = false;

    const shortestAzimuth = orbit.desiredAzimuth + normalizeAngleDelta(orbit.desiredAzimuth, p.azimuth);
    killCameraTween();

    if (
      !reducedMotion &&
      typeof window !== "undefined" &&
      window.gsap &&
      typeof window.gsap.to === "function"
    ) {
      orbit.tween = window.gsap.to(orbit, {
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
    } else {
      orbit.desiredAzimuth = shortestAzimuth;
      orbit.desiredPolar = p.polar;
      orbit.desiredRadius = p.radius;
      orbit.desiredTargetX = p.target.x;
      orbit.desiredTargetY = p.target.y;
      orbit.desiredTargetZ = p.target.z;
    }
  }

  function update(state) {
    if (!state || typeof state !== "object") return;
    const nav = state.navigation;
    const safety = state.safety;

    live.motorLeftPct = clamp(Number(nav?.motor_left_pct) || 0, -100, 100);
    live.motorRightPct = clamp(Number(nav?.motor_right_pct) || 0, -100, 100);

    live.isDangerousFire = Boolean(nav?.is_dangerous_fire);
    live.action = String(nav?.action || "PATROL_CLEAR");
    live.standoffLocked =
      Boolean(nav?.standoff_locked || nav?.ready_to_deploy) ||
      live.action === "FIRE_STANDOFF_HOLD" ||
      live.action === "DRAG_BLANKET_READY";
    live.manualStop = Boolean(safety?.manual_stop) || live.action === "ESTOP_HALT";
    live.personClear = nav?.person_clear !== false;
    live.stm32Connected = Boolean(safety?.stm32_bridge_connected);

    if (live.isDangerousFire) {
      const bearingDeg = clamp(Number(nav?.bearing_deg) || 0, -44, 44);
      const bearingRad = THREE.MathUtils.degToRad(bearingDeg);
      const standoffCm = clamp(nav?.standoff_cm != null ? Number(nav.standoff_cm) : 65, 3, 175);
      const distUnits = clamp(
        -DEPLOY_RING_Z + ((standoffCm - STANDOFF_TARGET_CM) / 100) * 4.3,
        -DEPLOY_RING_Z - 0.35,
        8.8,
      );
      const fx = clamp(Math.sin(bearingRad) * distUnits, -5.4, 5.4);
      const fz = -Math.cos(bearingRad) * distUnits;
      live.fireTargetPos.set(fx, 0, fz);
    }

    obstaclePool.syncDetections(state.obstacle_detections, state.frame_size?.[0]);
  }

  let rafId = 0;
  let disposed = false;
  let contextLost = false;
  let lastNow = performance.now();
  let elapsed = 0;

  function onContextLost(e) {
    e.preventDefault();
    contextLost = true;
  }

  function onContextRestored() {
    contextLost = false;
    resize();
  }

  function onVisibilityChange() {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else if (!rafId) {
      lastNow = performance.now();
      rafId = window.requestAnimationFrame(animate);
    }
  }

  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  document.addEventListener("visibilitychange", onVisibilityChange);

  const lookTarget = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const ledTargetColor = new THREE.Color(COLORS.brand);
  const ledCurrentColor = new THREE.Color(COLORS.brand);

  const MIN_TWIN_FRAME_MS = 22;
  let lastRenderNow = 0;
  let lastMatrixUpdate = -1;

  function animate(now) {
    if (disposed) return;
    rafId = window.requestAnimationFrame(animate);
    if (contextLost || document.hidden) return;
    if (lastRenderNow > 0 && now - lastRenderNow < MIN_TWIN_FRAME_MS) return;
    lastRenderNow = now;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    elapsed += reducedMotion ? dt * 0.25 : dt;

    /* 1. Wheel Spin & Subtle Chassis Suspension Dynamics */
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
    rover.bodyGroup.rotation.x = damp(rover.bodyGroup.rotation.x, avgThrust * 0.022, 6.0, dt);
    rover.bodyGroup.rotation.z = damp(rover.bodyGroup.rotation.z, -diffSteer * 0.02, 6.0, dt);
    rover.bodyGroup.position.y = reducedMotion
      ? 0
      : Math.sin(elapsed * 2.2) * 0.003 + Math.abs(avgThrust) * Math.sin(elapsed * 24.0) * 0.004;

    /* 2. Front Bright Yellow Woven Fire Blanket Canopy Airflow Flutter */
    const driveSpeed = clamp(Math.abs(avgThrust) * 1.6, 0, 1);
    if (!reducedMotion) {
      const posAttr = rover.canopyGeo.attributes.position;
      const baseY = rover.canopyBaseY;
      const baseZ = rover.canopyBaseZ;
      const weights = rover.canopyFlutterWeights;
      const flutterAmp = 0.004 + 0.018 * driveSpeed;
      const waveRate = 2.6 + driveSpeed * 8.5;
      for (let i = 0; i < posAttr.count; i++) {
        const w = weights[i];
        if (w <= 0.001) continue;
        const x = posAttr.getX(i);
        const bz = baseZ[i];
        const ripple = Math.sin(elapsed * waveRate + bz * 5.2 + x * 2.4) * flutterAmp * w;
        posAttr.setY(i, Math.max(0.022, baseY[i] + ripple));
        posAttr.setZ(i, bz + ripple * 0.45);
      }
      posAttr.needsUpdate = true;
    }

    /* 3. Smooth Rover LED Light Bar, Animated Blue UNO Q Matrix & Emerald Webcam LED */
    const ledPulse = reducedMotion ? 0.92 : 0.78 + 0.22 * Math.sin(elapsed * 4.2);
    let targetLedHex = COLORS.brand;
    let targetLedIntensity = 2.8 * ledPulse;

    if (live.manualStop) {
      targetLedHex = COLORS.estop;
      const blink = reducedMotion ? 1 : Math.sin(elapsed * 12.0) > 0 ? 1 : 0.28;
      targetLedIntensity = 3.3 * blink;
    } else if (!live.personClear) {
      targetLedHex = COLORS.amber;
      targetLedIntensity = 2.7 * ledPulse;
    } else if (live.isDangerousFire || live.standoffLocked) {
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
    rover.headlight.color.copy(ledCurrentColor);
    rover.fovUniforms.uColor.value.copy(ledCurrentColor);
    rover.fovUniforms.uTime.value = elapsed;

    // Throttled (~10 Hz) animated glowing blue 8×13 UNO Q LED matrix
    if (!reducedMotion && elapsed - lastMatrixUpdate >= 0.1) {
      lastMatrixUpdate = elapsed;
      rover.unoMatrixDraw(elapsed);
    }
    const unoHex = live.manualStop ? COLORS.estop : COLORS.unoBlue;
    tmpColor.setHex(unoHex);
    rover.unoMatrixMat.color.lerp(tmpColor, 1 - Math.exp(-8 * dt));
    rover.unoMatrixMat.emissive.copy(rover.unoMatrixMat.color);
    rover.unoMatrixMat.emissiveIntensity = 2.2 + 0.5 * ledPulse;

    // Breathing emerald-green Logitech C925e active status LED (#1EFF6A)
    const camPulse = reducedMotion ? 0.92 : 0.78 + 0.22 * Math.sin(elapsed * 3.4);
    rover.camGreenLedMat.emissiveIntensity = 3.0 * camPulse;
    rover.camLedHaloMat.opacity = 0.55 * camPulse;

    // Physically depress the red mushroom E-STOP cap when manual_stop is engaged
    rover.estopCapGroup.position.y = damp(
      rover.estopCapGroup.position.y,
      live.manualStop ? 0.148 : 0.185,
      10.0,
      dt,
    );

    const statusHex = live.manualStop
      ? COLORS.estop
      : !live.personClear
        ? COLORS.amber
        : live.isDangerousFire || live.standoffLocked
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

    /* 5. Stage Shaders, 0.25 ft Target Ring, Guidance Ribbon & Obstacles */
    stage.gridUniforms.uTime.value = elapsed;
    stage.gridUniforms.uFireHeat.value = live.fireIntensity;
    stage.skyUniforms.uFireHeat.value = live.fireIntensity;

    targetRing.ringUniforms.uTime.value = elapsed;
    targetRing.ringUniforms.uReady.value = damp(
      targetRing.ringUniforms.uReady.value,
      live.standoffLocked ? 1.0 : 0.0,
      6.0,
      dt,
    );
    const ringHex = live.manualStop
      ? COLORS.estop
      : live.standoffLocked || live.isDangerousFire
        ? COLORS.ember
        : COLORS.brand;
    tmpColor.setHex(ringHex);
    targetRing.ringUniforms.uColor.value.lerp(tmpColor, 1 - Math.exp(-6 * dt));

    guidance.ribbonUniforms.uTime.value = elapsed;
    guidance.updateCurve(live.action, live.fireCurrentPos, live.isDangerousFire, elapsed);
    obstaclePool.tick(dt, elapsed);

    /* 6. Damped Orbit Camera */
    const idleSway =
      !reducedMotion &&
      !orbit.dragging &&
      !orbit.userTouched &&
      !orbit.tween &&
      orbit.activePreset === "hero"
        ? Math.sin(elapsed * 0.34) * 0.055
        : 0;

    const camLambda = reducedMotion ? 18.0 : 7.5;
    orbit.azimuth = damp(orbit.azimuth, orbit.desiredAzimuth + idleSway, camLambda, dt);
    orbit.polar = damp(orbit.polar, orbit.desiredPolar, camLambda, dt);
    orbit.radius = damp(orbit.radius, orbit.desiredRadius, camLambda, dt);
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

  rafId = window.requestAnimationFrame(animate);

  function dispose() {
    if (disposed) return;
    disposed = true;

    window.cancelAnimationFrame(rafId);
    killCameraTween();

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    window.removeEventListener("resize", resize);

    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    document.removeEventListener("visibilitychange", onVisibilityChange);

    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTexs = new Set();

    scene.traverse((obj) => {
      if (obj.isInstancedMesh && typeof obj.dispose === "function") {
        obj.dispose();
      }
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

    envRT.dispose();
    renderer.dispose();
    if (canvas.parentNode === container) {
      container.removeChild(canvas);
    }
  }

  return { update, setCameraPreset, dispose };
}
