import * as THREE from "three";

/**
 * Showroom backdrop: a large fire-blanket weave rippling above a charcoal,
 * softly lit horizon and a glossy floor.
 *
 * One screen-space triangle pair drawn at the far plane. It writes valid
 * premultiplied alpha (alpha >= every colour channel): some compositors (Edge)
 * drop colour on zero-alpha canvas pixels. The alpha stays low enough that the
 * DOM wordmark behind the canvas remains fully legible.
 */
export interface ShowroomBackdrop {
  setState: (time: number, counterMix: number, explode: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform float uHorizon;
  uniform float uPan;
  uniform float uOpacity;
  uniform float uFloorFade;
  uniform float uExplode;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  varying vec2 vUv;

  // Interleaved gradient noise for banding-free 8-bit dark architectural gradients.
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float box(vec2 q, vec2 halfSize, vec2 aa) {
    vec2 inside = vec2(1.0) - smoothstep(halfSize - aa, halfSize + aa, abs(q));
    return inside.x * inside.y;
  }

  // Slow cloth folds: height field shared by the thread displacement and the light.
  float folds(vec2 p, float t) {
    return sin(p.x * 3.1 + p.y * 1.7 + t * 0.42) * 0.55
         + sin(p.x * -1.9 + p.y * 4.3 - t * 0.31) * 0.30
         + sin(p.x * 6.2 + p.y * -2.4 + t * 0.23) * 0.15;
  }

  void main() {
    vec2 p = vec2((vUv.x - 0.5) * uAspect + uPan, vUv.y);
    float t = uTime;

    // ---- Fire blanket weave (above the horizon) ----
    float h = folds(p, t);
    vec2 slope = vec2(
      folds(p + vec2(0.01, 0.0), t) - h,
      folds(p + vec2(0.0, 0.01), t) - h
    ) / 0.01;

    vec2 cloth = p * 30.0 + slope * 0.22 + vec2(h * 0.55, h * 0.35);
    vec2 cell = floor(cloth);
    vec2 f = fract(cloth);
    float over = mod(cell.x + cell.y, 2.0);
    // Raised square blocks: the ones under the cursor come forward (larger,
    // taller, brighter) and the ones far from it sit back.
    vec2 centre = p + (cell + 0.5 - cloth) / 30.0;
    vec2 away = centre - uPointer;
    float lift = exp(-dot(away, away) * 18.0) * uPointerStrength;
    // Unconditional top-level fwidth keeps control flow uniform (0 ANGLE HLSL X3595 warnings).
    vec2 aa = fwidth(cloth);
    if (uOpacity <= 0.002) discard;
    float outer = mix(0.35, 0.49, lift);
    float rise = mix(0.05, 0.16, lift);
    float side = outer - rise * 0.5;
    vec2 q = f - 0.5 - vec2(0.0, rise * 0.5);
    float face = box(q, vec2(side), aa);
    float block = box(f - 0.5, vec2(side, outer), aa);
    // Bevel: light catches the top and left edges, the others fall into shade.
    float lit = max(smoothstep(side - 0.10, side, q.y), smoothstep(side - 0.10, side, -q.x));
    float shade = max(smoothstep(side - 0.10, side, -q.y), smoothstep(side - 0.10, side, q.x));
    float faceTone = (0.84 + 0.22 * (q.y - q.x)) + 0.45 * lit - 0.28 * shade;
    float thread = mix(block * 0.30, faceTone, face) * mix(1.0, 0.84, over);
    // Fade the pattern to a flat tone when squares get too small to resolve cleanly.
    float detail = 1.0 - smoothstep(0.25, 0.7, max(aa.x, aa.y));
    thread = mix(0.55, thread, detail);

    vec3 normal = normalize(vec3(-slope * 0.16, 1.0));
    vec2 lightXY = vec2(sin(t * 0.13) * 0.9, 0.45);
    vec3 lightDir = normalize(vec3(lightXY, 0.55));
    float graze = pow(max(clamp(dot(normal, lightDir), 0.0, 1.0), 1e-4), 4.0);
    vec2 sweepRel = vec2((vUv.x - 0.5) * uAspect - sin(t * 0.11) * 0.55, vUv.y - 0.82);
    float sweep = exp(-dot(sweepRel * vec2(1.0, 1.7), sweepRel * vec2(1.0, 1.7)) * 1.6);

    float aboveH = smoothstep(uHorizon + 0.03, uHorizon + 0.34, vUv.y);
    float topFade = 1.0 - 0.45 * smoothstep(0.86, 1.0, vUv.y);
    vec3 weaveTint = mix(vec3(0.86, 0.88, 0.90), vec3(0.95, 0.93, 0.89), sweep);
    vec3 weave = weaveTint * thread * ((0.080 + 0.075 * graze + 0.080 * sweep) * (1.0 + 0.7 * lift) + 0.13 * lift) * aboveH * topFade;

    // ---- Infinite showroom: charcoal wall, lit horizon, refined luxury studio floor ----
    float dy = vUv.y - uHorizon;
    float cx = (vUv.x - 0.5) * uAspect;
    float spread = exp(-cx * cx * 1.15);
    float wallMask = smoothstep(-0.0025, 0.0025, dy);
    float floorMask = 1.0 - wallMask;

    float wallGlow = exp(-max(dy, 0.0) * 4.2) * (0.35 + 0.65 * spread);
    vec3 wall = vec3(0.070, 0.076, 0.090) * wallGlow * wallMask;

    float line = exp(-abs(dy) * 160.0) * 0.52 + exp(-abs(dy) * 30.0) * 0.48;
    vec3 horizon = vec3(0.146, 0.162, 0.188) * line * (0.20 + 0.80 * spread);

    float depth = max(-dy, 0.0);
    float explodeAmt = clamp(uExplode, 0.0, 1.0);

    // Subtle reflection clarity: crisp near-horizon Fresnel ribbon + honed-slate mid-floor sheen
    // with perspective-foreshortened studio softbox bands that gently widen toward the viewer.
    float nearGloss = exp(-depth * 7.2);
    float midGloss = exp(-depth * 2.55) * 0.40;
    float floorSheen = (nearGloss * 0.76 + midGloss) * (0.34 + 0.66 * spread);
    float perspX = cx / (0.42 + depth * 1.45) + uPan * 0.28;
    float primaryWave = 0.5 + 0.5 * sin(perspX * 6.2 + sin(perspX * 2.4) * 1.35);
    float crispBand = pow(max(primaryWave, 1e-4), 2.8) * exp(-depth * 3.0) * smoothstep(0.0, 0.045, depth);
    float fineSheen = (0.5 + 0.5 * cos(perspX * 13.5 - depth * 6.0)) * exp(-depth * 4.8) * smoothstep(0.0, 0.03, depth);

    // Soft studio floor contact vignette grounding the rover and its floating disassembled parts:
    // tight, velvety occlusion under the assembled wheelbase; smoothly widens & softens when exploded.
    vec2 contactCenter = vec2(0.0, mix(0.175, 0.215, explodeAmt));
    vec2 contactRadii = mix(vec2(0.36, 0.135), vec2(0.58, 0.215), explodeAmt);
    vec2 contactRel = (vec2(cx, depth) - contactCenter) / contactRadii;
    float contactR2 = dot(contactRel, contactRel);
    float contactCore = exp(-contactR2 * 1.95);
    float contactPenumbra = exp(-contactR2 * 0.58) * 0.46;
    float contactShadow = clamp((contactCore * 0.78 + contactPenumbra) * mix(0.52, 0.36, explodeAmt), 0.0, 0.58);

    // Subtle dark architectural stage apron gently framing the contact zone
    float stageApron = exp(-dot(vec2(cx * 0.92, (depth - 0.18) * 2.1), vec2(cx * 0.92, (depth - 0.18) * 2.1))) * 0.24;

    vec3 floorBase = vec3(0.056, 0.063, 0.078) * (floorSheen + stageApron * (0.42 + 0.58 * spread))
                   + vec3(0.034, 0.040, 0.052) * crispBand * spread
                   + vec3(0.015, 0.018, 0.024) * fineSheen * spread;
    vec3 floorCol = floorBase * (1.0 - contactShadow) * floorMask;

    // Cross-fade the reflective studio floor, horizon seam, and horizon wall glow together
    // so zero hard horizon cutoff or dark-studio seam bleeds into the brushed stainless kitchen floor.
    vec3 col = weave + (wall + horizon + floorCol) * uFloorFade;

    // Settle softly to near-black at the side and bottom edges so overlay copy keeps high contrast.
    vec2 edge = vUv - vec2(0.5, 0.54);
    float vignette = 1.0 - smoothstep(0.34, 0.80, length(edge * vec2(1.0, 0.92)));
    col *= mix(0.28, 1.0, vignette) * smoothstep(0.0, 0.21, vUv.y);

    col *= uOpacity;
    // Triangular-PDF interleaved gradient dither eliminates 8-bit dark-gradient banding cleanly.
    float peakCol = max(col.r, max(col.g, col.b));
    if (peakCol <= 0.0005) discard;
    float dither = (ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + vec2(47.0, 17.0)) - 1.0) / 255.0;
    col += dither * smoothstep(0.0005, 0.006, peakCol);
    col = clamp(col, 0.0, 1.0);
    gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
  }
`;

export function createShowroomBackdrop(scene: THREE.Scene): ShowroomBackdrop {
  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1.6 },
    uHorizon: { value: 0.46 },
    uPan: { value: 0 },
    uOpacity: { value: 0 },
    uFloorFade: { value: 1 },
    uExplode: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0.8) },
    uPointerStrength: { value: 0 },
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    name: "PyroShowroomBackdrop",
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "ShowroomBackdrop";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.raycast = () => {};

  let time = 0;
  let strength = 1;
  let floorFade = 1;
  let explodeValue = 0;
  let fadeStart = -1;
  let still = false;

  // Cursor position in 0..1 viewport space, eased so the blocks glide.
  const pointerTarget = new THREE.Vector2(0.5, 0.8);
  const pointer = pointerTarget.clone();
  let pointerInside = false;
  let pointerStrength = 0;
  let lastFrameMs = 0;
  const onPointerMove = (event: PointerEvent) => {
    pointerTarget.set(
      event.clientX / Math.max(window.innerWidth, 1),
      1 - event.clientY / Math.max(window.innerHeight, 1),
    );
    if (pointerStrength < 0.01) pointer.copy(pointerTarget);
    pointerInside = true;
  };
  const onPointerLeave = () => {
    pointerInside = false;
  };
  const root = typeof document !== "undefined" ? document.documentElement : null;
  if (root) {
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointercancel", onPointerLeave, { passive: true });
    root.addEventListener("pointerleave", onPointerLeave, { passive: true });
  }
  const forward = new THREE.Vector3();
  const horizonPoint = new THREE.Vector3();
  const size = new THREE.Vector2();

  mesh.onBeforeRender = (renderer, _scene, camera) => {
    // Only the visitor's camera sees the backdrop (not reflector or rover-eye passes).
    if (!camera.userData.showroomView || strength <= 0.002) {
      uniforms.uOpacity.value = 0;
      uniforms.uFloorFade.value = 0;
      material.uniformsNeedUpdate = true;
      return;
    }
    renderer.getSize(size);
    uniforms.uAspect.value = size.x / Math.max(size.y, 1);

    // Tie the horizon to the camera tilt and the weave to its heading.
    camera.getWorldDirection(forward);
    const heading = Math.atan2(forward.x, forward.z);
    horizonPoint.set(forward.x, 0, forward.z).normalize().multiplyScalar(20);
    horizonPoint.add(camera.position);
    horizonPoint.y = camera.position.y;
    horizonPoint.project(camera);
    const physical = horizonPoint.y * 0.5 + 0.5;
    uniforms.uHorizon.value = THREE.MathUtils.clamp(0.46 + (physical - 0.75) * 0.25, 0.38, 0.56);
    // Sine keeps the pan continuous through a full 360 degree orbit.
    uniforms.uPan.value = Math.sin(heading) * 0.42;
    uniforms.uTime.value = time;
    const nowMs = performance.now();
    const dt = Math.min((nowMs - lastFrameMs) / 1000, 0.1);
    lastFrameMs = nowMs;
    const ease = 1 - Math.exp(-9 * dt);
    pointer.lerp(pointerTarget, ease);
    // Reduced motion keeps the blocks still.
    pointerStrength = still
      ? 0
      : THREE.MathUtils.lerp(pointerStrength, pointerInside ? 1 : 0, ease);
    uniforms.uPointer.value.set(
      (pointer.x - 0.5) * uniforms.uAspect.value + uniforms.uPan.value,
      pointer.y,
    );
    uniforms.uPointerStrength.value = pointerStrength;
    uniforms.uExplode.value = explodeValue;
    uniforms.uFloorFade.value = floorFade;
    uniforms.uOpacity.value = strength;
    material.uniformsNeedUpdate = true;
  };
  scene.add(mesh);

  return {
    setState(elapsed, counterMix, explode, reducedMotion) {
      const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
      const safeCounter = THREE.MathUtils.clamp(
        Number.isFinite(counterMix) ? counterMix : 0,
        0,
        1,
      );
      const safeExplode = THREE.MathUtils.clamp(
        Number.isFinite(explode) ? explode : 0,
        0,
        1,
      );
      if (fadeStart < 0) fadeStart = safeElapsed;
      const fadeIn = reducedMotion
        ? 1
        : THREE.MathUtils.smoothstep(safeElapsed - fadeStart, 0, 1.6);
      time = reducedMotion ? 4 : safeElapsed;
      still = reducedMotion;
      explodeValue = safeExplode;
      // Cross-fade the reflective studio floor + horizon seam to 0 early across counterReveal
      // (aligned with studioReflector 0.01..0.20 and studioFloor 0.005..0.25), and fade the
      // subtle upper studio backdrop to exact 0 well before the kitchen floor settles.
      const floorCounterFade = 1 - THREE.MathUtils.smoothstep(safeCounter, 0.0, 0.22);
      const backdropCounterFade = 1 - THREE.MathUtils.smoothstep(safeCounter, 0.0, 0.32);
      floorFade = floorCounterFade;
      strength = fadeIn * backdropCounterFade * (1 - 0.48 * explodeValue);
      const visible = strength > 0.002;
      mesh.visible = visible;
      if (!visible) {
        strength = 0;
        floorFade = 0;
        uniforms.uOpacity.value = 0;
        uniforms.uFloorFade.value = 0;
      }
    },
    dispose() {
      if (root) {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointercancel", onPointerLeave);
        root.removeEventListener("pointerleave", onPointerLeave);
      }
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
