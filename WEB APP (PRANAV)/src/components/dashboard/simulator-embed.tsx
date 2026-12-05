"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Box,
  Cpu,
  ExternalLink,
  Flame,
  FlaskConical,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
import {
  LiquidGlassPill,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import { GlassProgressBar } from "@/components/dashboard/motion-primitives";
import { cn } from "@/lib/utils";

type SimTab = "prove" | "home" | "lab" | "schematic";
type SimMode = "sweep" | "iter";
type SimModeId = "fire-sweep" | "kit-cad" | "physics-lab" | "hardware" | "launcher-iter";

interface SimModeConfig {
  id: SimModeId;
  label: string;
  shortLabel: string;
  tab: SimTab;
  simMode?: SimMode;
  tone: "ember" | "brand";
}

type PyroSimOutboundMessage =
  | { type: "pyro-sim:tab"; tab: SimTab; simMode?: SimMode }
  | { type: "pyro-sim:pause"; paused: boolean };

const SIMULATOR_EMBED_SRC = "/simulator/index.html?tab=prove&embed=1&compact=1";
const SIMULATOR_FULL_TAB_HREF = "/simulator/index.html?tab=prove";

const SIM_MODES: ReadonlyArray<SimModeConfig> = [
  {
    id: "fire-sweep",
    label: "Fire Sweep",
    shortLabel: "Fire Sweep",
    tab: "prove",
    simMode: "sweep",
    tone: "ember",
  },
  {
    id: "kit-cad",
    label: "3D Kit & CAD",
    shortLabel: "3D CAD",
    tab: "home",
    tone: "brand",
  },
  {
    id: "physics-lab",
    label: "Physics Lab",
    shortLabel: "Lab",
    tab: "lab",
    tone: "brand",
  },
  {
    id: "hardware",
    label: "Hardware",
    shortLabel: "Hardware",
    tab: "schematic",
    tone: "brand",
  },
  {
    id: "launcher-iter",
    label: "Launcher Iterations",
    shortLabel: "Iterations",
    tab: "prove",
    simMode: "iter",
    tone: "brand",
  },
];

const SIM_MODE_MAP: Record<SimModeId, SimModeConfig> = {
  "fire-sweep": SIM_MODES[0],
  "kit-cad": SIM_MODES[1],
  "physics-lab": SIM_MODES[2],
  hardware: SIM_MODES[3],
  "launcher-iter": SIM_MODES[4],
};

function subscribeDocumentHidden(onStoreChange: () => void): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }
  document.addEventListener("visibilitychange", onStoreChange);
  return () => {
    document.removeEventListener("visibilitychange", onStoreChange);
  };
}

function getDocumentHiddenSnapshot(): boolean {
  if (typeof document === "undefined") return false;
  return document.hidden;
}

function getDocumentHiddenServerSnapshot(): boolean {
  return false;
}

function renderModeIcon(id: SimModeId) {
  switch (id) {
    case "fire-sweep":
      return <Flame className="size-3.5" strokeWidth={2} />;
    case "kit-cad":
      return <Box className="size-3.5" strokeWidth={2} />;
    case "physics-lab":
      return <FlaskConical className="size-3.5" strokeWidth={2} />;
    case "hardware":
      return <Cpu className="size-3.5" strokeWidth={2} />;
    case "launcher-iter":
      return <Layers className="size-3.5" strokeWidth={2} />;
  }
}

export function SimulatorEmbed() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [activeMode, setActiveMode] = useState<SimModeId>("fire-sweep");
  const [manualPaused, setManualPaused] = useState(false);
  const [isOutOfView, setIsOutOfView] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isTabHidden = useSyncExternalStore(
    subscribeDocumentHidden,
    getDocumentHiddenSnapshot,
    getDocumentHiddenServerSnapshot,
  );

  const effectivePaused = manualPaused || isTabHidden || isOutOfView;

  const activeModeRef = useRef<SimModeId>(activeMode);
  const effectivePausedRef = useRef<boolean>(effectivePaused);

  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  useEffect(() => {
    effectivePausedRef.current = effectivePaused;
  }, [effectivePaused]);

  const postToSim = useCallback((message: PyroSimOutboundMessage) => {
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow) return;
    targetWindow.postMessage(message, "*");
  }, []);

  const postTab = useCallback(
    (mode: SimModeConfig) => {
      postToSim(
        mode.simMode
          ? { type: "pyro-sim:tab", tab: mode.tab, simMode: mode.simMode }
          : { type: "pyro-sim:tab", tab: mode.tab },
      );
    },
    [postToSim],
  );

  const postPause = useCallback(
    (paused: boolean) => {
      postToSim({ type: "pyro-sim:pause", paused });
    },
    [postToSim],
  );

  // Listen for simulator readiness handshake from the embedded iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (frameWindow && event.source !== frameWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const msg = data as { type?: unknown };
      if (msg.type === "pyro-sim:ready") {
        setIsReady(true);
        postTab(SIM_MODE_MAP[activeModeRef.current]);
        postPause(effectivePausedRef.current);
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [postPause, postTab]);

  // Auto-pause whenever the simulator scrolls off-viewport to enforce the <= 70% CPU cap
  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsOutOfView(!entry.isIntersecting);
      },
      { threshold: 0.05 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Push pause/resume state changes (manual, tab visibility, or viewport intersection) to the simulator
  useEffect(() => {
    if (!isReady) return;
    postPause(effectivePaused);
  }, [effectivePaused, isReady, postPause]);

  // Ensure the embedded WebGL loop is paused on reload or unmount
  useEffect(() => {
    const frame = iframeRef.current;
    return () => {
      frame?.contentWindow?.postMessage({ type: "pyro-sim:pause", paused: true }, "*");
    };
  }, [reloadNonce]);

  // Track Fullscreen API state transitions
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(
        Boolean(document.fullscreenElement && document.fullscreenElement === containerRef.current),
      );
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  const modeOptions = useMemo<ReadonlyArray<LiquidSegmentOption<SimModeId>>>(
    () =>
      SIM_MODES.map((mode) => ({
        value: mode.id,
        tone: mode.tone,
        icon: renderModeIcon(mode.id),
        label: (
          <>
            <span className="hidden xl:inline">{mode.label}</span>
            <span className="xl:hidden">{mode.shortLabel}</span>
          </>
        ),
      })),
    [],
  );

  const handleModeChange = useCallback(
    (nextMode: SimModeId) => {
      setActiveMode(nextMode);
      activeModeRef.current = nextMode;
      postTab(SIM_MODE_MAP[nextMode]);
    },
    [postTab],
  );

  const handleTogglePause = useCallback(() => {
    const nextManual = !manualPaused;
    const nextEffective = nextManual || isTabHidden || isOutOfView;
    setManualPaused(nextManual);
    effectivePausedRef.current = nextEffective;
    postPause(nextEffective);
  }, [manualPaused, isTabHidden, isOutOfView, postPause]);

  const handleReload = useCallback(() => {
    setIsReady(false);
    setReloadNonce((n) => n + 1);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container || typeof document === "undefined") return;
    if (document.fullscreenElement) {
      if (typeof document.exitFullscreen === "function") {
        void document.exitFullscreen().catch(() => {});
      }
    } else if (typeof container.requestFullscreen === "function") {
      void container.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    setIsReady(true);
    postTab(SIM_MODE_MAP[activeModeRef.current]);
    postPause(effectivePausedRef.current);
  }, [postPause, postTab]);

  const pauseReason = manualPaused
    ? "Manually paused by operator"
    : isTabHidden
      ? "Auto-paused while browser tab is hidden"
      : isOutOfView
        ? "Auto-paused while scrolled out of view"
        : "Simulation running under strict <= 70% CPU/GPU cap";

  return (
    <section
      ref={containerRef}
      aria-label="PyroBot 3D Physics Simulator"
      className={cn(
        "flex flex-col gap-2.5",
        isFullscreen && "h-screen w-screen overflow-hidden bg-app p-3",
      )}
    >
      {/* Top Apple Liquid Glass Control Strip */}
      <div className="lg-chrome lg-chromatic relative z-10 flex flex-wrap items-center justify-between gap-2.5 rounded-[20px] px-3 py-2 sm:px-3.5">
        <div className="min-w-0 max-w-full overflow-x-auto py-0.5">
          <LiquidSegmentedControl
            ariaLabel="Simulator mode"
            size="sm"
            value={activeMode}
            onValueChange={handleModeChange}
            options={modeOptions}
            className="shrink-0"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <LiquidGlassPill
            tone={effectivePaused ? "warn" : "ok"}
            dot
            pulse={!effectivePaused}
            size="xs"
            title={pauseReason}
            className="font-mono tracking-[0.02em]"
          >
            <span>{effectivePaused ? "≤ 70% CPU Cap · Paused" : "≤ 70% CPU Cap · Active"}</span>
          </LiquidGlassPill>

          <button
            type="button"
            onClick={handleTogglePause}
            aria-pressed={manualPaused}
            aria-label={manualPaused ? "Resume physics simulation" : "Pause physics simulation"}
            className={cn(
              "lg-pill press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium",
              manualPaused
                ? "lg-tint-ember text-[#ffb097] hover:text-white"
                : "text-ink hover:text-white",
            )}
          >
            {manualPaused ? (
              <Play className="size-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="size-3.5" aria-hidden="true" />
            )}
            <span>{manualPaused ? "Resume" : "Pause"}</span>
          </button>

          <button
            type="button"
            onClick={handleReload}
            aria-label="Reload physics simulator"
            title="Reload simulator"
            className="lg-pill press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink-2 hover:text-ink"
          >
            <RotateCw className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reload</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="lg-pill press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink-2 hover:text-ink"
          >
            {isFullscreen ? (
              <Minimize2 className="size-3.5 text-[#38bdf8]" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-3.5 text-[#38bdf8]" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{isFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
          </button>

          <a
            href={SIMULATOR_FULL_TAB_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className="lg-pill lg-specular-sweep press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink hover:text-white"
          >
            <span className="hidden sm:inline">Open Full Tab</span>
            <span className="sm:hidden">Full Tab</span>
            <ExternalLink className="size-3.5 text-[#38bdf8]" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Embedded 3D Physics & Fire-Sweep Simulator Stage */}
      <div
        ref={stageRef}
        className={cn(
          "lg-panel relative overflow-hidden rounded-[20px] border border-line bg-app shadow-[0_24px_60px_-24px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.12)]",
          isFullscreen
            ? "h-screen min-h-0 w-full flex-1 rounded-[16px]"
            : "h-[calc(100svh-12rem)] min-h-[600px] w-full",
        )}
      >
        <iframe
          key={reloadNonce}
          ref={iframeRef}
          src={SIMULATOR_EMBED_SRC}
          title="PyroBot 3D Physics & Fire-Sweep Simulator"
          allow="fullscreen; autoplay"
          loading="eager"
          onLoad={handleIframeLoad}
          style={{ colorScheme: "dark" }}
          className="block h-full w-full border-0 bg-[#02070a]"
        />

        {/* Dark Obsidian Loading Overlay (zero white flash prior to onLoad / pyro-sim:ready) */}
        <div
          role="status"
          aria-live="polite"
          aria-hidden={isReady}
          className={cn(
            "absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#02070a] px-6 text-center transition-opacity duration-300 ease-out",
            isReady ? "pointer-events-none opacity-0" : "opacity-100",
          )}
          style={{
            backgroundImage:
              "radial-gradient(56% 50% at 50% 18%, rgba(252, 115, 77, 0.16) 0%, transparent 72%), radial-gradient(52% 48% at 50% 82%, rgba(2, 151, 222, 0.14) 0%, transparent 70%)",
          }}
        >
          <div className="lg-chrome flex size-12 items-center justify-center rounded-2xl border border-white/[0.14]">
            <Flame className="size-6 text-[#FC734D]" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-[15px] font-semibold tracking-[-0.015em] text-ink">
              Initializing PyroBot 3D Physics Simulator
            </p>
            <p className="font-mono text-[11.5px] text-ink-2">
              CAD rigid-body collision · XPBD AEGIS-DRAG blanket · ≤ 70% CPU cap
            </p>
          </div>
          <div className="w-56 max-w-full">
            <GlassProgressBar
              progress={isReady ? 100 : 50}
              indeterminate={!isReady}
              tone="brand"
              label="Loading PyroBot Physics Simulator"
            />
          </div>
        </div>
      </div>

      {/* Compact Hardware Ground-Truth Telemetry Caption Bar */}
      <footer
        aria-label="Simulated hardware specification"
        className="lg-panel flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-[16px] border border-line bg-surface/90 px-3.5 py-2 text-[11.5px] leading-snug text-ink-2"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <ShieldCheck className="size-3.5 shrink-0 text-[#0297DE]" aria-hidden="true" />
            <span>Freenove FNK0041</span>
          </span>
          <span className="text-ink-3" aria-hidden="true">·</span>
          <span>
            Qualcomm Arduino UNO Q <span className="font-mono text-[11px] text-ink">(QRB2210 + STM32U585)</span>
          </span>
          <span className="hidden text-ink-3 md:inline" aria-hidden="true">·</span>
          <span>
            One-plate <span className="font-mono text-[11px] text-ink">256×256</span> Bambu Lab X2D red &amp; black 3D-printed body
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <span className="inline-block size-1.5 rounded-full bg-[#FC734D]" aria-hidden="true" />
            <span>
              CAD-exact rigid-body collision + XPBD yellow <span className="font-mono text-[11px] font-semibold text-ink">AEGIS-DRAG</span> passive fire blanket
            </span>
          </span>
          <span className="rounded-full border border-[#0297DE]/35 bg-[#0297DE]/15 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#7dd3fc]">
            0.25 ft / 7.62 cm fire stop · zero arm motors
          </span>
        </div>
      </footer>
    </section>
  );
}
