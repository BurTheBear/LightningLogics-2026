"use client";

import { useEffect, useRef } from "react";
import { useRobot } from "@/lib/robot";
import { useDataMode } from "@/lib/data-mode";

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_fire;
uniform float u_estop;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Smooth 2-octave low-frequency analytical caustic ribbons (zero value-noise ALU)
float liquidCaustic(vec2 pos, float t) {
  vec2 p1 = pos * 1.25 + vec2(
    sin(pos.y * 1.05 + t * 0.78) * 0.36,
    cos(pos.x * 0.92 - t * 0.64) * 0.30
  );
  float w1 = 0.5 + 0.5 * sin(p1.x * 1.55 + p1.y * 1.12 + t * 0.88)
                       * cos(p1.y * 1.32 - p1.x * 0.82 - t * 0.58);

  vec2 p2 = mat2(0.80, -0.60, 0.60, 0.80) * (pos * 2.15) + vec2(w1 * 0.62, -t * 0.52);
  float w2 = 0.5 + 0.5 * cos(p2.x * 1.40 - t * 0.74)
                       * sin(p2.y * 1.28 + p2.x * 0.52 + t * 0.54);

  return w1 * 0.66 + w2 * 0.34;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);
  float t = u_time * 0.14;

  // Palette: Apple Obsidian Midnight + Abyssal Slate + Pyro Blue + FlameBackdrop embers
  vec3 obsidian = vec3(0.0078, 0.0275, 0.0392);      // #02070A
  vec3 abyssalSlate = vec3(0.0235, 0.0667, 0.0980);  // #061119
  vec3 pyroBlue = vec3(0.0078, 0.5922, 0.8706);      // #0297DE
  vec3 emberDeep = vec3(0.4314, 0.0784, 0.0314);     // #6E1408
  vec3 emberFlame = vec3(0.9098, 0.2706, 0.1725);    // #E8452C
  vec3 cantaloupe = vec3(0.9882, 0.4510, 0.3020);    // #FC734D
  vec3 amberGold = vec3(1.0000, 0.7059, 0.3686);     // #FFB45E
  vec3 estopRed = vec3(0.8980, 0.2824, 0.3020);      // #E5484D

  // Subtle damped pointer optical refraction lens (gently bends caustics without a harsh spotlight)
  vec2 toMouse = p - m;
  float mouseDistSq = dot(toMouse, toMouse);
  float lensEnvelope = exp(-mouseDistSq * 1.55);
  vec2 pBent = p - toMouse * (0.055 * lensEnvelope) - m * 0.035;

  // Serene 2-octave volumetric Liquid Glass caustic field
  float caustic = liquidCaustic(pBent, t);
  float fireSurge = smoothstep(0.38, 1.0, u_fire);

  // Calm obsidian -> abyssal slate tonal bed for frosted glass refraction above
  float baseGrad = clamp(
    0.20 + 0.56 * (1.0 - uv.y * 0.55) * (0.42 + 0.58 * caustic)
         + 0.20 * exp(-dot(p * vec2(0.70, 1.05), p * vec2(0.70, 1.05))),
    0.0,
    1.0
  );
  vec3 col = mix(obsidian, abyssalSlate, baseGrad);

  // Flowing Pyro Blue optical caustic ribbons (0.08-0.14 gain, zero purple/violet)
  float ribbonBand = 0.5 + 0.5 * sin(pBent.x * 1.85 - pBent.y * 1.30 + caustic * 2.15 - t * 0.95);
  float causticMask = smoothstep(0.95, 0.12, uv.y) * smoothstep(0.22, 0.88, caustic);
  float causticEnergy = causticMask * (0.64 + 0.36 * smoothstep(0.32, 0.94, ribbonBand));
  float blueGain = mix(0.118, 0.082, fireSurge);
  col += pyroBlue * (causticEnergy * blueGain);

  // Subtle pointer refraction luminance shift (0.08-0.11 Pyro Blue)
  float lensWave = 0.86 + 0.14 * cos(sqrt(mouseDistSq) * 4.2 - t * 1.2);
  float lensGain = mix(0.098, 0.080, fireSurge);
  col += pyroBlue * (lensEnvelope * lensWave * lensGain);

  // Restrained top-horizon FlameBackdrop ember bloom (calm ~0.18 aura -> active volumetric cascade)
  float calmHorizon = smoothstep(0.56, 1.04, uv.y + (caustic - 0.5) * 0.07);
  float fireWave = 0.5;
  float activeHorizon = calmHorizon;
  if (fireSurge > 0.001) {
    fireWave = 0.5 + 0.5 * sin(p.x * 2.25 + caustic * 2.85 + t * 1.55)
                         * cos(p.y * 1.75 - t * 1.95);
    activeHorizon = smoothstep(0.14, 1.02, uv.y + (caustic - 0.45) * 0.26 + (fireWave - 0.5) * 0.16);
  }
  float horizonMask = mix(calmHorizon, activeHorizon, fireSurge);

  float crest = exp(-pow((uv.x - 0.5 - m.x * 0.05) * mix(1.48, 1.12, fireSurge), 2.0));
  float emberEnergy = horizonMask * (0.50 + 0.50 * crest)
                    * mix(0.84 + 0.30 * caustic, 0.68 + 0.64 * (caustic * 0.55 + fireWave * 0.45), fireSurge);

  float heat = clamp(horizonMask * 0.62 + caustic * 0.28 + fireSurge * 0.24 * fireWave, 0.0, 1.0);
  vec3 emberCol = mix(emberDeep, emberFlame, smoothstep(0.08, 0.46, heat));
  emberCol = mix(emberCol, cantaloupe, smoothstep(0.42, 0.76, heat) * 0.88);
  emberCol = mix(emberCol, amberGold, smoothstep(0.72, 0.96, heat) * mix(0.42, 0.92, fireSurge));

  float calmGain = mix(0.16, 0.20, clamp((u_fire - 0.18) / 0.14, 0.0, 1.0));
  float emberGain = mix(calmGain, 0.76, fireSurge);
  col += emberCol * (emberEnergy * emberGain);

  // Soft bokeh rising embers gated STRICTLY to active fire (zero particles when calm)
  float emberGate = smoothstep(0.55, 1.0, u_fire);
  if (emberGate > 0.001) {
    float bokehAccum = 0.0;
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer) + 1.0;
      vec2 sp = p * (3.2 * fl) + vec2(
        sin(u_time * 0.22 * fl + p.y * 1.6) * 0.28,
        -u_time * (0.34 + 0.18 * emberGate) * fl
      );
      vec2 cell = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float rnd = hash21(cell + fl * 19.7);
      vec2 offset = (vec2(hash21(cell + 3.7), hash21(cell + 11.3)) - 0.5) * 0.54;
      float d = length(f - offset);
      float radius = mix(0.20, 0.13, float(layer));
      float disk = smoothstep(radius, radius * 0.18, d);
      disk *= disk;
      float present = step(0.76, rnd);
      float breath = 0.68 + 0.32 * sin(u_time * 1.8 + rnd * 24.0);
      bokehAccum += disk * present * breath * smoothstep(0.08, 0.88, uv.y);
    }
    col += mix(cantaloupe, amberGold, 0.55) * (bokehAccum * 0.42 * emberGate);
  }

  // Calm, unmistakable crimson edge vignette when E-STOP is latched (no strobe/flicker)
  if (u_estop > 0.005) {
    vec2 edgeUv = (uv - 0.5) * 2.0;
    float estopVig = smoothstep(0.42, 1.26, length(edgeUv));
    vec3 estopTint = col * mix(1.0, 0.64, estopVig) + estopRed * (0.38 * estopVig + 0.03);
    col = mix(col, estopTint, u_estop);
  }

  // Gentle architectural framing vignette
  float frameVig = 1.0 - smoothstep(0.68, 1.48, length((uv - 0.5) * 2.0));
  col *= 0.82 + 0.18 * frameVig;

  // Static Interleaved Gradient Noise dithering (banding-free darks with zero pixel boil)
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col = clamp(col + (ign - 0.5) / 255.0, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/**
 * Full-viewport reactive WebGL volumetric Liquid Glass caustic + FlameBackdrop stage.
 * Enforces <= 70% CPU/GPU budget via capped buffer scale, adaptive half-VSync pacing
 * (30 FPS calm / <=45 FPS active), frame-time governor backoff, off-tab pause,
 * context-loss recovery, and single-frame reduced-motion rendering.
 */
export function PyroWebGLStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const robot = useRobot();
  const { dataMode } = useDataMode();

  const targetsRef = useRef({ fire: 0.22, estop: 0 });
  const renderOnceRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const isFire = dataMode === "live" && Boolean(robot.telemetry.fireActive);
    const isEstop = dataMode === "live" && Boolean(robot.manualStop);
    targetsRef.current.fire = isFire ? 1.0 : dataMode === "sample" ? 0.30 : 0.18;
    targetsRef.current.estop = isEstop ? 1.0 : 0.0;
    renderOnceRef.current?.();
  }, [dataMode, robot.telemetry.fireActive, robot.manualStop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const mql = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
    let reducedMotion = mql?.matches ?? false;

    const gl =
      (canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      }) as WebGLRenderingContext | null) ||
      (canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      }) as WebGLRenderingContext | null);

    if (!gl) return;

    let vert: WebGLShader | null = null;
    let frag: WebGLShader | null = null;
    let program: WebGLProgram | null = null;
    let buf: WebGLBuffer | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uMouse: WebGLUniformLocation | null = null;
    let uFire: WebGLUniformLocation | null = null;
    let uEstop: WebGLUniformLocation | null = null;
    let glReady = false;

    const disposeGL = () => {
      glReady = false;
      if (buf) {
        gl.deleteBuffer(buf);
        buf = null;
      }
      if (program) {
        gl.deleteProgram(program);
        program = null;
      }
      if (vert) {
        gl.deleteShader(vert);
        vert = null;
      }
      if (frag) {
        gl.deleteShader(frag);
        frag = null;
      }
      uRes = null;
      uTime = null;
      uMouse = null;
      uFire = null;
      uEstop = null;
    };

    const initGL = (): boolean => {
      disposeGL();
      const nextVert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      if (!nextVert) return false;
      const nextFrag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!nextFrag) {
        gl.deleteShader(nextVert);
        return false;
      }
      const nextProgram = gl.createProgram();
      if (!nextProgram) {
        gl.deleteShader(nextVert);
        gl.deleteShader(nextFrag);
        return false;
      }
      gl.attachShader(nextProgram, nextVert);
      gl.attachShader(nextProgram, nextFrag);
      gl.linkProgram(nextProgram);
      if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
        gl.deleteProgram(nextProgram);
        gl.deleteShader(nextVert);
        gl.deleteShader(nextFrag);
        return false;
      }

      const nextBuf = gl.createBuffer();
      if (!nextBuf) {
        gl.deleteProgram(nextProgram);
        gl.deleteShader(nextVert);
        gl.deleteShader(nextFrag);
        return false;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, nextBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      const aPos = gl.getAttribLocation(nextProgram, "a_pos");
      if (aPos < 0) {
        gl.deleteBuffer(nextBuf);
        gl.deleteProgram(nextProgram);
        gl.deleteShader(nextVert);
        gl.deleteShader(nextFrag);
        return false;
      }

      vert = nextVert;
      frag = nextFrag;
      program = nextProgram;
      buf = nextBuf;
      uRes = gl.getUniformLocation(program, "u_res");
      uTime = gl.getUniformLocation(program, "u_time");
      uMouse = gl.getUniformLocation(program, "u_mouse");
      uFire = gl.getUniformLocation(program, "u_fire");
      uEstop = gl.getUniformLocation(program, "u_estop");

      gl.useProgram(program);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      glReady = true;
      return true;
    };

    if (!initGL()) return;

    let width = 1;
    let height = 1;
    const resize = () => {
      // Capped low-overhead backing buffer keeps GPU load well under the 70% ceiling
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const scale = 0.48 * dpr;
      width = Math.max(1, Math.floor(window.innerWidth * scale));
      height = Math.max(1, Math.floor(window.innerHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (glReady) {
        gl.viewport(0, 0, width, height);
      }
    };
    resize();

    const mouseTarget = { x: 0.5, y: 0.62 };
    const mouseCurrent = { x: 0.5, y: 0.62 };
    const currentState = { fire: targetsRef.current.fire, estop: targetsRef.current.estop };

    const CALM_INTERVAL_MS = 33; // Clean 30 FPS half-VSync when calm
    const ACTIVE_INTERVAL_MS = 22; // ~45 FPS max during active fire or pointer interaction
    const GOVERNOR_BACKOFF_MS = 48; // Backoff ceiling when previous draw/tick exceeds 10ms
    const GOVERNOR_THRESHOLD_MS = 10;
    const GOVERNOR_HOLD_MS = 1200;
    const POINTER_ACTIVE_WINDOW_MS = 650;
    const VSYNC_JITTER_MS = 0.8;

    let lastPointerMs = 0;

    const onPointerMove = (e: PointerEvent) => {
      mouseTarget.x = Math.min(1, Math.max(0, e.clientX / Math.max(1, window.innerWidth)));
      mouseTarget.y = Math.min(1, Math.max(0, 1.0 - e.clientY / Math.max(1, window.innerHeight)));
      lastPointerMs = performance.now();
    };

    let rafId = 0;
    let hidden = document.hidden;
    let contextLost = false;
    let lastMs = performance.now();
    let lastDrawMs = 0;
    let lastFrameWorkMs = 0;
    let governorUntilMs = 0;
    let elapsedSec = 0;

    const renderFrame = (nowMs: number) => {
      rafId = 0;
      if (hidden || contextLost || !glReady) return;

      if (!reducedMotion) {
        const pointerActive = lastPointerMs > 0 && nowMs - lastPointerMs < POINTER_ACTIVE_WINDOW_MS;
        const fireActive = currentState.fire >= 0.5 || targetsRef.current.fire >= 0.5;
        const baseIntervalMs = fireActive || pointerActive ? ACTIVE_INTERVAL_MS : CALM_INTERVAL_MS;
        const governed = lastFrameWorkMs > GOVERNOR_THRESHOLD_MS || nowMs < governorUntilMs;
        const minIntervalMs = governed ? GOVERNOR_BACKOFF_MS : baseIntervalMs;

        if (lastDrawMs > 0 && nowMs - lastDrawMs < minIntervalMs - VSYNC_JITTER_MS) {
          rafId = window.requestAnimationFrame(renderFrame);
          return;
        }
      }

      const workStartMs = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      lastDrawMs = nowMs;

      if (reducedMotion) {
        currentState.fire = targetsRef.current.fire;
        currentState.estop = targetsRef.current.estop;
      } else {
        elapsedSec += dt;
        const kMouse = 1 - Math.exp(-3.0 * dt);
        const kState = 1 - Math.exp(-3.5 * dt);
        mouseCurrent.x += (mouseTarget.x - mouseCurrent.x) * kMouse;
        mouseCurrent.y += (mouseTarget.y - mouseCurrent.y) * kMouse;
        currentState.fire += (targetsRef.current.fire - currentState.fire) * kState;
        currentState.estop += (targetsRef.current.estop - currentState.estop) * kState;
      }

      const shaderTime = reducedMotion ? 2.4 : elapsedSec;
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, shaderTime);
      gl.uniform2f(uMouse, mouseCurrent.x, mouseCurrent.y);
      gl.uniform1f(uFire, currentState.fire);
      gl.uniform1f(uEstop, currentState.estop);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      lastFrameWorkMs = performance.now() - workStartMs;
      if (lastFrameWorkMs > GOVERNOR_THRESHOLD_MS) {
        governorUntilMs = nowMs + GOVERNOR_HOLD_MS;
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const scheduleSingleFrame = () => {
      if (hidden || contextLost || !glReady) return;
      if (rafId) window.cancelAnimationFrame(rafId);
      lastMs = performance.now();
      lastDrawMs = 0;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const onResize = () => {
      resize();
      if (reducedMotion) {
        scheduleSingleFrame();
      }
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (!hidden && !contextLost && glReady) {
        lastMs = performance.now();
        lastDrawMs = 0;
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      glReady = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onContextRestored = () => {
      contextLost = false;
      if (!initGL()) return;
      resize();
      if (!hidden) {
        lastMs = performance.now();
        lastDrawMs = 0;
        lastFrameWorkMs = 0;
        governorUntilMs = 0;
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      renderOnceRef.current = reducedMotion ? scheduleSingleFrame : null;
      if (reducedMotion) {
        window.removeEventListener("pointermove", onPointerMove);
        scheduleSingleFrame();
      } else {
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        if (!hidden && !contextLost && glReady) {
          lastMs = performance.now();
          lastDrawMs = 0;
          if (rafId) window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(renderFrame);
        }
      }
    };

    renderOnceRef.current = reducedMotion ? scheduleSingleFrame : null;
    window.addEventListener("resize", onResize, { passive: true });
    if (!reducedMotion) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
    }
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    mql?.addEventListener?.("change", onReducedMotionChange);

    if (!hidden) {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      renderOnceRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      mql?.removeEventListener?.("change", onReducedMotionChange);
      disposeGL();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
