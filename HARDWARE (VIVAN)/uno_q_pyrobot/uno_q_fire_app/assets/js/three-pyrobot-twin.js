import * as THREE from "three";

/**
 * PyroBot 3D Digital Twin — Studio-Grade Offline Three.js Module
 *
 * Contract:
 *   export function initRobotTwin(container)
 *   -> { update(state), setCameraPreset(preset), dispose() }
 *
 * 100% offline: uses only core Three.js (`import * as THREE from "three"`)
 * with custom damped pointer-drag orbit, procedural PBR studio environment,
 * custom GLSL volumetric fire & floor guidance shaders, and optional window.gsap
 * camera preset choreography.
 */

const COLORS = {
  bg: 0x02070a,
  floor: 0x040c11,
  brand: 0x0297de,
  brandBright: 0x45c8ff,
  ember: 0xfc734d,
  emberDeep: 0xe6411c,
  amber: 0xfbbf24,
  estop: 0xe5484d,
  emerald: 0x22d3a8,
  pcbTeal: 0x094e5a,
  carbon: 0x111a21,
  gunmetal: 0x1c2832,
  titanium: 0x5c7180,
  silver: 0xcbd8e2,
};

// Coordinate convention (1 world unit ≈ 10 cm):
//   Rover faces -Z (forward), +X is rover right, -X is rover left, +Y is up.
const DEPLOY_RING_Z = -3.15;
const DEPLOY_RING_RADIUS = 1.12;
const MAX_WHEEL_RAD_PER_SEC = 13.5;

const CAMERA_PRESETS = {
  hero: {
    azimuth: 1.88,
    polar: 1.08,
    radius: 8.4,
    target: { x: 0.0, y: 0.68, z: -1.65 },
  },
  chase: {
    azimuth: 0.0,
    polar: 1.14,
    radius: 6.6,
    target: { x: 0.0, y: 0.92, z: -2.25 },
  },
  overhead: {
    azimuth: 0.0,
    polar: 0.14,
    radius: 11.4,
    target: { x: 0.0, y: 0.0, z: -2.05 },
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
/*  Procedural Offline PBR Textures                                           */
/* -------------------------------------------------------------------------- */

function createCarbonTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0e151b";
  ctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell + y / cell) & 1) === 0;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (alt) {
        g.addColorStop(0, "#1a252e");
        g.addColorStop(0.5, "#10181f");
        g.addColorStop(1, "#0b1116");
      } else {
        g.addColorStop(0, "#0b1116");
        g.addColorStop(0.5, "#17222b");
        g.addColorStop(1, "#1e2c36");
      }
      ctx.fillStyle = g;
      ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUnoQPcbTexture() {
  const w = 256;
  const h = 320;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Deep Arduino dark-teal solder mask
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0b5c69");
  bg.addColorStop(0.5, "#074752");
  bg.addColorStop(1, "#053640");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle copper/gold bus traces
  ctx.strokeStyle = "rgba(84, 210, 224, 0.28)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const x = 36 + i * 13;
    ctx.beginPath();
    ctx.moveTo(x, 22);
    ctx.lineTo(x, 96);
    ctx.lineTo(x + (i % 2 === 0 ? 8 : -8), 118);
    ctx.lineTo(x + (i % 2 === 0 ? 8 : -8), 290);
    ctx.stroke();
  }

  // Gold plated vias
  ctx.fillStyle = "#d9b466";
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(20, 32 + i * 16, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w - 20, 32 + i * 16, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp white silkscreen markings
  ctx.strokeStyle = "rgba(230, 246, 252, 0.72)";
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = "rgba(234, 246, 252, 0.9)";
  ctx.font = "bold 20px monospace";
  ctx.textAlign = "center";
  ctx.fillText("ARDUINO UNO Q", w / 2, 46);
  ctx.font = "600 12px monospace";
  ctx.fillStyle = "rgba(175, 228, 240, 0.85)";
  ctx.fillText("QUALCOMM · STM32U5", w / 2, 66);
  ctx.fillText("PYROBOT VISION", w / 2, h - 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFireBlanketTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Aluminized fiberglass woven silver base
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "#cfdbe3");
  grad.addColorStop(0.5, "#b3c2cc");
  grad.addColorStop(1, "#dce6ed");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine fiberglass weave grid
  ctx.strokeStyle = "rgba(30, 48, 60, 0.14)";
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 6) {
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
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  // High-visibility cantaloupe (#FC734D) stitched perimeter & corner tabs
  ctx.strokeStyle = "#fc734d";
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  ctx.strokeStyle = "#18242c";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(24, 24, size - 48, size - 48);
  ctx.setLineDash([]);

  // Center thermal emblem & spec label
  ctx.fillStyle = "rgba(252, 115, 77, 0.9)";
  ctx.fillRect(size / 2 - 58, size / 2 - 16, 116, 32);
  ctx.fillStyle = "#081217";
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText('14" × 14" SHIELD', size / 2, size / 2);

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

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, h / 2);
  ctx.lineTo(96, h / 2);
  ctx.moveTo(w - 96, h / 2);
  ctx.lineTo(w - 32, h / 2);
  ctx.stroke();

  ctx.globalAlpha = 0.92;
  ctx.fillStyle = "#d9f0fb";
  ctx.font = "600 28px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Offline Procedural Studio Environment Map (PMREM)                         */
/* -------------------------------------------------------------------------- */

function buildStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030a0f);

  const makePanel = (color, intensity, w, h, pos, rot) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  // Overhead softbox diffuser strip
  makePanel(0xd8f1ff, 2.2, 16, 4.5, [0, 9.5, -1], [Math.PI / 2, 0, 0]);
  // Cool electric-blue architectural rim strip
  makePanel(0x0297de, 2.8, 12, 3.2, [-9, 4.0, -5], [0, Math.PI / 2.4, 0]);
  // Crisp warm-silver studio kicker strip
  makePanel(0xc8e4f5, 1.9, 10, 3.0, [9.5, 4.5, 4], [0, -Math.PI / 2.2, 0]);
  // Subtle ember horizon accent
  makePanel(0xfc734d, 0.95, 8, 2.0, [2, 2.2, -10], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.04);

  envScene.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  });
  pmrem.dispose();
  return rt;
}

/* -------------------------------------------------------------------------- */
/*  Architectural Studio Stage (Backdrop + Reflective Hairline Grid)          */
/* -------------------------------------------------------------------------- */

function createStudioStage() {
  const group = new THREE.Group();

  // Subtle gradient sky dome so the dark stage has luxury depth
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x02070a) },
    uHorizonColor: { value: new THREE.Color(0x061621) },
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
        float h = clamp(dir.y * 1.6 + 0.15, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.72, h));
        float frontGlow = pow(max(0.0, -dir.z), 3.0) * (1.0 - smoothstep(0.0, 0.55, abs(dir.y)));
        col += vec3(0.01, 0.10, 0.16) * frontGlow * 0.65;
        col += vec3(0.32, 0.09, 0.03) * frontGlow * uFireHeat * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(42, 32, 20), skyMat);
  group.add(skyDome);

  // Matte-satin dark obsidian floor disc receiving crisp shadows & specular bounce
  const floorGeo = new THREE.CircleGeometry(24, 96);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: COLORS.floor,
    metalness: 0.35,
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
    reflectivity: 0.65,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Screen-space anti-aliased hairline architectural grid + subtle telemetry sweep
  const gridUniforms = {
    uTime: { value: 0 },
    uMinorColor: { value: new THREE.Color(0x0c2432) },
    uMajorColor: { value: new THREE.Color(0x164a66) },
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
        float fade = 1.0 - smoothstep(4.5, 16.5, dist);
        if (fade <= 0.001) discard;

        float minor = gridLine(vPos.xz * 2.0, 0.95) * 0.42;
        float major = gridLine(vPos.xz * 0.5, 1.25) * 0.85;

        // Precision center forward axis hairline
        float axisZ = 1.0 - smoothstep(0.0, max(fwidth(vPos.x) * 1.4, 0.012), abs(vPos.x));
        axisZ *= step(vPos.z, 1.6) * step(-11.0, vPos.z) * 0.42;

        // Subtle architectural range rings centered on rover
        float r = length(vPos.xz);
        float ring3 = 1.0 - smoothstep(0.0, max(fwidth(r) * 1.5, 0.018), abs(r - 3.15));
        float ring6 = 1.0 - smoothstep(0.0, max(fwidth(r) * 1.5, 0.018), abs(r - 6.2));
        float rings = (ring3 * 0.28 + ring6 * 0.18);

        // Slow subtle radar pulse wave expanding forward
        float pulseRadius = mod(uTime * 1.45, 10.5);
        float pulse = exp(-abs(r - pulseRadius) * 3.8) * 0.22 * step(vPos.z, 0.6);

        vec3 col = uMinorColor * minor + uMajorColor * major;
        vec3 accent = mix(uAccentColor, vec3(0.99, 0.45, 0.30), uFireHeat * 0.55);
        col += accent * (axisZ + rings + pulse);

        float alpha = clamp((minor + major + axisZ + rings + pulse) * fade, 0.0, 0.82);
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
/*  Procedural PyroBot 4WD Rover (Car-Style 4-Wheel Rover)                    */
/* -------------------------------------------------------------------------- */

function createWheelAssembly(isLeft, mats) {
  const wheelGroup = new THREE.Group();

  const tireRadius = 0.46;
  const tireWidth = 0.38;

  // Main rubber carcass (oriented along X axle)
  const tireGeo = new THREE.CylinderGeometry(tireRadius, tireRadius, tireWidth, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.rubber);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheelGroup.add(tire);

  // Subtle chamfered tire shoulders
  const shoulderGeo = new THREE.TorusGeometry(tireRadius - 0.03, 0.04, 10, 28);
  shoulderGeo.rotateY(Math.PI / 2);
  const shOuter = new THREE.Mesh(shoulderGeo, mats.rubber);
  shOuter.position.x = (isLeft ? -1 : 1) * (tireWidth * 0.46);
  const shInner = shOuter.clone();
  shInner.position.x = -shOuter.position.x;
  wheelGroup.add(shOuter, shInner);

  // 16 grooved directional rubber tread lugs so spin speed is unmistakable
  const lugCount = 16;
  const lugGeo = new THREE.BoxGeometry(tireWidth * 0.88, 0.055, 0.075);
  for (let i = 0; i < lugCount; i++) {
    const angle = (i / lugCount) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, mats.tread);
    lug.position.set(
      0,
      Math.cos(angle) * (tireRadius + 0.012),
      Math.sin(angle) * (tireRadius + 0.012)
    );
    lug.rotation.x = angle;
    lug.castShadow = true;
    wheelGroup.add(lug);
  }

  // Deep-dish anodized alloy rim barrel
  const rimGeo = new THREE.CylinderGeometry(tireRadius * 0.64, tireRadius * 0.64, tireWidth * 1.03, 24);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, mats.gunmetal);
  wheelGroup.add(rim);

  const sideSign = isLeft ? -1 : 1;

  // Machined brushed-silver outer rim lip
  const lipGeo = new THREE.TorusGeometry(tireRadius * 0.62, 0.024, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, mats.machinedSilver);
  lip.position.x = sideSign * (tireWidth * 0.51);
  wheelGroup.add(lip);

  // 5 sculpted machined spokes
  const spokeGeo = new THREE.BoxGeometry(0.045, tireRadius * 0.54, 0.068);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, mats.titanium);
    spoke.position.set(
      sideSign * (tireWidth * 0.47),
      Math.cos(a) * (tireRadius * 0.28),
      Math.sin(a) * (tireRadius * 0.28)
    );
    spoke.rotation.x = a;
    wheelGroup.add(spoke);
  }

  // Electric-blue anodized center-lock hub cap
  const capGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.08, 12);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, mats.brandAnodized);
  cap.position.x = sideSign * (tireWidth * 0.51);
  wheelGroup.add(cap);

  return wheelGroup;
}

function createPyroBotRover() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group(); // Allows subtle suspension pitch/roll
  root.add(bodyGroup);

  const carbonTex = createCarbonTexture();
  const pcbTex = createUnoQPcbTexture();
  const blanketTex = createFireBlanketTexture();

  const mats = {
    carbon: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: carbonTex,
      metalness: 0.32,
      roughness: 0.36,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      color: COLORS.gunmetal,
      metalness: 0.82,
      roughness: 0.32,
    }),
    darkArmor: new THREE.MeshStandardMaterial({
      color: 0x0e1820,
      metalness: 0.72,
      roughness: 0.38,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: COLORS.titanium,
      metalness: 0.88,
      roughness: 0.26,
    }),
    machinedSilver: new THREE.MeshStandardMaterial({
      color: COLORS.silver,
      metalness: 0.94,
      roughness: 0.18,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xc97b4b,
      metalness: 0.9,
      roughness: 0.25,
    }),
    brandAnodized: new THREE.MeshStandardMaterial({
      color: COLORS.brand,
      metalness: 0.78,
      roughness: 0.25,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x0d1216,
      metalness: 0.08,
      roughness: 0.88,
    }),
    tread: new THREE.MeshStandardMaterial({
      color: 0x141b21,
      metalness: 0.06,
      roughness: 0.92,
    }),
    pcb: new THREE.MeshStandardMaterial({
      map: pcbTex,
      metalness: 0.25,
      roughness: 0.42,
    }),
    lensGlass: new THREE.MeshPhysicalMaterial({
      color: 0x0a2538,
      metalness: 0.15,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
    }),
    ledBar: new THREE.MeshStandardMaterial({
      color: COLORS.brand,
      emissive: new THREE.Color(COLORS.brand),
      emissiveIntensity: 3.0,
      roughness: 0.15,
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
      metalness: 0.28,
      roughness: 0.52,
      side: THREE.DoubleSide,
    }),
  };

  /* ---- 1. Lower Armored Skid Tub & Chamfered Chassis Deck ---- */
  // Chamfered 2D chassis footprint extruded cleanly along Y
  const deckShape = new THREE.Shape();
  const hw = 0.94;
  const frontZ = 1.38; // shape Y maps to -Z after rotateX(-PI/2)
  const rearZ = -1.48;
  deckShape.moveTo(-hw + 0.28, frontZ);
  deckShape.lineTo(hw - 0.28, frontZ);
  deckShape.lineTo(hw, frontZ - 0.34);
  deckShape.lineTo(hw, rearZ + 0.28);
  deckShape.lineTo(hw - 0.24, rearZ);
  deckShape.lineTo(-hw + 0.24, rearZ);
  deckShape.lineTo(-hw, rearZ + 0.28);
  deckShape.lineTo(-hw, frontZ - 0.34);
  deckShape.closePath();

  const lowerTubGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  lowerTubGeo.rotateX(-Math.PI / 2);
  const lowerTub = new THREE.Mesh(lowerTubGeo, mats.darkArmor);
  lowerTub.position.y = 0.42;
  lowerTub.castShadow = true;
  lowerTub.receiveShadow = true;
  bodyGroup.add(lowerTub);

  // Upper machined carbon armor deck plate
  const upperDeckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  upperDeckGeo.rotateX(-Math.PI / 2);
  const upperDeck = new THREE.Mesh(upperDeckGeo, mats.carbon);
  upperDeck.scale.set(0.95, 1, 0.96);
  upperDeck.position.y = 0.80;
  upperDeck.castShadow = true;
  upperDeck.receiveShadow = true;
  bodyGroup.add(upperDeck);

  // Sculpted angled side armor fairings & brushed titanium accent rails
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.92), mats.titanium);
    rail.position.set(sx * 0.97, 0.68, 0.04);
    rail.castShadow = true;
    bodyGroup.add(rail);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.65), mats.brandAnodized);
    trim.position.set(sx * 1.01, 0.68, 0.04);
    bodyGroup.add(trim);
  }

  // Front armored bash bumper + chamfered bull-bar guards
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 0.22), mats.gunmetal);
  bumper.position.set(0, 0.56, -1.42);
  bumper.castShadow = true;
  bodyGroup.add(bumper);

  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.22), mats.gunmetal);
    cheek.position.set(sx * 0.84, 0.56, -1.32);
    cheek.rotation.y = sx * -0.52;
    cheek.castShadow = true;
    bodyGroup.add(cheek);
  }

  /* ---- 2. Electric-Blue #0297DE Front LED Light Bar ---- */
  const visorHousing = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.13, 0.14), mats.darkArmor);
  visorHousing.position.set(0, 0.77, -1.34);
  bodyGroup.add(visorHousing);

  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.055, 0.05), mats.ledBar);
  ledStrip.position.set(0, 0.77, -1.40);
  bodyGroup.add(ledStrip);

  // Subtle additive halo glow bar
  const ledHaloMat = new THREE.MeshBasicMaterial({
    color: COLORS.brand,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ledHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.22), ledHaloMat);
  ledHalo.position.set(0, 0.77, -1.435);
  ledHalo.rotation.y = Math.PI;
  bodyGroup.add(ledHalo);

  // Front accent point light casting cool cyan glow on the floor directly ahead
  const headlight = new THREE.PointLight(COLORS.brand, 1.35, 4.2, 1.8);
  headlight.position.set(0, 0.65, -1.68);
  bodyGroup.add(headlight);

  /* ---- 3. Dual Front Camera Turret (Logitech C925e Optics) ---- */
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 0.94, -1.08);
  bodyGroup.add(turretGroup);

  // Machined CNC gimbal pedestal
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.18, 16), mats.gunmetal);
  pedestal.position.y = 0.09;
  pedestal.castShadow = true;
  turretGroup.add(pedestal);

  // Logitech C925e panoramic webcam bar body
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.26), mats.darkArmor);
  camBody.position.set(0, 0.28, 0);
  camBody.castShadow = true;
  turretGroup.add(camBody);

  // Brushed aluminum top faceplate trim
  const camTop = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.03, 0.22), mats.titanium);
  camTop.position.set(0, 0.405, 0);
  turretGroup.add(camTop);

  // Dual recessed optical lenses (primary C925e HD optic + secondary depth/thermal optic)
  for (const lx of [-0.17, 0.17]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.094, 0.06, 24), mats.machinedSilver);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, 0.28, -0.145);
    turretGroup.add(bezel);

    const innerBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 20), mats.darkArmor);
    innerBarrel.rotation.x = Math.PI / 2;
    innerBarrel.position.set(lx, 0.28, -0.155);
    turretGroup.add(innerBarrel);

    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.lensGlass);
    glass.rotation.x = -Math.PI / 2;
    glass.position.set(lx, 0.28, -0.148);
    turretGroup.add(glass);
  }

  // Tiny camera active LED indicator
  const camLedMat = new THREE.MeshStandardMaterial({
    color: COLORS.brandBright,
    emissive: new THREE.Color(COLORS.brandBright),
    emissiveIntensity: 2.5,
  });
  const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), camLedMat);
  camLed.position.set(0.36, 0.32, -0.135);
  turretGroup.add(camLed);

  // Subtle architectural camera 65° HFOV floor projection hairlines
  const fovPts = [];
  const halfFov = THREE.MathUtils.degToRad(32.5);
  const fovLen = 6.2;
  const originX = 0;
  const originZ = -1.25;
  fovPts.push(new THREE.Vector3(originX, 0.02, originZ));
  fovPts.push(new THREE.Vector3(-Math.sin(halfFov) * fovLen, 0.02, originZ - Math.cos(halfFov) * fovLen));
  fovPts.push(new THREE.Vector3(originX, 0.02, originZ));
  fovPts.push(new THREE.Vector3(Math.sin(halfFov) * fovLen, 0.02, originZ - Math.cos(halfFov) * fovLen));
  const fovGeo = new THREE.BufferGeometry().setFromPoints(fovPts);
  const fovMat = new THREE.LineBasicMaterial({
    color: COLORS.brand,
    transparent: true,
    opacity: 0.2,
  });
  const fovLines = new THREE.LineSegments(fovGeo, fovMat);
  root.add(fovLines);

  /* ---- 4. Top-Mounted Qualcomm Arduino UNO Q Dark-Teal PCB ---- */
  const unoGroup = new THREE.Group();
  unoGroup.position.set(0, 0.96, -0.15);
  bodyGroup.add(unoGroup);

  // 4 brass PCB mounting standoffs
  const standoffGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.1, 8);
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.46, 0.46]) {
      const st = new THREE.Mesh(standoffGeo, mats.copper);
      st.position.set(sx, 0.02, sz);
      unoGroup.add(st);
    }
  }

  // Dark-teal Arduino UNO Q board
  const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.045, 1.08), mats.pcb);
  pcbMesh.position.y = 0.08;
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  unoGroup.add(pcbMesh);

  // Qualcomm metallic heat-spreader (central SoC)
  const socSpreader = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.065, 0.36), mats.machinedSilver);
  socSpreader.position.set(0.02, 0.135, -0.02);
  socSpreader.castShadow = true;
  unoGroup.add(socSpreader);

  // Micro etched core accent on heat-spreader
  const socCore = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.22), mats.titanium);
  socCore.position.set(0.02, 0.17, -0.02);
  unoGroup.add(socCore);

  // STM32U585 companion MCU chip
  const stmChip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.16), mats.darkArmor);
  stmChip.position.set(-0.14, 0.118, 0.28);
  unoGroup.add(stmChip);

  // USB-C port metal shell
  const usbc = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.12), mats.machinedSilver);
  usbc.position.set(0.18, 0.12, 0.49);
  unoGroup.add(usbc);

  // Dual GPIO female header rails along left & right edges
  for (const sx of [-0.38, 0.38]) {
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.78), mats.darkArmor);
    hdr.position.set(sx, 0.14, 0.02);
    unoGroup.add(hdr);
  }

  // Active status LED on UNO Q
  const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), mats.statusLed);
  statusLed.position.set(-0.24, 0.125, -0.34);
  unoGroup.add(statusLed);

  /* ---- 5. Suspension Axles & 4 Grooved Wheels ---- */
  const leftWheels = [];
  const rightWheels = [];

  const wheelPositions = [
    { x: -1.24, y: 0.47, z: -0.84, left: true },
    { x: -1.24, y: 0.47, z: 0.84, left: true },
    { x: 1.24, y: 0.47, z: -0.84, left: false },
    { x: 1.24, y: 0.47, z: 0.84, left: false },
  ];

  // Cross axles & machined aluminum suspension wishbones
  for (const az of [-0.84, 0.84]) {
    const axleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 2.38, 12), mats.titanium);
    axleShaft.rotation.z = Math.PI / 2;
    axleShaft.position.set(0, 0.47, az);
    root.add(axleShaft);

    for (const sx of [-1, 1]) {
      const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 14), mats.gunmetal);
      motorCan.rotation.z = Math.PI / 2;
      motorCan.position.set(sx * 0.82, 0.47, az);
      bodyGroup.add(motorCan);

      const copperCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.05, 14), mats.copper);
      copperCollar.rotation.z = Math.PI / 2;
      copperCollar.position.set(sx * 0.94, 0.47, az);
      bodyGroup.add(copperCollar);
    }
  }

  for (const wp of wheelPositions) {
    const w = createWheelAssembly(wp.left, mats);
    w.position.set(wp.x, wp.y, wp.z);
    root.add(w);
    if (wp.left) leftWheels.push(w);
    else rightWheels.push(w);
  }

  /* ---- 6. Single-Servo 180° Straight Fire-Blanket Arm ---- */
  // Twin rear-mounted CNC gantry uprights rising cleanly behind the UNO Q PCB
  // and cantilevering slightly to the high-torque servo hinge at z = -0.25, y = 1.46
  // so 0° stows flat over the rear deck and 180° swings straight forward over the fire!
  const hingeY = 1.46;
  const hingeZ = -0.26;

  for (const sx of [-1, 1]) {
    const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.36), mats.gunmetal);
    baseFoot.position.set(sx * 0.64, 0.95, 0.92);
    bodyGroup.add(baseFoot);

    // Swept architectural gantry strut from rear deck (z=+0.92) up to hinge (z=-0.26)
    const p0 = new THREE.Vector3(sx * 0.64, 0.96, 0.92);
    const p1 = new THREE.Vector3(sx * 0.64, 1.46, 0.56);
    const p2 = new THREE.Vector3(sx * 0.64, hingeY, hingeZ);
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const strutGeo = new THREE.TubeGeometry(curve, 16, 0.045, 10, false);
    const strut = new THREE.Mesh(strutGeo, mats.titanium);
    strut.castShadow = true;
    bodyGroup.add(strut);

    // Metallic bearing collar at hinge
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 18), mats.machinedSilver);
    collar.rotation.z = Math.PI / 2;
    collar.position.set(sx * 0.64, hingeY, hingeZ);
    bodyGroup.add(collar);
  }

  // High-torque single-servo drive motor housing on right side of hinge
  const servoHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 18), mats.gunmetal);
  servoHousing.rotation.z = Math.PI / 2;
  servoHousing.position.set(0.80, hingeY, hingeZ);
  servoHousing.castShadow = true;
  bodyGroup.add(servoHousing);

  const servoAccent = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.04, 18), mats.brandAnodized);
  servoAccent.rotation.z = Math.PI / 2;
  servoAccent.position.set(0.84, hingeY, hingeZ);
  bodyGroup.add(servoAccent);

  // Rear blanket rest cradle lip
  const cradleBar = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.06, 0.08), mats.titanium);
  cradleBar.position.set(0, 1.38, 1.32);
  bodyGroup.add(cradleBar);

  // Articulated 180° Arm Pivot Group
  // Local +Z extends rearward at rotation.x = 0 (stowed over rear deck).
  // Rotating rotation.x = -degToRad(angle) arcs upward (+Y at 90°) and forward (-Z at 180°).
  const armPivot = new THREE.Group();
  armPivot.position.set(0, hingeY, hingeZ);
  bodyGroup.add(armPivot);

  // Horizontal metallic hinge axle shaft
  const hingeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.48, 16), mats.machinedSilver);
  hingeShaft.rotation.z = Math.PI / 2;
  armPivot.add(hingeShaft);

  // Dual straight carbon-fiber deployment spars
  const sparLen = 2.75;
  for (const sx of [-0.52, 0.52]) {
    const clampHub = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.09, 14), mats.gunmetal);
    clampHub.rotation.z = Math.PI / 2;
    clampHub.position.set(sx, 0, 0);
    armPivot.add(clampHub);

    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.052, sparLen), mats.carbon);
    spar.position.set(sx, 0, sparLen / 2);
    spar.castShadow = true;
    armPivot.add(spar);
  }

  // Brushed titanium cross-bars holding the pre-spread 14"×14" fire blanket
  const frameWidth = 2.15;
  const blanketLen = 2.15;
  const blanketCenterZ = 1.72; // Stowed: z = +0.39..+2.54; Deployed 180°: z = -3.06..-0.91

  for (const fz of [blanketCenterZ - blanketLen / 2, blanketCenterZ + blanketLen / 2]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, frameWidth, 12), mats.machinedSilver);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.02, fz);
    bar.castShadow = true;
    armPivot.add(bar);
  }

  for (const fx of [-frameWidth / 2, frameWidth / 2]) {
    const sideRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, blanketLen, 10), mats.titanium);
    sideRod.rotation.x = Math.PI / 2;
    sideRod.position.set(fx, 0.02, blanketCenterZ);
    armPivot.add(sideRod);
  }

  // Subdivided 14"×14" fire-blanket panel so we can apply subtle organic heat/motion flex
  const blanketGeo = new THREE.PlaneGeometry(frameWidth - 0.04, blanketLen - 0.04, 14, 14);
  blanketGeo.rotateX(-Math.PI / 2);
  const blanketBaseY = new Float32Array(blanketGeo.attributes.position.count);
  for (let i = 0; i < blanketGeo.attributes.position.count; i++) {
    blanketBaseY[i] = blanketGeo.attributes.position.getY(i);
  }
  const blanketMesh = new THREE.Mesh(blanketGeo, mats.blanket);
  blanketMesh.position.set(0, 0.032, blanketCenterZ);
  blanketMesh.castShadow = true;
  blanketMesh.receiveShadow = true;
  armPivot.add(blanketMesh);

  return {
    root,
    bodyGroup,
    leftWheels,
    rightWheels,
    armPivot,
    blanketMesh,
    blanketGeo,
    blanketBaseY,
    ledMat: mats.ledBar,
    ledHaloMat,
    headlight,
    statusLedMat: mats.statusLed,
    camLedMat,
  };
}

/* -------------------------------------------------------------------------- */
/*  32 cm Optimal Deploy Target Ring                                          */
/* -------------------------------------------------------------------------- */

function createDeployTargetRing() {
  const group = new THREE.Group();
  group.position.set(0, 0.012, DEPLOY_RING_Z);

  const ringUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(COLORS.brand) },
    uReady: { value: 0 },
    uOpacity: { value: 0.72 },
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

        // Outer crisp segmented calibration ring
        float outerBand = smoothstep(0.032, 0.0, abs(r - 0.90));
        float dashes = smoothstep(-0.15, 0.15, sin(ang * 16.0 - uTime * (0.7 + uReady * 1.8)));
        float outer = outerBand * (0.45 + 0.55 * dashes);

        // Inner hairline ring
        float inner = smoothstep(0.018, 0.0, abs(r - 0.68)) * 0.55;

        // 4 cardinal architectural ticks
        float card = pow(abs(cos(ang * 2.0)), 28.0) * smoothstep(0.54, 0.58, r) * (1.0 - smoothstep(0.95, 0.99, r));

        // Center subtle deploy fill glow when ready
        float coreFill = (1.0 - smoothstep(0.0, 0.68, r)) * (0.06 + 0.16 * uReady * (0.7 + 0.3 * sin(uTime * 5.0)));

        float alpha = clamp((outer + inner + card * 0.85 + coreFill) * uOpacity, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.05 + uReady * 0.45), alpha);
      }
    `,
  });

  const ringPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(DEPLOY_RING_RADIUS * 2.3, DEPLOY_RING_RADIUS * 2.3),
    ringMat
  );
  ringPlane.rotation.x = -Math.PI / 2;
  group.add(ringPlane);

  // Floor calibration label decal just ahead of the ring
  const labelTex = createFloorLabelTexture("32 CM OPTIMAL DEPLOY");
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

  return { group, ringUniforms, labelMat };
}

/* -------------------------------------------------------------------------- */
/*  Volumetric Multi-Layer 3D Fire Target & Thermal Core Beacon               */
/* -------------------------------------------------------------------------- */

function createFireBeacon() {
  const group = new THREE.Group();
  group.visible = false;

  const flameUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };

  // Helper for custom GLSL volumetric teardrop flame layers
  const makeFlameMaterial = (innerCol, outerCol, speed, turbulence, opacity) =>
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

          // Taper into organic flame tongue
          float taper = mix(1.05, 0.06, pow(h, 1.25));
          p.xz *= taper;

          // Swirling upward turbulent licks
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

  // Base geometry: elongated sphere shifted so bottom sits near y=0
  const baseFlameGeo = new THREE.SphereGeometry(0.56, 28, 24);
  baseFlameGeo.scale(1.0, 1.65, 1.0);

  // Layer 1: White-hot inner thermal core
  const coreMesh = new THREE.Mesh(
    baseFlameGeo,
    makeFlameMaterial(0xfff7dd, 0xffa63b, 1.55, 0.72, 0.92)
  );
  coreMesh.scale.set(0.56, 0.68, 0.56);
  coreMesh.position.y = 0.42;
  group.add(coreMesh);

  // Layer 2: Primary cantaloupe/ember flame body
  const midMesh = new THREE.Mesh(
    baseFlameGeo,
    makeFlameMaterial(0xffb84d, COLORS.ember, 1.25, 1.05, 0.72)
  );
  midMesh.scale.set(0.92, 1.02, 0.92);
  midMesh.position.y = 0.62;
  group.add(midMesh);

  // Layer 3: Outer crimson-ember volumetric plasma envelope
  const outerMesh = new THREE.Mesh(
    baseFlameGeo,
    makeFlameMaterial(COLORS.ember, 0xc82208, 0.95, 1.35, 0.42)
  );
  outerMesh.scale.set(1.24, 1.3, 1.24);
  outerMesh.position.y = 0.74;
  group.add(outerMesh);

  // Ground thermal heat-pool ring under the fire
  const poolUniforms = {
    uTime: flameUniforms.uTime,
    uIntensity: flameUniforms.uIntensity,
  };
  const poolMat = new THREE.ShaderMaterial({
    uniforms: poolUniforms,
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

  // Rising glowing ember sparks particle system
  const sparkCount = 48;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeeds = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    sparkSeeds[i * 3 + 0] = Math.random() * Math.PI * 2; // angle
    sparkSeeds[i * 3 + 1] = 0.15 + Math.random() * 0.65; // radial spread
    sparkSeeds[i * 3 + 2] = Math.random(); // phase offset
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
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparks);

  // Dynamic flickering ember PointLight
  const fireLight = new THREE.PointLight(0xff6b35, 0, 12.5, 1.5);
  fireLight.position.set(0, 1.15, 0);
  group.add(fireLight);

  function updateSparks(t, intensity) {
    const pos = sparkGeo.attributes.position.array;
    for (let i = 0; i < sparkCount; i++) {
      const a = sparkSeeds[i * 3 + 0];
      const rad = sparkSeeds[i * 3 + 1];
      const phase = (sparkSeeds[i * 3 + 2] + t * 0.52) % 1.0;
      const swirl = a + phase * 3.4;
      const r = rad * (1.0 - phase * 0.45) * (0.7 + 0.3 * Math.sin(t * 2.5 + a));
      pos[i * 3 + 0] = Math.cos(swirl) * r;
      pos[i * 3 + 1] = 0.15 + phase * 2.35;
      pos[i * 3 + 2] = Math.sin(swirl) * r;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = 0.88 * intensity;
  }

  return { group, flameUniforms, fireLight, updateSparks };
}

/* -------------------------------------------------------------------------- */
/*  Dynamic Floor Directional Guidance Arc / Arrow                            */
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
        float across = abs(vUv.y - 0.5) * 2.0; // 0 center, 1 edge
        float edgeMask = 1.0 - smoothstep(0.68, 1.0, across);
        float borderRail = smoothstep(0.14, 0.0, abs(across - 0.82)) * 0.55;

        // Animated forward-flowing chevron pattern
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

  // Crisp glowing directional arrowhead at end of guidance curve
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

  // Safety / Halt / Deploy perimeter aura ring around the rover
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

  function updateCurve(action, firePos, isDangerousFire, t) {
    let showRibbon = false;
    let ribbonWidth = 0.44;
    let accentHex = COLORS.brand;
    let showHalo = false;
    let haloHex = COLORS.amber;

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
      const posAttr = ribbonGeo.attributes.position;
      const halfW = ribbonWidth * 0.5;

      for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS;
        guidanceCurve.getPoint(u, tmpPt);
        guidanceCurve.getTangent(u, tmpTan);
        // Perpendicular vector on XZ plane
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
      // Shape tip points along -Z after rotateX(-PI/2); orient to tangent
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
/*  Translucent 3D Obstacle & Person Warning Pillars Pool                     */
/* -------------------------------------------------------------------------- */

function createObstaclePillarPool(maxCount = 8) {
  const group = new THREE.Group();
  const pillars = [];

  const cylGeo = new THREE.CylinderGeometry(0.42, 0.48, 1.0, 12, 1, true);
  cylGeo.translate(0, 0.5, 0);
  const topCapGeo = new THREE.RingGeometry(0.32, 0.43, 24);
  topCapGeo.rotateX(-Math.PI / 2);
  const baseRingGeo = new THREE.RingGeometry(0.50, 0.62, 28);
  baseRingGeo.rotateX(-Math.PI / 2);
  const edgeGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.43, 0.49, 1.0, 8));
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

  function mapDetectionToWorld(det, index) {
    const isPerson = det && det.label === "person";

    // Optional direct telemetry fields if provided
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
      let cx = center ? center[0] : (bbox[0] + bbox[2]) * 0.5;
      let frameW = 640;

      if (bbox) {
        const bw = Math.max(1, bbox[2] - bbox[0]);
        const bh = Math.max(1, bbox[3] - bbox[1]);
        if (bbox[2] <= 1.05 && bbox[3] <= 1.05) {
          frameW = 1.0;
        } else {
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
      // Larger area_ratio -> closer to camera
      const prox = clamp(Math.sqrt(clamp(areaRatio, 0.01, 0.55)), 0.1, 0.74);
      distCm = isPerson ? clamp(165 - prox * 165, 36, 155) : clamp(150 - prox * 150, 32, 145);
    }

    const rad = THREE.MathUtils.degToRad(clamp(bearingDeg, -42, 42));
    const distUnits = clamp(DEPLOY_RING_Z * -1 + ((distCm - 32) / 100) * 4.2, 2.35, 7.2);
    const x = clamp(Math.sin(rad) * distUnits, -5.2, 5.2);
    const z = -Math.cos(rad) * distUnits;

    const radiusScale = clamp(0.75 + Math.sqrt(areaRatio) * 1.15, 0.72, 1.45);
    const height = isPerson ? 2.35 : 1.38;
    return { x, z, height, radiusScale, isPerson };
  }

  function syncDetections(detections) {
    const list = Array.isArray(detections) ? detections.slice(0, maxCount) : [];
    for (let i = 0; i < maxCount; i++) {
      const slot = pillars[i];
      if (i < list.length) {
        const mapped = mapDetectionToWorld(list[i], i);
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

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(COLORS.bg, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";
  container.appendChild(canvas);

  /* ---- Scene, Fog & Procedural Studio Environment ---- */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.bg);
  scene.fog = new THREE.FogExp2(COLORS.bg, 0.036);

  const envRT = buildStudioEnvironment(renderer);
  scene.environment = envRT.texture;

  /* ---- Camera & Custom Offline Damped Orbit State ---- */
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);

  const orbit = {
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
  const hemiLight = new THREE.HemisphereLight(0x285670, 0x03080c, 0.85);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xe5f5ff, 2.2);
  keyLight.position.set(5.5, 9.2, 4.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -8.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6fd4ff, 1.45);
  rimLight.position.set(-6.5, 4.8, -7.2);
  scene.add(rimLight);

  const cyanAccentLight = new THREE.PointLight(COLORS.brand, 2.4, 14, 1.6);
  cyanAccentLight.position.set(-3.6, 2.2, 2.2);
  scene.add(cyanAccentLight);

  /* ---- Stage, Rover, 32 cm Ring, Fire Beacon, Guidance, Obstacles ---- */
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

  /* ---- Live Telemetry State ---- */
  const live = {
    motorLeftPct: 0,
    motorRightPct: 0,
    smoothLeftPct: 0,
    smoothRightPct: 0,
    targetArmDeg: 0,
    currentArmDeg: 0,
    isDangerousFire: false,
    fireIntensity: 0,
    fireTargetPos: new THREE.Vector3(0, 0, DEPLOY_RING_Z),
    fireCurrentPos: new THREE.Vector3(0, 0, DEPLOY_RING_Z),
    action: "PATROL_CLEAR",
    readyToDeploy: false,
    manualStop: false,
    personClear: true,
    stm32Connected: false,
    deploying: false,
  };

  /* ---- Responsive Sizing ---- */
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

  /* ---- Custom Offline Pointer-Drag Orbit Controls ---- */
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
      /* ignore capture errors on synthetic events */
    }
  }

  function onPointerMove(e) {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;

    orbit.desiredAzimuth -= dx * 0.0068;
    orbit.desiredPolar = clamp(orbit.desiredPolar - dy * 0.0058, 0.16, 1.44);
  }

  function onPointerUp(e) {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    orbit.dragging = false;
    orbit.pointerId = null;
    canvas.style.cursor = "grab";
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onDoubleClick() {
    setCameraPreset(orbit.activePreset);
  }

  // Allow intentional Ctrl/Cmd+wheel zoom without hijacking Lenis/page scrolling
  function onWheel(e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    killCameraTween();
    orbit.desiredRadius = clamp(orbit.desiredRadius + e.deltaY * 0.008, 4.4, 15.0);
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  /* ---- Public API: setCameraPreset ---- */
  function setCameraPreset(presetName) {
    const key = Object.prototype.hasOwnProperty.call(CAMERA_PRESETS, presetName)
      ? presetName
      : "hero";
    const p = CAMERA_PRESETS[key];
    orbit.activePreset = key;
    orbit.userTouched = false;

    // Shortest-path azimuth rotation
    const shortestAzimuth = orbit.desiredAzimuth + normalizeAngleDelta(orbit.desiredAzimuth, p.azimuth);

    killCameraTween();

    if (typeof window !== "undefined" && window.gsap && typeof window.gsap.to === "function") {
      orbit.tween = window.gsap.to(orbit, {
        desiredAzimuth: shortestAzimuth,
        desiredPolar: p.polar,
        desiredRadius: p.radius,
        desiredTargetX: p.target.x,
        desiredTargetY: p.target.y,
        desiredTargetZ: p.target.z,
        duration: 1.05,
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

  /* ---- Public API: update(state) ---- */
  function update(state) {
    if (!state || typeof state !== "object") return;

    const nav = state.navigation || {};
    const safety = state.safety || {};

    live.motorLeftPct = clamp(Number(nav.motor_left_pct) || 0, -100, 100);
    live.motorRightPct = clamp(Number(nav.motor_right_pct) || 0, -100, 100);

    const rawArm =
      typeof safety.arm_angle_deg === "number"
        ? safety.arm_angle_deg
        : typeof nav.arm_angle_deg === "number"
          ? nav.arm_angle_deg
          : 0;
    live.targetArmDeg = clamp(rawArm, 0, 180);

    live.isDangerousFire = Boolean(nav.is_dangerous_fire);
    live.action = String(nav.action || "PATROL_CLEAR");
    live.readyToDeploy = Boolean(nav.ready_to_deploy) || live.action === "STOP_AND_DEPLOY_BLANKET";
    live.manualStop = Boolean(safety.manual_stop) || live.action === "ESTOP_HALT";
    live.personClear = nav.person_clear !== false;
    live.stm32Connected = Boolean(safety.stm32_bridge_connected);
    live.deploying = Boolean(safety.deploying);

    if (live.isDangerousFire) {
      const bearingDeg = clamp(Number(nav.bearing_deg) || 0, -44, 44);
      const bearingRad = THREE.MathUtils.degToRad(bearingDeg);
      const standoffCm = clamp(
        nav.standoff_cm != null ? Number(nav.standoff_cm) : 65,
        18,
        175
      );
      // Maps 32 cm exactly onto DEPLOY_RING_Z (-3.15), clamped cleanly inside stage bounds
      const distUnits = clamp(-DEPLOY_RING_Z + ((standoffCm - 32) / 100) * 4.3, 2.05, 7.6);
      const fx = clamp(Math.sin(bearingRad) * distUnits, -5.4, 5.4);
      const fz = -Math.cos(bearingRad) * distUnits;
      live.fireTargetPos.set(fx, 0, fz);
    }

    obstaclePool.syncDetections(state.obstacle_detections);
  }

  /* ---- Render Loop ---- */
  let rafId = 0;
  let disposed = false;
  let lastNow = performance.now();
  let elapsed = 0;
  const lookTarget = new THREE.Vector3();
  const deployRingCenter = new THREE.Vector3(0, 0, DEPLOY_RING_Z);
  const tmpRingColor = new THREE.Color();

  function animate(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    elapsed += dt;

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

    // Subtle mechanical pitch/roll response to differential thrust
    const avgThrust = (live.smoothLeftPct + live.smoothRightPct) * 0.005;
    const diffSteer = (live.smoothLeftPct - live.smoothRightPct) * 0.005;
    rover.bodyGroup.rotation.x = damp(rover.bodyGroup.rotation.x, avgThrust * 0.032, 6.0, dt);
    rover.bodyGroup.rotation.z = damp(rover.bodyGroup.rotation.z, -diffSteer * 0.025, 6.0, dt);
    rover.bodyGroup.position.y =
      Math.sin(elapsed * 2.2) * 0.004 + Math.abs(avgThrust) * Math.sin(elapsed * 24.0) * 0.004;

    /* 2. Articulated Single-Servo 180° Fire-Blanket Arm */
    live.currentArmDeg = damp(live.currentArmDeg, live.targetArmDeg, 7.5, dt);
    const armRad = THREE.MathUtils.degToRad(live.currentArmDeg);
    rover.armPivot.rotation.x = -armRad;

    // Subtle realistic thermal/airflow drape flex in the 14"×14" blanket panel
    const posAttr = rover.blanketGeo.attributes.position;
    const armVelFlex = clamp(Math.abs(live.targetArmDeg - live.currentArmDeg) / 45, 0, 1);
    const deployedRatio = clamp((live.currentArmDeg - 120) / 60, 0, 1);
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const normX = Math.abs(x) / 1.05;
      const normZ = Math.abs(z) / 1.05;
      const interior = Math.max(0, (1 - normX * normX) * (1 - normZ * normZ));
      const sag = -0.045 * interior * (0.25 + deployedRatio * 0.85);
      const ripple =
        Math.sin(elapsed * 6.5 + x * 3.2 + z * 2.8) *
        0.018 *
        interior *
        (0.2 + armVelFlex * 1.4 + deployedRatio * live.fireIntensity);
      posAttr.setY(i, rover.blanketBaseY[i] + sag + ripple);
    }
    posAttr.needsUpdate = true;

    /* 3. Rover LED & UNO Q Status Choreography */
    const ledPulse = 0.78 + 0.22 * Math.sin(elapsed * 4.2);
    if (live.manualStop) {
      const blink = Math.sin(elapsed * 12.0) > 0 ? 1 : 0.25;
      rover.ledMat.color.setHex(COLORS.estop);
      rover.ledMat.emissive.setHex(COLORS.estop);
      rover.ledMat.emissiveIntensity = 3.2 * blink;
      rover.ledHaloMat.color.setHex(COLORS.estop);
      rover.headlight.color.setHex(COLORS.estop);
      rover.statusLedMat.color.setHex(COLORS.estop);
      rover.statusLedMat.emissive.setHex(COLORS.estop);
    } else if (!live.personClear) {
      rover.ledMat.color.setHex(COLORS.amber);
      rover.ledMat.emissive.setHex(COLORS.amber);
      rover.ledMat.emissiveIntensity = 2.6 * ledPulse;
      rover.ledHaloMat.color.setHex(COLORS.amber);
      rover.headlight.color.setHex(COLORS.amber);
      rover.statusLedMat.color.setHex(COLORS.amber);
      rover.statusLedMat.emissive.setHex(COLORS.amber);
    } else if (live.readyToDeploy || live.deploying) {
      rover.ledMat.color.setHex(COLORS.ember);
      rover.ledMat.emissive.setHex(COLORS.ember);
      rover.ledMat.emissiveIntensity = 3.2 * (0.7 + 0.3 * Math.sin(elapsed * 9.0));
      rover.ledHaloMat.color.setHex(COLORS.ember);
      rover.headlight.color.setHex(COLORS.ember);
      rover.statusLedMat.color.setHex(COLORS.ember);
      rover.statusLedMat.emissive.setHex(COLORS.ember);
    } else {
      rover.ledMat.color.setHex(COLORS.brand);
      rover.ledMat.emissive.setHex(COLORS.brand);
      rover.ledMat.emissiveIntensity = 2.8 * ledPulse;
      rover.ledHaloMat.color.setHex(COLORS.brand);
      rover.headlight.color.setHex(COLORS.brand);
      const unoColor = live.stm32Connected ? COLORS.emerald : COLORS.brandBright;
      rover.statusLedMat.color.setHex(unoColor);
      rover.statusLedMat.emissive.setHex(unoColor);
      rover.statusLedMat.emissiveIntensity = 2.2 * (0.65 + 0.35 * Math.sin(elapsed * 3.6));
    }

    /* 4. 3D Volumetric Fire Beacon & Ember Illumination */
    live.fireIntensity = damp(live.fireIntensity, live.isDangerousFire ? 1.0 : 0.0, 5.5, dt);
    live.fireCurrentPos.x = damp(live.fireCurrentPos.x, live.fireTargetPos.x, 7.5, dt);
    live.fireCurrentPos.z = damp(live.fireCurrentPos.z, live.fireTargetPos.z, 7.5, dt);

    fireBeacon.flameUniforms.uTime.value = elapsed;
    fireBeacon.flameUniforms.uIntensity.value = live.fireIntensity;
    if (live.fireIntensity > 0.01) {
      fireBeacon.group.visible = true;
      fireBeacon.group.position.copy(live.fireCurrentPos);
      const sc = 0.72 + 0.28 * live.fireIntensity;
      // Visually dampen flame height slightly when blanket smothers it at 180°
      const smotherFactor =
        live.currentArmDeg > 155 &&
        live.fireCurrentPos.distanceTo(deployRingCenter) < 1.85
          ? 0.58
          : 1.0;
      fireBeacon.group.scale.set(sc, sc * smotherFactor, sc);
      const flicker =
        1.0 + 0.18 * Math.sin(elapsed * 19.3) + 0.12 * Math.cos(elapsed * 31.7);
      fireBeacon.fireLight.intensity = 5.4 * live.fireIntensity * flicker * smotherFactor;
      fireBeacon.updateSparks(elapsed, live.fireIntensity);
    } else {
      fireBeacon.group.visible = false;
      fireBeacon.fireLight.intensity = 0;
    }

    /* 5. Stage Shaders, 32 cm Target Ring, Guidance Arc & Obstacle Pillars */
    stage.gridUniforms.uTime.value = elapsed;
    stage.gridUniforms.uFireHeat.value = live.fireIntensity;
    stage.skyUniforms.uFireHeat.value = live.fireIntensity;

    targetRing.ringUniforms.uTime.value = elapsed;
    targetRing.ringUniforms.uReady.value = damp(
      targetRing.ringUniforms.uReady.value,
      live.readyToDeploy ? 1.0 : 0.0,
      6.0,
      dt
    );
    const ringHex = live.manualStop
      ? COLORS.estop
      : live.readyToDeploy || live.isDangerousFire
        ? COLORS.ember
        : COLORS.brand;
    tmpRingColor.setHex(ringHex);
    targetRing.ringUniforms.uColor.value.lerp(tmpRingColor, 1 - Math.exp(-6 * dt));

    guidance.ribbonUniforms.uTime.value = elapsed;
    guidance.updateCurve(live.action, live.fireCurrentPos, live.isDangerousFire, elapsed);

    obstaclePool.tick(dt, elapsed);

    /* 6. Damped Camera Orbit Update */
    const idleSway =
      !orbit.dragging && !orbit.userTouched && !orbit.tween && orbit.activePreset === "hero"
        ? Math.sin(elapsed * 0.35) * 0.055
        : 0;

    orbit.azimuth = damp(orbit.azimuth, orbit.desiredAzimuth + idleSway, 7.5, dt);
    orbit.polar = damp(orbit.polar, orbit.desiredPolar, 7.5, dt);
    orbit.radius = damp(orbit.radius, orbit.desiredRadius, 7.5, dt);
    orbit.targetX = damp(orbit.targetX, orbit.desiredTargetX, 7.5, dt);
    orbit.targetY = damp(orbit.targetY, orbit.desiredTargetY, 7.5, dt);
    orbit.targetZ = damp(orbit.targetZ, orbit.desiredTargetZ, 7.5, dt);

    const sinPhi = Math.sin(orbit.polar);
    camera.position.set(
      orbit.targetX + orbit.radius * sinPhi * Math.sin(orbit.azimuth),
      orbit.targetY + orbit.radius * Math.cos(orbit.polar),
      orbit.targetZ + orbit.radius * sinPhi * Math.cos(orbit.azimuth)
    );
    lookTarget.set(orbit.targetX, orbit.targetY, orbit.targetZ);
    camera.lookAt(lookTarget);

    renderer.render(scene, camera);
  }

  rafId = requestAnimationFrame(animate);

  /* ---- Public API: dispose() ---- */
  function dispose() {
    if (disposed) return;
    disposed = true;

    cancelAnimationFrame(rafId);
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
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("wheel", onWheel);

    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTexs = new Set();

    scene.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const matsArr = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of matsArr) {
          if (disposedMats.has(m)) continue;
          disposedMats.add(m);
          for (const key of Object.keys(m)) {
            const val = m[key];
            if (val && val.isTexture && !disposedTexs.has(val)) {
              disposedTexs.add(val);
              val.dispose();
            }
          }
          m.dispose();
        }
      }
    });

    if (envRT) envRT.dispose();
    renderer.dispose();
    if (canvas.parentNode === container) {
      container.removeChild(canvas);
    }
  }

  return {
    update,
    setCameraPreset,
    dispose,
  };
}
