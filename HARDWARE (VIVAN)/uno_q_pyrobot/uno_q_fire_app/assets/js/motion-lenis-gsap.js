/**
 * PyroBot Kinetic Motion System (Lenis + GSAP + ScrollTrigger)
 *
 * Offline ES module consuming the globally loaded vendor libraries:
 *   - window.Lenis
 *   - window.gsap
 *   - window.ScrollTrigger
 *
 * Design principles:
 *   - GPU-composited properties only (transform: x/y/scale/scaleX, opacity, clipPath)
 *   - Never animates layout properties (width, height, padding, margin, top, left)
 *   - Non-blocking: UI controls and telemetry remain immediately interactive
 *   - Accessible & resilient: respects prefers-reduced-motion and degrades gracefully
 *     if any vendor script is unavailable so content is always visible
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
const MAX_MAGNETIC_PX = 5;
const PULSE_SAME_TONE_COOLDOWN_MS = 900;
const PULSE_SWITCH_THROTTLE_MS = 220;
const RING_STYLE_ID = "pyrobot-motion-ring-styles";

const ALERT_PALETTES = {
  crimson: {
    border: "rgba(229, 72, 77, 0.92)",
    glow: "rgba(229, 72, 77, 0.34)",
    accent: "#e5484d",
    doublePulse: true,
  },
  ember: {
    border: "rgba(252, 115, 77, 0.88)",
    glow: "rgba(252, 115, 77, 0.30)",
    accent: "#fc734d",
    doublePulse: false,
  },
  brand: {
    border: "rgba(2, 151, 222, 0.82)",
    glow: "rgba(2, 151, 222, 0.24)",
    accent: "#0297de",
    doublePulse: false,
  },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function expoOutEase(t) {
  return Math.min(1, 1.001 - Math.pow(2, -10 * t));
}

function getReducedMotion() {
  return Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches);
}

function hasFinePointer() {
  return Boolean(window.matchMedia?.(FINE_POINTER_QUERY)?.matches);
}

function resolveAlertTone(level) {
  const key = String(level ?? "ember").trim().toLowerCase();
  if (
    key === "estop" ||
    key === "e-stop" ||
    key === "crimson" ||
    key === "critical" ||
    key === "danger" ||
    key === "error" ||
    key === "stop"
  ) {
    return "crimson";
  }
  if (
    key === "clear" ||
    key === "safe" ||
    key === "ok" ||
    key === "normal" ||
    key === "info" ||
    key === "brand"
  ) {
    return "brand";
  }
  return "ember";
}

function shouldPreventLenisScroll(node) {
  if (!(node instanceof HTMLElement)) return false;
  if (node.hasAttribute("data-lenis-prevent")) return true;

  const tag = node.tagName;
  if (tag === "SELECT" || tag === "TEXTAREA" || tag === "OPTION") {
    return true;
  }

  if (node.classList.contains("log-list")) {
    return node.scrollHeight > node.clientHeight + 1;
  }

  // Respect nested scrollable panels without blocking page scrolling when not overflowing
  if (node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return true;
    }
  }

  return false;
}

function ensureRingStyles() {
  if (document.getElementById(RING_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = RING_STYLE_ID;
  style.textContent = `
.motion-alert-ring {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  z-index: 6;
  opacity: 0;
  will-change: transform, opacity;
  border: 1.5px solid var(--motion-ring-border, rgba(252, 115, 77, 0.88));
  box-shadow: 0 0 22px var(--motion-ring-glow, rgba(252, 115, 77, 0.30)),
              inset 0 0 14px var(--motion-ring-glow, rgba(252, 115, 77, 0.22));
}
.motion-topbar-pulse {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  pointer-events: none;
  z-index: 6;
  opacity: 0;
  transform-origin: center center;
  will-change: transform, opacity;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--motion-ring-accent, #fc734d) 20%,
    var(--motion-ring-accent, #fc734d) 80%,
    transparent 100%
  );
  box-shadow: 0 0 14px var(--motion-ring-glow, rgba(252, 115, 77, 0.35));
}
`;
  document.head.appendChild(style);
}

function ensureHostOverlay(host, className) {
  if (!(host instanceof HTMLElement)) return null;
  ensureRingStyles();

  const computedPos = window.getComputedStyle(host).position;
  if (computedPos === "static") {
    host.style.position = "relative";
  }

  let overlay = host.querySelector(`:scope > .${className}`);
  if (!overlay) {
    overlay = document.createElement("span");
    overlay.className = className;
    overlay.setAttribute("aria-hidden", "true");
    host.appendChild(overlay);
  }
  return overlay;
}

function getStickyHeaderOffset() {
  const topbar = document.querySelector(".topbar");
  if (!(topbar instanceof HTMLElement)) return -16;
  const pos = window.getComputedStyle(topbar).position;
  if (pos === "sticky" || pos === "fixed") {
    return -(topbar.offsetHeight + 16);
  }
  return -16;
}

export function initMotionSystem() {
  const gsap = window.gsap || null;
  const ScrollTrigger = window.ScrollTrigger || null;
  const Lenis = window.Lenis || null;

  let reducedMotion = getReducedMotion();
  let lenis = null;
  let gsapTickerFn = null;
  let fallbackRafId = null;

  const magneticBound = new WeakSet();
  const magneticResetters = [];

  let lastPulseAt = -Infinity;
  let lastPulseTone = "";
  let activePulseTimeline = null;

  if (gsap && ScrollTrigger) {
    try {
      gsap.registerPlugin(ScrollTrigger);
    } catch (_) {
      // Safe fallback if plugin registration fails
    }
  }

  function startLenis() {
    if (reducedMotion || !Lenis || lenis) return;

    try {
      lenis = new Lenis({
        lerp: 0.09,
        smoothWheel: true,
        wheelMultiplier: 0.95,
        syncTouch: false,
        touchMultiplier: 1,
        autoRaf: false,
        overscroll: true,
        prevent: shouldPreventLenisScroll,
      });

      if (ScrollTrigger) {
        lenis.on("scroll", ScrollTrigger.update);
      }

      if (gsap && gsap.ticker) {
        gsapTickerFn = (time) => {
          if (lenis) lenis.raf(time * 1000);
        };
        gsap.ticker.add(gsapTickerFn);
        gsap.ticker.lagSmoothing(0);
      } else {
        const loop = (now) => {
          if (!lenis) return;
          lenis.raf(now);
          fallbackRafId = window.requestAnimationFrame(loop);
        };
        fallbackRafId = window.requestAnimationFrame(loop);
      }
    } catch (_) {
      lenis = null;
    }
  }

  function stopLenis() {
    if (gsap && gsap.ticker && gsapTickerFn) {
      gsap.ticker.remove(gsapTickerFn);
      gsapTickerFn = null;
    }
    if (fallbackRafId !== null) {
      window.cancelAnimationFrame(fallbackRafId);
      fallbackRafId = null;
    }
    if (lenis) {
      try {
        lenis.destroy();
      } catch (_) {}
      lenis = null;
    }
  }

  function runEntranceChoreography() {
    const heroEls = Array.from(document.querySelectorAll(".reveal-hero"));
    const heroSet = new Set(heroEls);
    const sectionEls = Array.from(document.querySelectorAll(".reveal-section")).filter(
      (el) => !heroSet.has(el)
    );

    if (reducedMotion || !gsap) {
      // Guarantee full visibility when reduced motion is active or GSAP is missing
      for (const el of [...heroEls, ...sectionEls]) {
        el.style.removeProperty("opacity");
        el.style.removeProperty("transform");
      }
      return;
    }

    try {
      // Crisp, fast luxury entrance timeline (strictly <= 0.9s total)
      if (heroEls.length > 0) {
        const heroDuration = 0.56;
        const maxStaggerSpan = 0.28; // 0.56 + 0.28 = 0.84s total <= 0.9s
        const perItemStagger =
          heroEls.length > 1
            ? Math.min(0.065, maxStaggerSpan / (heroEls.length - 1))
            : 0;

        const entranceTl = gsap.timeline({
          defaults: {
            ease: "power3.out",
            force3D: true,
          },
        });

        entranceTl.from(heroEls, {
          y: 18,
          opacity: 0,
          duration: heroDuration,
          stagger: perItemStagger,
          clearProps: "transform,opacity,willChange",
        });
      }

      // Scroll-triggered reveals for lower cards (visible by default if ScrollTrigger fails)
      if (sectionEls.length > 0 && ScrollTrigger) {
        for (const section of sectionEls) {
          gsap.from(section, {
            y: 22,
            opacity: 0,
            duration: 0.54,
            ease: "power3.out",
            force3D: true,
            clearProps: "transform,opacity,willChange",
            scrollTrigger: {
              trigger: section,
              start: "top 88%",
              once: true,
              fastScrollEnd: true,
            },
          });
        }
      }
    } catch (_) {
      for (const el of [...heroEls, ...sectionEls]) {
        el.style.removeProperty("opacity");
        el.style.removeProperty("transform");
      }
    }
  }

  function bindMagneticButtons() {
    if (!gsap || reducedMotion || !hasFinePointer()) return;

    const buttons = document.querySelectorAll(".magnetic-btn");
    for (const btn of buttons) {
      if (!(btn instanceof HTMLElement) || magneticBound.has(btn)) continue;
      magneticBound.add(btn);

      const xTo = gsap.quickTo(btn, "x", {
        duration: 0.28,
        ease: "power3.out",
      });
      const yTo = gsap.quickTo(btn, "y", {
        duration: 0.28,
        ease: "power3.out",
      });

      const reset = () => {
        xTo(0);
        yTo(0);
      };
      magneticResetters.push(reset);

      btn.addEventListener(
        "pointermove",
        (event) => {
          if (reducedMotion || btn.disabled || event.pointerType === "touch") {
            return;
          }
          const rect = btn.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;

          const relX = (event.clientX - (rect.left + rect.width * 0.5)) / (rect.width * 0.5);
          const relY = (event.clientY - (rect.top + rect.height * 0.5)) / (rect.height * 0.5);

          const targetX = clamp(relX * MAX_MAGNETIC_PX, -MAX_MAGNETIC_PX, MAX_MAGNETIC_PX);
          const targetY = clamp(relY * MAX_MAGNETIC_PX, -MAX_MAGNETIC_PX, MAX_MAGNETIC_PX);

          xTo(targetX);
          yTo(targetY);
        },
        { passive: true }
      );

      btn.addEventListener("pointerleave", reset, { passive: true });
      btn.addEventListener("pointercancel", reset, { passive: true });
      btn.addEventListener("blur", reset, { passive: true });
    }
  }

  function pulseAlert(level = "ember") {
    const tone = resolveAlertTone(level);
    const now = performance.now();
    const elapsed = now - lastPulseAt;

    // Debounce repeated pulses so status polling never spams animations
    if (tone === lastPulseTone && elapsed < PULSE_SAME_TONE_COOLDOWN_MS) {
      return;
    }
    if (tone !== "crimson" && elapsed < PULSE_SWITCH_THROTTLE_MS) {
      return;
    }

    lastPulseAt = now;
    lastPulseTone = tone;

    const palette = ALERT_PALETTES[tone] || ALERT_PALETTES.ember;
    const moveCard = document.getElementById("move-card");
    const topbar = document.querySelector(".topbar");

    const cardRing = ensureHostOverlay(moveCard, "motion-alert-ring");
    const topbarLine = ensureHostOverlay(topbar, "motion-topbar-pulse");

    if (!cardRing && !topbarLine) return;

    for (const el of [cardRing, topbarLine]) {
      if (!el) continue;
      el.style.setProperty("--motion-ring-border", palette.border);
      el.style.setProperty("--motion-ring-glow", palette.glow);
      el.style.setProperty("--motion-ring-accent", palette.accent);
    }

    if (activePulseTimeline) {
      activePulseTimeline.kill();
      activePulseTimeline = null;
    }

    if (gsap) {
      const tl = gsap.timeline({
        defaults: { force3D: true },
        onComplete: () => {
          if (activePulseTimeline === tl) {
            activePulseTimeline = null;
          }
        },
      });
      activePulseTimeline = tl;

      if (reducedMotion) {
        // Accessible opacity-only cue with zero positional/scale motion
        const targets = [cardRing, topbarLine].filter(Boolean);
        tl.fromTo(
          targets,
          { opacity: 0 },
          { opacity: 0.7, duration: 0.16, ease: "power2.out" }
        ).to(targets, {
          opacity: 0,
          duration: 0.36,
          ease: "power2.inOut",
        });
        return;
      }

      if (cardRing) {
        if (palette.doublePulse) {
          tl.fromTo(
            cardRing,
            { opacity: 0, scale: 0.994 },
            { opacity: 0.96, scale: 1.005, duration: 0.16, ease: "power2.out" },
            0
          )
            .to(
              cardRing,
              { opacity: 0.08, scale: 1.01, duration: 0.24, ease: "power2.inOut" },
              0.16
            )
            .to(
              cardRing,
              { opacity: 0.82, scale: 1.004, duration: 0.14, ease: "power2.out" },
              0.42
            )
            .to(
              cardRing,
              { opacity: 0, scale: 1.012, duration: 0.36, ease: "power2.inOut" },
              0.56
            );
        } else {
          tl.fromTo(
            cardRing,
            { opacity: 0, scale: 0.994 },
            { opacity: 0.92, scale: 1.005, duration: 0.18, ease: "power2.out" },
            0
          ).to(
            cardRing,
            { opacity: 0, scale: 1.012, duration: 0.48, ease: "power2.inOut" },
            0.18
          );
        }
      }

      if (topbarLine) {
        tl.fromTo(
          topbarLine,
          { opacity: 0, scaleX: 0.94 },
          { opacity: 0.95, scaleX: 1, duration: 0.2, ease: "power3.out" },
          0
        ).to(
          topbarLine,
          { opacity: 0, scaleX: 1, duration: 0.52, ease: "power2.inOut" },
          0.2
        );
      }
      return;
    }

    // Native Web Animations API fallback if GSAP is unavailable
    for (const el of [cardRing, topbarLine]) {
      if (!el || typeof el.animate !== "function") continue;
      el.animate(
        [
          { opacity: 0, transform: "scale(0.995)" },
          { opacity: 0.85, transform: "scale(1.005)", offset: 0.28 },
          { opacity: 0, transform: "scale(1.012)" },
        ],
        { duration: 640, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    }
  }

  function scrollToSection(selector) {
    let target = null;
    if (typeof selector === "number" && Number.isFinite(selector)) {
      target = Math.max(0, selector);
    } else if (selector instanceof HTMLElement) {
      target = selector;
    } else if (typeof selector === "string" && selector.trim().length > 0) {
      try {
        target = document.querySelector(selector);
      } catch (_) {
        target = null;
      }
    }

    if (target === null) return false;

    const offset = typeof target === "number" ? 0 : getStickyHeaderOffset();

    if (lenis && !reducedMotion) {
      try {
        lenis.scrollTo(target, {
          offset,
          duration: 0.85,
          easing: expoOutEase,
        });
        return true;
      } catch (_) {
        // Fall through to native scrolling
      }
    }

    const behavior = reducedMotion ? "auto" : "smooth";
    if (typeof target === "number") {
      window.scrollTo({ top: target, behavior });
      return true;
    }

    const rect = target.getBoundingClientRect();
    const top = Math.max(0, window.scrollY + rect.top + offset);
    window.scrollTo({ top, behavior });
    return true;
  }

  function refresh() {
    reducedMotion = getReducedMotion();
    if (reducedMotion) {
      stopLenis();
      for (const reset of magneticResetters) reset();
    } else {
      startLenis();
      bindMagneticButtons();
    }

    if (lenis && typeof lenis.resize === "function") {
      try {
        lenis.resize();
      } catch (_) {}
    }

    if (ScrollTrigger && typeof ScrollTrigger.refresh === "function") {
      try {
        ScrollTrigger.refresh();
      } catch (_) {}
    }
  }

  // React dynamically if user toggles prefers-reduced-motion at OS/browser level
  const reducedMotionMql = window.matchMedia?.(REDUCED_MOTION_QUERY);
  if (reducedMotionMql) {
    const onMotionPrefChange = (event) => {
      reducedMotion = Boolean(event.matches);
      if (reducedMotion) {
        stopLenis();
        for (const reset of magneticResetters) reset();
      } else {
        startLenis();
        bindMagneticButtons();
      }
    };
    if (typeof reducedMotionMql.addEventListener === "function") {
      reducedMotionMql.addEventListener("change", onMotionPrefChange);
    } else if (typeof reducedMotionMql.addListener === "function") {
      reducedMotionMql.addListener(onMotionPrefChange);
    }
  }

  // Boot kinetic stack
  startLenis();
  runEntranceChoreography();
  bindMagneticButtons();

  // Re-sync ScrollTrigger once images/fonts settle
  if (document.readyState === "complete") {
    if (ScrollTrigger) ScrollTrigger.refresh();
  } else {
    window.addEventListener(
      "load",
      () => {
        if (lenis && typeof lenis.resize === "function") lenis.resize();
        if (ScrollTrigger && typeof ScrollTrigger.refresh === "function") {
          ScrollTrigger.refresh();
        }
      },
      { once: true }
    );
  }

  return {
    pulseAlert,
    scrollToSection,
    refresh,
  };
}
