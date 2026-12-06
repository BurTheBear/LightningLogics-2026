"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

type Props = {
  baseUrl: string;
  streamNonce?: number;
  className?: string;
  objectFit?: "contain" | "cover";
  onStats?: (stats: { fps: number; rttMs: number; transport: "ws" | "mjpeg" }) => void;
};

const RETRY_DELAYS_MS = [500, 1200] as const;
const MAX_WS_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const WS_RECOVERY_INTERVAL_MS = 20_000;
const FIRST_FRAME_TIMEOUT_LAN_MS = 3500;
const FIRST_FRAME_TIMEOUT_REMOTE_MS = 5500;

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function toWsCameraUrl(baseUrl: string): string | null {
  try {
    const u = new URL(baseUrl);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    u.pathname = "/ws/camera";
    u.search = "";
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Zero-bufferbloat live camera viewer.
 * Connects to Arduino UNO Q's credit-paced binary WebSocket (`/ws/camera`) with single-slot
 * drop-oldest `latestBlob` decoding and immediate `"k"` credit acks (overlapping Wi-Fi/tunnel
 * transit with GPU `createImageBitmap` decode) for near-zero glass-to-glass latency.
 * Falls back automatically to `/api/stream.mjpg` and probes for WebSocket recovery every 20 s.
 */
export function ZeroLagCamera({
  baseUrl,
  streamNonce = 0,
  className,
  objectFit = "contain",
  onStats,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onStatsRef = useRef(onStats);
  useEffect(() => {
    onStatsRef.current = onStats;
  }, [onStats]);

  // Hydration-safe client check: avoids server/client HTML mismatch during SSR hydration
  const mounted = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
  const wsUrl = toWsCameraUrl(baseUrl);
  const canUseWs = mounted && Boolean(wsUrl && typeof createImageBitmap !== "undefined");

  const [recoveryTick, setRecoveryTick] = useState(0);
  const [failedWsKey, setFailedWsKey] = useState<string | null>(null);
  const [wsFrameKey, setWsFrameKey] = useState<string | null>(null);
  const [loadedMjpegKey, setLoadedMjpegKey] = useState<string | null>(null);
  const activeKey = `${baseUrl}|${streamNonce}|${recoveryTick}`;
  const useMjpegFallback = mounted && (!canUseWs || failedWsKey === activeKey);
  const [liveBadge, setLiveBadge] = useState<{ fps: number; rttMs: number; transport: "ws" | "mjpeg" } | null>(null);

  useEffect(() => {
    if (!canUseWs || !wsUrl || failedWsKey === activeKey) return;
    const firstFrameTimeoutMs = wsUrl.startsWith("wss://")
      ? FIRST_FRAME_TIMEOUT_REMOTE_MS
      : FIRST_FRAME_TIMEOUT_LAN_MS;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let firstFrameTimer: number | null = null;
    let gotFirstFrame = false;
    let renderedFirstFrame = false;
    let failCount = 0;
    let frameTimes: number[] = [];
    let lastAckSent = performance.now();
    let lastUiUpdate = 0;
    let latestBlob: Blob | null = null;
    let latestRttMs = 0;
    let decoding = false;

    const pumpDecode = (sock: WebSocket) => {
      if (decoding || !latestBlob || cancelled || ws !== sock) return;
      const blob = latestBlob;
      const rttMs = latestRttMs;
      latestBlob = null; // single-slot drop-oldest: newer frames arriving mid-decode replace any waiting blob
      decoding = true;

      void createImageBitmap(blob)
        .then((bmp) => {
          if (cancelled || ws !== sock) {
            bmp.close();
            return;
          }
          const canvas = canvasRef.current;
          if (canvas) {
            if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
              canvas.width = bmp.width;
              canvas.height = bmp.height;
            }
            const ctx = canvas.getContext("2d", { alpha: false });
            if (ctx) {
              ctx.drawImage(bmp, 0, 0);
            }
          }
          bmp.close();

          if (!renderedFirstFrame) {
            renderedFirstFrame = true;
            setWsFrameKey(activeKey);
          }

          const tNow = performance.now();
          frameTimes.push(tNow);
          frameTimes = frameTimes.filter((t) => tNow - t <= 1200);
          if (tNow - lastUiUpdate > 350 && frameTimes.length >= 2) {
            lastUiUpdate = tNow;
            const dt = (frameTimes[frameTimes.length - 1] - frameTimes[0]) / 1000;
            const fps = dt > 0.05 ? Math.round(((frameTimes.length - 1) / dt) * 10) / 10 : 0;
            const stats = { fps, rttMs, transport: "ws" as const };
            setLiveBadge(stats);
            onStatsRef.current?.(stats);
          }
        })
        .catch(() => {
          // Ignore corrupt frame; continue draining latestBlob if a newer frame arrived
        })
        .finally(() => {
          decoding = false;
          if (!cancelled && ws === sock && latestBlob) {
            pumpDecode(sock);
          }
        });
    };

    const fallbackToMjpeg = () => {
      if (cancelled) return;
      cancelled = true;
      failCount = MAX_WS_ATTEMPTS;
      latestBlob = null;
      decoding = false;
      if (retryTimer) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (firstFrameTimer) {
        window.clearTimeout(firstFrameTimer);
        firstFrameTimer = null;
      }
      const sock = ws;
      ws = null;
      try {
        sock?.close();
      } catch {
        // ignore
      }
      setLiveBadge(null);
      setFailedWsKey(activeKey);
      onStatsRef.current?.({ fps: 0, rttMs: 0, transport: "mjpeg" });
    };

    const connect = () => {
      if (cancelled) return;
      // Reset per-connection state so reconnections never inherit stale frame timing or queued blobs
      gotFirstFrame = false;
      frameTimes = [];
      lastAckSent = performance.now();
      lastUiUpdate = 0;
      latestBlob = null;
      latestRttMs = 0;
      decoding = false;

      let sock: WebSocket;
      try {
        sock = new WebSocket(wsUrl);
        sock.binaryType = "blob";
        ws = sock;
      } catch {
        fallbackToMjpeg();
        return;
      }

      // Give remote wss:// tunnels 5.5s (3.5s on LAN ws://) before falling back to MJPEG
      if (firstFrameTimer) window.clearTimeout(firstFrameTimer);
      firstFrameTimer = window.setTimeout(() => {
        if (!cancelled && ws === sock && !gotFirstFrame) {
          fallbackToMjpeg();
        }
      }, firstFrameTimeoutMs);

      sock.onopen = () => {
        if (cancelled || ws !== sock) return;
        failCount = 0;
        lastAckSent = performance.now();
      };

      sock.onmessage = (ev) => {
        if (cancelled || ws !== sock) return;
        if (!(ev.data instanceof Blob) && !(ev.data instanceof ArrayBuffer)) return;
        if (!gotFirstFrame) {
          gotFirstFrame = true;
          if (firstFrameTimer) {
            window.clearTimeout(firstFrameTimer);
            firstFrameTimer = null;
          }
        }
        const now = performance.now();
        latestRttMs = Math.max(1, Math.round(now - lastAckSent));

        // Send "k" credit ack immediately on arrival so next frame's Wi-Fi/tunnel transit
        // overlaps with GPU createImageBitmap decode for near-zero glass-to-glass latency
        if (sock.readyState === WebSocket.OPEN) {
          lastAckSent = now;
          sock.send("k");
        }

        // Single-slot drop-oldest decode queue: newest binary frame always wins
        latestBlob = ev.data instanceof Blob ? ev.data : new Blob([ev.data], { type: "image/jpeg" });
        pumpDecode(sock);
      };

      sock.onerror = () => {
        if (ws === sock) {
          try {
            sock.close();
          } catch {
            // ignore
          }
        }
      };

      sock.onclose = () => {
        if (cancelled || ws !== sock) return;
        ws = null;
        if (firstFrameTimer) {
          window.clearTimeout(firstFrameTimer);
          firstFrameTimer = null;
        }
        setLiveBadge(null);
        failCount += 1;
        if (failCount >= MAX_WS_ATTEMPTS) {
          fallbackToMjpeg();
          return;
        }
        const delay = RETRY_DELAYS_MS[Math.min(failCount - 1, RETRY_DELAYS_MS.length - 1)];
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      latestBlob = null;
      decoding = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (firstFrameTimer) window.clearTimeout(firstFrameTimer);
      const sock = ws;
      ws = null;
      try {
        sock?.close();
      } catch {
        // ignore
      }
      setLiveBadge(null);
    };
  }, [activeKey, canUseWs, failedWsKey, wsUrl]);

  // Periodic WebSocket recovery probe while in MJPEG fallback so brief Wi-Fi drops self-heal
  useEffect(() => {
    if (!useMjpegFallback || !canUseWs || !wsUrl) return;
    const probeTimeoutMs = wsUrl.startsWith("wss://")
      ? FIRST_FRAME_TIMEOUT_REMOTE_MS
      : FIRST_FRAME_TIMEOUT_LAN_MS;
    let cancelled = false;
    let probeSock: WebSocket | null = null;
    let probeTimeout: number | null = null;
    let scheduleTimer: number | null = null;

    const cleanupProbe = () => {
      if (probeTimeout) {
        window.clearTimeout(probeTimeout);
        probeTimeout = null;
      }
      const s = probeSock;
      probeSock = null;
      try {
        s?.close();
      } catch {
        // ignore
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      scheduleTimer = window.setTimeout(runProbe, WS_RECOVERY_INTERVAL_MS);
    };

    const runProbe = () => {
      if (cancelled) return;
      cleanupProbe();
      try {
        const sock = new WebSocket(wsUrl);
        sock.binaryType = "blob";
        probeSock = sock;

        probeTimeout = window.setTimeout(() => {
          if (cancelled || probeSock !== sock) return;
          cleanupProbe();
          scheduleNext();
        }, probeTimeoutMs);

        sock.onmessage = (ev) => {
          if (cancelled || probeSock !== sock) return;
          if (!(ev.data instanceof Blob) && !(ev.data instanceof ArrayBuffer)) return;
          cleanupProbe();
          setRecoveryTick((n) => n + 1);
        };

        sock.onerror = () => {
          if (cancelled || probeSock !== sock) return;
          cleanupProbe();
          scheduleNext();
        };

        sock.onclose = () => {
          if (cancelled || probeSock !== sock) return;
          cleanupProbe();
          scheduleNext();
        };
      } catch {
        scheduleNext();
      }
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (scheduleTimer) window.clearTimeout(scheduleTimer);
      cleanupProbe();
    };
  }, [canUseWs, useMjpegFallback, wsUrl]);

  const hasFirstFrame = useMjpegFallback
    ? loadedMjpegKey === activeKey
    : wsFrameKey === activeKey;
  const showWsBadge = !useMjpegFallback && Boolean(liveBadge && liveBadge.fps > 0);
  const showMjpegBadge = useMjpegFallback && hasFirstFrame;
  const badgeVisible = showWsBadge || showMjpegBadge;

  const loadingOverlay = !hasFirstFrame && (
    <div
      role="status"
      aria-live="polite"
      className="lg-shimmer pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#04090d]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(64%_58%_at_50%_46%,rgba(2,151,222,0.12)_0%,rgba(4,9,13,0.45)_62%,rgba(2,7,10,0.88)_100%)]"
      />
      <div className="relative z-10 flex flex-col items-center gap-2.5">
        <div
          aria-hidden="true"
          className="relative flex size-11 items-center justify-center rounded-full border border-white/[0.14] bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_28px_-10px_rgba(0,0,0,0.8)] backdrop-blur-md"
        >
          <span className="lg-live-pulse size-2 rounded-full bg-brand" />
          <span className="pointer-events-none absolute inset-1.5 rounded-full border border-white/[0.08]" />
        </div>
        <span className="lg-pill inline-flex items-center gap-1.5 rounded-full border-white/[0.14] bg-[#04090d]/72 px-3 py-1 font-mono text-[10.5px] font-semibold tracking-[0.06em] text-ink-2">
          {useMjpegFallback ? "CONNECTING MJPEG STREAM…" : "CONNECTING OPTICAL FEED…"}
        </span>
      </div>
    </div>
  );

  const telemetryBadge = (
    <span
      aria-hidden={!badgeVisible}
      className={cn(
        "lg-pill pointer-events-none absolute right-3.5 top-3.5 z-20 inline-flex items-center gap-1.5 rounded-full border bg-[#04090d]/78 px-2.5 py-1 font-mono text-[10.5px] font-semibold tracking-[0.03em] tabular-nums will-change-[transform,opacity] transition-[opacity,transform] duration-[240ms] ease-out motion-reduce:transition-none",
        useMjpegFallback
          ? "border-[#38bdf8]/40 text-[#7dd3fc]"
          : "border-[#3dbe8b]/40 text-[#7ee8be]",
        badgeVisible ? "scale-100 opacity-100" : "scale-95 opacity-0",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-1.5 shrink-0 rounded-full",
          badgeVisible && "lg-live-pulse",
          useMjpegFallback ? "bg-[#38bdf8]" : "bg-ok",
        )}
      />
      {useMjpegFallback
        ? "LIVE MJPEG"
        : showWsBadge && liveBadge
          ? `ZERO-LAG WS · ${liveBadge.fps.toFixed(0)} FPS · ${liveBadge.rttMs} ms`
          : "ZERO-LAG WS"}
    </span>
  );

  if (useMjpegFallback) {
    return (
      <div className={cn("relative isolate h-full w-full overflow-hidden bg-[#02070a]", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${baseUrl}/api/stream.mjpg?n=${streamNonce}`}
          alt="Live camera feed from Arduino UNO Q"
          decoding="async"
          loading="eager"
          fetchPriority="high"
          onLoad={() => setLoadedMjpegKey(activeKey)}
          className={cn("h-full w-full", objectFit === "cover" ? "object-cover" : "object-contain")}
        />
        {loadingOverlay}
        {telemetryBadge}
      </div>
    );
  }

  return (
    <div className={cn("relative isolate h-full w-full overflow-hidden bg-[#02070a]", className)}>
      <canvas
        ref={canvasRef}
        className={cn("h-full w-full", objectFit === "cover" ? "object-cover" : "object-contain")}
      />
      {loadingOverlay}
      {telemetryBadge}
    </div>
  );
}
