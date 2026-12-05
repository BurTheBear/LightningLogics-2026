import * as THREE from "three";

const BG_HEX = 0x02070a;
const COLOR_BLUE = 0x0297de;
const COLOR_CYAN = 0x38e4ff;
const COLOR_APPLIANCE = 0x62d8ff;
const COLOR_EMBER = 0xfc734d;
const COLOR_EMBER_HOT = 0xffb184;
const COLOR_AMBER = 0xf5b952;
const COLOR_ESTOP = 0xe5484d;
const COLOR_SMOKE = 0xa8c6d8;
const COLOR_CANDLE = 0x3fd68f;

const CM_TO_WORLD = 0.01;
const DEPLOY_RING_CM = 8.23;
const PERSON_RING_CM = 55;
const MID_RING_CM = 100;
const OUTER_RING_CM = 200;

const CAMERA_HFOV_DEG = 70.42;
const HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_HFOV_DEG * 0.5);
const DEADBAND_RAD = HALF_FOV_RAD * 0.14; // matches ±14% straight fire pursuit center band

const PATH_SEGMENTS = 64;
const CHEVRON_COUNT = 8;
const MAX_OBSTACLES = 12;
const MAX_DPR = 1.5;
const MIN_FRAME_MS = 22;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function polarToXZ(bearingDeg, distCm, out) {
  const rad = THREE.MathUtils.degToRad(bearingDeg);
  const r = distCm * CM_TO_WORLD;
  out.set(Math.sin(rad) * r, 0, -Math.cos(rad) * r);
  return out;
}

function inferFrameWidth(state, detections) {
  if (state && Array.isArray(state.frame_size) && Number(state.frame_size[0]) > 0) {
    return Number(state.frame_size[0]);
  }
  if (state && typeof state.frame_width === "number" && state.frame_width > 0) {
    return state.frame_width;
  }
  if (state && typeof state.camera_width === "number" && state.camera_width > 0) {
    return state.camera_width;
  }
  let maxCoord = 0;
  if (Array.isArray(detections)) {
    for (let i = 0; i < detections.length; i++) {
      const d = detections[i];
      if (!d) continue;
      if (Array.isArray(d.bbox_xyxy) && d.bbox_xyxy.length >= 3) {
        maxCoord = Math.max(maxCoord, Number(d.bbox_xyxy[2]) || 0);
      }
      if (Array.isArray(d.center_xy) && d.center_xy.length >= 1) {
        maxCoord = Math.max(maxCoord, Number(d.center_xy[0]) || 0);
      }
    }
  }
  if (maxCoord > 960) return 1280;
  return 640;
}

function mapObstacleToPolar(det, frameWidth) {
  const label = String(det?.label || "obstacle");
  const areaRatio = clamp(Number(det?.area_ratio) || 0.04, 0.004, 0.85);
  const rawCx = Array.isArray(det?.center_xy) ? Number(det.center_xy[0]) : frameWidth * 0.5;
  const cx = Number.isFinite(rawCx) ? rawCx : frameWidth * 0.5;

  // Treat coordinates as normalized [0..1] only when bbox itself is normalized (avoids x=0..1px ambiguity)
  const bbox = Array.isArray(det?.bbox_xyxy) && det.bbox_xyxy.length === 4 ? det.bbox_xyxy : null;
  const isNormalized = bbox
    ? Number(bbox[2]) <= 1.05 && Number(bbox[3]) <= 1.05
    : frameWidth <= 1;
  const u = isNormalized ? cx : cx / Math.max(1, frameWidth);
  const dxNorm = clamp((u - 0.5) * 2.0, -1.0, 1.0);
  const bearingDeg = dxNorm * (CAMERA_HFOV_DEG * 0.5);

  const isPerson = label === "person";
  const isPet = label === "dynamic_pet";
  const k = isPerson ? 23.0 : isPet ? 19.0 : 24.5;
  const rawDist = Number(det?.distance_cm);
  const distCm = Number.isFinite(rawDist) && rawDist > 0
    ? clamp(rawDist, 24, 204)
    : clamp(k / Math.sqrt(areaRatio), 24, 204);

  return {
    label,
    isPerson,
    isAppliance: label === "kitchen_appliance",
    isPet,
    bearingDeg,
    distCm,
    areaRatio,
    confidence: clamp(Number(det?.confidence) || 0.5, 0, 1),
  };
}

function buildRingLine(radius, segments, color, opacity, y = 0.004, dashed = false) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.sin(a) * radius, y, -Math.cos(a) * radius));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color,
        transparent: true,
        opacity,
        dashSize: 0.042,
        gapSize: 0.028,
        depthWrite: false,
      })
    : new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      });
  const line = new THREE.Line(geom, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

function buildArcLine(radius, startRad, endRad, segments, color, opacity, y = 0.008) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = THREE.MathUtils.lerp(startRad, endRad, i / segments);
    pts.push(new THREE.Vector3(Math.sin(a) * radius, y, -Math.cos(a) * radius));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.Line(geom, mat);
}

function buildFloorLabel(text, colorHex, widthWorld = 0.34, heightWorld = 0.095, align = "left") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 28px "JetBrains Mono", "Consolas", "SFMono-Regular", monospace';
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = colorHex;
    const x = align === "right" ? canvas.width - 8 : align === "center" ? canvas.width * 0.5 : 8;
    ctx.fillText(text, x, canvas.height * 0.52);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const geom = new THREE.PlaneGeometry(widthWorld, heightWorld);
  geom.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(geom, mat);
}

function buildChevronGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.044);
  shape.lineTo(0.038, -0.022);
  shape.lineTo(0.022, -0.032);
  shape.lineTo(0, 0.008);
  shape.lineTo(-0.022, -0.032);
  shape.lineTo(-0.038, -0.022);
  shape.closePath();

  const geom = new THREE.ShapeGeometry(shape);
  // Rotate so shape +Y aligns with world -Z (forward)
  geom.rotateX(-Math.PI / 2);
  return geom;
}

function createFloorStage() {
  const group = new THREE.Group();

  // Architectural radial floor grid with seamless vignette dissolve into #02070A
  const floorGeom = new THREE.PlaneGeometry(4.8, 4.8);
  floorGeom.rotateX(-Math.PI / 2);
  const floorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColorGrid: { value: new THREE.Color(COLOR_BLUE) },
      uColorAlert: { value: new THREE.Color(COLOR_EMBER) },
      uAlertMix: { value: 0.0 },
      uPersonAlert: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorGrid;
      uniform vec3 uColorAlert;
      uniform float uAlertMix;
      uniform float uPersonAlert;
      uniform float uTime;
      varying vec2 vWorldXZ;

      void main() {
        float r = length(vWorldXZ);
        if (r > 2.38) discard;

        // Subtle Cartesian micro-grid (20 cm cells)
        vec2 cell = abs(fract(vWorldXZ / 0.20 - 0.5) - 0.5) / fwidth(vWorldXZ / 0.20);
        float gridLine = 1.0 - min(min(cell.x, cell.y), 1.0);

        // Micro crosshair dots at 20cm intersections
        vec2 local = fract(vWorldXZ / 0.20 + 0.5) - 0.5;
        float dotMask = smoothstep(0.065, 0.02, length(local));

        float radialFade = smoothstep(2.35, 0.25, r);
        float innerGlow = exp(-r * r * 1.4) * 0.085;

        // Person safety zone subtle amber floor wash inside 55 cm when triggered
        float personZone = smoothstep(0.57, 0.52, r) * uPersonAlert * (0.14 + 0.06 * sin(uTime * 6.0));

        // Standoff zone subtle ember floor wash inside 0.25 ft (7.62 cm / 0.0762 m) when fire active
        float deployZone = smoothstep(0.102, 0.072, r) * uAlertMix * (0.11 + 0.04 * sin(uTime * 4.5));

        vec3 baseCol = mix(uColorGrid, uColorAlert, uAlertMix * 0.25);
        float gridAlpha = (gridLine * 0.095 + dotMask * 0.14 + innerGlow) * radialFade;

        vec3 col = baseCol * gridAlpha;
        col += vec3(0.96, 0.72, 0.32) * personZone;
        col += uColorAlert * deployZone;

        float alpha = clamp(gridAlpha + personZone + deployZone, 0.0, 0.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const floorMesh = new THREE.Mesh(floorGeom, floorMat);
  floorMesh.position.y = 0.0;
  group.add(floorMesh);

  // Concentric range rings
  const deployRing = buildRingLine(DEPLOY_RING_CM * CM_TO_WORLD, 96, COLOR_EMBER, 0.85, 0.006, false);
  const deployInnerRing = buildRingLine(DEPLOY_RING_CM * CM_TO_WORLD - 0.014, 72, COLOR_EMBER, 0.28, 0.005, true);
  const personRing = buildRingLine(PERSON_RING_CM * CM_TO_WORLD, 112, COLOR_AMBER, 0.62, 0.005, true);
  const midRing = buildRingLine(MID_RING_CM * CM_TO_WORLD, 128, COLOR_BLUE, 0.42, 0.004, false);
  const outerRing = buildRingLine(OUTER_RING_CM * CM_TO_WORLD, 160, COLOR_BLUE, 0.32, 0.004, false);

  group.add(deployRing, deployInnerRing, personRing, midRing, outerRing);

  // Radial bearing spokes & precision compass ticks
  const tickPositions = [];
  const spokeAnglesDeg = [-90, -60, -35.2, -15, 0, 15, 35.2, 60, 90, 180];
  for (let i = 0; i < spokeAnglesDeg.length; i++) {
    const rad = THREE.MathUtils.degToRad(spokeAnglesDeg[i]);
    const sinA = Math.sin(rad);
    const cosA = -Math.cos(rad);
    const r0 = spokeAnglesDeg[i] === 0 ? 0.14 : 0.32;
    const r1 = OUTER_RING_CM * CM_TO_WORLD;
    tickPositions.push(sinA * r0, 0.003, cosA * r0, sinA * r1, 0.003, cosA * r1);
  }
  const spokeGeom = new THREE.BufferGeometry();
  spokeGeom.setAttribute("position", new THREE.Float32BufferAttribute(tickPositions, 3));
  const spokeMat = new THREE.LineBasicMaterial({
    color: COLOR_BLUE,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(spokeGeom, spokeMat));

  // Fine perimeter degree ticks on 100cm and 200cm rings
  const bezelPositions = [];
  for (let deg = -180; deg < 180; deg += 5) {
    const rad = THREE.MathUtils.degToRad(deg);
    const isMajor = deg % 15 === 0;
    const inFov = Math.abs(deg) <= 35;
    const lenOuter = isMajor ? 0.055 : 0.024;
    const rOut0 = 2.0;
    const rOut1 = 2.0 + lenOuter;
    const s = Math.sin(rad);
    const c = -Math.cos(rad);
    bezelPositions.push(s * rOut0, 0.004, c * rOut0, s * rOut1, 0.004, c * rOut1);

    if (inFov || isMajor) {
      const lenMid = isMajor ? 0.036 : 0.018;
      bezelPositions.push(s * (1.0 - lenMid), 0.004, c * (1.0 - lenMid), s * 1.0, 0.004, c * 1.0);
    }
  }
  const bezelGeom = new THREE.BufferGeometry();
  bezelGeom.setAttribute("position", new THREE.Float32BufferAttribute(bezelPositions, 3));
  const bezelMat = new THREE.LineBasicMaterial({
    color: COLOR_BLUE,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(bezelGeom, bezelMat));

  // Alignment center deadband rails (±4.9°) inside 70.42° FOV
  const deadbandPts = [];
  for (const sign of [-1, 1]) {
    const a = sign * DEADBAND_RAD;
    deadbandPts.push(
      Math.sin(a) * 0.18,
      0.005,
      -Math.cos(a) * 0.18,
      Math.sin(a) * 1.95,
      0.005,
      -Math.cos(a) * 1.95
    );
  }
  const deadbandGeom = new THREE.BufferGeometry();
  deadbandGeom.setAttribute("position", new THREE.Float32BufferAttribute(deadbandPts, 3));
  const deadbandMat = new THREE.LineDashedMaterial({
    color: COLOR_BLUE,
    transparent: true,
    opacity: 0.24,
    dashSize: 0.05,
    gapSize: 0.04,
    depthWrite: false,
  });
  const deadbandLines = new THREE.LineSegments(deadbandGeom, deadbandMat);
  deadbandLines.computeLineDistances();
  group.add(deadbandLines);

  // Crisp architectural range labels tucked cleanly outside the FOV rails
  const labelSpecs = [
    { text: "0.25 FT · 7.62 CM", r: 0.22, deg: 52, dx: 0.15, align: "left", color: "#fc734d", w: 0.42, h: 0.072 },
    { text: "55 CM", r: 0.58, deg: 39, dx: 0.12, align: "left", color: "#f5b952", w: 0.25, h: 0.072 },
    { text: "100 CM", r: 1.03, deg: 37, dx: 0.13, align: "left", color: "#5bc4f5", w: 0.29, h: 0.08 },
    { text: "200 CM", r: 2.02, deg: 36, dx: 0.14, align: "left", color: "#5bc4f5", w: 0.31, h: 0.084 },
    { text: "70.4° FOV", r: 1.56, deg: -38.5, dx: -0.14, align: "right", color: "#5bc4f5", w: 0.32, h: 0.08 },
  ];
  for (let i = 0; i < labelSpecs.length; i++) {
    const spec = labelSpecs[i];
    const lbl = buildFloorLabel(spec.text, spec.color, spec.w, spec.h, spec.align);
    const rad = THREE.MathUtils.degToRad(spec.deg);
    lbl.position.set(Math.sin(rad) * spec.r + spec.dx, 0.009, -Math.cos(rad) * spec.r);
    group.add(lbl);
  }

  return {
    group,
    floorMat,
    deployRing,
    personRing,
    midRing,
    outerRing,
  };
}

function createFovAndSweep() {
  const group = new THREE.Group();

  // 70.42° Logitech C925e Camera FOV translucent sector + subtle rotating radar sweep shader
  const sectorGeom = new THREE.PlaneGeometry(4.4, 4.4);
  sectorGeom.rotateX(-Math.PI / 2);
  const sectorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uHalfFov: { value: HALF_FOV_RAD },
      uOuterR: { value: 2.08 },
      uTime: { value: 0.0 },
      uSweepAngle: { value: 0.0 },
      uFovColor: { value: new THREE.Color(COLOR_BLUE) },
      uSweepColor: { value: new THREE.Color(0x47c9ff) },
      uSweepStrength: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vLocal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // x = right, y = forward (-z)
        vLocal = vec2(wp.x, -wp.z);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uHalfFov;
      uniform float uOuterR;
      uniform float uTime;
      uniform float uSweepAngle;
      uniform vec3 uFovColor;
      uniform vec3 uSweepColor;
      uniform float uSweepStrength;
      varying vec2 vLocal;

      const float PI = 3.14159265359;
      const float TWO_PI = 6.28318530718;

      void main() {
        float r = length(vLocal);
        if (r < 0.06 || r > uOuterR) discard;

        float angle = atan(vLocal.x, vLocal.y); // 0 = forward (-Z), +right, -left
        float absA = abs(angle);

        // 1. 65-degree Logitech C925e FOV wedge
        float fovMask = 1.0 - smoothstep(uHalfFov - 0.012, uHalfFov + 0.008, absA);
        float fovRadial = smoothstep(0.06, 0.24, r) * smoothstep(uOuterR, 0.35, r);
        float edgeDist = abs(absA - uHalfFov);
        float edgeGlow = exp(-edgeDist * 55.0) * smoothstep(uOuterR, 0.1, r);
        float scanWave = 0.88 + 0.12 * sin(r * 28.0 - uTime * 2.2);
        float fovAlpha = fovMask * (0.145 * fovRadial * scanWave + 0.035) + edgeGlow * 0.22;

        // 2. Rotating 360-degree radar sweep with phosphor trail (brighter inside FOV)
        float delta = mod(uSweepAngle - angle + TWO_PI, TWO_PI);
        float trail = exp(-delta * 4.2) * step(delta, 1.35);
        float beamLine = exp(-delta * 70.0);
        float sweepRadial = smoothstep(0.08, 0.22, r) * smoothstep(2.04, 1.88, r);
        float fovBoost = mix(0.42, 1.15, fovMask);
        float sweepAlpha = (trail * 0.17 + beamLine * 0.42) * sweepRadial * fovBoost * uSweepStrength;

        vec3 col = uFovColor * fovAlpha + uSweepColor * sweepAlpha;
        float alpha = clamp(fovAlpha + sweepAlpha, 0.0, 0.72);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const sectorMesh = new THREE.Mesh(sectorGeom, sectorMat);
  sectorMesh.position.y = 0.007;
  group.add(sectorMesh);

  // Crisp ±32.5° FOV boundary laser rails + outer FOV arc
  const railPts = [
    new THREE.Vector3(0, 0.01, 0),
    new THREE.Vector3(Math.sin(-HALF_FOV_RAD) * 2.04, 0.01, -Math.cos(-HALF_FOV_RAD) * 2.04),
    new THREE.Vector3(0, 0.01, 0),
    new THREE.Vector3(Math.sin(HALF_FOV_RAD) * 2.04, 0.01, -Math.cos(HALF_FOV_RAD) * 2.04),
  ];
  const railGeom = new THREE.BufferGeometry().setFromPoints(railPts);
  const railMat = new THREE.LineBasicMaterial({
    color: COLOR_CYAN,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(railGeom, railMat));

  const fovOuterArc = buildArcLine(2.0, -HALF_FOV_RAD, HALF_FOV_RAD, 48, COLOR_CYAN, 0.65, 0.01);
  const fovMidArc = buildArcLine(1.0, -HALF_FOV_RAD, HALF_FOV_RAD, 36, COLOR_CYAN, 0.42, 0.01);
  group.add(fovOuterArc, fovMidArc);

  return { group, sectorMat, railMat, fovOuterArc };
}

function createPyroBotOrigin() {
  const group = new THREE.Group();

  // Sleek 3D extruded rover chevron at origin
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.125);
  shape.lineTo(0.095, -0.075);
  shape.lineTo(0.032, -0.045);
  shape.lineTo(0, -0.068);
  shape.lineTo(-0.032, -0.045);
  shape.lineTo(-0.095, -0.075);
  shape.closePath();

  const extrudeGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  extrudeGeom.rotateX(-Math.PI / 2);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x091822,
    metalness: 0.55,
    roughness: 0.32,
    emissive: new THREE.Color(COLOR_BLUE),
    emissiveIntensity: 0.25,
  });
  const bodyMesh = new THREE.Mesh(extrudeGeom, bodyMat);
  bodyMesh.position.y = 0.01;
  group.add(bodyMesh);

  const edgeGeom = new THREE.EdgesGeometry(extrudeGeom, 24);
  const edgeMat = new THREE.LineBasicMaterial({
    color: COLOR_CYAN,
    transparent: true,
    opacity: 0.95,
  });
  const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat);
  edgeLines.position.copy(bodyMesh.position);
  group.add(edgeLines);

  // Differential-drive wheel thrust indicator bars (left & right)
  const wheelGeom = new THREE.BoxGeometry(0.022, 0.012, 0.095);
  const leftWheelMat = new THREE.MeshBasicMaterial({
    color: COLOR_BLUE,
    transparent: true,
    opacity: 0.45,
  });
  const rightWheelMat = new THREE.MeshBasicMaterial({
    color: COLOR_BLUE,
    transparent: true,
    opacity: 0.45,
  });
  const leftWheel = new THREE.Mesh(wheelGeom, leftWheelMat);
  leftWheel.position.set(-0.095, 0.016, 0.018);
  const rightWheel = new THREE.Mesh(wheelGeom, rightWheelMat);
  rightWheel.position.set(0.095, 0.016, 0.018);
  group.add(leftWheel, rightWheel);

  // Subtle origin anchor halo ring
  const haloRing = buildRingLine(0.145, 48, COLOR_BLUE, 0.48, 0.008, true);
  group.add(haloRing);

  return {
    group,
    bodyMat,
    edgeMat,
    leftWheelMat,
    rightWheelMat,
    haloRing,
  };
}

function createFireMarker() {
  const group = new THREE.Group();
  group.visible = false;

  // Pulsing volumetric fire core diamond
  const coreGeom = new THREE.OctahedronGeometry(0.058, 0);
  coreGeom.scale(1, 1.45, 1);
  const coreMat = new THREE.MeshBasicMaterial({
    color: COLOR_EMBER_HOT,
    transparent: true,
    opacity: 0.96,
  });
  const coreMesh = new THREE.Mesh(coreGeom, coreMat);
  coreMesh.position.y = 0.11;
  group.add(coreMesh);

  // Outer faceted wireframe cage around core
  const cageGeom = new THREE.OctahedronGeometry(0.092, 0);
  cageGeom.scale(1, 1.35, 1);
  const cageEdge = new THREE.EdgesGeometry(cageGeom);
  cageGeom.dispose();
  const cageMat = new THREE.LineBasicMaterial({
    color: COLOR_EMBER,
    transparent: true,
    opacity: 0.88,
  });
  const cageLines = new THREE.LineSegments(cageEdge, cageMat);
  cageLines.position.y = 0.11;
  group.add(cageLines);

  // Vertical luminous beacon spire
  const spirePts = [new THREE.Vector3(0, 0.01, 0), new THREE.Vector3(0, 0.34, 0)];
  const spireGeom = new THREE.BufferGeometry().setFromPoints(spirePts);
  const spireMat = new THREE.LineBasicMaterial({
    color: COLOR_EMBER,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const spire = new THREE.Line(spireGeom, spireMat);
  group.add(spire);

  // Radial ember floor bloom shader disc
  const bloomGeom = new THREE.PlaneGeometry(0.68, 0.68);
  bloomGeom.rotateX(-Math.PI / 2);
  const bloomMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(COLOR_EMBER) },
      uHot: { value: new THREE.Color(COLOR_EMBER_HOT) },
      uTime: { value: 0.0 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uHot;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        if (d > 1.0) discard;
        float pulse = 0.88 + 0.12 * sin(uTime * 5.8);
        float core = exp(-d * d * 12.0) * pulse;
        float halo = exp(-d * d * 3.0) * 0.55;
        vec3 col = mix(uColor, uHot, core);
        float alpha = clamp((core * 0.85 + halo) * uIntensity, 0.0, 0.9);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const bloomMesh = new THREE.Mesh(bloomGeom, bloomMat);
  bloomMesh.position.y = 0.012;
  group.add(bloomMesh);

  // Two staggered expanding sonar pulse rings
  const rippleRings = [
    buildRingLine(0.12, 48, COLOR_EMBER, 0.8, 0.014, false),
    buildRingLine(0.12, 48, COLOR_EMBER_HOT, 0.8, 0.014, false),
  ];
  group.add(rippleRings[0], rippleRings[1]);

  // Direct line-of-sight hairline vector from PyroBot origin to fire marker
  const losPositions = new Float32Array(6);
  const losGeom = new THREE.BufferGeometry();
  losGeom.setAttribute("position", new THREE.BufferAttribute(losPositions, 3));
  const losMat = new THREE.LineDashedMaterial({
    color: COLOR_EMBER,
    transparent: true,
    opacity: 0.42,
    dashSize: 0.038,
    gapSize: 0.032,
    depthWrite: false,
  });
  const losLine = new THREE.Line(losGeom, losMat);
  losLine.visible = false;

  return {
    group,
    coreMesh,
    coreMat,
    cageLines,
    cageMat,
    spireMat,
    bloomMat,
    rippleRings,
    losLine,
    losPositions,
  };
}

function createTrajectorySystem() {
  const group = new THREE.Group();

  // Dynamic curved ribbon mesh updated in place along CubicBezierCurve3
  const vertCount = (PATH_SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(PATH_SEGMENTS * 6);

  for (let i = 0; i <= PATH_SEGMENTS; i++) {
    const u = i / PATH_SEGMENTS;
    uvs[i * 4 + 0] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
  }
  for (let i = 0; i < PATH_SEGMENTS; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    const idx = i * 6;
    indices[idx + 0] = a;
    indices[idx + 1] = b;
    indices[idx + 2] = c;
    indices[idx + 3] = b;
    indices[idx + 4] = d;
    indices[idx + 5] = c;
  }

  const ribbonGeom = new THREE.BufferGeometry();
  ribbonGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  ribbonGeom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  ribbonGeom.setIndex(new THREE.BufferAttribute(indices, 1));

  const ribbonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColorStart: { value: new THREE.Color(COLOR_BLUE) },
      uColorEnd: { value: new THREE.Color(COLOR_EMBER) },
      uTime: { value: 0.0 },
      uSpeed: { value: 1.2 },
      uOpacity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColorStart;
      uniform vec3 uColorEnd;
      uniform float uTime;
      uniform float uSpeed;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float across = abs(vUv.y - 0.5) * 2.0; // 0 at center, 1 at edge
        float core = exp(-across * across * 24.0);
        float glow = exp(-across * across * 3.8) * 0.52;

        // Animated flowing energy pulses along curve
        float wave = 0.72 + 0.28 * sin((vUv.x * 16.0 - uTime * uSpeed * 5.2));
        float endFade = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.90, vUv.x);

        vec3 col = mix(uColorStart, uColorEnd, smoothstep(0.15, 0.95, vUv.x));
        col += vec3(0.35, 0.35, 0.35) * core * 0.55;

        float alpha = (core * 0.95 + glow) * wave * endFade * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeom, ribbonMat);
  ribbonMesh.frustumCulled = false;
  group.add(ribbonMesh);

  // Moving chevron pulses along the Bezier trajectory
  const chevronGeom = buildChevronGeometry();
  const chevrons = [];
  for (let i = 0; i < CHEVRON_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: COLOR_EMBER_HOT,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(chevronGeom, mat);
    mesh.visible = false;
    group.add(mesh);
    chevrons.push(mesh);
  }

  // Destination endpoint waypoint reticle on the floor
  const endpointRing = buildRingLine(0.075, 36, COLOR_EMBER, 0.78, 0.015, false);
  endpointRing.visible = false;
  group.add(endpointRing);

  // 0.25 ft (7.62 cm) AEGIS-DRAG Standoff Lock Ring (counter-rotating segmented ember brackets + subtle 0.25 ft halo ring)
  const lockGroup = new THREE.Group();
  lockGroup.visible = false;

  const lockOuter = new THREE.Group();
  const lockInner = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const base = (k * Math.PI) / 2 + 0.14;
    lockOuter.add(buildArcLine(DEPLOY_RING_CM * CM_TO_WORLD + 0.032, base, base + 0.92, 18, COLOR_EMBER, 0.92, 0.022));
    lockInner.add(buildArcLine(Math.max(0.04, DEPLOY_RING_CM * CM_TO_WORLD - 0.025), base + 0.25, base + 0.82, 14, COLOR_EMBER_HOT, 0.85, 0.022));
  }
  // Subtle full-perimeter 0.25 ft (7.62 cm) passive standoff lock halo ring
  const standoffHaloRing = buildRingLine(DEPLOY_RING_CM * CM_TO_WORLD, 72, COLOR_EMBER_HOT, 0.58, 0.024, false);
  lockGroup.add(lockOuter, lockInner, standoffHaloRing);
  group.add(lockGroup);

  // E-STOP / Hold perimeter lock ring around PyroBot
  const holdGroup = new THREE.Group();
  holdGroup.visible = false;
  const holdRingOuter = buildRingLine(0.24, 48, COLOR_ESTOP, 0.9, 0.024, false);
  const holdRingInner = buildRingLine(0.18, 48, COLOR_ESTOP, 0.6, 0.024, true);
  holdGroup.add(holdRingOuter, holdRingInner);
  group.add(holdGroup);

  return {
    group,
    ribbonMesh,
    ribbonGeom,
    ribbonMat,
    positions,
    chevrons,
    endpointRing,
    lockGroup,
    lockOuter,
    lockInner,
    standoffHaloRing,
    holdGroup,
    holdRingOuter,
    holdRingInner,
  };
}

function createObstaclePool() {
  const group = new THREE.Group();
  const slots = [];

  // Shared geometries for zero per-frame allocations
  const personBodyGeom = new THREE.CylinderGeometry(0.032, 0.044, 0.17, 14);
  const personHeadGeom = new THREE.OctahedronGeometry(0.032, 1);
  const blockGeom = new THREE.BoxGeometry(0.125, 0.095, 0.125);
  const blockEdgesGeom = new THREE.EdgesGeometry(blockGeom);
  const petGeom = new THREE.OctahedronGeometry(0.045, 0);
  const petEdgesGeom = new THREE.EdgesGeometry(petGeom);
  const tetherGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.005, 0),
    new THREE.Vector3(0, 0.075, 0),
  ]);

  for (let i = 0; i < MAX_OBSTACLES; i++) {
    const root = new THREE.Group();
    root.visible = false;

    // --- Person pin + animated warning halo ---
    const personGroup = new THREE.Group();
    const personMat = new THREE.MeshStandardMaterial({
      color: COLOR_AMBER,
      emissive: new THREE.Color(COLOR_AMBER),
      emissiveIntensity: 0.42,
      roughness: 0.35,
      metalness: 0.25,
      transparent: true,
      opacity: 0.92,
    });
    const personBody = new THREE.Mesh(personBodyGeom, personMat);
    personBody.position.y = 0.095;
    const personHead = new THREE.Mesh(personHeadGeom, personMat);
    personHead.position.y = 0.215;

    const haloInner = buildRingLine(0.115, 40, COLOR_AMBER, 0.9, 0.015, false);
    const haloOuter = buildRingLine(0.165, 48, COLOR_AMBER, 0.72, 0.014, true);
    const haloDiscGeom = new THREE.RingGeometry(0.04, 0.17, 36);
    haloDiscGeom.rotateX(-Math.PI / 2);
    const haloDiscMat = new THREE.MeshBasicMaterial({
      color: COLOR_AMBER,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloDisc = new THREE.Mesh(haloDiscGeom, haloDiscMat);
    haloDisc.position.y = 0.011;

    personGroup.add(personBody, personHead, haloInner, haloOuter, haloDisc);
    root.add(personGroup);

    // --- Crisp cyan geometric block (furniture_obstacle / kitchen_appliance) ---
    const blockGroup = new THREE.Group();
    const blockFillMat = new THREE.MeshStandardMaterial({
      color: 0x092b3a,
      emissive: new THREE.Color(COLOR_CYAN),
      emissiveIntensity: 0.22,
      roughness: 0.25,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
    });
    const blockMesh = new THREE.Mesh(blockGeom, blockFillMat);
    blockMesh.position.y = 0.052;
    const blockWireMat = new THREE.LineBasicMaterial({
      color: COLOR_CYAN,
      transparent: true,
      opacity: 0.92,
    });
    const blockWire = new THREE.LineSegments(blockEdgesGeom, blockWireMat);
    blockWire.position.y = 0.052;
    const blockPad = buildRingLine(0.095, 4, COLOR_CYAN, 0.42, 0.01, false);
    blockPad.rotation.y = Math.PI / 4;

    blockGroup.add(blockMesh, blockWire, blockPad);
    root.add(blockGroup);

    // --- Dynamic pet / fallback agile diamond ---
    const petGroup = new THREE.Group();
    const petMat = new THREE.MeshBasicMaterial({
      color: COLOR_AMBER,
      transparent: true,
      opacity: 0.78,
    });
    const petMesh = new THREE.Mesh(petGeom, petMat);
    petMesh.position.y = 0.075;
    const petWire = new THREE.LineSegments(
      petEdgesGeom,
      new THREE.LineBasicMaterial({ color: COLOR_CYAN, transparent: true, opacity: 0.9 })
    );
    petWire.position.y = 0.075;
    const petTether = new THREE.Line(
      tetherGeom,
      new THREE.LineBasicMaterial({ color: COLOR_CYAN, transparent: true, opacity: 0.35 })
    );
    petGroup.add(petMesh, petWire, petTether);
    root.add(petGroup);

    group.add(root);
    slots.push({
      root,
      personGroup,
      personMat,
      haloInner,
      haloOuter,
      haloDiscMat,
      blockGroup,
      blockFillMat,
      blockWireMat,
      petGroup,
      active: false,
      isPerson: false,
      isAppliance: false,
      isPet: false,
      distCm: 100,
      targetPos: new THREE.Vector3(),
      currentPos: new THREE.Vector3(),
      targetScale: 1,
      currentScale: 1,
      initialized: false,
    });
  }

  return { group, slots };
}

/**
 * Graceful 2D Canvas fallback when WebGL is unavailable or context is lost.
 */
function initCanvas2DFallback(container) {
  let disposed = false;
  let rafId = 0;
  let latestState = null;

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.background = "#02070A";
  canvas.setAttribute("aria-label", "PyroBot Tactical Radar (2D Fallback)");
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  let width = 320;
  let height = 240;

  function resize() {
    if (disposed) return;
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    width = rect.width;
    height = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(resize);
    ro.observe(container);
  } else {
    window.addEventListener("resize", resize);
  }
  resize();

  const startMs = performance.now();

  function draw(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(draw);
    if (!ctx) return;

    const t = (nowMs - startMs) * 0.001;
    const nav = latestState?.navigation || {};
    const safety = latestState?.safety || {};
    const obstacles = Array.isArray(latestState?.obstacle_detections)
      ? latestState.obstacle_detections
      : [];

    ctx.fillStyle = "#02070A";
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.82;
    const maxR = Math.min(width * 0.44, height * 0.74);
    const scale = maxR / OUTER_RING_CM;

    // 70.42° FOV cone
    const halfFov = HALF_FOV_RAD;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR * 1.02, -Math.PI / 2 - halfFov, -Math.PI / 2 + halfFov);
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
    grad.addColorStop(0, "rgba(2,151,222,0.22)");
    grad.addColorStop(1, "rgba(2,151,222,0.03)");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(56,228,255,0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Concentric rings
    const rings = [
      { cm: DEPLOY_RING_CM, color: "#FC734D", dash: [] },
      { cm: PERSON_RING_CM, color: "#F5B952", dash: [5, 4] },
      { cm: MID_RING_CM, color: "rgba(2,151,222,0.55)", dash: [] },
      { cm: OUTER_RING_CM, color: "rgba(2,151,222,0.4)", dash: [] },
    ];
    for (const ring of rings) {
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash(ring.dash);
      ctx.arc(cx, cy, ring.cm * scale, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.cm === DEPLOY_RING_CM ? 1.4 : 1;
      ctx.stroke();
      ctx.restore();
    }

    // Radar sweep line
    const sweepA = -Math.PI / 2 + ((t * 1.15) % (Math.PI * 2));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepA) * maxR, cy + Math.sin(sweepA) * maxR);
    ctx.strokeStyle = "rgba(71,201,255,0.48)";
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();

    // Obstacles
    const fw = inferFrameWidth(latestState, obstacles);
    for (let i = 0; i < Math.min(obstacles.length, MAX_OBSTACLES); i++) {
      const m = mapObstacleToPolar(obstacles[i], fw);
      const rad = THREE.MathUtils.degToRad(m.bearingDeg);
      const ox = cx + Math.sin(rad) * m.distCm * scale;
      const oy = cy - Math.cos(rad) * m.distCm * scale;
      if (m.isPerson) {
        ctx.beginPath();
        ctx.arc(ox, oy, 11 + Math.sin(t * 5) * 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = "#F5B952";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ox, oy, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#F5B952";
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(56,228,255,0.32)";
        ctx.strokeStyle = "#38E4FF";
        ctx.lineWidth = 1.2;
        ctx.fillRect(ox - 6, oy - 6, 12, 12);
        ctx.strokeRect(ox - 6, oy - 6, 12, 12);
      }
    }

    // Fire target & curved trajectory
    const isFire = Boolean(nav.is_dangerous_fire) && nav.standoff_cm != null;
    if (isFire && !safety.manual_stop) {
      const bRad = THREE.MathUtils.degToRad(Number(nav.bearing_deg) || 0);
      const dist = clamp(Number(nav.standoff_cm) || 80, 3, 210);
      const fx = cx + Math.sin(bRad) * dist * scale;
      const fy = cy - Math.cos(bRad) * dist * scale;

      const action = String(nav.action || "");
      if (
        action !== "FIRE_STANDOFF_HOLD" &&
        action !== "DRAG_BLANKET_READY" &&
        action !== "CONFIRMING_FIRE" &&
        action !== "HOLD_PERSON_NEARBY"
      ) {
        const steer = Number(nav.steer) || 0;
        const detour = action === "AVOID_LEFT" ? -42 : action === "AVOID_RIGHT" ? 42 : steer * 24;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.bezierCurveTo(cx + detour, cy - dist * scale * 0.35, fx + detour * 0.4, fy + 26, fx, fy);
        ctx.strokeStyle = action.startsWith("AVOID_") ? "#F5B952" : "#FC734D";
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }

      // Pulsing fire dot
      const pulse = 8 + Math.sin(t * 6) * 3;
      ctx.beginPath();
      ctx.arc(fx, fy, pulse, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(252,115,77,0.32)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#FC734D";
      ctx.fill();
    }

    // PyroBot origin chevron
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fillStyle = safety.manual_stop ? "#E5484D" : "#0297DE";
    ctx.fill();
    ctx.strokeStyle = "#EAF4FA";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  rafId = requestAnimationFrame(draw);

  return {
    update(state) {
      if (disposed) return;
      latestState = state || null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", resize);
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    },
  };
}

/**
 * Initialize the Igloo.inc + Lusion-inspired 3D Spatial Tactical Radar & Path Guidance display.
 *
 * @param {HTMLElement} container DOM element that hosts the radar canvas
 * @returns {{ update: (state: any) => void, dispose: () => void }}
 */
export function initTacticalRadar(container) {
  if (!container) {
    return { update() {}, dispose() {} };
  }

  // Test WebGL availability gracefully before instantiating Three.js renderer
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
  } catch (_) {
    return initCanvas2DFallback(container);
  }

  let disposed = false;
  let contextLost = false;
  let rafId = 0;

  renderer.setClearColor(BG_HEX, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const domEl = renderer.domElement;
  domEl.style.width = "100%";
  domEl.style.height = "100%";
  domEl.style.display = "block";
  domEl.style.outline = "none";
  domEl.setAttribute("aria-label", "PyroBot 3D Spatial Tactical Radar");
  container.appendChild(domEl);

  // Scene & low-FOV angled perspective camera
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_HEX);
  scene.fog = new THREE.FogExp2(BG_HEX, 0.085);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  const lookAtTarget = new THREE.Vector3(0, 0.0, -0.78);
  const baseCamPos = new THREE.Vector3(0, 3.85, 3.05);
  let aspectScale = 1.0;

  // Subtle architectural lighting for 3D rover & obstacle blocks
  const ambientLight = new THREE.AmbientLight(0x88c4e8, 0.72);
  const keyLight = new THREE.DirectionalLight(0xeaf6ff, 1.05);
  keyLight.position.set(1.6, 4.5, 2.2);
  const rimLight = new THREE.DirectionalLight(COLOR_BLUE, 0.65);
  rimLight.position.set(-2.2, 2.0, -2.5);
  scene.add(ambientLight, keyLight, rimLight);

  // Build modular stage assemblies
  const stage = createFloorStage();
  const fovSweep = createFovAndSweep();
  const rover = createPyroBotOrigin();
  const fireMarker = createFireMarker();
  const trajectory = createTrajectorySystem();
  const obstaclePool = createObstaclePool();

  scene.add(
    stage.group,
    fovSweep.group,
    rover.group,
    fireMarker.group,
    fireMarker.losLine,
    trajectory.group,
    obstaclePool.group
  );

  // Reduced motion preference
  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Subtle damped pointer parallax for tactile Igloo/Lusion feel
  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  function onPointerMove(e) {
    if (reducedMotion) return;
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    pointerTarget.x = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    pointerTarget.y = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
  }
  function onPointerLeave() {
    pointerTarget.x = 0;
    pointerTarget.y = 0;
  }
  container.addEventListener("pointermove", onPointerMove, { passive: true });
  container.addEventListener("pointerleave", onPointerLeave, { passive: true });

  // Live telemetry state + smoothed animation state
  const telemetry = {
    action: "WAITING_FOR_CAMERA",
    bearingDeg: 0,
    standoffCm: null,
    isDangerousFire: false,
    throttle: 0,
    steer: 0,
    motorLeftPct: 0,
    motorRightPct: 0,
    readyToDeploy: false,
    personClear: true,
    obstacleBlocking: false,
    confidence: 0,
    manualStop: false,
    hasSmoke: false,
    hasCandle: false,
    obstacles: [],
  };

  const smooth = {
    bearingDeg: 0,
    standoffCm: 100,
    fireInitialized: false,
    fireOpacity: 0,
    pathOpacity: 0,
    alertMix: 0,
    personAlert: 0,
    throttle: 0,
    steer: 0,
  };

  // Scratch vectors & Bezier curve reused every frame (zero GC pressure)
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3()
  );
  const tmpFirePos = new THREE.Vector3();
  const tmpEndPos = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();

  // Resize handling
  function handleResize() {
    if (disposed) return;
    const rect = container.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w < 2 || h < 2) return;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setSize(w, h, false);

    const aspect = w / h;
    camera.aspect = aspect;
    aspectScale = clamp(1.48 / Math.max(aspect, 0.55), 0.96, 1.62);
    camera.updateProjectionMatrix();
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", handleResize);
  handleResize();

  // Context loss guard
  function onContextLost(e) {
    e.preventDefault();
    contextLost = true;
  }
  function onContextRestored() {
    contextLost = false;
    handleResize();
  }
  domEl.addEventListener("webglcontextlost", onContextLost);
  domEl.addEventListener("webglcontextrestored", onContextRestored);

  // Visibility pause/resume to keep CPU/GPU idle when tab hidden
  let lastFrameMs = performance.now();
  let elapsed = 0;

  function onVisibilityChange() {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else if (!rafId) {
      lastFrameMs = performance.now();
      rafId = requestAnimationFrame(animate);
    }
  }
  document.addEventListener("visibilitychange", onVisibilityChange);

  function updateState(state) {
    if (disposed || !state) return;

    const nav = state.navigation || {};
    const safety = state.safety || {};

    telemetry.action = String(nav.action || "PATROL_CLEAR");
    telemetry.bearingDeg = clamp(Number(nav.bearing_deg) || 0, -45, 45);
    telemetry.standoffCm =
      nav.standoff_cm != null && Number.isFinite(Number(nav.standoff_cm))
        ? clamp(Number(nav.standoff_cm), 3, 230)
        : null;
    telemetry.isDangerousFire = Boolean(nav.is_dangerous_fire);
    telemetry.throttle = clamp(Number(nav.throttle) || 0, -1, 1);
    telemetry.steer = clamp(Number(nav.steer) || 0, -1, 1);
    telemetry.motorLeftPct = Number(nav.motor_left_pct) || 0;
    telemetry.motorRightPct = Number(nav.motor_right_pct) || 0;
    telemetry.readyToDeploy =
      Boolean(nav.standoff_locked) ||
      telemetry.action === "FIRE_STANDOFF_HOLD" ||
      telemetry.action === "DRAG_BLANKET_READY";
    telemetry.personClear = nav.person_clear !== false && telemetry.action !== "HOLD_PERSON_NEARBY";
    telemetry.obstacleBlocking = Boolean(nav.obstacle_blocking);
    telemetry.confidence = clamp(Number(nav.confidence) || 0, 0, 1);
    telemetry.manualStop = Boolean(safety.manual_stop) || telemetry.action === "ESTOP_HALT";
    telemetry.hasSmoke =
      telemetry.action === "INSPECT_SMOKE_LEFT" ||
      telemetry.action === "INSPECT_SMOKE_RIGHT" ||
      telemetry.action === "MONITOR_SMOKE";
    telemetry.hasCandle = telemetry.action === "IGNORE_SAFE_FLAME";

    // Map live obstacle_detections into pooled spatial targets
    const rawObs = Array.isArray(state.obstacle_detections) ? state.obstacle_detections : [];
    const frameW = inferFrameWidth(state, rawObs);
    const count = Math.min(rawObs.length, MAX_OBSTACLES);
    const mapped = [];
    for (let i = 0; i < count; i++) {
      mapped.push(mapObstacleToPolar(rawObs[i], frameW));
    }
    // Sort people first so safety targets always claim primary slots
    mapped.sort((a, b) => Number(b.isPerson) - Number(a.isPerson) || a.distCm - b.distCm);
    telemetry.obstacles = mapped;

    for (let i = 0; i < MAX_OBSTACLES; i++) {
      const slot = obstaclePool.slots[i];
      if (i < mapped.length) {
        const m = mapped[i];
        slot.active = true;
        slot.isPerson = m.isPerson;
        slot.isAppliance = m.isAppliance;
        slot.isPet = m.isPet;
        slot.distCm = m.distCm;
        polarToXZ(m.bearingDeg, m.distCm, slot.targetPos);
        slot.targetScale = clamp(0.76 + Math.sqrt(m.areaRatio) * 1.15, 0.78, 1.52);
        if (!slot.initialized) {
          slot.currentPos.copy(slot.targetPos);
          slot.currentScale = slot.targetScale;
          slot.initialized = true;
        }
      } else {
        slot.active = false;
        slot.initialized = false;
      }
    }
  }

  function updateTrajectoryRibbon(halfWidth) {
    const posArr = trajectory.positions;
    for (let i = 0; i <= PATH_SEGMENTS; i++) {
      const t = i / PATH_SEGMENTS;
      curve.getPointAt(t, tmpPt);
      curve.getTangentAt(t, tmpTan);
      tmpNorm.set(-tmpTan.z, 0, tmpTan.x);
      if (tmpNorm.lengthSq() < 1e-6) {
        tmpNorm.set(1, 0, 0);
      } else {
        tmpNorm.normalize();
      }
      // Subtle width taper toward tip
      const w = halfWidth * (1.0 - t * 0.22);
      const base = i * 6;
      const y = 0.017;
      posArr[base + 0] = tmpPt.x - tmpNorm.x * w;
      posArr[base + 1] = y;
      posArr[base + 2] = tmpPt.z - tmpNorm.z * w;
      posArr[base + 3] = tmpPt.x + tmpNorm.x * w;
      posArr[base + 4] = y;
      posArr[base + 5] = tmpPt.z + tmpNorm.z * w;
    }
    trajectory.ribbonGeom.attributes.position.needsUpdate = true;
  }

  let lastRenderMs = 0;

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (contextLost || document.hidden) return;
    if (lastRenderMs > 0 && nowMs - lastRenderMs < MIN_FRAME_MS) return;
    lastRenderMs = nowMs;

    const dt = clamp((nowMs - lastFrameMs) * 0.001, 0.001, 0.05);
    lastFrameMs = nowMs;
    const motionScale = reducedMotion ? 0.28 : 1.0;
    elapsed += dt * motionScale;

    // 1. Camera with subtle damped parallax
    pointerCurrent.x = damp(pointerCurrent.x, pointerTarget.x, 5.5, dt);
    pointerCurrent.y = damp(pointerCurrent.y, pointerTarget.y, 5.5, dt);
    camera.position.set(
      (baseCamPos.x + pointerCurrent.x * 0.36) * aspectScale,
      (baseCamPos.y - pointerCurrent.y * 0.18) * aspectScale,
      (baseCamPos.z + pointerCurrent.y * 0.14) * aspectScale
    );
    camera.lookAt(lookAtTarget);

    // 2. Smooth telemetry channels
    const targetHasFire = telemetry.isDangerousFire && !telemetry.manualStop;
    const rawStandoff = telemetry.standoffCm != null ? telemetry.standoffCm : 95;
    if (targetHasFire && !smooth.fireInitialized) {
      smooth.bearingDeg = telemetry.bearingDeg;
      smooth.standoffCm = rawStandoff;
      smooth.fireInitialized = true;
    } else if (targetHasFire) {
      smooth.bearingDeg = damp(smooth.bearingDeg, telemetry.bearingDeg, 10.5, dt);
      smooth.standoffCm = damp(smooth.standoffCm, rawStandoff, 8.5, dt);
    } else {
      smooth.fireInitialized = false;
      smooth.bearingDeg = damp(smooth.bearingDeg, telemetry.bearingDeg, 6.0, dt);
    }

    smooth.throttle = damp(smooth.throttle, telemetry.throttle, 10, dt);
    smooth.steer = damp(smooth.steer, telemetry.steer, 10, dt);
    smooth.alertMix = damp(smooth.alertMix, targetHasFire ? 1.0 : 0.0, 6.0, dt);
    smooth.personAlert = damp(smooth.personAlert, telemetry.personClear ? 0.0 : 1.0, 8.0, dt);

    // 3. Stage & FOV shader uniforms
    stage.floorMat.uniforms.uTime.value = elapsed;
    stage.floorMat.uniforms.uAlertMix.value = smooth.alertMix;
    stage.floorMat.uniforms.uPersonAlert.value = smooth.personAlert;

    // Emphasize 55 cm safety ring when person detected inside safety zone
    stage.personRing.material.opacity = telemetry.personClear
      ? 0.52
      : 0.78 + 0.22 * Math.sin(elapsed * 8.0);
    stage.deployRing.material.opacity = telemetry.readyToDeploy
      ? 0.96
      : 0.72 + smooth.alertMix * 0.2;

    const sweepSpeed = telemetry.manualStop ? 0.0 : targetHasFire ? 1.55 : 0.95;
    fovSweep.sectorMat.uniforms.uTime.value = elapsed;
    fovSweep.sectorMat.uniforms.uSweepAngle.value = (elapsed * sweepSpeed) % (Math.PI * 2);
    fovSweep.sectorMat.uniforms.uSweepStrength.value = telemetry.manualStop ? 0.15 : 1.0;

    if (telemetry.manualStop) {
      tmpColorA.setHex(COLOR_ESTOP);
    } else if (!telemetry.personClear) {
      tmpColorA.setHex(COLOR_AMBER);
    } else if (targetHasFire) {
      tmpColorA.setHex(COLOR_BLUE).lerp(tmpColorB.setHex(COLOR_EMBER), 0.32);
    } else {
      tmpColorA.setHex(COLOR_BLUE);
    }
    fovSweep.sectorMat.uniforms.uFovColor.value.lerp(tmpColorA, 1 - Math.exp(-6 * dt));

    // 4. PyroBot origin chevron telemetry styling
    const roverAccent = telemetry.manualStop
      ? COLOR_ESTOP
      : !telemetry.personClear
      ? COLOR_AMBER
      : targetHasFire
      ? COLOR_EMBER
      : telemetry.hasCandle
      ? COLOR_CANDLE
      : COLOR_CYAN;
    rover.edgeMat.color.lerp(tmpColorA.setHex(roverAccent), 1 - Math.exp(-8 * dt));
    rover.bodyMat.emissive.lerp(tmpColorA.setHex(roverAccent), 1 - Math.exp(-8 * dt));
    rover.bodyMat.emissiveIntensity = 0.22 + 0.12 * Math.sin(elapsed * 3.2) + smooth.alertMix * 0.2;
    rover.haloRing.rotation.y = elapsed * (telemetry.manualStop ? 0 : 0.45);

    const leftMag = Math.max(
      Math.abs(telemetry.motorLeftPct) / 100,
      clamp(Math.abs(smooth.throttle + smooth.steer * 0.75), 0, 1)
    );
    const rightMag = Math.max(
      Math.abs(telemetry.motorRightPct) / 100,
      clamp(Math.abs(smooth.throttle - smooth.steer * 0.75), 0, 1)
    );
    rover.leftWheelMat.opacity = 0.28 + leftMag * 0.72;
    rover.rightWheelMat.opacity = 0.28 + rightMag * 0.72;
    rover.leftWheelMat.color.setHex(leftMag > 0.12 ? roverAccent : COLOR_BLUE);
    rover.rightWheelMat.color.setHex(rightMag > 0.12 ? roverAccent : COLOR_BLUE);

    // 5. Glowing Pulsing Fire Marker & LOS Vector
    polarToXZ(smooth.bearingDeg, smooth.standoffCm, tmpFirePos);
    smooth.fireOpacity = damp(smooth.fireOpacity, targetHasFire ? 1.0 : 0.0, 9.0, dt);

    if (smooth.fireOpacity > 0.02) {
      fireMarker.group.visible = true;
      fireMarker.group.position.copy(tmpFirePos);

      const corePulse = 1.0 + 0.16 * Math.sin(elapsed * 6.5);
      fireMarker.coreMesh.scale.set(corePulse, corePulse * 1.45, corePulse);
      fireMarker.coreMesh.rotation.y = elapsed * 2.1;
      fireMarker.cageLines.rotation.y = -elapsed * 1.4;
      fireMarker.coreMat.opacity = 0.96 * smooth.fireOpacity;
      fireMarker.cageMat.opacity = 0.85 * smooth.fireOpacity;
      fireMarker.spireMat.opacity = 0.65 * smooth.fireOpacity;

      fireMarker.bloomMat.uniforms.uTime.value = elapsed;
      fireMarker.bloomMat.uniforms.uIntensity.value =
        (0.85 + telemetry.confidence * 0.35) * smooth.fireOpacity;

      // Two staggered expanding sonar ripples
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        const phase = (elapsed * 0.85 + rIdx * 0.5) % 1.0;
        const sc = 0.75 + phase * 2.45;
        const ring = fireMarker.rippleRings[rIdx];
        ring.scale.set(sc, 1, sc);
        ring.material.opacity = (1.0 - phase) * (1.0 - phase) * 0.78 * smooth.fireOpacity;
      }

      // Update LOS line from PyroBot origin to fire marker
      fireMarker.losLine.visible = true;
      fireMarker.losPositions[0] = 0;
      fireMarker.losPositions[1] = 0.014;
      fireMarker.losPositions[2] = 0;
      fireMarker.losPositions[3] = tmpFirePos.x;
      fireMarker.losPositions[4] = 0.014;
      fireMarker.losPositions[5] = tmpFirePos.z;
      fireMarker.losLine.geometry.attributes.position.needsUpdate = true;
      fireMarker.losLine.computeLineDistances();
      fireMarker.losLine.material.opacity = 0.42 * smooth.fireOpacity;
    } else {
      fireMarker.group.visible = false;
      fireMarker.losLine.visible = false;
    }

    // 6. Animated Bezier Planned-Movement Trajectory + Moving Chevron Pulses + Lock Rings
    const action = telemetry.action;
    const isDeployLock =
      !telemetry.manualStop &&
      telemetry.personClear &&
      (telemetry.readyToDeploy ||
        action === "FIRE_STANDOFF_HOLD" ||
        action === "DRAG_BLANKET_READY");
    const isHoldOrStop = telemetry.manualStop || !telemetry.personClear;

    trajectory.lockGroup.visible = isDeployLock;
    if (isDeployLock) {
      trajectory.lockOuter.rotation.y = elapsed * 1.15;
      trajectory.lockInner.rotation.y = -elapsed * 1.65;
      const lockPulse = 1.0 + 0.045 * Math.sin(elapsed * 7.5);
      trajectory.lockGroup.scale.set(lockPulse, 1, lockPulse);
    }

    trajectory.holdGroup.visible = isHoldOrStop;
    if (isHoldOrStop) {
      const holdColor = telemetry.manualStop ? COLOR_ESTOP : COLOR_AMBER;
      trajectory.holdRingOuter.material.color.setHex(holdColor);
      trajectory.holdRingInner.material.color.setHex(holdColor);
      trajectory.holdRingInner.rotation.y = -elapsed * 1.2;
      const hp = 1.0 + 0.06 * Math.sin(elapsed * 7.0);
      trajectory.holdGroup.scale.set(hp, 1, hp);
    }

    // Determine whether to draw an active movement trajectory curve
    const hasManualDrive = Math.abs(smooth.throttle) > 0.04 || Math.abs(smooth.steer) > 0.06;
    const isDetour =
      action === "AVOID_LEFT" ||
      action === "AVOID_RIGHT" ||
      action === "AI_AVOID_LEFT" ||
      action === "AI_AVOID_RIGHT";
    const isTurnInPlace =
      action === "TURN_LEFT" ||
      action === "TURN_RIGHT" ||
      action === "AI_PIVOT_LEFT" ||
      action === "AI_PIVOT_RIGHT" ||
      action === "TRIANGULATED_TURN_LEFT" ||
      action === "TRIANGULATED_TURN_RIGHT" ||
      action === "INSPECT_SMOKE_LEFT" ||
      action === "INSPECT_SMOKE_RIGHT";
    const isBackUp =
      action === "BACK_UP_SLIGHTLY" ||
      action === "AI_ESCAPE_REVERSE" ||
      smooth.throttle < -0.05;
    const showPath =
      !isHoldOrStop &&
      !isDeployLock &&
      action !== "CONFIRMING_FIRE" &&
      action !== "AI_DARK_LENS_HOLD" &&
      (targetHasFire || isTurnInPlace || isBackUp || hasManualDrive);

    smooth.pathOpacity = damp(smooth.pathOpacity, showPath ? 1.0 : 0.0, 9.5, dt);

    if (smooth.pathOpacity > 0.02) {
      let pathColorStart = COLOR_BLUE;
      let pathColorEnd = COLOR_EMBER;
      let chevronColor = COLOR_EMBER_HOT;
      let chevronSpeed = 0.52 + Math.min(0.8, Math.abs(smooth.throttle) * 0.6 + Math.abs(smooth.steer) * 0.4);

      if (isBackUp) {
        // Short reverse recovery trajectory aft (+Z)
        curve.v0.set(0, 0, 0.04);
        curve.v1.set(0, 0, 0.14);
        curve.v2.set(smooth.steer * 0.08, 0, 0.28);
        curve.v3.set(smooth.steer * 0.12, 0, 0.42);
        pathColorStart = COLOR_AMBER;
        pathColorEnd = COLOR_EMBER;
        chevronColor = COLOR_AMBER;
      } else if (isDetour) {
        // Pronounced S-curve cubic Bezier detour around blocking obstacle
        const dir = action === "AVOID_LEFT" || action === "AI_AVOID_LEFT" ? -1 : 1;
        const targetDistCm = clamp(smooth.standoffCm - DEPLOY_RING_CM * 0.7, 18, 190);
        polarToXZ(smooth.bearingDeg, targetDistCm, tmpEndPos);
        const endZ = Math.min(-0.42, tmpEndPos.z);
        const lateralSwing = dir * clamp(0.36 + Math.abs(smooth.steer) * 0.22, 0.34, 0.62);

        curve.v0.set(0, 0, -0.04);
        curve.v1.set(lateralSwing, 0, endZ * 0.32);
        curve.v2.set(lateralSwing * 0.92 + tmpEndPos.x * 0.35, 0, endZ * 0.72);
        curve.v3.copy(tmpEndPos);

        pathColorStart = COLOR_AMBER;
        pathColorEnd = COLOR_EMBER;
        chevronColor = COLOR_AMBER;
        chevronSpeed = 0.78;
      } else if (isTurnInPlace) {
        // Curved rotational heading arc toward bearing
        const dir =
          action === "TURN_LEFT" ||
          action === "AI_PIVOT_LEFT" ||
          action === "TRIANGULATED_TURN_LEFT" ||
          action === "INSPECT_SMOKE_LEFT"
            ? -1
            : action === "TURN_RIGHT" ||
              action === "AI_PIVOT_RIGHT" ||
              action === "TRIANGULATED_TURN_RIGHT" ||
              action === "INSPECT_SMOKE_RIGHT"
            ? 1
            : smooth.steer < 0
            ? -1
            : 1;
        const arcBearing =
          Math.abs(smooth.bearingDeg) > 6 ? smooth.bearingDeg : dir * 28;
        const arcRadiusCm = targetHasFire ? clamp(smooth.standoffCm * 0.72, 48, 125) : 72;
        polarToXZ(arcBearing, arcRadiusCm, tmpEndPos);

        curve.v0.set(0, 0, -0.05);
        curve.v1.set(dir * 0.05, 0, -arcRadiusCm * CM_TO_WORLD * 0.42);
        curve.v2.set(tmpEndPos.x * 0.55 + dir * 0.14, 0, tmpEndPos.z * 0.85);
        curve.v3.copy(tmpEndPos);

        if (telemetry.hasSmoke && !targetHasFire) {
          pathColorStart = COLOR_BLUE;
          pathColorEnd = COLOR_SMOKE;
          chevronColor = COLOR_CYAN;
        } else {
          pathColorStart = COLOR_BLUE;
          pathColorEnd = COLOR_EMBER;
          chevronColor = COLOR_EMBER_HOT;
        }
      } else if (targetHasFire) {
        // Straight forward (MOVE_FORWARD) or curved approach (APPROACH_LEFT / APPROACH_RIGHT)
        const approachDistCm = clamp(smooth.standoffCm - DEPLOY_RING_CM * 0.78, 6, 195);
        polarToXZ(smooth.bearingDeg, approachDistCm, tmpEndPos);

        const isStraight = action === "MOVE_FORWARD" || Math.abs(smooth.steer) < 0.08;
        const steerPull = isStraight ? smooth.steer * 0.05 : smooth.steer * 0.22;

        curve.v0.set(0, 0, -0.04);
        curve.v1.set(steerPull * 0.55, 0, tmpEndPos.z * 0.36);
        curve.v2.set(tmpEndPos.x * 0.68 + steerPull * 0.35, 0, tmpEndPos.z * 0.72);
        curve.v3.copy(tmpEndPos);

        pathColorStart = COLOR_BLUE;
        pathColorEnd = COLOR_EMBER;
        chevronColor = COLOR_EMBER_HOT;
      } else {
        // Generic kinematic differential-drive arc fallback from (throttle, steer)
        const reach = clamp(Math.abs(smooth.throttle) * 1.15 + 0.32, 0.32, 1.45);
        const turnX = smooth.steer * reach * 0.78;
        curve.v0.set(0, 0, -0.04);
        curve.v1.set(0, 0, -reach * 0.38);
        curve.v2.set(turnX * 0.45, 0, -reach * 0.76);
        curve.v3.set(turnX, 0, -reach);

        pathColorStart = COLOR_BLUE;
        pathColorEnd = COLOR_CYAN;
        chevronColor = COLOR_CYAN;
      }

      updateTrajectoryRibbon(isDetour ? 0.068 : 0.054);
      trajectory.ribbonMesh.visible = true;
      trajectory.ribbonMat.uniforms.uColorStart.value.setHex(pathColorStart);
      trajectory.ribbonMat.uniforms.uColorEnd.value.setHex(pathColorEnd);
      trajectory.ribbonMat.uniforms.uTime.value = elapsed;
      trajectory.ribbonMat.uniforms.uSpeed.value = chevronSpeed;
      trajectory.ribbonMat.uniforms.uOpacity.value = smooth.pathOpacity;

      // Endpoint waypoint reticle
      trajectory.endpointRing.visible = true;
      trajectory.endpointRing.position.set(curve.v3.x, 0.015, curve.v3.z);
      const endPulse = 0.88 + 0.16 * Math.sin(elapsed * 5.0);
      trajectory.endpointRing.scale.set(endPulse, 1, endPulse);
      trajectory.endpointRing.material.color.setHex(pathColorEnd);
      trajectory.endpointRing.material.opacity = 0.75 * smooth.pathOpacity;

      // Animate flowing 3D chevron pulses along the curve
      for (let i = 0; i < CHEVRON_COUNT; i++) {
        const t = (i / CHEVRON_COUNT + elapsed * chevronSpeed) % 1.0;
        const mesh = trajectory.chevrons[i];
        curve.getPointAt(t, tmpPt);
        curve.getTangentAt(t, tmpTan);

        mesh.visible = true;
        mesh.position.set(tmpPt.x, 0.025, tmpPt.z);
        mesh.rotation.y = Math.atan2(-tmpTan.x, -tmpTan.z);

        const edgeFade = Math.min(1, t / 0.14) * Math.min(1, (1 - t) / 0.14);
        const pulseScale = 0.82 + 0.28 * edgeFade;
        mesh.scale.set(pulseScale, 1, pulseScale);
        mesh.material.color.setHex(chevronColor);
        mesh.material.opacity = edgeFade * 0.92 * smooth.pathOpacity;
      }
    } else {
      trajectory.ribbonMesh.visible = false;
      trajectory.ribbonMat.uniforms.uOpacity.value = 0;
      trajectory.endpointRing.visible = false;
      for (let i = 0; i < CHEVRON_COUNT; i++) {
        trajectory.chevrons[i].visible = false;
      }
    }

    // 7. Live Obstacle & Person Spatial Blips
    for (let i = 0; i < MAX_OBSTACLES; i++) {
      const slot = obstaclePool.slots[i];
      if (!slot.active) {
        slot.root.visible = false;
        continue;
      }

      slot.root.visible = true;
      slot.currentPos.x = damp(slot.currentPos.x, slot.targetPos.x, 10, dt);
      slot.currentPos.z = damp(slot.currentPos.z, slot.targetPos.z, 10, dt);
      slot.currentScale = damp(slot.currentScale, slot.targetScale, 8, dt);

      slot.root.position.set(slot.currentPos.x, 0, slot.currentPos.z);

      slot.personGroup.visible = slot.isPerson;
      slot.blockGroup.visible = !slot.isPerson && !slot.isPet;
      slot.petGroup.visible = slot.isPet;

      if (slot.isPerson) {
        const urgent = slot.distCm <= PERSON_RING_CM + 5 || !telemetry.personClear;
        const haloColor = urgent ? COLOR_EMBER : COLOR_AMBER;
        slot.personMat.color.setHex(COLOR_AMBER);
        slot.personMat.emissive.setHex(haloColor);
        slot.haloInner.material.color.setHex(haloColor);
        slot.haloOuter.material.color.setHex(haloColor);
        slot.haloDiscMat.color.setHex(haloColor);

        const pulse = 1.0 + 0.18 * Math.sin(elapsed * (urgent ? 7.5 : 4.0) + i);
        slot.haloOuter.scale.set(pulse, 1, pulse);
        slot.haloOuter.rotation.y = elapsed * 0.9;
        slot.haloDiscMat.opacity = (urgent ? 0.28 : 0.15) * (0.85 + 0.15 * Math.sin(elapsed * 6.0));
        slot.personGroup.scale.setScalar(clamp(slot.currentScale * 0.92, 0.82, 1.25));
      } else if (slot.isPet) {
        slot.petGroup.rotation.y = elapsed * 1.8;
        slot.petGroup.scale.setScalar(clamp(slot.currentScale, 0.8, 1.25));
      } else {
        const wireColor = slot.isAppliance ? COLOR_APPLIANCE : COLOR_CYAN;
        slot.blockWireMat.color.setHex(wireColor);
        slot.blockFillMat.emissive.setHex(wireColor);
        slot.blockGroup.scale.set(slot.currentScale, clamp(slot.currentScale * 0.9, 0.75, 1.35), slot.currentScale);
      }
    }

    renderer.render(scene, camera);
  }

  rafId = requestAnimationFrame(animate);

  return {
    update: updateState,
    dispose() {
      if (disposed) return;
      disposed = true;

      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }

      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", onPointerLeave);
      domEl.removeEventListener("webglcontextlost", onContextLost);
      domEl.removeEventListener("webglcontextrestored", onContextRestored);

      const disposedGeoms = new Set();
      const disposedMats = new Set();
      const disposedTex = new Set();

      scene.traverse((obj) => {
        if (obj.geometry && !disposedGeoms.has(obj.geometry)) {
          disposedGeoms.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let m = 0; m < mats.length; m++) {
            const mat = mats[m];
            if (!mat || disposedMats.has(mat)) continue;
            disposedMats.add(mat);
            if (mat.map && !disposedTex.has(mat.map)) {
              disposedTex.add(mat.map);
              mat.map.dispose();
            }
            if (mat.alphaMap && !disposedTex.has(mat.alphaMap)) {
              disposedTex.add(mat.alphaMap);
              mat.alphaMap.dispose();
            }
            mat.dispose();
          }
        }
      });

      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    },
  };
}
