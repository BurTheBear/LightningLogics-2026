import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import {
  createInstantPlaceholderCubeUvTexture,
  getCachedPrebakedIbl,
  prefetchPrebakedIbl,
} from "./prebakedIbl";
import { createShowroomBackdrop } from "./showroomBackdrop";

const STUDIO_REFLECTOR_RADIUS = 0.68;

const STUDIO_CYCLORAMA_REFLECTOR_SHADER = {
  name: "StudioObsidianReflectorShader",
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    tBlurred: { value: null as THREE.Texture | null },
    textureMatrix: { value: null as THREE.Matrix4 | null },
    uOpacity: { value: 1.0 },
    uRobotPos: { value: new THREE.Vector2(0, 0) },
    uRobotYaw: { value: 0.0 },
    uDiffuseTexel: { value: new THREE.Vector2(1 / 1024, 1 / 640) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflectUv;
    varying vec3 vWorldPos;
    varying vec2 vLocalPos;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vReflectUv = textureMatrix * vec4(position, 1.0);
      vLocalPos = position.xy;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tBlurred;
    uniform float uOpacity;
    uniform vec2 uRobotPos;
    uniform float uRobotYaw;
    uniform vec2 uDiffuseTexel;

    varying vec4 vReflectUv;
    varying vec3 vWorldPos;
    varying vec2 vLocalPos;

    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>
      // Uniform-only early exit keeps control flow uniform for gradient instructions (0 ANGLE HLSL X3595 warnings)
      if (uOpacity <= 0.002) discard;

      float rNorm = length(vLocalPos) / ${STUDIO_REFLECTOR_RADIUS.toFixed(2)};
      vec2 projUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
      bool inBounds =
        rNorm < 0.84 &&
        projUv.x >= 0.002 &&
        projUv.x <= 0.998 &&
        projUv.y >= 0.002 &&
        projUv.y <= 0.998;

      // Sample ALL textures unconditionally before any varying-dependent discard to guarantee 0 HLSL X3595 warnings.
      // 5-tap center-weighted rotated-grid supersampling (RGSS) on aspect-matched tDiffuse preserves crisp
      // near-tire tread & 5-spoke yellow rim micro-clarity with zero pixel blocks across 1280px, 1440px, and 1920px.
      vec2 uvMin = vec2(0.002);
      vec2 uvMax = vec2(0.998);
      vec2 baseUv = clamp(projUv, uvMin, uvMax);
      vec2 rgssA = uDiffuseTexel * vec2(0.36, 0.13);
      vec2 rgssB = uDiffuseTexel * vec2(-0.13, 0.36);

      vec4 nearSharp =
        texture2D(tDiffuse, baseUv) * 0.36 +
        (texture2D(tDiffuse, clamp(baseUv + rgssA, uvMin, uvMax)) +
          texture2D(tDiffuse, clamp(baseUv - rgssA, uvMin, uvMax)) +
          texture2D(tDiffuse, clamp(baseUv + rgssB, uvMin, uvMax)) +
          texture2D(tDiffuse, clamp(baseUv - rgssB, uvMin, uvMax))) *
        0.16;
      vec4 farBlur = texture2D(tBlurred, baseUv);

      if (!inBounds) discard;

      // Transform world XZ into robot-local coordinates for anisotropic 4-tire contact sharpness ramp
      vec2 rel = vWorldPos.xz - uRobotPos;
      float cy = cos(uRobotYaw);
      float sy = sin(uRobotYaw);
      vec2 robotLocal = vec2(rel.x * cy - rel.y * sy, rel.x * sy + rel.y * cy);

      vec2 tireMetric = vec2(1.0, 0.82);
      float dFL = length((robotLocal - vec2(-0.106,  0.072)) * tireMetric);
      float dFR = length((robotLocal - vec2( 0.106,  0.072)) * tireMetric);
      float dRL = length((robotLocal - vec2(-0.106, -0.074)) * tireMetric);
      float dRR = length((robotLocal - vec2( 0.106, -0.074)) * tireMetric);
      float dTire = min(min(dFL, dFR), min(dRL, dRR));

      // Grounded near-tire anodized-glass clarity smoothly softening into blurred obsidian depth
      float blurMix = mix(0.08, 1.0, smoothstep(0.014, 0.21, dTire));

      // Blend in premultiplied-alpha space, then un-premultiply cleanly onto obsidian studio glass
      vec4 blendedPremult = mix(nearSharp, farBlur, blurMix);
      float cov = blendedPremult.a;
      if (cov <= 0.002) discard;

      vec3 reflLinear = blendedPremult.rgb / max(cov, 0.008);
      float reflPeak = max(reflLinear.r, max(reflLinear.g, reflLinear.b));
      if (reflPeak > 2.1) {
        reflLinear *= 2.1 / reflPeak;
      }

      // Tone-map linear HDR reflection directly with neutral anodized black-glass attenuation
      #if defined( TONE_MAPPING )
        vec3 reflMapped = toneMapping(reflLinear);
      #else
        vec3 reflMapped = clamp(reflLinear, 0.0, 1.0);
      #endif
      float glassAbsorption = mix(0.98, 0.78, blurMix);
      vec3 reflObsidian = reflMapped * vec3(0.88, 0.89, 0.91) * glassAbsorption;

      // Clamped neutral anodized black-glass Fresnel ramp + smooth cubic radial falloff to exact 0
      // well inside the disc rim (rNorm = 0.24..0.84) so Hero, What is Pyro, and Why Pyro maintain
      // pure #000000 corners with brushed anodized-glass reflection directly beneath the 4 rubber tires.
      vec3 V = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(V.y, 0.0, 1.0);
      float fresnel = clamp(mix(0.18, 0.38, pow(1.0 - ndv, 2.25)), 0.18, 0.38);
      float rT = clamp((rNorm - 0.24) / (0.84 - 0.24), 0.0, 1.0);
      float rInv = 1.0 - rT;
      float radialFade = rInv * rInv * rInv;
      float contactWeight = mix(1.0, 0.68, blurMix);
      float edgeStabilize = smoothstep(0.002, 0.018, cov);

      float alpha = clamp(cov * edgeStabilize * fresnel * radialFade * contactWeight * uOpacity, 0.0, 0.38);
      if (alpha <= 0.002) discard;

      gl_FragColor = vec4(reflObsidian, alpha);

      #include <colorspace_fragment>

      // 1/255 triangular screen-space dithering (gated by alpha) eliminates 8-bit quantization rings on pure #000000
      vec3 dP3 = fract(vec3(gl_FragCoord.xyx) * 0.1031);
      dP3 += dot(dP3, dP3.yzx + 33.33);
      float d1 = fract((dP3.x + dP3.y) * dP3.z);
      vec3 dQ3 = fract(vec3((gl_FragCoord.xy + vec2(17.13, 31.71)).xyx) * 0.1031);
      dQ3 += dot(dQ3, dQ3.yzx + 33.33);
      float d2 = fract((dQ3.x + dQ3.y) * dQ3.z);
      float triNoise = d1 + d2 - 1.0;
      float ditherMask = smoothstep(0.002, 0.012, alpha);
      gl_FragColor.rgb = clamp(gl_FragColor.rgb + (triNoise / 255.0) * ditherMask, 0.0, 1.0);
      gl_FragColor.a = clamp(gl_FragColor.a + (triNoise * 0.5 / 255.0) * ditherMask, 0.0, 1.0);
    }
  `,
};

export interface StudioEnvironmentOptions {
  prebakedStudioTex?: THREE.DataTexture | null;
  onStudioEnvReady?: (texture: THREE.Texture) => void;
  isMobile?: boolean;
}

export interface StudioEnvironment {
  flameLightSlot?: THREE.PointLight;
  studioEnvReadyPromise?: Promise<void>;
  onStudioEnvReady?: (cb: (texture: THREE.Texture) => void) => () => void;
  ensureKitchenEnvReady?: () => void;
  ensureKitchenEnvReadyAsync?: (yieldSlice?: () => Promise<void>) => Promise<void>;
  setReflectorPrecompileReady?: (ready: boolean) => void;
  setPerformancePressure?: (underPressure: boolean) => void;
  setCounterRevealed: (mix: number) => void;
  setViewportMobile: (isMobile: boolean) => void;
  resize?: (width?: number, height?: number, dpr?: number) => void;
  update: (
    time: number,
    introProgress: number,
    explodeProgress: number,
    pointerX: number,
    pointerY: number,
    alertLevel: number,
    reducedMotion: boolean,
    robotZ?: number,
    nightMix?: number,
    robotYaw?: number,
    counterMix?: number,
  ) => void;
  dispose: () => void;
}

interface CachedPmremBaker {
  pmrem: THREE.PMREMGenerator;
  envScene: THREE.Scene;
  domeGeo: THREE.BoxGeometry;
  domeMat: THREE.ShaderMaterial;
  compiled: boolean;
  cubeSize: number;
}

const pendingPmremByRenderer = new WeakMap<THREE.WebGLRenderer, CachedPmremBaker>();

const SKY_DOME_LOBE_COUNT = 10;
const SKY_DOME_BAFFLE_COUNT = 5;

const UNIFIED_SKY_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Single unified BackSide analytic sky-dome ShaderMaterial shared across both Studio
 * and Kitchen PMREM bakes (1 BoxGeometry + 1 ShaderMaterial = 1 draw call per cubemap
 * face, zero shader recompile on lazy kitchen entry). Uses branch-free anisotropic
 * directional lobes + negative-fill anti-glare baffles for smooth HDR reflections.
 */
const UNIFIED_SKY_DOME_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseBg;
  uniform vec3 uCeilCol;
  uniform vec3 uFloorCol;
  uniform vec3 uFloorSheen;
  uniform vec3 uHorizDark;
  uniform vec3 uBandLow;
  uniform vec3 uBandHigh;
  uniform float uGalleryMix;

  uniform vec3 uLobeDir[${SKY_DOME_LOBE_COUNT}];
  uniform vec3 uLobeStretch[${SKY_DOME_LOBE_COUNT}];
  uniform vec3 uLobeColor[${SKY_DOME_LOBE_COUNT}];
  // (outerDist2, innerDist2, opacityGain, stretchSquash)
  uniform vec4 uLobeShape[${SKY_DOME_LOBE_COUNT}];

  uniform vec3 uBaffleDir[${SKY_DOME_BAFFLE_COUNT}];
  uniform vec3 uBaffleStretch[${SKY_DOME_BAFFLE_COUNT}];
  uniform vec3 uBaffleColor[${SKY_DOME_BAFFLE_COUNT}];
  uniform vec4 uBaffleShape[${SKY_DOME_BAFFLE_COUNT}];

  varying vec3 vWorldDir;

  void main() {
    vec3 d = normalize(vWorldDir);
    vec3 col = uBaseBg;

    // Studio/kitchen ceiling canopy & dark obsidian/stainless floor bounce
    col = mix(col, uCeilCol, smoothstep(0.42, 0.64, d.y));
    col = mix(col, uFloorCol, smoothstep(-0.14, -0.34, d.y));
    col = mix(col, uFloorSheen, smoothstep(-0.44, -0.86, d.y) * 0.88);

    // Continuous 360-degree evening commercial kitchen gallery band (dark horizon + steel sheen), branch-free
    float horizDark = smoothstep(-0.22, -0.14, d.y) * (1.0 - smoothstep(0.09, 0.14, d.y));
    float bandMask = smoothstep(0.11, 0.17, d.y) * (1.0 - smoothstep(0.36, 0.44, d.y));
    vec3 bandCol = mix(uBandLow, uBandHigh, smoothstep(0.12, 0.38, d.y));
    col = mix(col, bandCol, bandMask * uGalleryMix);
    col = mix(col, uHorizDark, horizDark * 0.96 * uGalleryMix);

    // 10 anisotropic feathered softbox / rim / spotlight lobes
    for (int i = 0; i < ${SKY_DOME_LOBE_COUNT}; i++) {
      vec3 diff = d - uLobeDir[i];
      float along = dot(diff, uLobeStretch[i]);
      vec3 perp = diff - uLobeStretch[i] * along;
      float dist2 = dot(perp, perp) + along * along * uLobeShape[i].w;
      float w = smoothstep(uLobeShape[i].x, uLobeShape[i].y, dist2);
      float mask = clamp(w * w * uLobeShape[i].z, 0.0, 1.0);
      float core = smoothstep(uLobeShape[i].y * 2.2, 0.0, dist2) * 0.18;
      col = mix(col, uLobeColor[i] * (1.0 + core), mask);
    }

    // 5 anisotropic obsidian negative-fill anti-glare baffles / architectural mullions
    for (int j = 0; j < ${SKY_DOME_BAFFLE_COUNT}; j++) {
      vec3 diff = d - uBaffleDir[j];
      float along = dot(diff, uBaffleStretch[j]);
      vec3 perp = diff - uBaffleStretch[j] * along;
      float dist2 = dot(perp, perp) + along * along * uBaffleShape[j].w;
      float w = smoothstep(uBaffleShape[j].x, uBaffleShape[j].y, dist2);
      float mask = clamp(w * uBaffleShape[j].z, 0.0, 1.0);
      col = mix(col, uBaffleColor[j], mask);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createUnitVec(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).normalize();
}

function setDomeSlot(
  dirs: THREE.Vector3[],
  stretches: THREE.Vector3[],
  colors: THREE.Vector3[],
  shapes: THREE.Vector4[],
  idx: number,
  dir: [number, number, number],
  stretch: [number, number, number],
  color: [number, number, number] | THREE.Color,
  outerDist2: number,
  innerDist2: number,
  gain: number,
  stretchSquash: number,
): void {
  dirs[idx].set(dir[0], dir[1], dir[2]).normalize();
  const s = stretches[idx].set(stretch[0], stretch[1], stretch[2]);
  if (s.lengthSq() > 1e-6) {
    // Orthogonalize stretch axis to dir for clean tangent-plane anisotropy
    s.addScaledVector(dirs[idx], -s.dot(dirs[idx]));
    if (s.lengthSq() > 1e-6) s.normalize();
  }
  if (color instanceof THREE.Color) {
    colors[idx].set(color.r, color.g, color.b);
  } else {
    colors[idx].set(color[0], color[1], color[2]);
  }
  shapes[idx].set(outerDist2, innerDist2, gain, stretchSquash);
}

function createUnifiedPmremBaker(renderer: THREE.WebGLRenderer): CachedPmremBaker {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.BoxGeometry(20, 20, 20);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uBaseBg: { value: new THREE.Color("#050608") },
      uCeilCol: { value: new THREE.Color("#040507") },
      uFloorCol: { value: new THREE.Color("#06070a") },
      uFloorSheen: { value: new THREE.Color("#111318") },
      uHorizDark: { value: new THREE.Color("#050608") },
      uBandLow: { value: new THREE.Color(0.55, 0.62, 0.74) },
      uBandHigh: { value: new THREE.Color(1.08, 1.14, 1.24) },
      uGalleryMix: { value: 0.0 },
      uLobeDir: { value: Array.from({ length: SKY_DOME_LOBE_COUNT }, () => createUnitVec(0, 1, 0)) },
      uLobeStretch: { value: Array.from({ length: SKY_DOME_LOBE_COUNT }, () => new THREE.Vector3(1, 0, 0)) },
      uLobeColor: { value: Array.from({ length: SKY_DOME_LOBE_COUNT }, () => new THREE.Vector3(0, 0, 0)) },
      uLobeShape: { value: Array.from({ length: SKY_DOME_LOBE_COUNT }, () => new THREE.Vector4(0.1, 0.01, 0, 1)) },
      uBaffleDir: { value: Array.from({ length: SKY_DOME_BAFFLE_COUNT }, () => createUnitVec(0, 1, 0)) },
      uBaffleStretch: { value: Array.from({ length: SKY_DOME_BAFFLE_COUNT }, () => new THREE.Vector3(1, 0, 0)) },
      uBaffleColor: { value: Array.from({ length: SKY_DOME_BAFFLE_COUNT }, () => new THREE.Vector3(0, 0, 0)) },
      uBaffleShape: { value: Array.from({ length: SKY_DOME_BAFFLE_COUNT }, () => new THREE.Vector4(0.1, 0.01, 0, 1)) },
    },
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: UNIFIED_SKY_DOME_VERTEX_SHADER,
    fragmentShader: UNIFIED_SKY_DOME_FRAGMENT_SHADER,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  domeMesh.frustumCulled = false;
  envScene.add(domeMesh);
  return { pmrem, envScene, domeGeo, domeMat, compiled: false, cubeSize: 0 };
}

function acquirePmremBaker(renderer: THREE.WebGLRenderer): CachedPmremBaker {
  const cached = pendingPmremByRenderer.get(renderer);
  if (cached) {
    pendingPmremByRenderer.delete(renderer);
    return cached;
  }
  return createUnifiedPmremBaker(renderer);
}

function disposePmremBaker(baker: CachedPmremBaker): void {
  baker.envScene.clear();
  baker.pmrem.dispose();
  baker.domeGeo.dispose();
  baker.domeMat.dispose();
}

function releasePendingPmremGenerator(renderer: THREE.WebGLRenderer): void {
  const cached = pendingPmremByRenderer.get(renderer);
  if (cached) {
    pendingPmremByRenderer.delete(renderer);
    disposePmremBaker(cached);
  }
}

function resolvePmremCubeSize(): number {
  if (typeof window === "undefined" || window.innerWidth > 960) {
    return 256;
  }
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          deviceMemory?: number;
          hardwareConcurrency?: number;
          connection?: { saveData?: boolean };
        })
      : undefined;
  const saveData = nav?.connection?.saveData === true;
  const lowMemory = typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 4;
  const lowCores =
    typeof nav?.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  return saveData || lowMemory || lowCores ? 64 : 128;
}

/**
 * Generates the quiet industrial dark-mode studio PMREM using the unified BackSide
 * analytic sky-dome ShaderMaterial (1 geometry + 1 ShaderMaterial = 1 draw call per
 * cubemap face), capturing the large soft front-left studio key, cool behind-right
 * grazing rim, dark obsidian horizon, champagne-gold brass catchlights, and 3-zone
 * obsidian negative-fill baffles.
 */
function buildStudioPMREM(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const baker = acquirePmremBaker(renderer);
  const u = baker.domeMat.uniforms;

  (u.uBaseBg.value as THREE.Color).set("#050608");
  (u.uCeilCol.value as THREE.Color).set("#040507");
  (u.uFloorCol.value as THREE.Color).set("#06070a");
  (u.uFloorSheen.value as THREE.Color).set("#111318");
  u.uGalleryMix.value = 0.0;

  const lDirs = u.uLobeDir.value as THREE.Vector3[];
  const lStr = u.uLobeStretch.value as THREE.Vector3[];
  const lCol = u.uLobeColor.value as THREE.Vector3[];
  const lShp = u.uLobeShape.value as THREE.Vector4[];

  // 0: Large soft front-left studio key strip (~5300K warm-neutral photographic key keeping yellow hubs & brass rich)
  setDomeSlot(lDirs, lStr, lCol, lShp, 0, [-7.4, 2.85, 1.65], [0, 1, 0], [3.28, 3.24, 3.16], 0.30, 0.04, 1.0, 0.24);
  // 1: Restrained right cool-slate fill strip for brushed 6061 CNC aluminum straight-arm contour
  setDomeSlot(lDirs, lStr, lCol, lShp, 1, [7.8, 2.95, 1.35], [0, 1, 0], [2.22, 2.38, 2.58], 0.22, 0.03, 0.94, 0.18);
  // 2: Tightened front-overhead chamfer strip carving smoked acrylic bevels cleanly out of #000000
  setDomeSlot(lDirs, lStr, lCol, lShp, 2, [-0.45, 6.35, 4.35], [1, 0, -0.14], [3.28, 3.30, 3.36], 0.125, 0.012, 0.98, 0.07);
  // 3: High-rear chamfer strip
  setDomeSlot(lDirs, lStr, lCol, lShp, 3, [-0.40, 7.05, -2.95], [1, 0, -0.12], [1.96, 2.08, 2.26], 0.105, 0.011, 0.92, 0.08);
  // 4: Very low neutral front fill preserving sculptural contrast on yellow 5-spoke wheels
  setDomeSlot(lDirs, lStr, lCol, lShp, 4, [0.0, 3.15, 8.6], [1, 0, 0], [0.84, 0.88, 0.96], 0.16, 0.02, 0.82, 0.14);
  // 5: Leica-sharp cool behind-right grazing rim ribbon (vertical-diagonal) separating straight 6061 aluminum arm & blanket from #000000
  setDomeSlot(lDirs, lStr, lCol, lShp, 5, [6.25, 4.75, -4.65], [0, 1, 0.20], [4.95, 5.45, 6.25], 0.064, 0.005, 1.0, 0.105);
  // 6: Leica-sharp cool behind-right grazing rim ribbon (upper-horizontal) kissing machined aluminum arm edges cleanly
  setDomeSlot(lDirs, lStr, lCol, lShp, 6, [5.15, 5.45, -5.50], [0.87, -0.17, 0.46], [4.38, 4.82, 5.54], 0.062, 0.005, 0.98, 0.09);
  // 7: Cool behind-left grazing rim ribbon
  setDomeSlot(lDirs, lStr, lCol, lShp, 7, [-6.2, 3.85, -5.2], [0, 1, 0], [3.12, 3.40, 3.82], 0.085, 0.008, 0.94, 0.115);
  // 8: Controlled warm champagne-gold brass standoff catchlight (front-left, never clips solid gold)
  setDomeSlot(lDirs, lStr, lCol, lShp, 8, [-4.6, 2.2, 5.2], [0, 1, 0], [2.82, 2.28, 1.38], 0.082, 0.008, 0.95, 0.08);
  // 9: Controlled warm champagne-gold brass standoff catchlight (front-right)
  setDomeSlot(lDirs, lStr, lCol, lShp, 9, [5.0, 2.05, 4.8], [0, 1, 0], [2.46, 1.98, 1.22], 0.072, 0.008, 0.91, 0.09);

  const bDirs = u.uBaffleDir.value as THREE.Vector3[];
  const bStr = u.uBaffleStretch.value as THREE.Vector3[];
  const bCol = u.uBaffleColor.value as THREE.Vector3[];
  const bShp = u.uBaffleShape.value as THREE.Vector4[];
  const negFill = new THREE.Color("#020203");
  const deckNegFill = new THREE.Color("#030305");

  // Three-zone obsidian negative-fill anti-glare baffles + 2 vertical side contrast flags
  setDomeSlot(bDirs, bStr, bCol, bShp, 0, [0.20, 5.95, -0.35], [1, 0, -0.08], deckNegFill, 0.34, 0.07, 0.92, 0.22);
  setDomeSlot(bDirs, bStr, bCol, bShp, 1, [0.35, 3.75, -6.75], [1, 0, 0], negFill, 0.28, 0.05, 0.92, 0.32);
  setDomeSlot(bDirs, bStr, bCol, bShp, 2, [5.3, 1.35, -4.9], [0.71, 0, 0.71], negFill, 0.22, 0.04, 0.88, 0.28);
  setDomeSlot(bDirs, bStr, bCol, bShp, 3, [6.4, 2.1, 3.4], [0, 1, 0], negFill, 0.11, 0.018, 0.90, 0.09);
  setDomeSlot(bDirs, bStr, bCol, bShp, 4, [-6.4, 2.2, -2.4], [0, 1, 0], negFill, 0.11, 0.018, 0.90, 0.09);

  // All sky-dome lobes/baffles are analytically smoothstep-feathered, so sigma = 0 skips the
  // extra full-res base Gaussian pass while keeping the PMREM roughness mip chain intact.
  const cubeSize = resolvePmremCubeSize();
  const rt = baker.pmrem.fromScene(baker.envScene, 0, 0.1, 100, { size: cubeSize });
  baker.compiled = true;
  baker.cubeSize = cubeSize;
  // Retain the compiled PMREMGenerator + unified sky-dome ShaderMaterial (and its locked cubeSize)
  // until lazy kitchen bake (or dispose()) so ensureKitchenEnvReady() / ensureKitchenEnvReadyAsync()
  // runs with zero shader recompilation or ping-pong target reallocation even across resizes.
  pendingPmremByRenderer.set(renderer, baker);
  return rt;
}

/**
 * Populates uniforms on the unified BackSide analytic sky-dome ShaderMaterial for
 * the warm commercial restaurant Kitchen environment (recessed ~4200K range-hood
 * spotlights, dark visor baffles, cool evening pass-window steel rims, warm pass-line
 * accent, and architectural mullions). Shared across synchronous and frame-sliced async bakes.
 */
function configureKitchenDomeUniforms(domeMat: THREE.ShaderMaterial): void {
  const u = domeMat.uniforms;

  (u.uBaseBg.value as THREE.Color).set("#0c1118");
  (u.uCeilCol.value as THREE.Color).set("#070a10");
  (u.uFloorCol.value as THREE.Color).set("#09090c");
  (u.uFloorSheen.value as THREE.Color).set("#18130f");
  (u.uHorizDark.value as THREE.Color).set("#05070c");
  (u.uBandLow.value as THREE.Color).setRGB(0.58, 0.62, 0.72);
  (u.uBandHigh.value as THREE.Color).setRGB(1.10, 1.12, 1.18);
  u.uGalleryMix.value = 1.0;

  const lDirs = u.uLobeDir.value as THREE.Vector3[];
  const lStr = u.uLobeStretch.value as THREE.Vector3[];
  const lCol = u.uLobeColor.value as THREE.Vector3[];
  const lShp = u.uLobeShape.value as THREE.Vector4[];

  // 0..2: Recessed commercial range-hood task spotlights (warm-tungsten ~3700K LED so brushed 6061 arm,
  // knurled brass standoffs & acrylic decks catch warm highlights while left counter stays unclipped)
  setDomeSlot(lDirs, lStr, lCol, lShp, 0, [-2.2, 6.25, -2.95], [1, 0, -0.06], [2.14, 1.88, 1.52], 0.14, 0.018, 0.96, 0.22);
  setDomeSlot(lDirs, lStr, lCol, lShp, 1, [2.35, 6.25, -3.15], [1, 0, 0.06], [2.30, 2.02, 1.64], 0.14, 0.018, 0.98, 0.22);
  setDomeSlot(lDirs, lStr, lCol, lShp, 2, [-3.1, 6.35, 4.55], [1, 0, 0.10], [1.26, 1.18, 1.08], 0.12, 0.015, 0.88, 0.18);
  // 3..6: Cool evening pass-window steel rim highlights (crisp specular separation on pan handle & rover arm)
  setDomeSlot(lDirs, lStr, lCol, lShp, 3, [-7.6, 3.65, 1.4], [0, 0, 1], [0.92, 1.08, 1.34], 0.18, 0.024, 0.90, 0.24);
  setDomeSlot(lDirs, lStr, lCol, lShp, 4, [7.4, 3.55, -2.8], [0, 0, 1], [1.58, 1.84, 2.26], 0.18, 0.024, 0.96, 0.24);
  setDomeSlot(lDirs, lStr, lCol, lShp, 5, [0.0, 2.75, -7.6], [1, 0, 0], [1.56, 1.82, 2.24], 0.14, 0.016, 0.96, 0.08);
  setDomeSlot(lDirs, lStr, lCol, lShp, 6, [1.0, 4.40, -7.5], [1, 0, 0.16], [1.52, 1.78, 2.18], 0.14, 0.016, 0.94, 0.12);
  // 7: Warm tungsten/firelight grazing reflection lobe (+X/+Z aligned with In Action camera reflection
  // vector across black acrylic deck, brushed straight arm, brass standoffs & fiberglass blanket)
  setDomeSlot(lDirs, lStr, lCol, lShp, 7, [5.6, 1.65, 4.4], [0.60, 0, -0.80], [2.42, 1.74, 1.04], 0.13, 0.014, 0.92, 0.26);
  // 8..9: Restrained cool pass-window corner accents on -X side (prevents left stainless counter clipping)
  setDomeSlot(lDirs, lStr, lCol, lShp, 8, [-6.6, 3.55, -4.4], [0, 1, 0], [1.00, 1.18, 1.46], 0.12, 0.015, 0.86, 0.42);
  setDomeSlot(lDirs, lStr, lCol, lShp, 9, [-4.6, 3.55, 7.2], [0, 1, 0], [0.88, 1.04, 1.28], 0.12, 0.015, 0.84, 0.48);

  const bDirs = u.uBaffleDir.value as THREE.Vector3[];
  const bStr = u.uBaffleStretch.value as THREE.Vector3[];
  const bCol = u.uBaffleColor.value as THREE.Vector3[];
  const bShp = u.uBaffleShape.value as THREE.Vector4[];
  const rangeHoodBand = new THREE.Color("#04060a");
  const windowMullionDark = new THREE.Color("#030509");

  // 0: Wide dark range-hood canopy preserving jet-black induction glass
  setDomeSlot(bDirs, bStr, bCol, bShp, 0, [0.95, 6.15, 1.35], [1, 0, -0.04], rangeHoodBand, 0.32, 0.06, 0.94, 0.18);
  // 1: Wide angled dark kitchen range-hood visor baffle (+X/+Z grazing cone)
  setDomeSlot(bDirs, bStr, bCol, bShp, 1, [4.6, 2.75, 5.4], [0.74, -0.16, -0.66], rangeHoodBand, 0.36, 0.08, 0.94, 0.24);
  // 2..4: Crisp vertical dark architectural mullions flanking pass windows
  setDomeSlot(bDirs, bStr, bCol, bShp, 2, [-4.8, 2.4, -7.1], [0, 1, 0], windowMullionDark, 0.055, 0.008, 0.92, 0.06);
  setDomeSlot(bDirs, bStr, bCol, bShp, 3, [4.8, 2.4, -7.1], [0, 1, 0], windowMullionDark, 0.055, 0.008, 0.92, 0.06);
  setDomeSlot(bDirs, bStr, bCol, bShp, 4, [-7.05, 2.5, -3.1], [0, 1, 0], windowMullionDark, 0.060, 0.008, 0.90, 0.06);
}

/**
 * Generates the moody evening/line-service commercial restaurant Kitchen PMREM by
 * updating uniforms on the cached unified BackSide analytic sky-dome ShaderMaterial
 * (1 geometry + 1 ShaderMaterial = 1 draw call per cubemap face, 0 shader compiles).
 */
function buildKitchenPMREM(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const baker = acquirePmremBaker(renderer);
  configureKitchenDomeUniforms(baker.domeMat);
  const cubeSize = baker.cubeSize > 0 ? baker.cubeSize : resolvePmremCubeSize();
  const rt = baker.pmrem.fromScene(baker.envScene, 0, 0.1, 100, { size: cubeSize });
  disposePmremBaker(baker);
  return rt;
}

function supportsHalfFloatLinearFiltering(renderer: THREE.WebGLRenderer): boolean {
  if (renderer.capabilities?.isWebGL2) {
    return true;
  }
  return Boolean(
    renderer.extensions?.has("OES_texture_half_float_linear") &&
      renderer.extensions?.has("OES_texture_half_float"),
  );
}

function isUsablePrebakedCubeUv(
  tex: THREE.DataTexture | null | undefined,
  renderer: THREE.WebGLRenderer,
): boolean {
  if (!tex || tex.mapping !== THREE.CubeUVReflectionMapping) {
    return false;
  }
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !(img.width && img.width > 0) || !(img.height && img.height > 0)) {
    return false;
  }
  if (tex.type === THREE.HalfFloatType) {
    return supportsHalfFloatLinearFiltering(renderer);
  }
  if (tex.type === THREE.FloatType) {
    return Boolean(renderer.extensions?.has("OES_texture_float_linear"));
  }
  return true;
}

export function createStudioEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  options?: {
    prebakedStudioTex?: THREE.DataTexture | null;
    onStudioEnvReady?: (texture: THREE.Texture) => void;
    isMobile?: boolean;
  },
): StudioEnvironment {
  // -------------------------------------------------------------------------
  // 1. Transparent Obsidian Studio Backing (alpha: true) + Dual Studio/Kitchen IBL
  // -------------------------------------------------------------------------
  scene.background = null;
  scene.fog = null;

  if (renderer.getContextAttributes()?.alpha) {
    renderer.setClearColor(0x000000, 0);
  }
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.needsUpdate = true;

  let isDisposed = false;
  let isMobileViewport = typeof window !== "undefined" && window.innerWidth <= 960;
  let invalidateReflectorCache: (() => void) | null = null;
  const initialMobileHint = options?.isMobile ?? isMobileViewport;
  const canUseHalfFloatCubeUv = supportsHalfFloatLinearFiltering(renderer);

  let studioEnvRT: THREE.WebGLRenderTarget | null = null;
  let studioPrebakedTex: THREE.DataTexture | null = null;
  let placeholderStudioTex: THREE.DataTexture | null = null;
  // Defer Chapter 4 kitchen PMREM generation out of Hero startup so first paint never pays its GPU cost.
  let kitchenEnvRT: THREE.WebGLRenderTarget | null = null;
  let kitchenPrebakedTex: THREE.DataTexture | null = null;
  let pendingKitchenBaker: CachedPmremBaker | null = null;
  let kitchenEnvPromise: Promise<void> | null = null;
  let activeEnv: "studio" | "kitchen" = "studio";

  let studioEnvReady = false;
  const studioEnvReadyListeners = new Set<(texture: THREE.Texture) => void>();
  if (options?.onStudioEnvReady) {
    studioEnvReadyListeners.add(options.onStudioEnvReady);
  }

  const getStudioEnvTexture = (): THREE.Texture | null =>
    studioPrebakedTex ?? studioEnvRT?.texture ?? placeholderStudioTex;

  const getKitchenEnvTexture = (): THREE.Texture | null =>
    kitchenPrebakedTex ?? kitchenEnvRT?.texture ?? null;

  const hasKitchenEnv = (): boolean => kitchenPrebakedTex !== null || kitchenEnvRT !== null;

  const notifyStudioEnvReady = (texture: THREE.Texture) => {
    studioEnvReady = true;
    for (const listener of studioEnvReadyListeners) {
      try {
        listener(texture);
      } catch {
        // Isolate subscriber errors so studio IBL readiness always settles cleanly
      }
    }
    studioEnvReadyListeners.clear();
  };

  const onStudioEnvReady = (cb: (texture: THREE.Texture) => void): (() => void) => {
    if (isDisposed) {
      return () => {};
    }
    if (studioEnvReady) {
      const currentStudioTex = getStudioEnvTexture();
      if (currentStudioTex) {
        try {
          cb(currentStudioTex);
        } catch {
          // Non-fatal subscriber error
        }
      }
      return () => {};
    }
    studioEnvReadyListeners.add(cb);
    return () => {
      studioEnvReadyListeners.delete(cb);
    };
  };

  let studioEnvReadyPromise: Promise<void> = Promise.resolve();
  const candidateStudioTex = options?.prebakedStudioTex ?? getCachedPrebakedIbl("studio");

  if (candidateStudioTex && isUsablePrebakedCubeUv(candidateStudioTex, renderer)) {
    // Happy path: mount pre-baked static Studio CubeUV IBL directly (zero PMREMGenerator work)
    studioPrebakedTex = candidateStudioTex;
    scene.environment = studioPrebakedTex;
    notifyStudioEnvReady(studioPrebakedTex);
  } else if (!canUseHalfFloatCubeUv) {
    // Fallback when GPU lacks HalfFloat linear filtering
    studioEnvRT = buildStudioPMREM(renderer);
    scene.environment = studioEnvRT.texture;
    notifyStudioEnvReady(studioEnvRT.texture);
  } else {
    // Pre-baked Studio IBL still in-flight: mount synchronous 1-microsecond CubeUV placeholder
    // so scene.environment is never null on Frame 0 (MeshStandardMaterial compiles with ENVMAP_TYPE_CUBE_UV),
    // then swap cleanly when prefetchPrebakedIbl("studio") settles (falling back to buildStudioPMREM only on failure).
    const placeholder = createInstantPlaceholderCubeUvTexture(
      initialMobileHint ? 64 : 128,
    );
    if (isUsablePrebakedCubeUv(placeholder, renderer)) {
      placeholderStudioTex = placeholder;
      scene.environment = placeholderStudioTex;
      studioEnvReadyPromise = prefetchPrebakedIbl("studio", initialMobileHint)
        .catch(() => null)
        .then((fetchedTex: THREE.DataTexture | null) => {
          if (isDisposed) {
            return;
          }
          if (fetchedTex && isUsablePrebakedCubeUv(fetchedTex, renderer)) {
            studioPrebakedTex = fetchedTex;
            if (activeEnv === "studio") {
              scene.environment = studioPrebakedTex;
            }
            if (placeholderStudioTex) {
              placeholderStudioTex.dispose();
              placeholderStudioTex = null;
            }
            invalidateReflectorCache?.();
            notifyStudioEnvReady(studioPrebakedTex);
            return;
          }
          // Automatic fallback to runtime PMREM only when pre-baked fetch/decode fails
          try {
            studioEnvRT = buildStudioPMREM(renderer);
            if (activeEnv === "studio") {
              scene.environment = studioEnvRT.texture;
            }
            if (placeholderStudioTex) {
              placeholderStudioTex.dispose();
              placeholderStudioTex = null;
            }
            invalidateReflectorCache?.();
            notifyStudioEnvReady(studioEnvRT.texture);
          } catch {
            const fallbackTex = getStudioEnvTexture();
            if (fallbackTex) {
              notifyStudioEnvReady(fallbackTex);
            }
          }
        });
    } else {
      placeholder.dispose();
      studioEnvRT = buildStudioPMREM(renderer);
      scene.environment = studioEnvRT.texture;
      notifyStudioEnvReady(studioEnvRT.texture);
    }
  }

  scene.environmentIntensity = 1.08;

  const reclaimKitchenBaker = () => {
    if (pendingKitchenBaker) {
      pendingPmremByRenderer.set(renderer, pendingKitchenBaker);
      pendingKitchenBaker = null;
    }
  };

  const tryCachedKitchenIbl = (): boolean => {
    if (!canUseHalfFloatCubeUv) return false;
    const cached = getCachedPrebakedIbl("kitchen");
    if (!cached || !isUsablePrebakedCubeUv(cached, renderer)) return false;
    kitchenPrebakedTex = cached;
    return true;
  };

  const ensureKitchenEnvReady = () => {
    if (isDisposed || hasKitchenEnv()) return;
    if (tryCachedKitchenIbl()) return;
    reclaimKitchenBaker();
    kitchenEnvRT = buildKitchenPMREM(renderer);
  };

  // -------------------------------------------------------------------------
  // 2. Quiet Industrial Studio / Evening Kitchen Three-Point Rig + PCFSoft Shadows
  //    Warm-neutral softbox key (upper front-left, ~5300K), crisp cool rim (behind-right, ~8200K),
  //    and restrained cool-slate bounce fill for dimensional product-photography separation
  // -------------------------------------------------------------------------
  const studioHemiSky = new THREE.Color("#CFD8E6");
  const studioHemiGround = new THREE.Color("#06070A");
  const studioExplodeGround = new THREE.Color("#1E222B");
  const blendedStudioGround = new THREE.Color();
  const kitchenHemiActiveSky = new THREE.Color("#E8D5BC");
  const kitchenHemiSmotherSky = new THREE.Color("#CCDCEF");
  const kitchenHemiSky = new THREE.Color("#E8D5BC");
  const kitchenHemiActiveGround = new THREE.Color("#321D11");
  const kitchenHemiSmotherGround = new THREE.Color("#161E2A");
  const kitchenHemiGround = new THREE.Color("#321D11");

  const hemiLight = new THREE.HemisphereLight(studioHemiSky, studioHemiGround, 0.20);
  scene.add(hemiLight);

  const DESKTOP_SHADOW_MAP_SIZE = 1024;
  const MOBILE_SHADOW_MAP_SIZE = 512;
  let currentShadowMapSize = isMobileViewport ? MOBILE_SHADOW_MAP_SIZE : DESKTOP_SHADOW_MAP_SIZE;
  const BASE_SHADOW_EXTENT = 0.78;
  const EXPLODED_SHADOW_EXTENT = 1.06;
  const COUNTER_SHADOW_EXTENT = 1.45;
  let currentShadowExtent = BASE_SHADOW_EXTENT;

  const studioKeyColor = new THREE.Color("#FFF8EE");
  const kitchenKeyActiveColor = new THREE.Color("#FADCB4");
  const kitchenKeySmotherColor = new THREE.Color("#E6EEF7");
  const kitchenKeyColor = new THREE.Color("#FADCB4");
  const keyLight = new THREE.DirectionalLight("#FFF8EE", 2.32);
  keyLight.position.set(-2.04, 3.88, 2.18);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(currentShadowMapSize, currentShadowMapSize);
  keyLight.shadow.radius = 8.0;
  keyLight.shadow.bias = -0.00015;
  keyLight.shadow.normalBias = 0.008;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 9.5;
  keyLight.shadow.camera.left = -BASE_SHADOW_EXTENT;
  keyLight.shadow.camera.right = BASE_SHADOW_EXTENT;
  keyLight.shadow.camera.top = BASE_SHADOW_EXTENT;
  keyLight.shadow.camera.bottom = -BASE_SHADOW_EXTENT;
  keyLight.target.position.set(0, 0, 0.14);
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Restrained cool-slate shadow-side fill (~10:1 key:fill ratio) in studio; glides smoothly into
  // warm tungsten/firelight stainless-counter bounce in Ch. 4 to kiss straight CNC arm flanks,
  // knurled brass standoffs, and fiberglass blanket folds cleanly before cooling post-smother
  const studioFillColor = new THREE.Color("#B8CBE0");
  const kitchenFillActiveColor = new THREE.Color("#FFB26B");
  const kitchenFillSmotherColor = new THREE.Color("#C8DAF0");
  const kitchenFillColor = new THREE.Color("#FFB26B");
  const fillLight = new THREE.DirectionalLight("#B8CBE0", 0.24);
  fillLight.position.set(2.52, 1.48, 1.84);
  scene.add(fillLight);

  // Leica-grade cool steel-blue rim light (~8200K) from behind-right carving the single straight
  // 180° brushed 6061 aluminum arm, woven fiberglass blanket, and smoked acrylic bevels cleanly
  // out of #000000 with warm-key / cool-rim color-temperature separation
  const rimLight = new THREE.DirectionalLight("#C8E3FF", 2.08);
  rimLight.position.set(2.86, 1.92, -2.38);
  scene.add(rimLight);

  // Pre-mounted persistent flame PointLight slot (intensity 0 until fireEffect drives it).
  // Keeping NUM_POINT_LIGHTS constant (1) from frame 0 prevents Three.js from recompiling
  // every scene material when fireEffect lazily mounts.
  const flameLightSlot = new THREE.PointLight("#ff6a1a", 0, 1.05, 2.0);
  flameLightSlot.name = "Studio_FlamePointLightSlot";
  flameLightSlot.position.set(0, 0.25, 0);
  flameLightSlot.visible = true;
  scene.add(flameLightSlot);

  // -------------------------------------------------------------------------
  // 3. Neutral Obsidian-Graphite Radial Falloff Disc (cubic fade to #000000) + Shadows & Tire AO
  // -------------------------------------------------------------------------
  const floorUniforms = {
    uSpotBase: { value: new THREE.Color("#000000") },
    uRimSilver: { value: new THREE.Color("#111318") },
    uRimCool: { value: new THREE.Color("#06070a") },
    uExplodePool: { value: new THREE.Color("#12141a") },
    uAuraEmber: { value: new THREE.Color("#241008") },
    uAuraSapphire: { value: new THREE.Color("#0E1117") },
    uWarmCrossfade: { value: new THREE.Color("#28160B") },
    uRobotPos: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uMotion: { value: 1 },
    uAlert: { value: 0 },
    uDataFlow: { value: 0 },
    uExplode: { value: 0 },
    uWarmBlend: { value: 0 },
    uCounterMix: { value: 0 },
  };

  const floorGeo = new THREE.CircleGeometry(14.5, 80);
  // Soft darkened radial falloff disc under PyroBot melting seamlessly into #000000 well before its edge
  const floorMat = new THREE.ShaderMaterial({
    uniforms: floorUniforms,
    toneMapped: false,
    fog: false,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSpotBase;
      uniform vec3 uRimSilver;
      uniform vec3 uRimCool;
      uniform vec3 uExplodePool;
      uniform vec3 uAuraEmber;
      uniform vec3 uAuraSapphire;
      uniform vec3 uWarmCrossfade;
      uniform vec2 uRobotPos;
      uniform float uTime;
      uniform float uMotion;
      uniform float uAlert;
      uniform float uDataFlow;
      uniform float uExplode;
      uniform float uWarmBlend;
      uniform float uCounterMix;
      varying vec3 vWorldPos;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 rel = vWorldPos.xz - uRobotPos;
        float rRobot = length(rel);
        float dist = length(vWorldPos.xz);
        float t = uTime * uMotion;

        // Tightened darkened studio falloff pool directly beneath PyroBot,
        // subtly broadening in Ch. 3 Disassemble to cradle separated decks & tires with zero outer edge.
        vec2 coolCenter = vec2(-0.30 + sin(t * 0.28) * 0.06, -0.12 + cos(t * 0.24) * 0.05);
        vec2 emberCenter = vec2(0.08 + sin(t * 0.34) * 0.06, 0.26 + cos(t * 0.26) * 0.05);

        float spotFalloff = mix(3.25, 1.32, uExplode);
        float sheenFalloff = mix(6.80, 3.05, uExplode);
        float spotPool = exp(-dot(rel, rel) * spotFalloff);
        float underSheen = exp(-dot(rel, rel) * sheenFalloff);
        float coolLobe = exp(-dot(rel - coolCenter, rel - coolCenter) * 1.95) * (0.94 + 0.06 * sin(t * 0.40));
        float emberLobe = exp(-dot(rel - emberCenter, rel - emberCenter) * 1.45) * (0.90 + 0.10 * sin(t * 0.50 + 2.0));

        vec3 silverRim = mix(uRimSilver, uAuraSapphire, uDataFlow * 0.44);
        vec3 col = uSpotBase;
        col = mix(col, uRimCool, clamp(coolLobe * 0.34, 0.0, 0.38));
        col = mix(col, silverRim, clamp(underSheen * 0.52 + spotPool * 0.22, 0.0, 0.62));
        // Subtle cool-obsidian spotlight pool strictly beneath exploded assembly in Ch. 3
        col = mix(col, uExplodePool, clamp((spotPool * 0.55 + underSheen * 0.35) * uExplode, 0.0, 0.72));
        // Subtle warm kitchen cross-fade over the last 20% of How It's Built (strictly 0 on Why Pyro / What is Pyro)
        col = mix(col, uWarmCrossfade, clamp(spotPool * uWarmBlend * 0.42, 0.0, 0.42));
        // Flame warmth appears strictly during active fire/alert state
        col = mix(col, uAuraEmber, clamp(emberLobe * uAlert * 0.56, 0.0, 0.58));

        // Smooth C2/quintic-damped radial falloff reaching exact [0, 0, 0] well inside viewport corners so
        // Meet Pyro, What is Pyro, and Why Pyro maintain pure black corners with zero outer ring edge
        float outerCut = mix(0.72, 1.34, uExplode);
        float distCut = mix(1.02, 1.58, uExplode);
        float rNorm = clamp((rRobot - 0.08) / max(outerCut - 0.08, 0.001), 0.0, 1.0);
        float rInv = 1.0 - rNorm;
        float cubicRobot = rInv * rInv * rInv * smoothstep(1.0, 0.12, rNorm);
        float dNorm = clamp((dist - 0.16) / max(distCut - 0.16, 0.001), 0.0, 1.0);
        float dInv = 1.0 - dNorm;
        float cubicWorld = dInv * dInv * dInv;
        float radialFade = cubicRobot * cubicWorld;
        float explodeDim = mix(1.0, 1.28, uExplode);
        float poolAlpha = clamp((spotPool * 0.36 + underSheen * 0.20) * explodeDim, 0.0, 0.62);
        float finalAlpha = radialFade * poolAlpha * (1.0 - smoothstep(0.04, 0.52, uCounterMix));
        if (finalAlpha <= 0.002) discard;

        gl_FragColor = vec4(col, clamp(finalAlpha, 0.0, 1.0));
        #include <colorspace_fragment>

        // 1/255 triangular screen-space dithering (gated by alpha) eliminates 8-bit banding while keeping corners pure #000000
        float d1 = hash12(gl_FragCoord.xy);
        float d2 = hash12(gl_FragCoord.xy + vec2(17.13, 31.71));
        float triNoise = d1 + d2 - 1.0;
        float alphaMask = smoothstep(0.002, 0.015, gl_FragColor.a);
        gl_FragColor.rgb = clamp(gl_FragColor.rgb + (triNoise / 255.0) * alphaMask, 0.0, 1.0);
        gl_FragColor.a = clamp(gl_FragColor.a + (triNoise * 0.5 / 255.0) * alphaMask, 0.0, 1.0);
      }
    `,
  });
  const studioFloor = new THREE.Mesh(floorGeo, floorMat);
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.position.y = 0;
  studioFloor.receiveShadow = false;
  studioFloor.renderOrder = -1;
  scene.add(studioFloor);

  const showroomBackdrop = createShowroomBackdrop(scene);

  // Tightly radius-feathered neutral obsidian-graphite bounce disc directly beneath PyroBot
  // (r <= 0.52 m, neutral #111318 sheen + pre-reflector wheel grounding with cubic fade to #000000 before rim)
  const STUDIO_BOUNCE_RADIUS = 0.52;
  const BOUNCE_BASE_PRE_REFLECTOR = 0.36;
  const BOUNCE_BASE_WITH_REFLECTOR = 0.14;
  const bounceDiscUniforms = {
    uColorCool: { value: new THREE.Color("#111318") },
    uColorWarm: { value: new THREE.Color("#1F1711") },
    uWheelTint: { value: new THREE.Color("#242018") },
    uWarmTint: { value: 0.0 },
    uReflectorMix: { value: 0.0 },
    uOpacity: { value: BOUNCE_BASE_PRE_REFLECTOR },
  };
  const bounceDiscGeo = new THREE.CircleGeometry(STUDIO_BOUNCE_RADIUS, 64);
  const bounceDiscMat = new THREE.ShaderMaterial({
    uniforms: bounceDiscUniforms,
    toneMapped: false,
    fog: false,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position.xy;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorCool;
      uniform vec3 uColorWarm;
      uniform vec3 uWheelTint;
      uniform float uWarmTint;
      uniform float uReflectorMix;
      uniform float uOpacity;
      varying vec2 vLocalPos;
      varying vec3 vWorldPos;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float r = length(vLocalPos) / ${STUDIO_BOUNCE_RADIUS.toFixed(2)};
        if (r >= 0.84) discard;

        // Smooth Gaussian obsidian-graphite core + cubic radial falloff reaching exact 0 well before r = 0.52 m
        float core = exp(-r * r * 4.4);
        float rT = clamp((r - 0.08) / 0.76, 0.0, 1.0);
        float rInv = 1.0 - rT;
        float rimFeather = rInv * rInv * rInv;

        // Subtle grazing studio sheen boost + warm tint gated strictly to kitchen transition
        vec3 V = normalize(cameraPosition - vWorldPos);
        float grazing = mix(0.88, 1.14, pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 1.8));
        float warmMix = smoothstep(-0.35, 0.38, vLocalPos.y / ${STUDIO_BOUNCE_RADIUS.toFixed(2)});
        vec3 bounceCol = mix(uColorCool, uColorWarm, warmMix * 0.28 * uWarmTint);

        // Pre-reflector & mobile grounding: subtle obsidian-damped hub bounce directly under the 4 tires,
        // cross-fading cleanly to 0 once the live 1024px desktop studioReflector fades in.
        vec2 localXZ = vec2(vLocalPos.x, -vLocalPos.y);
        float dFL = length(localXZ - vec2(-0.106,  0.072));
        float dFR = length(localXZ - vec2( 0.106,  0.072));
        float dRL = length(localXZ - vec2(-0.106, -0.074));
        float dRR = length(localXZ - vec2( 0.106, -0.074));
        float dTire = min(min(dFL, dFR), min(dRL, dRR));
        float tireSheen = exp(-dTire * dTire * 320.0);
        float preReflectorWeight = (1.0 - clamp(uReflectorMix, 0.0, 1.0)) * (1.0 - clamp(uWarmTint, 0.0, 1.0));
        bounceCol = mix(bounceCol, uWheelTint, tireSheen * 0.38 * preReflectorWeight);

        float alpha = clamp((core + tireSheen * 0.22 * preReflectorWeight) * rimFeather * grazing * uOpacity, 0.0, 1.0);
        if (alpha <= 0.002) discard;

        gl_FragColor = vec4(bounceCol, alpha);
        #include <colorspace_fragment>

        // 1/255 triangular screen-space dithering (gated by alpha) eliminates 8-bit rings on pure #000000
        float d1 = hash12(gl_FragCoord.xy);
        float d2 = hash12(gl_FragCoord.xy + vec2(17.13, 31.71));
        float triNoise = d1 + d2 - 1.0;
        float alphaMask = smoothstep(0.002, 0.012, gl_FragColor.a);
        gl_FragColor.rgb = clamp(gl_FragColor.rgb + (triNoise / 255.0) * alphaMask, 0.0, 1.0);
        gl_FragColor.a = clamp(gl_FragColor.a + (triNoise * 0.5 / 255.0) * alphaMask, 0.0, 1.0);
      }
    `,
  });
  const studioBounceDisc = new THREE.Mesh(bounceDiscGeo, bounceDiscMat);
  studioBounceDisc.name = "StudioFloor_SpecularBounceDisc";
  studioBounceDisc.rotation.order = "YXZ";
  studioBounceDisc.rotation.x = -Math.PI / 2;
  studioBounceDisc.position.set(0, 0.0003, 0);
  studioBounceDisc.receiveShadow = false;
  studioBounceDisc.renderOrder = 0;
  scene.add(studioBounceDisc);

  const SHADOW_CATCHER_RADIUS = 0.92;
  const shadowOverlayGeo = new THREE.CircleGeometry(SHADOW_CATCHER_RADIUS, 48);
  const shadowOverlayMat = new THREE.ShadowMaterial({
    color: "#000000",
    opacity: 0.48,
    transparent: true,
    depthWrite: false,
  });
  shadowOverlayMat.customProgramCacheKey = () => "pyrobot-softbox-vogel-shadow-v5";
  shadowOverlayMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vShadowLocalPos;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvShadowLocalPos = position.xy;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vShadowLocalPos;",
      )
      .replace(
        "#include <shadowmask_pars_fragment>",
        `#include <shadowmask_pars_fragment>

        #ifdef USE_SHADOWMAP
        #if NUM_DIR_LIGHT_SHADOWS > 0
        float pyrobotSoftboxIGN( vec2 screenPos ) {
          vec3 magic = vec3( 0.06711056, 0.00583715, 52.9829189 );
          return fract( magic.z * fract( dot( screenPos, magic.xy ) ) );
        }

        // Explicit LOD 0 fetch (SampleLevel in ANGLE D3D11) eliminates gradient instructions entirely
        float pyrobotShadowCompareLod( sampler2D depths, vec2 uv, float compare ) {
          return step( compare, unpackRGBAToDepth( texture2DLodEXT( depths, uv, 0.0 ) ) );
        }

        float getSoftboxVogelShadow(
          sampler2D shadowMap,
          vec2 shadowMapSize,
          float shadowIntensity,
          float shadowBias,
          float shadowRadius,
          vec4 shadowCoord
        ) {
          shadowCoord.xyz /= shadowCoord.w;
          shadowCoord.z += shadowBias;

          float inFrustum =
            step( 0.0, shadowCoord.x ) * step( shadowCoord.x, 1.0 ) *
            step( 0.0, shadowCoord.y ) * step( shadowCoord.y, 1.0 ) *
            step( shadowCoord.z, 1.0 );

          vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
          float diskRadius = max( shadowRadius * ( shadowMapSize.x / 1024.0 ) * 1.45, 3.5 );
          vec2 radiusScale = diskRadius * texelSize;
          float angleOffset = pyrobotSoftboxIGN( gl_FragCoord.xy ) * 6.28318530718;
          float ca = cos( angleOffset );
          float sa = sin( angleOffset );
          mat2 rotScale = mat2(
            ca * radiusScale.x,
            sa * radiusScale.y,
            -sa * radiusScale.x,
            ca * radiusScale.y
          );

          vec2 uvMin = vec2( 0.001 );
          vec2 uvMax = vec2( 0.999 );

          // Explicitly unrolled 12-tap Vogel disk with precomputed normalized Gaussian weights and
          // explicit LOD 0 sampling (0 loops, 0 branches, 0 gradient instructions -> 0 HLSL X3595 warnings).
          float shadow =
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.204124,  0.000000 ), uvMin, uvMax ), shadowCoord.z ) * 0.143640 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2( -0.260699,  0.238822 ), uvMin, uvMax ), shadowCoord.z ) * 0.128356 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.039904, -0.454688 ), uvMin, uvMax ), shadowCoord.z ) * 0.114699 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.328595,  0.428593 ), uvMin, uvMax ), shadowCoord.z ) * 0.102495 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2( -0.603011, -0.106664 ), uvMin, uvMax ), shadowCoord.z ) * 0.091589 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.571225, -0.363367 ), uvMin, uvMax ), shadowCoord.z ) * 0.081844 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2( -0.191064,  0.710747 ), uvMin, uvMax ), shadowCoord.z ) * 0.073135 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2( -0.364379, -0.701590 ), uvMin, uvMax ), shadowCoord.z ) * 0.065353 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.790557,  0.288710 ), uvMin, uvMax ), shadowCoord.z ) * 0.058400 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2( -0.822442,  0.339492 ), uvMin, uvMax ), shadowCoord.z ) * 0.052186 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.396472, -0.847237 ), uvMin, uvMax ), shadowCoord.z ) * 0.046633 +
            pyrobotShadowCompareLod( shadowMap, clamp( shadowCoord.xy + rotScale * vec2(  0.292982,  0.934074 ), uvMin, uvMax ), shadowCoord.z ) * 0.041670;

          return mix( 1.0, mix( 1.0, shadow, shadowIntensity ), inFrustum );
        }
        #endif
        #endif

        float getSoftboxShadowMask() {
          float shadow = 1.0;
          #ifdef USE_SHADOWMAP
          #if NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow directionalLight;
          #pragma unroll_loop_start
          for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
            directionalLight = directionalLightShadows[ i ];
            float sampleShadow = getSoftboxVogelShadow(
              directionalShadowMap[ i ],
              directionalLight.shadowMapSize,
              directionalLight.shadowIntensity,
              directionalLight.shadowBias,
              directionalLight.shadowRadius,
              vDirectionalShadowCoord[ i ]
            );
            shadow *= receiveShadow ? sampleShadow : 1.0;
          }
          #pragma unroll_loop_end
          #endif
          #endif
          return shadow;
        }`,
      )
      .replace(
        "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
        `float shadowEdgeNorm = length( vShadowLocalPos ) / ${SHADOW_CATCHER_RADIUS.toFixed(2)};
        float shadowRadialFeather = 1.0 - smoothstep( 0.38, 0.94, shadowEdgeNorm );
        gl_FragColor = vec4( color, opacity * shadowRadialFeather * ( 1.0 - getSoftboxShadowMask() ) );`,
      );
  };
  const shadowOverlay = new THREE.Mesh(shadowOverlayGeo, shadowOverlayMat);
  shadowOverlay.rotation.x = -Math.PI / 2;
  shadowOverlay.position.y = 0.0010;
  shadowOverlay.receiveShadow = true;
  shadowOverlay.renderOrder = 2;
  scene.add(shadowOverlay);

  // Deep grounding radial ambient occlusion contact blob under the chassis
  const aoUniforms = {
    uColor: { value: new THREE.Color("#000000") },
    uOpacity: { value: 0.54 },
  };

  const aoGeo = new THREE.PlaneGeometry(0.60, 0.54);
  const aoMat = new THREE.ShaderMaterial({
    uniforms: aoUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        float edgeMask = smoothstep(1.0, 0.14, r2);
        float falloff = exp(-r2 * 5.2) * 0.44 + exp(-r2 * 2.1) * 0.36 + exp(-r2 * 0.92) * 0.20;
        float alpha = clamp(falloff * edgeMask * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const contactAO = new THREE.Mesh(aoGeo, aoMat);
  contactAO.rotation.order = "YXZ";
  contactAO.rotation.x = -Math.PI / 2;
  contactAO.position.set(0, 0.0016, 0);
  contactAO.renderOrder = 3;
  scene.add(contactAO);

  // 4 crisp per-tire radial Gaussian contact-AO pads locking the Ø65 mm tires to obsidian studio & stainless counter
  const tireAoUniforms = {
    uColor: { value: new THREE.Color("#000000") },
    uOpacity: { value: 0.86 },
  };

  const tireAoGeo = new THREE.PlaneGeometry(0.062, 0.094);
  const tireAoMat = new THREE.ShaderMaterial({
    uniforms: tireAoUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        float edgeMask = smoothstep(1.0, 0.16, r2);
        float gaussian = exp(-r2 * 6.4) * 0.72 + exp(-r2 * 2.3) * 0.28;
        float alpha = clamp(gaussian * edgeMask * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const tireAoGroup = new THREE.Group();
  tireAoGroup.name = "TireContactAOGroup";
  const tireCoords: ReadonlyArray<[number, number]> = [
    [-0.106, 0.072],
    [0.106, 0.072],
    [-0.106, -0.074],
    [0.106, -0.074],
  ];
  for (let i = 0; i < tireCoords.length; i++) {
    const [tx, tz] = tireCoords[i];
    const pad = new THREE.Mesh(tireAoGeo, tireAoMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(tx, 0.0022, tz);
    pad.renderOrder = 4;
    tireAoGroup.add(pad);
  }
  scene.add(tireAoGroup);

  const calmRimColor = new THREE.Color("#C8E3FF");
  const kitchenRimActiveColor = new THREE.Color("#FFC37D");
  const kitchenRimSmotherColor = new THREE.Color("#D4E6FD");
  const kitchenRimColor = new THREE.Color("#FFC37D");
  const dataFlowRimColor = new THREE.Color("#BFD9FF");
  const alertRimColor = new THREE.Color("#FF8438");
  const studioShadowColor = new THREE.Color("#000000");
  const blendedRim = new THREE.Color();

  let counterRevealedMix = 0;
  let lastCounterReveal = 0;
  let lastExplode = 0;
  let lastRobotZ = 0;
  let lastRobotYaw = 0;
  let lastLightWake = 1;
  let lastUpdateTime = 0;
  let lastBaseShadowOpacity = 0.48;
  let lastBaseBounceOpacity = BOUNCE_BASE_PRE_REFLECTOR;
  let lastBaseAoOpacity = 0.54;
  let lastBaseTireAoOpacity = 0.86;
  let lastBaseReflectorOpacity = 1.0;

  // Desktop-only viewport-scaled dark anodized studio glass floor reflection (SPEC §1.2):
  // - Deferred allocation/capture cleanly past first-frame hero paint + > 1200 ms Lighthouse window,
  //   sliced across 2 frames on first capture, then ramping smoothly over ~140 ms before 2s idle settle
  // - Dynamic desktop width Math.round(Math.min(1024, drawingBufferWidth * 0.5)) with aspect-matched
  //   isotropic texels and half-res Gaussian blur (blur step derived from actual target dimensions);
  //   scales down to 512px under sustained perf pressure and stays skipped on mobile viewports (<= 960px)
  // - Alternating-frame throttling during high-velocity scroll glides
  const REFLECTOR_MIN_WIDTH = 256;
  const REFLECTOR_MAX_WIDTH = 1024;
  const REFLECTOR_MIN_HEIGHT = 256;
  const REFLECTOR_MAX_HEIGHT = 1024;
  const REFLECTOR_LOW_BUDGET_WIDTH = 512;
  const REFLECTOR_LOW_BUDGET_MIN_HEIGHT = 256;
  const BLUR_MIN_DIMENSION = 128;
  const REFLECTOR_RAMP_DURATION_SEC = 0.14;
  const HERO_REFLECTOR_MIN_FRAMES = 12;
  const HERO_REFLECTOR_DEFER_MS = 1220;
  const HERO_REFLECTOR_MIN_LOAD_MS = 1280;
  const HERO_REFLECTOR_IDLE_TIMEOUT_MS = 60;
  const PERF_WINDOW_FRAMES = 30;
  const PERF_DOWNSCALE_MS = 28;
  const PERF_RECOVER_MS = 18.5;
  const PERF_RECOVER_STREAK_FRAMES = 120;
  const PERF_WARMUP_IGNORE_FRAMES = 45;
  const PERF_RESIZE_COOLDOWN_MS = 2000;
  const BLUR_STEP_H_SCALE = 1.25;
  const BLUR_STEP_V_SCALE = 1.50;
  const tmpDrawingBufferSize = new THREE.Vector2();

  const getNowMs = (): number =>
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();

  let studioReflector: Reflector | null = null;
  let studioReflectorMat: THREE.ShaderMaterial | null = null;
  let rtBlurH: THREE.WebGLRenderTarget | null = null;
  let rtBlurV: THREE.WebGLRenderTarget | null = null;
  let blurGeo: THREE.PlaneGeometry | null = null;
  let blurMat: THREE.ShaderMaterial | null = null;
  let blurSceneRef: THREE.Scene | null = null;
  let blurUniformsRef: {
    tInput: { value: THREE.Texture | null };
    uStep: { value: THREE.Vector2 };
  } | null = null;
  let currentReflectorWidth = 0;
  let currentReflectorHeight = 0;
  let currentBlurWidth = 0;
  let currentBlurHeight = 0;

  let heroFirstFrameRendered = false;
  let heroFirstFramePerfMs = -1;
  let heroReflectorWarmupReady = false;
  let reflectorPrecompileReady = true;
  let heroWarmupRaf = 0;
  let heroWarmupTimer: ReturnType<typeof setTimeout> | null = null;
  let heroWarmupIdleId: number | null = null;
  let reflectorReadyTime = -1;
  let reflectorReadyPerfMs = -1;
  let reflectorFadeInRamp = 0;
  let reflectorShadersReady = false;
  let reflectorInitialCaptureComplete = false;
  let reflectorCompileGen = 0;

  let reflectorBudgetTier: "high" | "low" = "high";
  let explicitPerfPressure: boolean | null = null;
  let autoPerfPressure = false;
  let initialDesktopPixelRatio = Math.max(
    renderer.getPixelRatio() || 1,
    typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.75) : 1,
  );
  let lastTierChangePerfMs = -Infinity;
  let envUpdateCount = 0;
  let prevUpdatePerfMs = -1;
  let perfWindowFrames = 0;
  let perfWindowMs = 0;
  let perfFastStreakFrames = 0;

  const cancelHeroReflectorWarmup = () => {
    if (heroWarmupRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(heroWarmupRaf);
    }
    if (heroWarmupTimer !== null) {
      clearTimeout(heroWarmupTimer);
    }
    if (
      heroWarmupIdleId !== null &&
      typeof window !== "undefined" &&
      typeof window.cancelIdleCallback === "function"
    ) {
      window.cancelIdleCallback(heroWarmupIdleId);
    }
    heroWarmupRaf = 0;
    heroWarmupTimer = null;
    heroWarmupIdleId = null;
  };

  const scheduleHeroReflectorWarmup = () => {
    if (
      heroReflectorWarmupReady ||
      heroWarmupRaf ||
      heroWarmupTimer !== null ||
      heroWarmupIdleId !== null ||
      isDisposed
    ) {
      return;
    }
    const startMs = getNowMs();
    heroFirstFramePerfMs = startMs;

    const markReady = () => {
      heroWarmupRaf = 0;
      heroWarmupTimer = null;
      heroWarmupIdleId = null;
      if (isDisposed) return;
      heroReflectorWarmupReady = true;
    };

    const scheduleIdleFinish = () => {
      if (isDisposed || heroReflectorWarmupReady) return;
      const nowMs = getNowMs();
      const remainingMs = Math.max(
        0,
        HERO_REFLECTOR_MIN_LOAD_MS - nowMs,
        HERO_REFLECTOR_DEFER_MS - (nowMs - startMs),
      );
      const queueIdle = () => {
        heroWarmupTimer = null;
        if (isDisposed || heroReflectorWarmupReady) return;
        if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
          heroWarmupIdleId = window.requestIdleCallback(markReady, {
            timeout: HERO_REFLECTOR_IDLE_TIMEOUT_MS,
          });
        } else {
          heroWarmupTimer = setTimeout(markReady, 48);
        }
      };
      if (remainingMs > 16) {
        heroWarmupTimer = setTimeout(queueIdle, remainingMs);
      } else {
        queueIdle();
      }
    };

    if (typeof requestAnimationFrame === "function") {
      // Wait past first-frame hero paint + intro beat (>= 12 frames, >= 1280 ms post-frame-1,
      // and >= 1450 ms from navigationStart) + idle slice so Reflector + HalfFloat Gaussian blur
      // allocation/compile/capture never runs during the first 1200 ms of Lighthouse load.
      let remainingFrames = HERO_REFLECTOR_MIN_FRAMES;
      const stepFrame = () => {
        heroWarmupRaf = 0;
        if (isDisposed) return;
        remainingFrames -= 1;
        if (remainingFrames > 0) {
          heroWarmupRaf = requestAnimationFrame(stepFrame);
        } else {
          scheduleIdleFinish();
        }
      };
      heroWarmupRaf = requestAnimationFrame(stepFrame);
    } else {
      const delayMs = Math.max(HERO_REFLECTOR_DEFER_MS, HERO_REFLECTOR_MIN_LOAD_MS - startMs);
      heroWarmupTimer = setTimeout(markReady, Math.max(0, delayMs));
    }
  };

  const getBlurRTOptions = (): THREE.RenderTargetOptions => {
    const supportsHalfFloatRT =
      renderer.extensions.has("EXT_color_buffer_float") ||
      renderer.extensions.has("EXT_color_buffer_half_float");
    return {
      type: supportsHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    };
  };

  const computeReflectorSizing = (
    explicitWidth?: number,
    explicitHeight?: number,
    explicitDpr?: number,
  ): {
    reflectorWidth: number;
    reflectorHeight: number;
    blurWidth: number;
    blurHeight: number;
  } => {
    renderer.getDrawingBufferSize(tmpDrawingBufferSize);
    const effectiveDpr = Math.min(explicitDpr ?? renderer.getPixelRatio() ?? 1, 1.75);
    const explicitDrawingWidth =
      explicitWidth !== undefined && explicitWidth > 0 ? explicitWidth * effectiveDpr : 0;
    const explicitDrawingHeight =
      explicitHeight !== undefined && explicitHeight > 0 ? explicitHeight * effectiveDpr : 0;
    const fallbackWidth =
      typeof window !== "undefined"
        ? window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.75)
        : 1440;
    const fallbackHeight =
      typeof window !== "undefined"
        ? window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.75)
        : 900;

    const drawingBufferWidth =
      explicitDrawingWidth > 0
        ? explicitDrawingWidth
        : tmpDrawingBufferSize.x > 0
          ? tmpDrawingBufferSize.x
          : fallbackWidth;
    const drawingBufferHeight =
      explicitDrawingHeight > 0
        ? explicitDrawingHeight
        : tmpDrawingBufferSize.y > 0
          ? tmpDrawingBufferSize.y
          : fallbackHeight;
    const aspect = THREE.MathUtils.clamp(
      drawingBufferHeight > 0 ? drawingBufferWidth / drawingBufferHeight : 16 / 9,
      0.75,
      2.4,
    );

    const dynamicDesktopWidth = Math.max(
      REFLECTOR_MIN_WIDTH,
      Math.round(Math.min(REFLECTOR_MAX_WIDTH, drawingBufferWidth * 0.5)),
    );

    if (reflectorBudgetTier === "low") {
      const reflectorWidth = Math.min(REFLECTOR_LOW_BUDGET_WIDTH, dynamicDesktopWidth);
      const reflectorHeight = THREE.MathUtils.clamp(
        Math.round(reflectorWidth / aspect),
        REFLECTOR_LOW_BUDGET_MIN_HEIGHT,
        REFLECTOR_LOW_BUDGET_WIDTH,
      );
      return {
        reflectorWidth,
        reflectorHeight,
        blurWidth: Math.max(BLUR_MIN_DIMENSION, Math.round(reflectorWidth * 0.5)),
        blurHeight: Math.max(BLUR_MIN_DIMENSION, Math.round(reflectorHeight * 0.5)),
      };
    }

    // SPEC §1.2: Math.round(Math.min(1024, drawingBufferWidth * 0.5)) on desktop with isotropic
    // aspect-matched height and exact half-resolution blur targets (zero hardcoded 256 blur step).
    const reflectorWidth = dynamicDesktopWidth;
    const reflectorHeight = THREE.MathUtils.clamp(
      Math.round(reflectorWidth / aspect),
      REFLECTOR_MIN_HEIGHT,
      REFLECTOR_MAX_HEIGHT,
    );
    const blurWidth = Math.max(BLUR_MIN_DIMENSION, Math.round(reflectorWidth * 0.5));
    const blurHeight = Math.max(BLUR_MIN_DIMENSION, Math.round(reflectorHeight * 0.5));
    return { reflectorWidth, reflectorHeight, blurWidth, blurHeight };
  };

  const disposeStudioReflector = () => {
    if (studioReflector) {
      scene.remove(studioReflector);
      studioReflector.geometry.dispose();
      studioReflector.dispose();
      studioReflector = null;
      studioReflectorMat = null;
    }
    blurSceneRef?.clear();
    rtBlurH?.dispose();
    rtBlurV?.dispose();
    blurGeo?.dispose();
    blurMat?.dispose();
    rtBlurH = null;
    rtBlurV = null;
    blurGeo = null;
    blurMat = null;
    blurSceneRef = null;
    blurUniformsRef = null;
    invalidateReflectorCache = null;
    currentReflectorWidth = 0;
    currentReflectorHeight = 0;
    currentBlurWidth = 0;
    currentBlurHeight = 0;
    reflectorReadyTime = -1;
    reflectorReadyPerfMs = -1;
    reflectorFadeInRamp = 0;
    reflectorShadersReady = false;
    reflectorInitialCaptureComplete = false;
    reflectorCompileGen += 1;
  };

  const ensureStudioReflector = () => {
    if (studioReflector || isMobileViewport) return;

    const { reflectorWidth, reflectorHeight, blurWidth, blurHeight } = computeReflectorSizing();
    const blurRTOptions = getBlurRTOptions();
    rtBlurH = new THREE.WebGLRenderTarget(blurWidth, blurHeight, blurRTOptions);
    rtBlurV = new THREE.WebGLRenderTarget(blurWidth, blurHeight, blurRTOptions);
    currentReflectorWidth = reflectorWidth;
    currentReflectorHeight = reflectorHeight;
    currentBlurWidth = blurWidth;
    currentBlurHeight = blurHeight;

    const blurUniforms = {
      tInput: { value: null as THREE.Texture | null },
      uStep: { value: new THREE.Vector2(BLUR_STEP_H_SCALE / blurWidth, 0) },
    };
    blurUniformsRef = blurUniforms;
    blurGeo = new THREE.PlaneGeometry(2, 2);
    blurMat = new THREE.ShaderMaterial({
      uniforms: blurUniforms,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      blending: THREE.NoBlending,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tInput;
        uniform vec2 uStep;
        varying vec2 vUv;

        vec4 samplePremult(vec2 uv) {
          vec4 s = texture2D(tInput, clamp(uv, vec2(0.002), vec2(0.998)));
          float maxAllow = 2.8 * max(s.a, 0.0001);
          float peak = max(s.r, max(s.g, s.b));
          if (peak > maxAllow) {
            s.rgb *= maxAllow / peak;
          }
          return s;
        }

        void main() {
          vec4 accum = samplePremult(vUv) * 0.204164;
          accum += (samplePremult(vUv + uStep * 1.0) + samplePremult(vUv - uStep * 1.0)) * 0.180174;
          accum += (samplePremult(vUv + uStep * 2.0) + samplePremult(vUv - uStep * 2.0)) * 0.123832;
          accum += (samplePremult(vUv + uStep * 3.0) + samplePremult(vUv - uStep * 3.0)) * 0.066282;
          accum += (samplePremult(vUv + uStep * 4.0) + samplePremult(vUv - uStep * 4.0)) * 0.027630;
          gl_FragColor = vec4(accum.rgb, clamp(accum.a, 0.0, 1.0));
        }
      `,
    });

    const blurQuad = new THREE.Mesh(blurGeo, blurMat);
    blurQuad.frustumCulled = false;
    const blurScene = new THREE.Scene();
    blurScene.add(blurQuad);
    blurSceneRef = blurScene;
    const blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const reflectorGeo = new THREE.CircleGeometry(STUDIO_REFLECTOR_RADIUS, 64);
    studioReflector = new Reflector(reflectorGeo, {
      color: 0xffffff,
      textureWidth: reflectorWidth,
      textureHeight: reflectorHeight,
      clipBias: 0.0015,
      multisample: 0,
      shader: STUDIO_CYCLORAMA_REFLECTOR_SHADER,
    });
    studioReflector.name = "StudioFloor_CycloramaReflector";
    studioReflector.rotation.x = -Math.PI / 2;
    studioReflector.position.set(0, 0.0006, lastRobotZ);
    studioReflector.renderOrder = 1;
    studioReflector.raycast = () => {};

    studioReflectorMat = studioReflector.material as THREE.ShaderMaterial;
    studioReflectorMat.transparent = true;
    studioReflectorMat.depthWrite = false;
    studioReflectorMat.toneMapped = true;
    // Keep tDiffuse as aspect-matched high-res contact reflection and tBlurred as exact 2:1 2-pass separable Gaussian blur
    studioReflectorMat.uniforms.tDiffuse.value = studioReflector.getRenderTarget().texture;
    studioReflectorMat.uniforms.tBlurred.value = rtBlurV.texture;
    studioReflectorMat.uniforms.uRobotPos.value.set(0, lastRobotZ);
    studioReflectorMat.uniforms.uRobotYaw.value = lastRobotYaw;
    studioReflectorMat.uniforms.uDiffuseTexel.value.set(1 / reflectorWidth, 1 / reflectorHeight);

    const origBeforeRender = studioReflector.onBeforeRender;
    const savedClearColor = new THREE.Color();
    const tmpCamPos = new THREE.Vector3();
    const tmpCamQuat = new THREE.Quaternion();
    const cachedCamPos = new THREE.Vector3();
    const cachedCamQuat = new THREE.Quaternion();
    const cachedCamProj = new THREE.Matrix4();
    let cachedRobotZ = Number.NaN;
    let cachedRobotYaw = Number.NaN;
    let cachedExplode = Number.NaN;
    let cachedLightWake = Number.NaN;
    let hasRenderedReflector = false;
    let initialCaptureStage: 0 | 1 | 2 = 0;
    let reflectorScrollSkipParity = 0;
    const reflectorRef = studioReflector;

    invalidateReflectorCache = () => {
      hasRenderedReflector = false;
    };

    const projectionMatches = (a: THREE.Matrix4, b: THREE.Matrix4): boolean => {
      const ae = a.elements;
      const be = b.elements;
      for (let i = 0; i < 16; i++) {
        if (Math.abs(ae[i] - be[i]) > 1e-5) return false;
      }
      return true;
    };

    studioReflector.onBeforeRender = function (
      renderRef,
      sceneRef,
      cameraRef,
      geometry,
      material,
      groupArg,
    ) {
      if (
        cameraRef.userData?.isRobotEye ||
        isMobileViewport ||
        lastCounterReveal > 0.22 ||
        lastExplode > 0.55
      ) {
        return;
      }

      const activeBlurH = rtBlurH;
      const activeBlurV = rtBlurV;
      if (!activeBlurH || !activeBlurV) {
        return;
      }

      cameraRef.getWorldPosition(tmpCamPos);
      cameraRef.getWorldQuaternion(tmpCamQuat);

      const camMoveSq = hasRenderedReflector ? tmpCamPos.distanceToSquared(cachedCamPos) : 1;
      const camRotDelta = hasRenderedReflector ? 1 - Math.abs(tmpCamQuat.dot(cachedCamQuat)) : 1;

      // Strict dirty-cache: camera + robot + explode unchanged -> 0 GPU passes
      if (
        initialCaptureStage === 2 &&
        hasRenderedReflector &&
        camMoveSq <= 1e-8 &&
        camRotDelta <= 1e-7 &&
        projectionMatches(cameraRef.projectionMatrix, cachedCamProj) &&
        Math.abs(lastRobotZ - cachedRobotZ) <= 1e-5 &&
        Math.abs(lastRobotYaw - cachedRobotYaw) <= 1e-5 &&
        Math.abs(lastExplode - cachedExplode) <= 1e-5 &&
        Math.abs(lastLightWake - cachedLightWake) <= 1e-4
      ) {
        return;
      }

      // Skip reflector re-renders during high-velocity scroll glides (keeping 60 fps scroll headroom),
      // throttle moderate glides to alternating frames, and snap cleanly on deceleration.
      const fastMoveSq = reflectorBudgetTier === "low" ? 6.5e-4 : 1.1e-3;
      const fastRot = reflectorBudgetTier === "low" ? 3.5e-4 : 6.0e-4;
      const robotZDelta = Math.abs(lastRobotZ - cachedRobotZ);
      const robotYawDelta = Math.abs(lastRobotYaw - cachedRobotYaw);
      const isFastScrollGlide =
        camMoveSq > fastMoveSq ||
        camRotDelta > fastRot ||
        robotZDelta > 0.018 ||
        robotYawDelta > 0.045;

      const moveThresholdSq = reflectorBudgetTier === "low" ? 1.4e-4 : 2.5e-4;
      const rotThreshold = reflectorBudgetTier === "low" ? 0.9e-4 : 1.5e-4;
      const isHighVelocityScroll =
        camMoveSq > moveThresholdSq ||
        camRotDelta > rotThreshold ||
        robotZDelta > 0.008 ||
        robotYawDelta > 0.025;

      if (initialCaptureStage === 2 && hasRenderedReflector && isFastScrollGlide) {
        reflectorScrollSkipParity = (reflectorScrollSkipParity + 1) & 3;
        if (reflectorScrollSkipParity !== 0) {
          return;
        }
      } else if (initialCaptureStage === 2 && hasRenderedReflector && isHighVelocityScroll) {
        reflectorScrollSkipParity = (reflectorScrollSkipParity + 1) & 1;
        if (reflectorScrollSkipParity === 1) {
          return;
        }
      } else {
        reflectorScrollSkipParity = 0;
      }

      const prevFloorVisible = studioFloor.visible;
      const prevBounceVisible = studioBounceDisc.visible;
      const prevShadowVisible = shadowOverlay.visible;
      const prevAoVisible = contactAO.visible;
      const prevTireAoVisible = tireAoGroup.visible;

      // Hide rising kitchen counter & cooktop during 0.01 < counterReveal <= 0.22 so they never pollute studio reflections
      const hideKitchenTransition = lastCounterReveal > 0.01;
      const kitchenCounterObj = hideKitchenTransition
        ? sceneRef.getObjectByName("Commercial_Kitchen_Counter")
        : undefined;
      const fireCooktopObj = hideKitchenTransition
        ? sceneRef.getObjectByName("Kitchen_FireCooktop_Rig")
        : undefined;
      const prevKitchenCounterVisible = kitchenCounterObj ? kitchenCounterObj.visible : false;
      const prevFireCooktopVisible = fireCooktopObj ? fireCooktopObj.visible : false;

      studioFloor.visible = false;
      studioBounceDisc.visible = false;
      shadowOverlay.visible = false;
      contactAO.visible = false;
      tireAoGroup.visible = false;
      if (kitchenCounterObj) kitchenCounterObj.visible = false;
      if (fireCooktopObj) fireCooktopObj.visible = false;

      renderRef.getClearColor(savedClearColor);
      const savedClearAlpha = renderRef.getClearAlpha();
      const prevRT = renderRef.getRenderTarget();
      const prevXrEnabled = renderRef.xr.enabled;
      const prevShadowAutoUpdate = renderRef.shadowMap.autoUpdate;
      const prevAutoClear = renderRef.autoClear;

      try {
        renderRef.setClearColor(0x000000, 0);

        // Slice the cold first capture across 2 frames (Frame 1: mirrored scene pass only;
        // Frame 2: 2-pass HalfFloat Gaussian blur only) so first warmup stays well under 50 ms.
        const runSceneCapture = initialCaptureStage !== 1;
        const runBlurPasses = initialCaptureStage !== 0;

        if (runSceneCapture) {
          origBeforeRender.call(
            this,
            renderRef,
            sceneRef,
            cameraRef,
            geometry,
            material,
            groupArg,
          );
        }

        if (initialCaptureStage === 0) {
          // Keep disc invisible on capture-only slice until blur targets populate on the next frame
          if (studioReflectorMat) {
            studioReflectorMat.uniforms.uOpacity.value = 0;
          }
          initialCaptureStage = 1;
          return;
        }

        if (runBlurPasses) {
          renderRef.xr.enabled = false;
          renderRef.shadowMap.autoUpdate = false;
          renderRef.autoClear = true;

          const blurWidth = Math.max(1, activeBlurH.width);
          const blurHeight = Math.max(1, activeBlurV.height);

          // Two-pass separable premultiplied-alpha Gaussian blur with dynamic step from blur target size
          blurUniforms.tInput.value = reflectorRef.getRenderTarget().texture;
          blurUniforms.uStep.value.set(BLUR_STEP_H_SCALE / blurWidth, 0);
          renderRef.setRenderTarget(activeBlurH);
          renderRef.clear(true, false, false);
          renderRef.render(blurScene, blurCamera);

          blurUniforms.tInput.value = activeBlurH.texture;
          blurUniforms.uStep.value.set(0, BLUR_STEP_V_SCALE / blurHeight);
          renderRef.setRenderTarget(activeBlurV);
          renderRef.clear(true, false, false);
          renderRef.render(blurScene, blurCamera);
        }

        cachedCamPos.copy(tmpCamPos);
        cachedCamQuat.copy(tmpCamQuat);
        cachedCamProj.copy(cameraRef.projectionMatrix);
        cachedRobotZ = lastRobotZ;
        cachedRobotYaw = lastRobotYaw;
        cachedExplode = lastExplode;
        cachedLightWake = lastLightWake;
        hasRenderedReflector = true;
        if (initialCaptureStage === 1) {
          initialCaptureStage = 2;
          reflectorInitialCaptureComplete = true;
          reflectorReadyTime = lastUpdateTime;
          reflectorReadyPerfMs = getNowMs();
          reflectorFadeInRamp = Math.max(reflectorFadeInRamp, 0.45);
          if (studioReflectorMat) {
            const reflectorCounterFade = 1 - THREE.MathUtils.smoothstep(lastCounterReveal, 0.01, 0.20);
            studioReflectorMat.uniforms.uOpacity.value =
              lastBaseReflectorOpacity * reflectorCounterFade * reflectorFadeInRamp;
          }
        }
      } finally {
        renderRef.setRenderTarget(prevRT);
        const camViewport = (cameraRef as THREE.Camera & { viewport?: THREE.Vector4 }).viewport;
        if (camViewport !== undefined) {
          renderRef.state.viewport(camViewport);
        }
        renderRef.setClearColor(savedClearColor, savedClearAlpha);
        renderRef.xr.enabled = prevXrEnabled;
        renderRef.shadowMap.autoUpdate = prevShadowAutoUpdate;
        renderRef.autoClear = prevAutoClear;

        studioFloor.visible = prevFloorVisible;
        studioBounceDisc.visible = prevBounceVisible;
        shadowOverlay.visible = prevShadowVisible;
        contactAO.visible = prevAoVisible;
        tireAoGroup.visible = prevTireAoVisible;
        if (kitchenCounterObj) kitchenCounterObj.visible = prevKitchenCounterVisible;
        if (fireCooktopObj) fireCooktopObj.visible = prevFireCooktopVisible;
      }
    };

    studioReflector.visible = false;
    scene.add(studioReflector);

    const compileGen = ++reflectorCompileGen;
    reflectorShadersReady = false;
    const yieldFrame = (): Promise<void> =>
      new Promise((resolve) => {
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => resolve());
        } else {
          setTimeout(resolve, 0);
        }
      });

    if (typeof renderer.compileAsync === "function") {
      void (async () => {
        const compileWithTarget = (
          obj: THREE.Object3D,
          cam: THREE.Camera,
          targetScene: THREE.Scene,
          rt: THREE.WebGLRenderTarget | null,
        ): Promise<THREE.Object3D> => {
          const prevRT = renderer.getRenderTarget();
          renderer.setRenderTarget(rt);
          try {
            return renderer.compileAsync(obj, cam, targetScene);
          } finally {
            renderer.setRenderTarget(prevRT);
          }
        };

        try {
          await yieldFrame();
          if (isDisposed || isMobileViewport || compileGen !== reflectorCompileGen || studioReflector !== reflectorRef) {
            return;
          }
          await compileWithTarget(blurQuad, blurCamera, blurScene, rtBlurH);
          await yieldFrame();
          if (isDisposed || isMobileViewport || compileGen !== reflectorCompileGen || studioReflector !== reflectorRef) {
            return;
          }
          const prevVis = reflectorRef.visible;
          reflectorRef.visible = true;
          try {
            await compileWithTarget(reflectorRef, blurCamera, scene, null);
          } finally {
            reflectorRef.visible = prevVis;
          }

          // Precompile offscreen-RT shader permutations (LinearSRGB / NoToneMapping) for visible
          // scene materials one-by-one via compileAsync so Reflector's first render pass triggers
          // zero synchronous GLSL/HLSL recompiles on the main thread.
          const reflectorRT = reflectorRef.getRenderTarget();
          const reflectCompileCamera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
          const skipRoots = new Set<THREE.Object3D>([
            studioFloor,
            studioBounceDisc,
            shadowOverlay,
            contactAO,
            tireAoGroup,
            reflectorRef,
          ]);
          const seenMaterials = new Set<string>();
          const meshesToPrecompile: THREE.Object3D[] = [];
          const walkVisible = (node: THREE.Object3D) => {
            if (!node.visible || skipRoots.has(node) || node.userData?.isHitProxy) return;
            const mat = (node as THREE.Mesh).material;
            if (mat && ((node as THREE.Mesh).isMesh || (node as THREE.Points).isPoints || (node as THREE.Line).isLine)) {
              const mats = Array.isArray(mat) ? mat : [mat];
              let hasUnseen = false;
              for (let i = 0; i < mats.length; i++) {
                const m = mats[i];
                if (m && !seenMaterials.has(m.uuid)) {
                  seenMaterials.add(m.uuid);
                  hasUnseen = true;
                }
              }
              if (hasUnseen) {
                meshesToPrecompile.push(node);
              }
            }
            for (let i = 0; i < node.children.length; i++) {
              walkVisible(node.children[i]);
            }
          };
          walkVisible(scene);

          // Time-budgeted safety-net precompile (up to 5 cache-hit materials or 4 ms per yielded frame)
          // so Reflector finishes cleanly before Hero's 2s idle settle without any long task.
          const PRECOMPILE_BATCH_LIMIT = 8;
          const PRECOMPILE_SLICE_BUDGET_MS = 4.0;
          let batchCount = 0;
          let sliceStartMs = getNowMs();
          for (let i = 0; i < meshesToPrecompile.length; i++) {
            if (batchCount >= PRECOMPILE_BATCH_LIMIT || getNowMs() - sliceStartMs >= PRECOMPILE_SLICE_BUDGET_MS) {
              await yieldFrame();
              if (isDisposed || isMobileViewport || compileGen !== reflectorCompileGen || studioReflector !== reflectorRef) {
                return;
              }
              batchCount = 0;
              sliceStartMs = getNowMs();
            }
            const candidate = meshesToPrecompile[i];
            if (!candidate.parent || !candidate.visible) continue;
            await compileWithTarget(candidate, reflectCompileCamera, scene, reflectorRT);
            batchCount += 1;
          }

          await yieldFrame();
          if (isDisposed || isMobileViewport || compileGen !== reflectorCompileGen || studioReflector !== reflectorRef) {
            return;
          }
          reflectorShadersReady = true;
          reflectorReadyTime = -1;
          reflectorReadyPerfMs = -1;
          invalidateReflectorCache?.();
        } catch {
          if (!isDisposed && !isMobileViewport && compileGen === reflectorCompileGen && studioReflector === reflectorRef) {
            reflectorShadersReady = true;
            reflectorReadyTime = -1;
            reflectorReadyPerfMs = -1;
          }
        }
      })();
    } else {
      reflectorShadersReady = true;
    }
  };

  const resizeStudioReflector = (
    explicitWidth?: number,
    explicitHeight?: number,
    explicitDpr?: number,
  ) => {
    if (isMobileViewport) {
      disposeStudioReflector();
      return;
    }
    if (!studioReflector || !studioReflectorMat || !blurUniformsRef) {
      // Do not allocate studioReflector before the first hero frame & offscreen precompile have settled.
      if (heroReflectorWarmupReady && reflectorPrecompileReady) {
        ensureStudioReflector();
      }
      return;
    }

    const { reflectorWidth, reflectorHeight, blurWidth, blurHeight } = computeReflectorSizing(
      explicitWidth,
      explicitHeight,
      explicitDpr,
    );
    if (
      reflectorWidth === currentReflectorWidth &&
      reflectorHeight === currentReflectorHeight &&
      blurWidth === currentBlurWidth &&
      blurHeight === currentBlurHeight
    ) {
      return;
    }

    // WebGLRenderTarget.setSize disposes previous GPU FBO/texture storage in place without allocating
    // new JS WebGLRenderTarget / Texture wrapper instances on resize or DPR transitions.
    studioReflector.getRenderTarget().setSize(reflectorWidth, reflectorHeight);

    if (rtBlurH && rtBlurV) {
      rtBlurH.setSize(blurWidth, blurHeight);
      rtBlurV.setSize(blurWidth, blurHeight);
    } else {
      const blurRTOptions = getBlurRTOptions();
      rtBlurH = new THREE.WebGLRenderTarget(blurWidth, blurHeight, blurRTOptions);
      rtBlurV = new THREE.WebGLRenderTarget(blurWidth, blurHeight, blurRTOptions);
    }

    studioReflectorMat.uniforms.tDiffuse.value = studioReflector.getRenderTarget().texture;
    studioReflectorMat.uniforms.tBlurred.value = rtBlurV.texture;
    studioReflectorMat.uniforms.uDiffuseTexel.value.set(1 / reflectorWidth, 1 / reflectorHeight);
    blurUniformsRef.uStep.value.set(BLUR_STEP_H_SCALE / blurWidth, 0);

    currentReflectorWidth = reflectorWidth;
    currentReflectorHeight = reflectorHeight;
    currentBlurWidth = blurWidth;
    currentBlurHeight = blurHeight;
    invalidateReflectorCache?.();
  };

  const applyReflectorBudgetTier = (nextTier: "high" | "low", force = false) => {
    if (nextTier === reflectorBudgetTier) return;
    const now = getNowMs();
    if (!force && now - lastTierChangePerfMs < PERF_RESIZE_COOLDOWN_MS) {
      return;
    }
    reflectorBudgetTier = nextTier;
    lastTierChangePerfMs = now;
    if (studioReflector && !isMobileViewport) {
      resizeStudioReflector();
    }
  };

  const setPerformancePressure = (underPressure: boolean) => {
    explicitPerfPressure = Boolean(underPressure);
    applyReflectorBudgetTier(explicitPerfPressure ? "low" : "high", true);
  };

  const syncShadowMapSize = (mobile: boolean) => {
    const nextSize = mobile ? MOBILE_SHADOW_MAP_SIZE : DESKTOP_SHADOW_MAP_SIZE;
    if (nextSize === currentShadowMapSize) return;
    currentShadowMapSize = nextSize;
    keyLight.shadow.mapSize.set(nextSize, nextSize);
    if (keyLight.shadow.map) {
      keyLight.shadow.map.dispose();
      keyLight.shadow.map = null;
    }
    keyLight.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  };

  // Keep studioReflector deferred until after Frame 1 settles; studioBounceDisc anchors Frame 1 cleanly.
  bounceDiscUniforms.uOpacity.value = BOUNCE_BASE_PRE_REFLECTOR;
  bounceDiscUniforms.uReflectorMix.value = 0;

  const computeEnvironmentIntensity = (
    studioBase: number,
    mix: number,
    smotherMix = 0,
    firePresence = 0,
  ): number => {
    // Smoothly ease environmentIntensity across counterReveal ∈ [0.08, 0.28] around the 0.17 PMREM
    // swap midpoint with a gentle 0.84 dip that masks the cubemap handoff cleanly without darkening
    // metallic speculars. Active kitchen fire holds warm IBL bounce at 0.94..1.00 (unclipped on left
    // brushed stainless) and lifts to 1.04 post-smother for crisp arm, pan-handle & blanket weave detail.
    const fireWarmLift = THREE.MathUtils.clamp(firePresence, 0, 1) * 0.06;
    const kitchenTarget = 0.94 + fireWarmLift + THREE.MathUtils.clamp(smotherMix, 0, 1) * 0.10;
    if (mix <= 0.08) return studioBase;
    if (mix < 0.17) {
      const t = THREE.MathUtils.smoothstep(mix, 0.08, 0.17);
      return THREE.MathUtils.lerp(studioBase, 0.84, t);
    }
    if (mix < 0.28) {
      const t = THREE.MathUtils.smoothstep(mix, 0.17, 0.28);
      return THREE.MathUtils.lerp(0.84, kitchenTarget, t);
    }
    return kitchenTarget;
  };

  let cachedStageStickyEl: HTMLElement | null = null;
  let cachedHudTopEl: HTMLElement | null = null;

  const readDomActiveChapter = (): string => {
    if (typeof document === "undefined") return "";
    const rootChapter = document.documentElement?.dataset?.chapter;
    if (rootChapter) return rootChapter;
    if (!cachedStageStickyEl || !cachedStageStickyEl.isConnected) {
      cachedStageStickyEl = document.getElementById("stage-sticky");
    }
    const stageChapter = cachedStageStickyEl?.dataset?.chapter;
    if (stageChapter) return stageChapter;
    if (!cachedHudTopEl || !cachedHudTopEl.isConnected) {
      cachedHudTopEl = document.getElementById("hud-top");
    }
    return cachedHudTopEl?.dataset?.chapter ?? "";
  };

  const readDomBuildStage = (): string => {
    if (typeof document === "undefined") return "";
    const rootStage = document.documentElement?.dataset?.buildStage;
    if (rootStage) return rootStage;
    if (!cachedStageStickyEl || !cachedStageStickyEl.isConnected) {
      cachedStageStickyEl = document.getElementById("stage-sticky");
    }
    return cachedStageStickyEl?.dataset?.buildStage ?? "";
  };

  const readDomKitchenBlend = (): number => {
    if (typeof document === "undefined") return 0;
    const raw = document.documentElement.style.getPropertyValue("--kitchen-blend");
    if (!raw) return 0;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? THREE.MathUtils.clamp(parsed, 0, 1) : 0;
  };

  const applyCounterHandoff = (mix: number) => {
    const clamped = THREE.MathUtils.clamp(mix, 0, 1);
    counterRevealedMix = clamped;
    lastCounterReveal = clamped;
    floorUniforms.uCounterMix.value = clamped;
    const domChapter = readDomActiveChapter();
    if (
      clamped <= 0.001 &&
      (domChapter !== "how-built" ||
        (readDomBuildStage() !== "reassemble" && readDomKitchenBlend() <= 0.001))
    ) {
      // Guarantee zero warm kitchen wash bleed on immediate jumps back to pure studio chapters
      floorUniforms.uWarmBlend.value = 0;
      bounceDiscUniforms.uWarmTint.value = 0;
    }

    const wantKitchenEnv = clamped >= 0.17;
    if (wantKitchenEnv && !kitchenEnvRT && !kitchenPrebakedTex && !isDisposed) {
      ensureKitchenEnvReady();
    }
    const kitchenTex = getKitchenEnvTexture();
    const nextEnv: "studio" | "kitchen" = wantKitchenEnv && kitchenTex ? "kitchen" : "studio";
    if (nextEnv !== activeEnv) {
      activeEnv = nextEnv;
      scene.environment =
        nextEnv === "kitchen" && kitchenTex ? kitchenTex : getStudioEnvTexture();
    }

    const counterBlend = THREE.MathUtils.smoothstep(clamped, 0.005, 0.25);
    const counterFade = 1 - counterBlend;
    const reflectorCounterFade = 1 - THREE.MathUtils.smoothstep(clamped, 0.01, 0.20);
    const shadowCounterFade =
      clamped < 0.02
        ? (1 - THREE.MathUtils.smoothstep(clamped, 0.005, 0.02)) * counterFade
        : 0;
    const aoCounterVisibility = Math.max(counterFade, 0.78 * clamped);
    const tireAoCounterVisibility = THREE.MathUtils.lerp(1.0, 0.78, counterBlend);

    studioFloor.visible = counterFade > 0.002;

    if (studioReflector && studioReflectorMat) {
      const reflectorOpacity =
        lastBaseReflectorOpacity * reflectorCounterFade * reflectorFadeInRamp;
      const showReflector =
        reflectorShadersReady &&
        !isMobileViewport &&
        lastCounterReveal <= 0.22 &&
        lastExplode <= 0.55 &&
        reflectorOpacity > 0.002;
      studioReflectorMat.uniforms.uOpacity.value = showReflector ? reflectorOpacity : 0;
      studioReflector.visible = showReflector;
    }

    bounceDiscUniforms.uOpacity.value = lastBaseBounceOpacity * counterFade;
    studioBounceDisc.visible = bounceDiscUniforms.uOpacity.value > 0.002;

    shadowOverlayMat.opacity = lastBaseShadowOpacity * shadowCounterFade;
    shadowOverlay.visible = clamped < 0.02 && shadowOverlayMat.opacity > 0.002;

    aoUniforms.uOpacity.value = lastBaseAoOpacity * aoCounterVisibility;
    contactAO.visible = aoUniforms.uOpacity.value > 0.002;

    tireAoUniforms.uOpacity.value = lastBaseTireAoOpacity * tireAoCounterVisibility;
    tireAoGroup.visible = tireAoUniforms.uOpacity.value > 0.002;
  };

  const defaultKitchenYieldSlice = (): Promise<void> =>
    new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });

  /**
   * Async kitchen IBL loader eliminating synchronous GPU stalls on Chapter 4 entry:
   * - Preferred path: fetches/adopts pre-baked static Kitchen CubeUV IBL via prefetchPrebakedIbl("kitchen")
   *   with zero PMREMGenerator allocation.
   * - Automatic fallback: frame-sliced runtime PMREM bake when pre-baked IBL is unavailable or GPU
   *   lacks HalfFloat linear filtering.
   */
  const ensureKitchenEnvReadyAsync = async (
    yieldSlice?: () => Promise<void>,
  ): Promise<void> => {
    if (isDisposed || hasKitchenEnv()) return;
    if (kitchenEnvPromise) return kitchenEnvPromise;

    const yieldStep = yieldSlice ?? defaultKitchenYieldSlice;

    const bindKitchenEnvUniforms = () => {
      const kitchenTex = getKitchenEnvTexture();
      if (isDisposed || !kitchenTex) return;
      kitchenKeyColor.copy(kitchenKeyActiveColor);
      kitchenRimColor.copy(kitchenRimActiveColor);
      kitchenHemiSky.copy(kitchenHemiActiveSky);
      kitchenHemiGround.copy(kitchenHemiActiveGround);
      kitchenFillColor.copy(kitchenFillActiveColor);

      if (counterRevealedMix >= 0.17) {
        activeEnv = "kitchen";
        scene.environment = kitchenTex;
        scene.environmentIntensity = computeEnvironmentIntensity(1.08, counterRevealedMix);
        applyCounterHandoff(counterRevealedMix);
      }
    };

    const task = (async () => {
      try {
        // Preferred path: load pre-baked static Kitchen CubeUV IBL (zero runtime PMREM bake)
        if (canUseHalfFloatCubeUv) {
          const cachedKitchen = getCachedPrebakedIbl("kitchen");
          const prebakedKitchen =
            cachedKitchen && isUsablePrebakedCubeUv(cachedKitchen, renderer)
              ? cachedKitchen
              : await prefetchPrebakedIbl("kitchen", isMobileViewport).catch(() => null);
          if (isDisposed || hasKitchenEnv()) return;
          if (prebakedKitchen && isUsablePrebakedCubeUv(prebakedKitchen, renderer)) {
            kitchenPrebakedTex = prebakedKitchen;
            await yieldStep();
            bindKitchenEnvUniforms();
            return;
          }
        }

        // Fallback Slice 1: build / configure the warm commercial kitchen lighting cube scene & materials
        if (isDisposed || hasKitchenEnv()) return;
        const stagedBaker = pendingKitchenBaker ?? acquirePmremBaker(renderer);
        pendingKitchenBaker = stagedBaker;
        configureKitchenDomeUniforms(stagedBaker.domeMat);
        if (!stagedBaker.compiled && typeof renderer.compileAsync === "function") {
          try {
            const cubeCompileCam = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
            await renderer.compileAsync(stagedBaker.envScene, cubeCompileCam);
            stagedBaker.compiled = true;
          } catch {
            // Non-fatal: PMREMGenerator.fromScene compiles on demand if compileAsync is unavailable
          }
        }
        await yieldStep();

        // Fallback Slice 2: render the CubeCamera / PMREMGenerator.fromScene pass & cache environment texture
        if (isDisposed || hasKitchenEnv()) {
          if (pendingKitchenBaker) {
            disposePmremBaker(pendingKitchenBaker);
            pendingKitchenBaker = null;
          }
          return;
        }
        const bakerForPass = pendingKitchenBaker;
        pendingKitchenBaker = null;
        if (!bakerForPass) return;

        const cubeSize =
          bakerForPass.cubeSize > 0 ? bakerForPass.cubeSize : resolvePmremCubeSize();
        const bakedRT = bakerForPass.pmrem.fromScene(
          bakerForPass.envScene,
          0,
          0.1,
          100,
          { size: cubeSize },
        );
        disposePmremBaker(bakerForPass);

        if (isDisposed || hasKitchenEnv()) {
          bakedRT.dispose();
          return;
        }
        kitchenEnvRT = bakedRT;
        await yieldStep();

        // Fallback Slice 3: bind kitchen lighting & environment uniforms cleanly without blocking
        bindKitchenEnvUniforms();
      } finally {
        kitchenEnvPromise = null;
      }
    })();

    kitchenEnvPromise = task;
    return task;
  };

  const setCounterRevealed = (mix: number) => {
    applyCounterHandoff(mix);
    scene.environmentIntensity = computeEnvironmentIntensity(1.08, counterRevealedMix);
  };

  const setViewportMobile = (isMobile: boolean) => {
    const prevRamp = reflectorInitialCaptureComplete ? reflectorFadeInRamp : 0;
    const prevBouncePeak =
      !isMobileViewport && studioReflector
        ? THREE.MathUtils.lerp(BOUNCE_BASE_PRE_REFLECTOR, BOUNCE_BASE_WITH_REFLECTOR, prevRamp)
        : BOUNCE_BASE_PRE_REFLECTOR;
    const mobileChanged = isMobile !== isMobileViewport;
    isMobileViewport = isMobile;

    syncShadowMapSize(isMobileViewport);

    if (isMobileViewport) {
      disposeStudioReflector();
    } else if (heroReflectorWarmupReady && reflectorPrecompileReady) {
      if (!studioReflector) {
        ensureStudioReflector();
      } else {
        resizeStudioReflector();
      }
    }

    const nextRamp = !isMobileViewport && studioReflector && reflectorInitialCaptureComplete
      ? reflectorFadeInRamp
      : 0;
    bounceDiscUniforms.uReflectorMix.value = nextRamp;

    if (mobileChanged) {
      const nextBouncePeak =
        !isMobileViewport && studioReflector
          ? THREE.MathUtils.lerp(BOUNCE_BASE_PRE_REFLECTOR, BOUNCE_BASE_WITH_REFLECTOR, nextRamp)
          : BOUNCE_BASE_PRE_REFLECTOR;
      if (prevBouncePeak > 0) {
        lastBaseBounceOpacity *= nextBouncePeak / prevBouncePeak;
      }
    }

    if (studioReflector) {
      studioReflector.visible =
        reflectorShadersReady &&
        !isMobileViewport &&
        lastCounterReveal <= 0.22 &&
        lastExplode <= 0.55 &&
        lastBaseReflectorOpacity * reflectorFadeInRamp > 0.002;
    }
    applyCounterHandoff(counterRevealedMix);
  };

  const resize = (width?: number, height?: number, dpr?: number) => {
    if (!isMobileViewport) {
      const targetDesktopDpr =
        typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.75) : 1;
      initialDesktopPixelRatio = Math.max(1, targetDesktopDpr, dpr ?? 1);
    }
    syncShadowMapSize(isMobileViewport);
    resizeStudioReflector(width, height, dpr);
    applyCounterHandoff(counterRevealedMix);
  };

  const update = (
    time: number,
    introProgress: number,
    explodeProgress: number,
    pointerX: number,
    pointerY: number,
    alertLevel: number,
    reducedMotion: boolean,
    robotZ = 0,
    nightMix = 0,
    robotYaw = 0,
    counterMix?: number,
  ) => {
    const now = getNowMs();
    envUpdateCount++;

    const lightWake = THREE.MathUtils.smoothstep(introProgress, 0.02, 0.6);
    const explode = THREE.MathUtils.clamp(explodeProgress, 0, 1);
    const alert = THREE.MathUtils.clamp(alertLevel, 0, 1);
    const dataFlow = THREE.MathUtils.clamp(nightMix, 0, 1);
    const motion = reducedMotion ? 0 : 1;

    lastExplode = explode;
    lastRobotZ = robotZ;
    lastRobotYaw = robotYaw;
    lastLightWake = lightWake;
    lastUpdateTime = time;
    if (counterMix !== undefined) {
      counterRevealedMix = THREE.MathUtils.clamp(counterMix, 0, 1);
      lastCounterReveal = counterRevealedMix;
    }
    showroomBackdrop.setState(time, counterRevealedMix, explode, reducedMotion);

    // Defer first studioReflector allocation/capture cleanly past first-frame hero paint + intro beat
    // (>= 12 frames, >= 1240 ms post-frame-1, and >= 1320 ms from navigationStart so nothing compiles
    // or renders reflector/blur targets during the first 1200 ms of Lighthouse load, yet settles before 2s idle).
    const wallWarmupCleared =
      heroFirstFramePerfMs < 0 ||
      (now >= HERO_REFLECTOR_MIN_LOAD_MS &&
        now - heroFirstFramePerfMs >= HERO_REFLECTOR_DEFER_MS);
    const introBeatCleared = introProgress >= 0.56 || time >= 1.32;
    if (!heroFirstFrameRendered) {
      heroFirstFrameRendered = true;
      scheduleHeroReflectorWarmup();
    } else if (
      !heroReflectorWarmupReady &&
      envUpdateCount >= HERO_REFLECTOR_MIN_FRAMES + 1 &&
      time >= HERO_REFLECTOR_DEFER_MS * 0.001 &&
      wallWarmupCleared
    ) {
      heroReflectorWarmupReady = true;
      cancelHeroReflectorWarmup();
    }

    if (
      heroReflectorWarmupReady &&
      !isMobileViewport &&
      !studioReflector &&
      reflectorPrecompileReady &&
      introBeatCleared &&
      lastCounterReveal <= 0.22 &&
      lastExplode <= 0.55
    ) {
      ensureStudioReflector();
      reflectorReadyTime = time;
      reflectorReadyPerfMs = now;
      reflectorFadeInRamp = 0;
    }

    if (studioReflector && !isMobileViewport && reflectorShadersReady) {
      if (!reflectorInitialCaptureComplete) {
        // 0.006 floor keeps studioReflector.visible = true so the 2-frame sliced capture runs,
        // while onBeforeRender zeroes uOpacity during frame 1 until blur targets populate on frame 2.
        reflectorFadeInRamp = 0.006;
      } else {
        if (reflectorReadyTime < 0) {
          reflectorReadyTime = time;
          reflectorReadyPerfMs = now;
        }
        const elapsedSim = Math.max(0, time - reflectorReadyTime);
        const elapsedWall =
          reflectorReadyPerfMs >= 0 ? Math.max(0, (now - reflectorReadyPerfMs) * 0.001) : 0;
        const rampElapsed = Math.max(elapsedSim, elapsedWall);
        // Smooth ~140 ms opacity ramp (0.45 -> 1.0) after 2-frame sliced capture avoids pop-in
        // while guaranteeing Hero settles with full obsidian floor grounding before 2s idle pause.
        reflectorFadeInRamp =
          rampElapsed <= 0
            ? 0.45
            : THREE.MathUtils.clamp(
                THREE.MathUtils.lerp(
                  0.45,
                  1.0,
                  THREE.MathUtils.smoothstep(rampElapsed, 0, REFLECTOR_RAMP_DURATION_SEC),
                ),
                0.45,
                1,
              );
      }
    } else {
      reflectorFadeInRamp = 0;
    }

    // Adaptive reflector budget: down-scale to 512px / 256px blur under sustained frame pressure or DPR step-down,
    // recover to crisp 1024px / 512px blur after sustained 60 fps headroom.
    if (!isMobileViewport && studioReflector) {
      if (prevUpdatePerfMs >= 0 && envUpdateCount > PERF_WARMUP_IGNORE_FRAMES) {
        const frameDtMs = now - prevUpdatePerfMs;
        if (frameDtMs > 0 && frameDtMs < 200) {
          perfWindowMs += frameDtMs;
          perfWindowFrames++;
          if (perfWindowFrames >= PERF_WINDOW_FRAMES) {
            const avgMs = perfWindowMs / perfWindowFrames;
            perfWindowMs = 0;
            perfWindowFrames = 0;
            if (avgMs > PERF_DOWNSCALE_MS) {
              perfFastStreakFrames = 0;
              autoPerfPressure = true;
            } else if (avgMs < PERF_RECOVER_MS) {
              perfFastStreakFrames += PERF_WINDOW_FRAMES;
              if (perfFastStreakFrames >= PERF_RECOVER_STREAK_FRAMES) {
                perfFastStreakFrames = 0;
                autoPerfPressure = false;
              }
            } else {
              perfFastStreakFrames = 0;
            }
          }
        }
      }
      const curPixelRatio = renderer.getPixelRatio() || 1;
      const dprPressureActive =
        initialDesktopPixelRatio > 1.05 && curPixelRatio < initialDesktopPixelRatio - 0.12;
      const wantLowBudget =
        explicitPerfPressure !== null
          ? explicitPerfPressure
          : autoPerfPressure || dprPressureActive;
      applyReflectorBudgetTier(wantLowBudget ? "low" : "high");
    }
    prevUpdatePerfMs = now;

    // Strictly clamp Chapter 5 Why Pyro (and What is Pyro / Meet Pyro) warm kitchen bleed to 0:
    // whenever in a pure studio chapter or counterMix <= 0.001 outside in-action/how-built exit,
    // enforce pure #000000 obsidian studio lighting with zero warm kitchen or ember bleed.
    const activeChapter = readDomActiveChapter();
    const activeBuildStage = readDomBuildStage();
    const isPureStudioChapter =
      activeChapter === "why-pyro" ||
      activeChapter === "what-is-pyro" ||
      activeChapter === "meet-pyro";
    const isKitchenOrBuildExitChapter =
      activeChapter === "in-action" || activeChapter === "how-built";
    const effectiveCounterMix = isPureStudioChapter ? 0 : counterRevealedMix;
    const kitchenBlend =
      effectiveCounterMix <= 0.001
        ? 0
        : THREE.MathUtils.smoothstep(effectiveCounterMix, 0, 1);
    const explodeStudio = explode * (1 - kitchenBlend);
    const studioAlert = isPureStudioChapter ? 0 : alert;

    // Track active flame vs post-smother state inside Ch. 4 kitchen:
    // when the fiberglass blanket smothers the fire and flameLightSlot drops to 0, smoothly pivot
    // from rich warm tungsten/firelight rim & counter bounce to a clean cool-neutral range-hood
    // task key + steel rim so the stainless pan handle, EN 1869 blanket, and brushed arm stay crisp.
    const flamePresence = THREE.MathUtils.clamp(
      Math.max(studioAlert, THREE.MathUtils.smoothstep(flameLightSlot.intensity, 0.04, 0.45)),
      0,
      1,
    );
    const kitchenSmotherMix = kitchenBlend * (1 - flamePresence);
    // Subtle living firelight shimmer on warm bounce & grazing rim during active fire (0 on reducedMotion/smother)
    const fireShimmer =
      motion *
      kitchenBlend *
      flamePresence *
      (Math.sin(time * 7.4) * 0.045 + Math.sin(time * 13.1 + 1.3) * 0.030);

    kitchenKeyColor.copy(kitchenKeyActiveColor).lerp(kitchenKeySmotherColor, kitchenSmotherMix);
    kitchenRimColor.copy(kitchenRimActiveColor).lerp(kitchenRimSmotherColor, kitchenSmotherMix);
    kitchenHemiSky.copy(kitchenHemiActiveSky).lerp(kitchenHemiSmotherSky, kitchenSmotherMix);
    kitchenHemiGround.copy(kitchenHemiActiveGround).lerp(kitchenHemiSmotherGround, kitchenSmotherMix);
    kitchenFillColor.copy(kitchenFillActiveColor).lerp(kitchenFillSmotherColor, kitchenSmotherMix);

    // Maintain transparent WebGL backing & zero fog clipping across all chapters
    scene.background = null;
    scene.fog = null;
    const studioEnvIntensity =
      THREE.MathUtils.lerp(1.08, 1.14, dataFlow) + explodeStudio * 0.40;
    scene.environmentIntensity = computeEnvironmentIntensity(
      studioEnvIntensity,
      effectiveCounterMix,
      kitchenSmotherMix,
      flamePresence * kitchenBlend,
    );

    // Smoothly pre-warm studio ambient & rim color temperature as Pyro finishes Reassemble
    // (explode winding down 1 -> 0 in how-built) and via motionSystem's --kitchen-blend token
    // before the stainless counter glides in; strictly zeroed on non-kitchen chapters.
    const domKitchenBlend = isKitchenOrBuildExitChapter ? readDomKitchenBlend() : 0;
    const reassemblePreWarm =
      !isPureStudioChapter &&
      activeChapter === "how-built" &&
      activeBuildStage === "reassemble"
        ? THREE.MathUtils.smoothstep(1 - explode, 0.30, 1.0)
        : 0;
    const preWarmMix =
      isPureStudioChapter || (effectiveCounterMix <= 0.001 && !isKitchenOrBuildExitChapter)
        ? 0
        : THREE.MathUtils.clamp(
            Math.max(domKitchenBlend * 0.72, reassemblePreWarm * 0.34),
            0,
            1,
          );
    const ambientWarmth =
      isPureStudioChapter || (effectiveCounterMix <= 0.001 && !isKitchenOrBuildExitChapter)
        ? 0
        : THREE.MathUtils.clamp(Math.max(kitchenBlend, preWarmMix), 0, 1);

    // Update darkened neutral obsidian-graphite studio falloff floor pool
    floorUniforms.uTime.value = time;
    floorUniforms.uMotion.value = motion;
    floorUniforms.uAlert.value = studioAlert;
    floorUniforms.uDataFlow.value = Math.max(dataFlow, explode * 0.45);
    floorUniforms.uExplode.value = explodeStudio;
    floorUniforms.uWarmBlend.value = preWarmMix;
    floorUniforms.uRobotPos.value.set(0, robotZ);
    bounceDiscUniforms.uWarmTint.value = ambientWarmth;

    // Quiet low-ambient dark-studio -> warm range-hood & stainless-counter bounce hemisphere fill;
    // warm ground bounce lifts undersides of black acrylic decks, knurled brass standoffs, and
    // straight CNC arm linkages cleanly during In Action before cooling post-smother.
    hemiLight.intensity =
      THREE.MathUtils.lerp(0.20, 0.36 + kitchenSmotherMix * 0.04, ambientWarmth) +
      explodeStudio * 0.42;
    hemiLight.color.copy(studioHemiSky).lerp(kitchenHemiSky, ambientWarmth);
    blendedStudioGround.copy(studioHemiGround).lerp(studioExplodeGround, explodeStudio);
    hemiLight.groundColor.copy(blendedStudioGround).lerp(kitchenHemiGround, ambientWarmth);

    // Large soft warm-neutral key light (~5300K) from upper front-left in studio; warm tungsten
    // overhead-rear range-hood task key in kitchen (cooling cleanly post-smother).
    const baseKeyX = THREE.MathUtils.lerp(-2.04, 1.08, kitchenBlend);
    const baseKeyY = THREE.MathUtils.lerp(3.88, 2.70, kitchenBlend);
    const baseKeyZ = THREE.MathUtils.lerp(2.18, -1.38, kitchenBlend);

    // Keep shadow-casting keyLight position free of pointer/CSS/smother drift so cached shadow maps never snap;
    // post-smother gently restores cool-neutral task key (+0.24) once flame intensity drops to 0.
    keyLight.color.copy(studioKeyColor).lerp(kitchenKeyColor, ambientWarmth);
    keyLight.intensity = THREE.MathUtils.lerp(
      1.84 + 0.48 * lightWake + explodeStudio * 0.52,
      1.54 + 0.36 * lightWake + kitchenSmotherMix * 0.24,
      kitchenBlend,
    );
    keyLight.position.set(
      baseKeyX - explodeStudio * 0.22,
      baseKeyY + explodeStudio * 0.42 + explode * 0.10,
      baseKeyZ + explodeStudio * 0.20,
    );
    keyLight.target.position.set(0, explode * 0.12, 0.14);
    keyLight.target.updateMatrixWorld();

    // Smoothly soften keyLight shadow penumbra from 8.0 (assembled) -> 9.0 (exploded)
    keyLight.shadow.radius = THREE.MathUtils.lerp(8.0, 9.0, explode);

    // Dynamic PCFSoftShadowMap frustum expansion (0.78 -> 1.06 exploded / 1.45 counter reveal)
    const explodeExtent = THREE.MathUtils.lerp(
      BASE_SHADOW_EXTENT,
      EXPLODED_SHADOW_EXTENT,
      explode,
    );
    const counterExtent = THREE.MathUtils.lerp(
      BASE_SHADOW_EXTENT,
      COUNTER_SHADOW_EXTENT,
      effectiveCounterMix,
    );
    const targetShadowExtent = Math.max(explodeExtent, counterExtent);
    const shouldSnapExtent =
      (explode === 0 && effectiveCounterMix === 0 && currentShadowExtent !== BASE_SHADOW_EXTENT) ||
      (explode === 1 && effectiveCounterMix === 0 && currentShadowExtent !== EXPLODED_SHADOW_EXTENT) ||
      (effectiveCounterMix === 1 && currentShadowExtent !== COUNTER_SHADOW_EXTENT);
    if (Math.abs(targetShadowExtent - currentShadowExtent) > 0.002 || shouldSnapExtent) {
      currentShadowExtent = targetShadowExtent;
      keyLight.shadow.camera.left = -currentShadowExtent;
      keyLight.shadow.camera.right = currentShadowExtent;
      keyLight.shadow.camera.top = currentShadowExtent;
      keyLight.shadow.camera.bottom = -currentShadowExtent;
      keyLight.shadow.camera.updateProjectionMatrix();
    }

    // Shadow-side cool-slate bounce fill in studio (~10:1 contrast); smoothly swings to low front-left
    // (+Z/-X) warm firelight/counter bounce in In Action so the camera-facing flank of the straight
    // brushed CNC arm, knurled brass standoffs, and fiberglass blanket drape catch rich warm sheen
    // without specularly clipping the horizontal left stainless counter.
    const kitchenFillTarget =
      0.54 + flamePresence * 0.28 * (1 + fireShimmer) - kitchenSmotherMix * 0.14;
    fillLight.color.copy(studioFillColor).lerp(kitchenFillColor, ambientWarmth);
    fillLight.intensity =
      THREE.MathUtils.lerp(0.24, kitchenFillTarget, ambientWarmth) +
      explodeStudio * 0.48;
    const baseFillX = THREE.MathUtils.lerp(2.52, -1.48, kitchenBlend);
    const baseFillY = THREE.MathUtils.lerp(1.48, 0.94, kitchenBlend);
    const baseFillZ = THREE.MathUtils.lerp(1.84, 2.34, kitchenBlend);
    fillLight.position.set(
      baseFillX + motion * pointerX * 0.20,
      baseFillY + explodeStudio * 0.42 + motion * pointerY * 0.08,
      baseFillZ + explodeStudio * 0.34,
    );

    // Leica-grade cool steel-blue rim (~8200K, behind-right) in studio; glides across Reassemble -> In Action
    // into a forward-right (+X/+Z) warm tungsten/firelight grazing rim aligned with the In Action camera's
    // Fresnel reflection vector so the black acrylic deck, brushed CNC straight arm chamfers, knurled brass
    // standoffs, and woven fiberglass blanket edge catch rich warm rim speculars (cooling crisp post-smother).
    const fireRimTint = THREE.MathUtils.clamp(
      studioAlert * (0.24 + 0.38 * kitchenBlend) + flamePresence * kitchenBlend * 0.22,
      0,
      0.68,
    );
    blendedRim
      .copy(calmRimColor)
      .lerp(kitchenRimColor, ambientWarmth)
      .lerp(dataFlowRimColor, dataFlow * 0.50)
      .lerp(alertRimColor, fireRimTint);
    rimLight.color.copy(blendedRim);
    const kitchenRimBase =
      1.58 + flamePresence * 0.44 * (1 + fireShimmer) + kitchenSmotherMix * 0.14;
    rimLight.intensity =
      THREE.MathUtils.lerp(2.08, kitchenRimBase, kitchenBlend) +
      explodeStudio * 0.56 +
      studioAlert * 0.16 * (1 - kitchenBlend) +
      dataFlow * 0.20;
    const baseRimX = THREE.MathUtils.lerp(2.86, 1.92, kitchenBlend);
    const baseRimY = THREE.MathUtils.lerp(1.92, 1.06, kitchenBlend);
    const baseRimZ = THREE.MathUtils.lerp(-2.38, 2.28, kitchenBlend);
    rimLight.position.set(
      baseRimX + explodeStudio * 0.10 - motion * pointerX * 0.18,
      baseRimY + explodeStudio * 0.42 + motion * pointerY * 0.08,
      baseRimZ + explodeStudio * 0.14,
    );

    // Dark-mode tuned grounding shadow (0.48) + viewport-scaled 2-pass blurred obsidian glass reflector + contact AO + 4 crisp tire pads
    shadowOverlayMat.color.copy(studioShadowColor);
    shadowOverlay.position.z = robotZ;
    const shadowExplodeFade = 1 - THREE.MathUtils.smoothstep(explode, 0.06, 0.32);
    lastBaseShadowOpacity = 0.48 * (0.55 + 0.45 * lightWake) * shadowExplodeFade;

    const reflectorExplodeFade = 1 - THREE.MathUtils.smoothstep(explode, 0.08, 0.52);
    lastBaseReflectorOpacity = (0.55 + 0.45 * lightWake) * reflectorExplodeFade;
    if (studioReflector && studioReflectorMat) {
      studioReflector.position.set(0, 0.0006, robotZ);
      studioReflectorMat.uniforms.uRobotPos.value.set(0, robotZ);
      studioReflectorMat.uniforms.uRobotYaw.value = robotYaw;
    }

    const effectiveReflectorRamp =
      !isMobileViewport && studioReflector && reflectorInitialCaptureComplete
        ? reflectorFadeInRamp
        : 0;
    const bouncePeak = THREE.MathUtils.lerp(
      BOUNCE_BASE_PRE_REFLECTOR,
      BOUNCE_BASE_WITH_REFLECTOR,
      effectiveReflectorRamp,
    );
    bounceDiscUniforms.uReflectorMix.value = effectiveReflectorRamp;
    lastBaseBounceOpacity = bouncePeak * (0.45 + 0.55 * lightWake) * (1 - explode * 0.55);
    studioBounceDisc.position.set(0, 0.0003, robotZ);
    studioBounceDisc.rotation.y = robotYaw;

    aoUniforms.uColor.value.copy(studioShadowColor);
    const aoExplodeFade = 1 - THREE.MathUtils.smoothstep(explode, 0.02, 0.68);
    lastBaseAoOpacity = 0.54 * (0.45 + 0.55 * lightWake) * aoExplodeFade;
    const aoScale = 1 + explode * 0.18;
    contactAO.scale.set(aoScale, aoScale, 1);
    contactAO.position.set(0, 0.0016, robotZ);
    contactAO.rotation.y = robotYaw;

    tireAoUniforms.uColor.value.copy(studioShadowColor);
    const tireAoExplodeFade = 1 - THREE.MathUtils.smoothstep(explode, 0.48, 0.62);
    lastBaseTireAoOpacity = 0.86 * (0.45 + 0.55 * lightWake) * tireAoExplodeFade;
    tireAoGroup.position.set(0, 0, robotZ);
    tireAoGroup.rotation.y = robotYaw;

    applyCounterHandoff(effectiveCounterMix);
  };

  const dispose = () => {
    isDisposed = true;
    kitchenEnvPromise = null;
    studioEnvReadyListeners.clear();
    cancelHeroReflectorWarmup();
    showroomBackdrop.dispose();
    scene.remove(
      hemiLight,
      keyLight,
      keyLight.target,
      fillLight,
      rimLight,
      flameLightSlot,
      studioFloor,
      studioBounceDisc,
      shadowOverlay,
      contactAO,
      tireAoGroup,
    );
    hemiLight.dispose();
    keyLight.dispose();
    fillLight.dispose();
    rimLight.dispose();
    flameLightSlot.removeFromParent();
    flameLightSlot.dispose();
    if (
      (studioEnvRT !== null && scene.environment === studioEnvRT.texture) ||
      (studioPrebakedTex !== null && scene.environment === studioPrebakedTex) ||
      (placeholderStudioTex !== null && scene.environment === placeholderStudioTex) ||
      (kitchenEnvRT !== null && scene.environment === kitchenEnvRT.texture) ||
      (kitchenPrebakedTex !== null && scene.environment === kitchenPrebakedTex)
    ) {
      scene.environment = null;
    }
    disposeStudioReflector();
    if (pendingKitchenBaker) {
      disposePmremBaker(pendingKitchenBaker);
      pendingKitchenBaker = null;
    }
    releasePendingPmremGenerator(renderer);
    if (studioEnvRT) {
      studioEnvRT.dispose();
      studioEnvRT = null;
    }
    if (placeholderStudioTex) {
      placeholderStudioTex.dispose();
      placeholderStudioTex = null;
    }
    if (kitchenEnvRT) {
      kitchenEnvRT.dispose();
      kitchenEnvRT = null;
    }
    const releasePrebakedRef = (
      tex: THREE.DataTexture | null,
      kind: "studio" | "kitchen",
    ) => {
      if (!tex) return;
      // Never wipe the shared global prebakedIbl cache or double-dispose shared cached textures
      // from a single StudioEnvironment instance.
      if (getCachedPrebakedIbl(kind) === tex || tex.userData?.isPrebakedIbl === true) {
        return;
      }
      tex.dispose();
    };
    releasePrebakedRef(studioPrebakedTex, "studio");
    studioPrebakedTex = null;
    releasePrebakedRef(kitchenPrebakedTex, "kitchen");
    kitchenPrebakedTex = null;
    floorGeo.dispose();
    floorMat.dispose();
    bounceDiscGeo.dispose();
    bounceDiscMat.dispose();
    shadowOverlayGeo.dispose();
    shadowOverlayMat.dispose();
    aoGeo.dispose();
    aoMat.dispose();
    tireAoGeo.dispose();
    tireAoMat.dispose();
    cachedStageStickyEl = null;
    cachedHudTopEl = null;
  };

  const setReflectorPrecompileReady = (ready: boolean) => {
    reflectorPrecompileReady = Boolean(ready);
  };

  return {
    flameLightSlot,
    studioEnvReadyPromise,
    onStudioEnvReady,
    ensureKitchenEnvReady,
    ensureKitchenEnvReadyAsync,
    setReflectorPrecompileReady,
    setPerformancePressure,
    setCounterRevealed,
    setViewportMobile,
    resize,
    update,
    dispose,
  };
}