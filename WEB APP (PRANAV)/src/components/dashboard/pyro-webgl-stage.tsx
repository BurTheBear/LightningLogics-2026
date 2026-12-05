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

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Subtle pointer parallax bending the volumetric field like Apple liquid glass
  vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);
  float t = u_time * 0.18;

  // Domain-warped obsidian silk / thermal convection field
  vec2 q = vec2(
    fbm(p * 1.45 + vec2(t * 0.45, -t * 0.35) - m * 0.16),
    fbm(p * 1.45 + vec2(-t * 0.30, t * 0.42) + vec2(5.2, 1.3))
  );
  float field = fbm(p * 1.85 + q * 1.65 + vec2(0.0, -t * 0.55));

  // Apple Obsidian Midnight foundation (#02070A)
  vec3 obsidian = vec3(0.0078, 0.0275, 0.0392);
  vec3 deepSlate = vec3(0.018, 0.044, 0.064);
  vec3 pyroBlue = vec3(0.008, 0.592, 0.871);      // #0297DE
  vec3 emberDeep = vec3(0.431, 0.078, 0.031);     // #6E1408
  vec3 emberFlame = vec3(0.910, 0.271, 0.173);    // #E8452C
  vec3 cantaloupe = vec3(0.988, 0.451, 0.302);    // #FC734D
  vec3 amberGold = vec3(1.000, 0.706, 0.369);     // #FFB45E
  vec3 estopRed = vec3(0.898, 0.282, 0.302);      // #E5484D

  // Top atmospheric ember crest (Apple TV FlameBackdrop evolved into volumetric WebGL)
  float topMask = smoothstep(0.18, 1.05, uv.y + (field - 0.5) * 0.38);
  float centerCrest = exp(-pow((uv.x - 0.5 - (m.x * 0.09)) * 1.55, 2.0));
  float emberEnergy = topMask * (0.48 + 0.52 * centerCrest) * (0.62 + 0.72 * field);
  emberEnergy *= mix(0.56, 1.18, u_fire);

  vec3 emberCol = mix(emberDeep, emberFlame, smoothstep(0.15, 0.58, field));
  emberCol = mix(emberCol, cantaloupe, smoothstep(0.52, 0.82, field) * 0.85);
  emberCol = mix(emberCol, amberGold, smoothstep(0.76, 0.96, field) * (0.55 + 0.45 * u_fire));

  // Cool Pyro Blue photonic caustic near lower-left / cursor horizon
  float blueWave = fbm(p * 1.3 - q * 1.2 + vec2(t * 0.28, t * 0.18));
  float blueMask = smoothstep(0.92, 0.05, uv.y) * smoothstep(0.32, 0.88, blueWave);
  float cursorGlow = exp(-length(p - m) * 2.15) * 0.26;

  vec3 col = mix(obsidian, deepSlate, field * 0.42);
  col += emberCol * emberEnergy * 0.58;
  col += pyroBlue * (blueMask * 0.14 + cursorGlow * mix(0.45, 0.15, u_fire));

  // Rising volumetric ember micro-sparks (pure procedural GPU particles)
  float sparkAccum = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer) + 1.0;
    vec2 sp = p * (5.5 * fl) + vec2(sin(u_time * 0.25 * fl + p.y * 2.0) * 0.35, -u_time * (0.42 + 0.28 * u_fire) * fl);
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float rnd = hash(cell + fl * 17.3);
    vec2 offset = vec2(hash(cell + 3.1) - 0.5, hash(cell + 9.7) - 0.5) * 0.62;
    float d = length(f - offset);
    float spark = smoothstep(0.065 / fl, 0.0, d) * step(mix(0.915, 0.80, u_fire), rnd);
    float twinkle = 0.55 + 0.45 * sin(u_time * 3.4 + rnd * 40.0);
    sparkAccum += spark * twinkle * smoothstep(0.05, 0.85, uv.y);
  }
  col += mix(cantaloupe, amberGold, 0.6) * sparkAccum * mix(0.28, 0.78, u_fire);

  // E-STOP tactical lock pulse overlay
  if (u_estop > 0.01) {
    float pulse = 0.55 + 0.45 * sin(u_time * 3.8);
    float vig = smoothstep(0.25, 1.05, length(p * vec2(0.85, 1.15)));
    col = mix(col, col * 0.55 + estopRed * (0.34 * vig * pulse + 0.08), u_estop);
  }

  // Subtle architectural vignette to frame the floating Apple Liquid Glass workspace
  float vignette = 1.0 - smoothstep(0.55, 1.38, length(p * vec2(0.75, 1.0)));
  col *= 0.72 + 0.28 * vignette;

  // Ultra-fine dithering to prevent dark-mode gradient banding on 8-bit displays
  col += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;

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
 * Full-viewport reactive WebGL volumetric obsidian + Pyro ember shader stage.
 * Automatically pauses off-tab, respects prefers-reduced-motion, and degrades cleanly to CSS.
 */
export function PyroWebGLStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const robot = useRobot();
  const { dataMode } = useDataMode();

  const targetsRef = useRef({ fire: 0.2, estop: 0 });
  const renderOnceRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const isFire = dataMode === "live" && Boolean(robot.telemetry.fireActive);
    const isEstop = dataMode === "live" && Boolean(robot.manualStop);
    targetsRef.current.fire = isFire ? 1.0 : dataMode === "sample" ? 0.34 : 0.18;
    targetsRef.current.estop = isEstop ? 1.0 : 0.0;
    renderOnceRef.current?.();
  }, [dataMode, robot.telemetry.fireActive, robot.manualStop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const gl =
      (canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" }) as WebGLRenderingContext | null) ||
      (canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" }) as WebGLRenderingContext | null);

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
      // Capped low-overhead buffer keeps volumetric FBM silky-smooth well below 70% GPU budget
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const scale = 0.52 * dpr;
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

    const onPointerMove = (e: PointerEvent) => {
      mouseTarget.x = e.clientX / Math.max(1, window.innerWidth);
      mouseTarget.y = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    };

    let rafId = 0;
    let hidden = document.hidden;
    let contextLost = false;
    const startMs = performance.now();
    let lastMs = startMs;
    let lastDrawMs = 0;

    const renderFrame = (nowMs: number) => {
      if (hidden || contextLost || !glReady) return;
      if (!reducedMotion && lastDrawMs > 0 && nowMs - lastDrawMs < 22) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (reducedMotion) {
        currentState.fire = targetsRef.current.fire;
        currentState.estop = targetsRef.current.estop;
      } else {
        const k = 1 - Math.exp(-3.5 * dt);
        mouseCurrent.x += (mouseTarget.x - mouseCurrent.x) * k;
        mouseCurrent.y += (mouseTarget.y - mouseCurrent.y) * k;
        currentState.fire += (targetsRef.current.fire - currentState.fire) * k;
        currentState.estop += (targetsRef.current.estop - currentState.estop) * k;
      }

      const elapsed = reducedMotion ? 2.4 : (nowMs - startMs) / 1000;
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouseCurrent.x, mouseCurrent.y);
      gl.uniform1f(uFire, currentState.fire);
      gl.uniform1f(uEstop, currentState.estop);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const scheduleSingleFrame = () => {
      if (hidden || contextLost || !glReady) return;
      window.cancelAnimationFrame(rafId);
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
        if (!reducedMotion) {
          window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(renderFrame);
        } else {
          scheduleSingleFrame();
        }
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      glReady = false;
      window.cancelAnimationFrame(rafId);
    };
    const onContextRestored = () => {
      contextLost = false;
      if (!initGL()) return;
      resize();
      if (!hidden) {
        lastMs = performance.now();
        lastDrawMs = 0;
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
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

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      renderOnceRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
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
