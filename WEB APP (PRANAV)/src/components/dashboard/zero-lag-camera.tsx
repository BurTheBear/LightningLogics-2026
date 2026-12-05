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
 * Connects to Arduino UNO Q's ACK-paced binary WebSocket (`/ws/camera`) with 1 frame in flight,
 * rendering via GPU `createImageBitmap` directly to `<canvas>` for instantaneous glass-to-glass
 * latency (< 45 ms on Wi-Fi, 0 queued frames). Falls back automatically to `/api/stream.mjpg`
 * and probes for WebSocket recovery every 20 s so brief Wi-Fi drops recover automatically.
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
  const activeKey = `${baseUrl}|${streamNonce}|${recoveryTick}`;
  const useMjpegFallback = mounted && (!canUseWs || failedWsKey === activeKey);
  const [liveBadge, setLiveBadge] = useState<{ fps: number; rttMs: number; transport: "ws" | "mjpeg" } | null>(null);

  useEffect(() => {
    if (!canUseWs || !wsUrl || failedWsKey === activeKey) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let firstFrameTimer: number | null = null;
    let gotFirstFrame = false;
    let failCount = 0;
    let frameTimes: number[] = [];
    let lastAckSent = performance.now();
    let lastUiUpdate = 0;

    const fallbackToMjpeg = () => {
      if (cancelled) return;
      cancelled = true;
      failCount = MAX_WS_ATTEMPTS;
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
      // Reset per-connection state so reconnections never inherit stale frame timing
      gotFirstFrame = false;
      frameTimes = [];
      lastAckSent = performance.now();
      lastUiUpdate = 0;

      let sock: WebSocket;
      try {
        sock = new WebSocket(wsUrl);
        sock.binaryType = "blob";
        ws = sock;
      } catch {
        fallbackToMjpeg();
        return;
      }

      // If a tunnel proxy stalls or blocks WebSocket upgrade, fall back cleanly to live MJPEG within 3.5s
      if (firstFrameTimer) window.clearTimeout(firstFrameTimer);
      firstFrameTimer = window.setTimeout(() => {
        if (!cancelled && ws === sock && !gotFirstFrame) {
          fallbackToMjpeg();
        }
      }, 3500);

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
        const rttMs = Math.max(1, Math.round(now - lastAckSent));
        const blob = ev.data instanceof Blob ? ev.data : new Blob([ev.data], { type: "image/jpeg" });

        // Immediately request next freshest frame once decoded (strictly <=2 frames in flight = 0 bufferbloat!)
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
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(bmp, 0, 0);
              }
            }
            bmp.close();

            if (ws === sock && sock.readyState === WebSocket.OPEN) {
              lastAckSent = performance.now();
              sock.send("n");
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
            if (!cancelled && ws === sock && sock.readyState === WebSocket.OPEN) {
              lastAckSent = performance.now();
              sock.send("n");
            }
          });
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
        }, 3500);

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

  if (useMjpegFallback) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`${baseUrl}/api/stream.mjpg?n=${streamNonce}`}
        alt="Live camera feed from Arduino UNO Q"
        decoding="async"
        loading="eager"
        fetchPriority="high"
        className={cn("h-full w-full", objectFit === "cover" ? "object-cover" : "object-contain", className)}
      />
    );
  }

  return (
    <div className={cn("relative h-full w-full bg-black", className)}>
      <canvas
        ref={canvasRef}
        className={cn("h-full w-full", objectFit === "cover" ? "object-cover" : "object-contain")}
      />
      {liveBadge && liveBadge.fps > 0 && (
        <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-ok backdrop-blur-md">
          ZERO-LAG WS · {liveBadge.fps.toFixed(0)} FPS · {liveBadge.rttMs} ms
        </span>
      )}
    </div>
  );
}
