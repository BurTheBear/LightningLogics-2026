import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
precision highp float;

in vec3 position;
out vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uFireIntensity;
uniform float uEstop;
uniform float uReducedMotion;

// Palette anchored to PyroBot design tokens
const vec3 C_VOID      = vec3(0.00784, 0.02745, 0.03922); // #02070A
const vec3 C_ABYSS     = vec3(0.01569, 0.06275, 0.09412); // #041018
const vec3 C_ELECTRIC  = vec3(0.00784, 0.59216, 0.87059); // #0297DE
const vec3 C_SAPPHIRE  = vec3(0.02353, 0.27451, 0.43137); // deep sapphire body
const vec3 C_ICE       = vec3(0.54902, 0.87843, 1.00000); // restrained specular highlight
const vec3 C_EMBER     = vec3(0.98824, 0.45098, 0.30196); // #FC734D
const vec3 C_MOLTEN    = vec3(0.62000, 0.14500, 0.05500); // deep thermal underglow
const vec3 C_CHAMPAGNE = vec3(1.00000, 0.80000, 0.64000); // delicate caustic filament
const vec3 C_ESTOP     = vec3(0.89804, 0.28235, 0.30196); // #E5484D

vec3 mod289(vec3 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec4 mod289(vec4 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec4 permute(vec4 x) {
  return mod289(((x * 34.0) + 10.0) * x);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

// Single-pass 3D simplex noise with analytical gradient (C2-continuous 0.5 kernel).
// Returns vec4(dN/dx, dN/dy, dN/dz, N) so 2D curl comes free with zero extra taps.
vec4 snoiseGrad(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g  = step(x0.yzx, x0.xyz);
  vec3 l  = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(
    permute(
      permute(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)
    )
    + i.x + vec4(0.0, i1.x, i2.x, 1.0)
  );

  float n_ = 0.142857142857; // 1.0 / 7.0
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m3 = m2 * m;
  vec4 m4 = m2 * m2;

  vec4 pdx = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 temp = m3 * pdx;

  vec3 grad = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3)
            + (m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3);

  return 105.0 * vec4(grad, dot(m4, pdx));
}

// Anti-aliased architectural hairline grid + micro-crosshair ticks
vec2 architecturalLattice(vec2 p) {
  // Minor orthogonal hairline lattice
  vec2 gMinor = p / 0.16;
  vec2 dMinor = abs(fract(gMinor - 0.5) - 0.5) / max(fwidth(gMinor), vec2(0.001));
  float minorLine = 1.0 - min(min(dMinor.x, dMinor.y), 1.0);

  // Major structural lattice
  vec2 gMajor = p / 0.64;
  vec2 fMajor = fract(gMajor - 0.5) - 0.5;
  vec2 fwMajor = max(fwidth(gMajor), vec2(0.001));
  vec2 dMajor = abs(fMajor) / fwMajor;
  float majorLine = 1.0 - min(min(dMajor.x, dMajor.y), 1.0);

  // Precision Cartier-style micro-crosshairs at major intersections
  vec2 crossArm = abs(fMajor);
  float armLen = 0.042;
  float hStroke = (1.0 - smoothstep(0.0, 1.15, dMajor.y)) * step(crossArm.x, armLen);
  float vStroke = (1.0 - smoothstep(0.0, 1.15, dMajor.x)) * step(crossArm.y, armLen);
  float crosshair = clamp(max(hStroke, vStroke), 0.0, 1.0);

  return vec2(minorLine * 0.35 + majorLine * 0.65, crosshair);
}

void main() {
  vec2 res = max(uResolution, vec2(1.0));
  float minDim = min(res.x, res.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * res) / minDim;

  float t = uTime;
  float fire = clamp(uFireIntensity, 0.0, 1.0);
  float estop = clamp(uEstop, 0.0, 1.0);
  vec2 ptr = uPointer * (1.0 - uReducedMotion);

  // Parallax depth planes: deep plasma shifts gently, foreground lattice shifts subtly more
  vec2 pDeep = p - ptr * 0.055;
  vec2 pMid  = p - ptr * 0.095;
  vec2 pGrid = p - ptr * 0.135;

  // Pass 1: Deep volumetric current + analytical 2D curl
  vec4 n1 = snoiseGrad(vec3(pDeep * 1.18 + vec2(0.0, -t * 0.025), t * 0.11));
  vec2 curl1 = vec2(n1.y, -n1.x) * 0.34;

  // Pass 2: Curl-advected volumetric plasma silk
  vec4 n2 = snoiseGrad(vec3(pMid * 1.62 + curl1 * 0.58, t * 0.145 + 11.7));
  vec2 curl2 = vec2(n2.y, -n2.x) * 0.26;

  // Pass 3: Fine refractive filaments + upward thermal convection when fire is active
  float convection = t * (0.04 + 0.34 * fire);
  vec2 pThermal = pMid * (2.15 + 0.35 * fire) + curl2 * (0.42 + 0.28 * fire) + vec2(0.0, -convection);
  vec4 n3 = snoiseGrad(vec3(pThermal, t * (0.17 + 0.18 * fire) + 27.3));

  // Sculpted obsidian spatial envelope keeping edges deep & foreground UI legible
  vec2 focusDelta = p - ptr * 0.12 - vec2(0.08, -0.04);
  float focalMask = exp(-dot(focusDelta, focusDelta) * 0.55);
  float depthMask = mix(0.36, 1.0, focalMask);

  // Base midnight obsidian gradient
  vec3 col = mix(C_VOID, C_ABYSS, depthMask * 0.55 * (0.75 + 0.25 * n1.w));

  // Volumetric electric-blue plasma body & silky caustic ribbons
  float volumeField = n1.w * 0.56 + n2.w * 0.44;
  float softNebula = smoothstep(-0.28, 0.82, volumeField) * depthMask;
  float ribbonPrimary = pow(clamp(1.0 - abs(n2.w * 1.08 + n1.w * 0.34), 1e-4, 1.0), 3.6);
  float ribbonFine    = pow(clamp(1.0 - abs(n3.w * 1.05 - n2.w * 0.42), 1e-4, 1.0), 5.8);

  // Gently yield electric blue during fire or E-STOP so telemetry hues stay pure
  float blueEnergy = (1.0 - 0.38 * fire) * (1.0 - 0.28 * estop);
  col += C_SAPPHIRE * softNebula * 0.34 * blueEnergy;
  col += C_ELECTRIC * ribbonPrimary * 0.23 * depthMask * blueEnergy;
  col += mix(C_ELECTRIC, C_ICE, 0.48) * ribbonFine * 0.14 * depthMask * blueEnergy;

  // Crisp topographic iso-contours etched into the scalar potential field
  float topoPhase = (n1.w * 0.66 + n2.w * 0.34) * 6.4;
  float fwTopo = max(fwidth(topoPhase), 0.0015);
  float dTopo = abs(fract(topoPhase + 0.5) - 0.5);
  float isoHairline = 1.0 - smoothstep(0.0, fwTopo * 1.2, dTopo);

  // Emphasize every third contour softly for cartographic hierarchy
  float majorTopoPhase = topoPhase / 3.0;
  float fwMajorTopo = max(fwidth(majorTopoPhase), 0.0015);
  float dMajorTopo = abs(fract(majorTopoPhase + 0.5) - 0.5);
  float isoMajor = 1.0 - smoothstep(0.0, fwMajorTopo * 1.25, dMajorTopo);

  float topoVisibility = smoothstep(-0.35, 0.55, volumeField) * depthMask;
  vec3 contourTint = mix(C_ELECTRIC, C_EMBER, fire * 0.72);
  contourTint = mix(contourTint, C_ESTOP, estop * 0.25);
  col += contourTint * (isoHairline * 0.065 + isoMajor * 0.055) * topoVisibility;

  // Precision architectural lattice with whisper of refractive curl distortion
  vec2 lattice = architecturalLattice(pGrid + curl1 * 0.022);
  float latticeLight = 0.35 + 0.65 * clamp(ribbonPrimary * 1.3 + softNebula * 0.5 + fire * 0.35, 0.0, 1.0);
  float latticeFade = 1.0 - smoothstep(0.18, 1.38, length(p));
  vec3 latticeColor = mix(C_ELECTRIC, C_ICE, 0.28);
  latticeColor = mix(latticeColor, C_EMBER, fire * 0.55);
  col += latticeColor * lattice.x * 0.055 * latticeLight * latticeFade;
  col += mix(latticeColor, vec3(1.0), 0.35) * lattice.y * 0.11 * latticeLight * latticeFade;

  // Thermal ember caustic heatwaves & upward convection glow (uFireIntensity 0 -> 1)
  if (fire > 0.001) {
    float lowerGlow = pow(clamp(1.0 - vUv.y, 1e-4, 1.0), 2.15);
    float risingPlume = 1.0 - smoothstep(-0.05, 1.05, vUv.y + n1.w * 0.18);

    float heatCausticA = pow(clamp(1.0 - abs(n3.w * 0.92 + n2.w * 0.52), 1e-4, 1.0), 4.2);
    float heatCausticB = pow(clamp(1.0 - abs(n3.w * 1.38 - n1.w * 0.38), 1e-4, 1.0), 6.8);

    float convectionVeil = lowerGlow * (0.62 + 0.38 * smoothstep(-0.35, 0.75, n1.w + n3.w * 0.35));

    vec3 fireCol = vec3(0.0);
    fireCol += C_MOLTEN * convectionVeil * 0.42;
    fireCol += C_EMBER * lowerGlow * 0.16;
    fireCol += C_EMBER * heatCausticA * 0.36 * (0.35 + 0.65 * risingPlume);
    fireCol += mix(C_EMBER, C_CHAMPAGNE, 0.55) * heatCausticB * 0.22 * risingPlume;

    // Subtle ember shimmer along architectural contours inside thermal plume
    fireCol += C_EMBER * isoHairline * 0.06 * risingPlume;

    col += fireCol * fire;
  }

  // Crisp, restrained E-STOP perimeter pulse (#E5484D) along the viewport periphery
  if (estop > 0.001) {
    vec2 pxEdge = min(gl_FragCoord.xy, res - gl_FragCoord.xy);
    float borderNorm = min(pxEdge.x, pxEdge.y) / minDim;

    // Steady calm indicator under prefers-reduced-motion; restrained pulse otherwise
    float pulse = mix(0.62 + 0.38 * (0.5 + 0.5 * sin(t * 3.2)), 0.82, uReducedMotion);

    // Tight peripheral glow hugging edges without washing out center cards
    float outerWash = exp(-borderNorm * 11.5) * 0.30 * pulse;

    // Subtle corner reinforcement
    vec2 cornerVec = max(vec2(0.16) - pxEdge / minDim, vec2(0.0));
    float cornerBoost = clamp(dot(cornerVec, cornerVec) * 28.0, 0.0, 1.0) * 0.16 * pulse;

    // Hairline precision perimeter frame inset from screen edge
    float insetPx = clamp(minDim * 0.014, 10.0, 18.0);
    float dFrame = abs(min(pxEdge.x, pxEdge.y) - insetPx);
    float frameHairline = (1.0 - smoothstep(0.0, 1.35, dFrame)) * (0.28 + 0.36 * pulse);

    col += C_ESTOP * (outerWash + cornerBoost + frameHairline * 0.72) * estop;
  }

  // Soft edge vignette anchoring the viewport in deep obsidian #02070A
  float edgeVig = 1.0 - smoothstep(0.25, 1.45, length(p * vec2(0.82, 0.95)));
  col = mix(C_VOID, col, mix(0.68, 1.0, edgeVig));

  // Interleaved Gradient Noise micro-dither to eliminate 8-bit dark-gradient banding
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (ign - 0.5) / 255.0;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function createNoopHandle() {
  return {
    update() {},
    dispose() {},
  };
}

/**
 * Initialize the full-viewport WebGL2/Three.js shader backdrop.
 * @param {HTMLCanvasElement | null} canvas
 * @returns {{ update(state?: object): void, dispose(): void }}
 */
export function initBackdrop(canvas) {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !canvas ||
    typeof canvas.getContext !== "function"
  ) {
    return createNoopHandle();
  }

  const contextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "default",
    preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: false,
  };

  // Pre-probe WebGL2 context so unavailable hardware falls back silently
  let gl = null;
  try {
    gl = canvas.getContext("webgl2", contextAttributes);
  } catch {
    return createNoopHandle();
  }
  if (!gl) {
    return createNoopHandle();
  }

  let renderer;
  let scene;
  let camera;
  let geometry;
  let material;
  let mesh;

  const uniforms = {
    uTime: { value: 18.5 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uFireIntensity: { value: 0 },
    uEstop: { value: 0 },
    uReducedMotion: { value: 0 },
  };

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      ...contextAttributes,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = false;

    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    geometry = new THREE.PlaneGeometry(2, 2);
    material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });

    mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  } catch {
    try {
      geometry?.dispose();
      material?.dispose();
      renderer?.dispose();
    } catch {
      // ignore cleanup errors on failed init
    }
    return createNoopHandle();
  }

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let reducedMotion = Boolean(reducedMotionQuery?.matches);
  uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;

  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let targetFire = 0;
  let currentFire = 0;
  let targetEstop = 0;
  let currentEstop = 0;

  const targetPointer = new THREE.Vector2(0, 0);
  const currentPointer = new THREE.Vector2(0, 0);

  function getClampedDpr() {
    return Math.min(window.devicePixelRatio || 1, 1.75);
  }

  function renderFrame() {
    if (disposed || contextLost) return;
    renderer.render(scene, camera);
  }

  function syncSize() {
    if (disposed || contextLost) return;
    const width = Math.max(1, canvas.clientWidth || window.innerWidth || 1);
    const height = Math.max(1, canvas.clientHeight || window.innerHeight || 1);
    const dpr = getClampedDpr();

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(uniforms.uResolution.value);
    renderFrame();
  }

  function hasPendingTelemetryRamp() {
    return (
      Math.abs(targetFire - currentFire) > 0.0005 ||
      Math.abs(targetEstop - currentEstop) > 0.0005 ||
      currentPointer.lengthSq() > 0.00001
    );
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startLoop() {
    if (disposed || contextLost || document.hidden || rafId) return;
    lastFrameMs = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function tick(nowMs) {
    rafId = 0;
    if (disposed || contextLost || document.hidden) return;

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) * 0.001));
    lastFrameMs = nowMs;

    // Frame-rate-independent exponential damping
    const fireRate = targetFire > currentFire ? 4.2 : 2.1;
    const estopRate = targetEstop > currentEstop ? 5.5 : 2.8;
    const pointerRate = 4.5;

    currentFire += (targetFire - currentFire) * (1 - Math.exp(-fireRate * dt));
    currentEstop += (targetEstop - currentEstop) * (1 - Math.exp(-estopRate * dt));

    if (Math.abs(targetFire - currentFire) < 0.0004) currentFire = targetFire;
    if (Math.abs(targetEstop - currentEstop) < 0.0004) currentEstop = targetEstop;

    if (reducedMotion) {
      targetPointer.set(0, 0);
    }
    const ptrAlpha = 1 - Math.exp(-pointerRate * dt);
    currentPointer.lerp(targetPointer, ptrAlpha);
    if (reducedMotion && currentPointer.lengthSq() < 0.00001) {
      currentPointer.set(0, 0);
    }

    if (!reducedMotion) {
      uniforms.uTime.value += dt;
    }

    uniforms.uFireIntensity.value = currentFire;
    uniforms.uEstop.value = currentEstop;
    uniforms.uPointer.value.copy(currentPointer);

    renderFrame();

    if (!reducedMotion || hasPendingTelemetryRamp()) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function onPointerMove(event) {
    if (disposed || reducedMotion) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetPointer.set(
      (event.clientX / w) * 2 - 1,
      1 - (event.clientY / h) * 2
    );
  }

  function onPointerReset() {
    targetPointer.set(0, 0);
  }

  function onResize() {
    syncSize();
  }

  function onVisibilityChange() {
    if (disposed) return;
    if (document.hidden) {
      stopLoop();
    } else if (!reducedMotion || hasPendingTelemetryRamp()) {
      startLoop();
    } else {
      renderFrame();
    }
  }

  function onReducedMotionChange(event) {
    if (disposed) return;
    reducedMotion = Boolean(event.matches);
    uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
    if (reducedMotion) {
      targetPointer.set(0, 0);
      if (!hasPendingTelemetryRamp()) {
        stopLoop();
        renderFrame();
      }
    } else {
      startLoop();
    }
  }

  function onContextLost(event) {
    event.preventDefault();
    contextLost = true;
    stopLoop();
  }

  function onContextRestored() {
    if (disposed) return;
    contextLost = false;
    syncSize();
    if (!reducedMotion || hasPendingTelemetryRamp()) {
      startLoop();
    }
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerleave", onPointerReset, { passive: true });
  window.addEventListener("blur", onPointerReset, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("webglcontextlost", onContextLost, false);
  canvas.addEventListener("webglcontextrestored", onContextRestored, false);

  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(onReducedMotionChange);
    }
  }

  let resizeObserver = null;
  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(canvas);
  }

  syncSize();
  if (!reducedMotion && !document.hidden) {
    startLoop();
  }

  return {
    update(state) {
      if (disposed) return;
      targetFire = state?.navigation?.is_dangerous_fire ? 1 : 0;
      targetEstop = state?.safety?.manual_stop ? 1 : 0;

      if (!contextLost && !document.hidden && (!reducedMotion || hasPendingTelemetryRamp())) {
        startLoop();
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();

      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerReset);
      window.removeEventListener("blur", onPointerReset);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost, false);
      canvas.removeEventListener("webglcontextrestored", onContextRestored, false);

      if (reducedMotionQuery) {
        if (typeof reducedMotionQuery.removeEventListener === "function") {
          reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
        } else if (typeof reducedMotionQuery.removeListener === "function") {
          reducedMotionQuery.removeListener(onReducedMotionChange);
        }
      }

      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }

      try {
        geometry.dispose();
        material.dispose();
        renderer.dispose();
      } catch {
        // ignore WebGL teardown errors if context was already lost
      }
    },
  };
}
