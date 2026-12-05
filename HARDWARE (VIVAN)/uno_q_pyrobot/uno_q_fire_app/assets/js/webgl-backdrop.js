/**
 * PyroBot Fire Vision — Apple Liquid Glass × Pyro Obsidian WebGL Backdrop
 *
 * Lightweight full-viewport WebGL2/WebGL1 atmospheric shader aligned with the
 * main PyroBot web dashboard (PyroWebGLStage) and strictly budgeted well below
 * a 70% GPU cap:
 *   - DPR capped <= 1.25 with 0.52x ambient buffer scale (clamped <= 1440x810)
 *   - Soft ~45 FPS frame pacing cap (22.2ms minimum draw interval)
 *   - Immediate pause when document.hidden is true
 *   - Full webglcontextlost / webglcontextrestored resource recovery
 *   - Live prefers-reduced-motion compliance (static frame, zero idle loop)
 *   - Graceful silent no-op fallback to CSS gradients if WebGL is unavailable
 */

const MAX_DPR = 1.25;
const RENDER_SCALE = 0.52;
const MAX_BUFFER_WIDTH = 1440;
const MAX_BUFFER_HEIGHT = 810;
const TARGET_FPS = 45;
const MIN_FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const REDUCED_MOTION_TIME = 18.5;
const TIME_WRAP_SECONDS = 6283.185;

const VERTEX_SHADER = /* glsl */ `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uFireIntensity;
uniform float uEstop;
uniform float uReducedMotion;

// PyroBot Apple Liquid Glass × Pyro Obsidian palette tokens
const vec3 C_OBSIDIAN   = vec3(0.00784, 0.02745, 0.03922); // #02070A
const vec3 C_SLATE      = vec3(0.07843, 0.09412, 0.10980); // #14181C
const vec3 C_BLUE       = vec3(0.00784, 0.59216, 0.87059); // #0297DE
const vec3 C_ICE        = vec3(0.54902, 0.87843, 1.00000); // Liquid Glass specular highlight
const vec3 C_EMBER_DEEP = vec3(0.43137, 0.07843, 0.03137); // #6E1408
const vec3 C_FLAME      = vec3(0.90980, 0.27059, 0.17255); // #E8452C
const vec3 C_EMBER      = vec3(0.98824, 0.45098, 0.30196); // #FC734D
const vec3 C_AMBER      = vec3(1.00000, 0.70588, 0.36863); // #FFB45E
const vec3 C_ESTOP      = vec3(0.89804, 0.28235, 0.30196); // #E5484D

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Lightweight 3-octave rotated FBM for silky volumetric motion at low GPU cost
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.54;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += amp * noise(p);
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 res = max(uResolution, vec2(1.0));
  float aspect = res.x / res.y;
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  float fire = clamp(uFireIntensity, 0.0, 1.0);
  float estop = clamp(uEstop, 0.0, 1.0);
  vec2 ptr = uPointer * (1.0 - uReducedMotion);
  vec2 m = ptr * vec2(aspect * 0.5, 0.5);

  float t = uTime * 0.17;
  float convection = t * (0.52 + 0.68 * fire);

  // Domain-warped obsidian silk / Liquid Glass refraction field
  vec2 q = vec2(
    fbm(p * 1.38 + vec2(t * 0.42, -t * 0.30) - m * 0.14),
    fbm(p * 1.38 + vec2(-t * 0.28, t * 0.38) + vec2(5.2, 1.3))
  );
  float field = fbm(p * 1.72 + q * 1.48 + vec2(0.0, -convection));

  // Apple Obsidian Midnight (#02070A) + subtle #14181C silk depth
  vec3 col = mix(C_OBSIDIAN, C_SLATE, smoothstep(0.18, 0.92, field) * 0.44);

  // Top atmospheric Pyro ember crest (mirrors main web dashboard FlameBackdrop)
  float topMask = smoothstep(0.20, 1.05, uv.y + (field - 0.5) * 0.34);
  float centerCrest = exp(-pow((uv.x - 0.5 - m.x * 0.08) * 1.55, 2.0));
  float emberEnergy = topMask * (0.46 + 0.54 * centerCrest) * (0.58 + 0.70 * field);
  emberEnergy *= mix(0.24, 1.05, fire) * (1.0 - 0.30 * estop);

  vec3 emberCol = mix(C_EMBER_DEEP, C_FLAME, smoothstep(0.16, 0.58, field));
  emberCol = mix(emberCol, C_EMBER, smoothstep(0.50, 0.82, field) * 0.88);
  emberCol = mix(emberCol, C_AMBER, smoothstep(0.74, 0.96, field) * (0.48 + 0.52 * fire));
  col += emberCol * emberEnergy * 0.54;

  // Cool Pyro Electric Blue (#0297DE) Liquid Glass caustic ribbon & cursor sheen
  float blueWave = fbm(p * 1.24 - q * 1.08 + vec2(t * 0.24, t * 0.16));
  float blueHorizon = smoothstep(0.92, 0.04, uv.y) * smoothstep(0.30, 0.88, blueWave);
  float liquidRibbon = pow(clamp(1.0 - abs(field * 1.55 - blueWave * 1.35), 0.001, 1.0), 4.2);
  float cursorSheen = exp(-length(p - m) * 2.15) * 0.22 * (1.0 - uReducedMotion);
  float blueEnergy = (1.0 - 0.42 * fire) * (1.0 - 0.30 * estop);

  col += C_BLUE * (blueHorizon * 0.17 + cursorSheen * 0.44) * blueEnergy;
  col += mix(C_BLUE, C_ICE, 0.38) * liquidRibbon * 0.10 * blueEnergy;

  // Live fire thermal underglow & upward convection filaments when dangerous fire is active
  if (fire > 0.001) {
    float lowerHeat = pow(clamp(1.0 - uv.y, 0.001, 1.0), 2.1);
    float caustic = pow(clamp(1.0 - abs(field * 1.65 - 0.86), 0.001, 1.0), 4.0);
    col += C_EMBER_DEEP * lowerHeat * 0.30 * fire;
    col += C_EMBER * caustic * 0.26 * (0.40 + 0.60 * (1.0 - uv.y)) * fire;
  }

  // Lightweight 2-layer procedural rising ember micro-sparks
  float sparkAccum = 0.0;
  float sparkTime = uTime * (1.0 - 0.85 * uReducedMotion);
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer) + 1.0;
    vec2 sp = p * (5.2 * fl) + vec2(
      sin(sparkTime * 0.24 * fl + p.y * 1.8) * 0.32,
      -sparkTime * (0.36 + 0.28 * fire) * fl
    );
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float rnd = hash(cell + fl * 17.3);
    vec2 offset = vec2(hash(cell + 3.1) - 0.5, hash(cell + 9.7) - 0.5) * 0.60;
    float d = length(f - offset);
    float spark = smoothstep(0.062 / fl, 0.0, d) * step(mix(0.925, 0.81, fire), rnd);
    float twinkle = mix(0.55 + 0.45 * sin(sparkTime * 3.2 + rnd * 40.0), 0.80, uReducedMotion);
    sparkAccum += spark * twinkle * smoothstep(0.06, 0.86, uv.y);
  }
  col += mix(C_EMBER, C_AMBER, 0.55) * sparkAccum * mix(0.22, 0.72, fire) * (1.0 - 0.45 * estop);

  // Restrained E-STOP perimeter pulse (#E5484D strictly reserved for E-STOP)
  if (estop > 0.001) {
    float minDim = min(res.x, res.y);
    vec2 pxEdge = min(gl_FragCoord.xy, res - gl_FragCoord.xy);
    float borderNorm = min(pxEdge.x, pxEdge.y) / max(minDim, 1.0);
    float pulse = mix(0.62 + 0.38 * (0.5 + 0.5 * sin(uTime * 3.4)), 0.82, uReducedMotion);
    float outerWash = exp(-borderNorm * 11.0) * 0.30 * pulse;
    float insetPx = clamp(minDim * 0.015, 6.0, 12.0);
    float dFrame = abs(min(pxEdge.x, pxEdge.y) - insetPx);
    float frameHairline = (1.0 - smoothstep(0.0, 1.4, dFrame)) * (0.28 + 0.34 * pulse);

    col = mix(col, col * 0.78, estop * 0.55);
    col += C_ESTOP * (outerWash + frameHairline * 0.68) * estop;
  }

  // Deep obsidian vignette framing floating Apple Liquid Glass cards
  float vig = 1.0 - smoothstep(0.45, 1.42, length(p * vec2(0.76, 0.98)));
  col = mix(C_OBSIDIAN, col, mix(0.68, 1.0, vig));

  // Interleaved Gradient Noise micro-dither to prevent dark-mode 8-bit banding
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (ign - 0.5) / 255.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function createNoopHandle() {
  return {
    update() {},
    dispose() {},
  };
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Initialize the GPU-budgeted full-viewport Apple Liquid Glass × Pyro Obsidian
 * WebGL backdrop shader.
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
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: false,
  };

  let gl = null;
  try {
    gl =
      canvas.getContext("webgl2", contextAttributes) ||
      canvas.getContext("webgl", contextAttributes);
  } catch {
    return createNoopHandle();
  }
  if (!gl) {
    return createNoopHandle();
  }

  let program = null;
  let vertexShader = null;
  let fragmentShader = null;
  let vertexBuffer = null;
  let locations = null;

  function destroyGlResources() {
    if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
      program = null;
      vertexShader = null;
      fragmentShader = null;
      vertexBuffer = null;
      locations = null;
      return;
    }
    try {
      if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
      if (program) gl.deleteProgram(program);
      if (vertexShader) gl.deleteShader(vertexShader);
      if (fragmentShader) gl.deleteShader(fragmentShader);
    } catch {
      // ignore teardown errors on lost contexts
    }
    program = null;
    vertexShader = null;
    fragmentShader = null;
    vertexBuffer = null;
    locations = null;
  }

  function initGlResources() {
    if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
      return false;
    }

    vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertexShader || !fragmentShader) {
      destroyGlResources();
      return false;
    }

    program = gl.createProgram();
    if (!program) {
      destroyGlResources();
      return false;
    }

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      destroyGlResources();
      return false;
    }

    vertexBuffer = gl.createBuffer();
    if (!vertexBuffer) {
      destroyGlResources();
      return false;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPosition = gl.getAttribLocation(program, "aPosition");
    if (aPosition < 0) {
      destroyGlResources();
      return false;
    }

    locations = {
      aPosition,
      uTime: gl.getUniformLocation(program, "uTime"),
      uResolution: gl.getUniformLocation(program, "uResolution"),
      uPointer: gl.getUniformLocation(program, "uPointer"),
      uFireIntensity: gl.getUniformLocation(program, "uFireIntensity"),
      uEstop: gl.getUniformLocation(program, "uEstop"),
      uReducedMotion: gl.getUniformLocation(program, "uReducedMotion"),
    };

    gl.useProgram(program);
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    return true;
  }

  if (!initGlResources()) {
    return createNoopHandle();
  }

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let reducedMotion = Boolean(reducedMotionQuery?.matches);
  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let lastDrawMs = 0;
  let elapsedSec = REDUCED_MOTION_TIME;

  let bufferWidth = 1;
  let bufferHeight = 1;

  let targetFire = 0;
  let currentFire = 0;
  let targetEstop = 0;
  let currentEstop = 0;

  let targetPointerX = 0;
  let targetPointerY = 0;
  let currentPointerX = 0;
  let currentPointerY = 0;

  function getClampedDpr() {
    return Math.min(window.devicePixelRatio || 1, MAX_DPR);
  }

  function renderFrame() {
    if (disposed || contextLost || !program || !locations) return;
    if (typeof gl.isContextLost === "function" && gl.isContextLost()) return;

    gl.useProgram(program);
    gl.uniform1f(locations.uTime, elapsedSec);
    gl.uniform2f(locations.uResolution, bufferWidth, bufferHeight);
    gl.uniform2f(locations.uPointer, currentPointerX, currentPointerY);
    gl.uniform1f(locations.uFireIntensity, currentFire);
    gl.uniform1f(locations.uEstop, currentEstop);
    gl.uniform1f(locations.uReducedMotion, reducedMotion ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function syncSize() {
    if (disposed || contextLost) return;
    const cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth || 1);
    const cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight || 1);
    const scale = getClampedDpr() * RENDER_SCALE;

    let nextWidth = Math.max(1, Math.floor(cssWidth * scale));
    let nextHeight = Math.max(1, Math.floor(cssHeight * scale));

    // Hard cap internal buffer on ultra-high-resolution screens to stay under GPU budget
    if (nextWidth > MAX_BUFFER_WIDTH || nextHeight > MAX_BUFFER_HEIGHT) {
      const clampRatio = Math.min(
        MAX_BUFFER_WIDTH / nextWidth,
        MAX_BUFFER_HEIGHT / nextHeight
      );
      nextWidth = Math.max(1, Math.floor(nextWidth * clampRatio));
      nextHeight = Math.max(1, Math.floor(nextHeight * clampRatio));
    }

    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }
    bufferWidth = nextWidth;
    bufferHeight = nextHeight;
    gl.viewport(0, 0, bufferWidth, bufferHeight);
    renderFrame();
  }

  function hasPendingTelemetryRamp() {
    return (
      Math.abs(targetFire - currentFire) > 0.0005 ||
      Math.abs(targetEstop - currentEstop) > 0.0005 ||
      currentPointerX * currentPointerX + currentPointerY * currentPointerY > 0.00001
    );
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastDrawMs = 0;
  }

  function startLoop() {
    if (disposed || contextLost || document.hidden || rafId) return;
    lastDrawMs = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function tick(nowMs) {
    rafId = 0;
    if (disposed || contextLost || document.hidden) return;

    // Soft ~45 FPS cap keeps GPU utilization comfortably below budget
    if (lastDrawMs > 0 && nowMs - lastDrawMs < MIN_FRAME_INTERVAL_MS) {
      rafId = window.requestAnimationFrame(tick);
      return;
    }

    const dt =
      lastDrawMs > 0
        ? Math.min(0.06, Math.max(0.001, (nowMs - lastDrawMs) * 0.001))
        : 0.016;
    lastDrawMs = nowMs;

    const fireRate = targetFire > currentFire ? 4.2 : 2.1;
    const estopRate = targetEstop > currentEstop ? 5.5 : 2.8;
    const pointerRate = 4.2;

    currentFire += (targetFire - currentFire) * (1 - Math.exp(-fireRate * dt));
    currentEstop += (targetEstop - currentEstop) * (1 - Math.exp(-estopRate * dt));

    if (Math.abs(targetFire - currentFire) < 0.0004) currentFire = targetFire;
    if (Math.abs(targetEstop - currentEstop) < 0.0004) currentEstop = targetEstop;

    if (reducedMotion) {
      targetPointerX = 0;
      targetPointerY = 0;
    }

    const ptrAlpha = 1 - Math.exp(-pointerRate * dt);
    currentPointerX += (targetPointerX - currentPointerX) * ptrAlpha;
    currentPointerY += (targetPointerY - currentPointerY) * ptrAlpha;

    if (
      reducedMotion &&
      currentPointerX * currentPointerX + currentPointerY * currentPointerY < 0.00001
    ) {
      currentPointerX = 0;
      currentPointerY = 0;
    }

    if (!reducedMotion) {
      elapsedSec = (elapsedSec + dt) % TIME_WRAP_SECONDS;
    }

    renderFrame();

    if (!reducedMotion || hasPendingTelemetryRamp()) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function onPointerMove(event) {
    if (disposed || reducedMotion) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetPointerX = (event.clientX / w) * 2 - 1;
    targetPointerY = 1 - (event.clientY / h) * 2;
  }

  function onPointerReset() {
    targetPointerX = 0;
    targetPointerY = 0;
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
    if (reducedMotion) {
      targetPointerX = 0;
      targetPointerY = 0;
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
    program = null;
    vertexShader = null;
    fragmentShader = null;
    vertexBuffer = null;
    locations = null;
  }

  function onContextRestored() {
    if (disposed) return;
    contextLost = false;
    if (!initGlResources()) {
      contextLost = true;
      return;
    }
    syncSize();
    if (!document.hidden && (!reducedMotion || hasPendingTelemetryRamp())) {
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
      targetEstop =
        state?.safety?.manual_stop || state?.navigation?.action === "ESTOP_HALT"
          ? 1
          : 0;

      if (
        !contextLost &&
        !document.hidden &&
        (!reducedMotion || hasPendingTelemetryRamp())
      ) {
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

      destroyGlResources();
    },
  };
}
