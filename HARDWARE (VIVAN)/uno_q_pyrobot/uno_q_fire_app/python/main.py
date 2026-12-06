# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
# SPDX-License-Identifier: MPL-2.0
"""PyroBot Fire Vision — On-Device Local AI Fire Detection & Robot Movement Guidance.

Runs natively inside Arduino App Lab on the Qualcomm Arduino UNO Q (ARM64 Linux MPU)
and drives the STM32U585 MCU via Arduino_RouterBridge.

Features:
  - Runs custom trained PyroBot ONNX models locally on UNO Q:
      * Fire model (yolo11s_fire.onnx / yolo11m_fire_v5.onnx):
          0: dangerous_fire, 1: safe_candle_or_flame, 2: smoke
      * Obstacle/person model (yolo11s_obstacles.onnx):
          0: person, 1: furniture_obstacle, 2: kitchen_appliance, 3: dynamic_pet
  - Supports hot-swapping & uploading local .onnx models directly onto the UNO Q.
  - Supports BOTH:
      1. Live USB webcam plugged into the PC (pushed over USB via pyrobot_unoq_bridge.py)
      2. USB webcam plugged directly into the UNO Q (/dev/video2+, auto-detected)
  - Computes real-time robot movement guidance (bearing, 0.27 ft standoff distance,
    differential-drive L/R wheel %, passive AEGIS-DRAG floor-dragging fire blanket
    mode with ZERO arm motors) and forwards drive/alert/E-STOP commands to STM32U585 via Bridge.
  - Emits AGENTS.md §5 / ROBOT-LINK.md compatible detection & navigation JSON events.
"""

from __future__ import annotations

import ast
import asyncio
try:
    import fcntl
except ImportError:  # Windows host testing
    fcntl = None  # type: ignore[assignment]
import glob
import json
import math
import os
import re
import struct
import subprocess
import threading
import time
from datetime import datetime, UTC
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import File, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

from arduino.app_bricks.web_ui import WebUI
from arduino.app_utils import App, Bridge

try:
    import onnxruntime as ort  # type: ignore
except Exception:
    ort = None

APP_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = APP_DIR / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# Global 70% CPU resource cap across OpenCV & ONNX Runtime workers
CPU_USAGE_CAP_FRAC = 0.70
CPU_THREAD_CAP = max(1, int((os.cpu_count() or 4) * CPU_USAGE_CAP_FRAC))
try:
    cv2.setNumThreads(CPU_THREAD_CAP)
except Exception:
    pass

DEFAULT_MODEL = os.environ.get("PYRO_AI_MODEL", os.environ.get("PYRO_FIRE_MODEL", "PyroBot-Fire-Spotter-YOLO26n.onnx")).strip()
DEFAULT_OBSTACLE_MODEL = os.environ.get("PYRO_OBSTACLE_MODEL", "yolo11s_obstacles_v5.onnx").strip()
# Only load optional scene verifier if explicitly requested via PYRO_VERIFIER_MODEL (avoids false alarms on red LEDs & cuts CPU lag)
DEFAULT_VERIFIER_MODEL = os.environ.get("PYRO_VERIFIER_MODEL", "").strip()
DEFAULT_CONFIDENCE = float(os.environ.get("PYRO_CONFIDENCE", "0.10"))
DEFAULT_OBSTACLE_CONF = float(os.environ.get("PYRO_OBSTACLE_CONF", "0.40"))
AUTO_DEPLOY_THRESHOLD = float(os.environ.get("PYRO_DEPLOY_THRESHOLD", "0.10"))
SMOKE_MIN_CONFIDENCE = 0.50  # Ignore <50% smoke noise when fire threshold is at 10% so robot NEVER spins on false smoke!
FIRE_CONFIRM_SECONDS = float(os.environ.get("PYRO_FIRE_CONFIRM_SECONDS", "0.0"))
FIRE_CONFIRM_GRACE_SECONDS = 1.2

# --- Telegram alerts -------------------------------------------------------
# Confirmed fires and E-STOPs go to the "PyroBot Alerts" Telegram group via the
# website's /api/telegram-alert (which holds the bot token). Off unless an alert
# key is set: env PYRO_ALERT_KEY, or pyro_telegram.json next to this file
# (copy of WEB APP (PRANAV)/.pyro-telegram.json, git-ignored).
# Contract: WEB APP (PRANAV)/AI ASSISTANT (ABHI)/telegram/TELEGRAM-ALERTS.md
def _load_telegram_config() -> tuple[str, str]:
    cfg: dict[str, Any] = {}
    try:
        cfg = json.loads((Path(__file__).resolve().parent / "pyro_telegram.json").read_text())
    except Exception:
        pass
    key = os.environ.get("PYRO_ALERT_KEY", "") or str(cfg.get("alertKey", ""))
    url = os.environ.get("PYRO_TELEGRAM_URL", "") or str(cfg.get("url", "")) or "https://pyrobot.pages.dev/api/telegram-alert"
    return key.strip(), url.strip()


TELEGRAM_ALERT_KEY, TELEGRAM_ALERT_URL = _load_telegram_config()
_telegram_last_sent: dict[str, float] = {}


def send_telegram_alert(level: str, title: str, detail: str = "", confidence: float | None = None, zone: str = "") -> None:
    """Fire-and-forget: never blocks or crashes the vision loop. Same alert at most once per 30 s."""
    if not TELEGRAM_ALERT_KEY:
        return
    now = time.monotonic()
    if now - _telegram_last_sent.get(level + title, -1e9) < 30.0:
        return
    _telegram_last_sent[level + title] = now
    alert = {"level": level, "title": title, "detail": detail, "zone": zone, "timestamp": _utc_now(), "autonomous": True}
    if confidence is not None:
        alert["confidence"] = float(confidence)

    def _post() -> None:
        import urllib.request

        try:
            req = urllib.request.Request(
                TELEGRAM_ALERT_URL,
                data=json.dumps({"alert": alert}).encode(),
                # Cloudflare answers 403 to Python's default "Python-urllib" user agent, so name ourselves.
                headers={
                    "content-type": "application/json",
                    "x-pyro-alert-key": TELEGRAM_ALERT_KEY,
                    "user-agent": "PyroBot-UNO-Q/1.0",
                },
                method="POST",
            )
            urllib.request.urlopen(req, timeout=8).read()
            print(f"[telegram] alert sent: {title}")
        except Exception as exc:  # no internet etc.: the robot keeps working
            print(f"[telegram] alert not sent: {exc}")
            try:
                runtime._push_log("warning", f"Telegram alert not sent: {exc}")
            except Exception:
                pass

    threading.Thread(target=_post, daemon=True).start()
ULTRASONIC_TTL_S = 2.0
LOW_BATTERY_CUTOFF_V = 5.80  # 2.90 V/cell safe under-load 2S Li-ion floor (prevents turn sag false lockouts)
DEFAULT_ZONE = os.environ.get("PYRO_ZONE", "grill").strip()

# Exact Logitech C925e 16:9 optical geometry calibrated to the real built PyroBot car (measured from video):
#   - Logitech C925e lens height above floor: 14.5 cm (2.23x the 6.5 cm Freenove wheels)
#   - Front yellow fire blanket extends ~16.5 cm ahead of the camera lens -> stopping at exact
#     0.25 ft (7.62 cm) from camera to fire places the yellow fire blanket DIRECTLY ON TOP OF THE FIRE!
CAMERA_HFOV_DEG = 70.42
CAMERA_VFOV_DEG = 43.30
CAMERA_HEIGHT_CM = 14.5
YELLOW_BLANKET_REACH_CM = 16.5
DEPLOY_TARGET_CM = 7.62   # Exact 0.25 foot (3.00 in / 7.62 cm) from camera lens to fire -> yellow blanket on fire!
DEPLOY_MIN_CM = 6.9       # Closer than 0.226 ft (6.9 cm) -> gently back up to exact 0.25 ft (7.62 cm)
DEPLOY_MAX_CM = 8.3       # Tight 0.272 ft (8.3 cm) stop window so car settles dead-on 0.25 ft (7.62 cm)!
CENTER_DEADBAND_NORM = 0.22
PERSON_STOP_CM = 55.0

UNIFIED_DEFAULT_NAMES = {
    0: "dangerous_fire",
    1: "safe_candle_or_flame",
    2: "smoke",
    3: "person",
    4: "furniture_obstacle",
    5: "kitchen_appliance",
}
FIRE_DEFAULT_NAMES = {0: "dangerous_fire", 1: "safe_candle_or_flame", 2: "smoke"}
OBSTACLE_DEFAULT_NAMES = {0: "person", 1: "furniture_obstacle", 2: "kitchen_appliance", 3: "dynamic_pet"}


def _categorize_unified_label(label: str) -> tuple[str, str]:
    """Map any class label from a single unified ONNX model into (group, canonical_label).

    group is 'fire' or 'obstacle'. Works with whatever class names Atharv trains into the 1 model.
    """
    low = str(label or "").strip().lower().replace("-", "_").replace(" ", "_")
    if any(k in low for k in ("candle", "safe_flame", "safe_candle", "pilot", "burner", "benign")):
        return "fire", "safe_candle_or_flame"
    if any(k in low for k in ("smoke", "fume")):
        return "fire", "smoke"
    if any(k in low for k in ("fire", "flame", "blaze", "grease", "flare")):
        return "fire", "dangerous_fire"
    if any(k in low for k in ("person", "human", "chef", "people", "worker", "hand")):
        return "obstacle", "person"
    if any(k in low for k in ("pet", "dog", "cat")):
        return "obstacle", "dynamic_pet"
    if any(k in low for k in ("appliance", "stove", "oven", "fryer", "grill")):
        return "obstacle", "kitchen_appliance"
    return "obstacle", "furniture_obstacle"

# Alert state codes matching sketch/sketch.ino
ALERT_CLEAR = 0
ALERT_CANDLE_SAFE = 1
ALERT_FIRE_TRACKING = 2
ALERT_STANDOFF_HOLD = 3
ALERT_PERSON_HOLD = 4
ALERT_ESTOP = 5


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _clamp(val: float, lo: float, hi: float) -> float:
    if not math.isfinite(val):
        return max(lo, min(hi, 0.0))
    return max(lo, min(hi, val))


class _CpuBudgetPacer:
    """Adaptive CPU usage limiter targeting <= 70% total CPU without stalling motors."""

    def __init__(self, target_cap: float = CPU_USAGE_CAP_FRAC) -> None:
        self.target_cap = float(_clamp(target_cap, 0.25, 0.95))
        self._lock = threading.Lock()
        self._prev_total: int | None = None
        self._prev_idle: int | None = None
        self._last_sample_ts: float = 0.0
        self._last_util: float | None = None

    def sample_cpu_util(self) -> float | None:
        now = time.monotonic()
        with self._lock:
            if (now - self._last_sample_ts) < 0.25 and self._last_util is not None:
                return self._last_util
            try:
                with open("/proc/stat", "r", encoding="ascii") as fh:
                    first = fh.readline()
                if not first.startswith("cpu "):
                    return self._last_util
                parts = [int(x) for x in first.split()[1:]]
                if len(parts) < 4:
                    return self._last_util
                idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
                total = sum(parts)
                self._last_sample_ts = now
                if self._prev_total is not None and self._prev_idle is not None:
                    dt = total - self._prev_total
                    di = idle - self._prev_idle
                    if dt > 0:
                        self._last_util = float(_clamp(1.0 - (di / float(dt)), 0.0, 1.0))
                self._prev_total = total
                self._prev_idle = idle
                return self._last_util
            except Exception:
                return None

    def pacing_delay(self, work_s: float, base_sleep_s: float, max_sleep_s: float = 0.35) -> float:
        work = max(0.0, float(work_s))
        util = self.sample_cpu_util()
        if util is not None:
            if util > self.target_cap:
                excess = (util - self.target_cap) / max(0.05, 1.0 - self.target_cap)
                extra = work * _clamp(0.45 + excess * 1.6, 0.45, 2.2)
                return float(_clamp(base_sleep_s + extra, base_sleep_s, max_sleep_s))
            if util > (self.target_cap - 0.08):
                return float(_clamp(base_sleep_s + work * 0.25, base_sleep_s, max_sleep_s))
            return float(base_sleep_s)
        # Non-Linux fallback: gentle duty-cycle pacing for heavy bursts (> 50 ms)
        if work > 0.05:
            duty_sleep = work * ((1.0 - self.target_cap) / self.target_cap)
            return float(_clamp(max(base_sleep_s, duty_sleep), base_sleep_s, max_sleep_s))
        return float(base_sleep_s)


def _parse_names_meta(raw: str | None, fallback: dict[int, str]) -> dict[int, str]:
    if not raw:
        return dict(fallback)
    try:
        parsed = ast.literal_eval(raw)
        if isinstance(parsed, dict):
            return {int(k): str(v) for k, v in parsed.items()}
        if isinstance(parsed, list):
            return {i: str(v) for i, v in enumerate(parsed)}
    except Exception:
        pass
    return dict(fallback)


def _numpy_nms(boxes_xyxy: np.ndarray, scores: np.ndarray, iou_th: float) -> list[int]:
    """Pure-NumPy Non-Maximum Suppression (works even when OpenCV is built without cv2.dnn)."""
    if len(scores) == 0:
        return []
    x1 = boxes_xyxy[:, 0]
    y1 = boxes_xyxy[:, 1]
    x2 = boxes_xyxy[:, 2]
    y2 = boxes_xyxy[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = np.argsort(scores)[::-1]
    keep: list[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        union = areas[i] + areas[rest] - inter + 1e-6
        iou = inter / union
        order = rest[iou <= float(iou_th)]
    return keep


class OnnxYoloDetector:
    """Lightweight local YOLO11/YOLO8 ONNX detector for Arduino UNO Q (ARM64)."""

    def __init__(self, model_path: Path, default_names: dict[int, str], threads: int = 4) -> None:
        self.path = Path(model_path)
        self.name = self.path.name
        self.backend = "none"
        self.imgsz = 512
        self.end2end = False
        self.names: dict[int, str] = dict(default_names)
        self.session: Any = None
        self.input_name = "images"
        self.cv_net: Any = None
        self._lock = threading.Lock()
        self._load(threads=threads)

    def _load(self, threads: int) -> None:
        if not self.path.is_file():
            raise FileNotFoundError(f"Model file not found: {self.path}")

        if ort is not None:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = max(1, min(CPU_THREAD_CAP, int(threads)))
            opts.inter_op_num_threads = 1
            # Prevent ARM64 onnxruntime 1.28 QuickGeluFusion crash on YOLO11 SiLU layers
            opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
            opts.enable_mem_pattern = False
            opts.enable_cpu_mem_arena = False
            sess = ort.InferenceSession(str(self.path), sess_options=opts, providers=["CPUExecutionProvider"])
            inp = sess.get_inputs()[0]
            self.input_name = inp.name
            shape = inp.shape
            if len(shape) == 4 and isinstance(shape[2], int) and shape[2] > 0:
                self.imgsz = int(shape[2])
            meta = sess.get_modelmeta().custom_metadata_map or {}
            self.names = _parse_names_meta(meta.get("names"), self.names)
            self.end2end = str(meta.get("end2end", "")).strip().lower() == "true"
            self.session = sess
            self.backend = "onnxruntime"
        elif hasattr(cv2, "dnn"):
            net = cv2.dnn.readNetFromONNX(str(self.path))
            net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
            net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
            self.cv_net = net
            # Infer standard input sizes and class maps from filename when using OpenCV DNN fallback
            low_name = self.name.lower()
            if "yolo26" in low_name or "spotter" in low_name:
                self.imgsz = 416
                self.names = {0: "smoke", 1: "fire"}
            elif "yolo11s_fire" in low_name:
                self.imgsz = 512
            else:
                self.imgsz = 640
            self.backend = "opencv_dnn"
        else:
            raise RuntimeError("Neither onnxruntime nor cv2.dnn is available to load ONNX models.")

    def _letterbox(self, bgr: np.ndarray) -> tuple[np.ndarray, float, int, int]:
        h, w = bgr.shape[:2]
        size = self.imgsz
        scale = min(size / float(w), size / float(h))
        nw, nh = int(round(w * scale)), int(round(h * scale))
        resized = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_LINEAR)
        pad_x = (size - nw) // 2
        pad_y = (size - nh) // 2
        canvas = np.full((size, size, 3), 114, dtype=np.uint8)
        canvas[pad_y : pad_y + nh, pad_x : pad_x + nw] = resized
        rgb = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB)
        blob = (rgb.astype(np.float32) / 255.0).transpose(2, 0, 1)[None, ...]
        return np.ascontiguousarray(blob), scale, pad_x, pad_y

    def detect(self, bgr: np.ndarray, conf_th: float = 0.35, iou_th: float = 0.45) -> tuple[list[dict[str, Any]], float]:
        t0 = time.perf_counter()
        orig_h, orig_w = bgr.shape[:2]
        blob, scale, pad_x, pad_y = self._letterbox(bgr)

        with self._lock:
            if self.backend == "onnxruntime" and self.session is not None:
                raw = self.session.run(None, {self.input_name: blob})[0]
            elif self.backend == "opencv_dnn" and self.cv_net is not None:
                self.cv_net.setInput(blob)
                raw = self.cv_net.forward()
            else:
                return [], 0.0

        # Support YOLO26 end2end ONNX exports shaped [1, N, 6] -> [x1, y1, x2, y2, score, class_id]
        is_end2end = False
        if raw.ndim == 3 and raw.shape[0] == 1 and raw.shape[2] == 6:
            if self.end2end:
                is_end2end = True
            elif raw.shape[1] > 6:
                col4 = raw[0, :, 4]
                col5 = raw[0, :, 5]
                if (
                    np.all(np.isfinite(col5))
                    and np.all(np.abs(col5 - np.round(col5)) < 1e-3)
                    and np.all(np.isfinite(col4))
                    and np.all((col4 >= 0.0) & (col4 <= 1.0 + 1e-4))
                ):
                    is_end2end = True

        if is_end2end:
            rows = raw[0]
            confs = rows[:, 4]
            cls_ids = np.round(rows[:, 5]).astype(np.int64)
            mask = np.isfinite(confs) & (confs >= float(conf_th)) & (confs <= 1.0 + 1e-4)
            if not np.any(mask):
                return [], round((time.perf_counter() - t0) * 1000.0, 1)
            rows = rows[mask]
            confs = np.clip(confs[mask], 0.0, 1.0)
            cls_ids = cls_ids[mask]

            x1 = np.clip((rows[:, 0] - pad_x) / scale, 0, orig_w - 1)
            y1 = np.clip((rows[:, 1] - pad_y) / scale, 0, orig_h - 1)
            x2 = np.clip((rows[:, 2] - pad_x) / scale, 0, orig_w - 1)
            y2 = np.clip((rows[:, 3] - pad_y) / scale, 0, orig_h - 1)

            detections: list[dict[str, Any]] = []
            for idx in range(len(cls_ids)):
                bx1, by1, bx2, by2 = float(x1[idx]), float(y1[idx]), float(x2[idx]), float(y2[idx])
                if bx2 <= bx1 or by2 <= by1:
                    continue
                cid = int(cls_ids[idx])
                detections.append(
                    {
                        "class_id": cid,
                        "label": self.names.get(cid, f"class_{cid}"),
                        "confidence": round(float(confs[idx]), 4),
                        "bbox_xyxy": [round(bx1, 1), round(by1, 1), round(bx2, 1), round(by2, 1)],
                        "center_xy": [round((bx1 + bx2) / 2.0, 1), round((by1 + by2) / 2.0, 1)],
                        "area_ratio": round(((bx2 - bx1) * (by2 - by1)) / max(1.0, float(orig_w * orig_h)), 4),
                    }
                )
            detections.sort(key=lambda d: d["confidence"], reverse=True)
            return detections, round((time.perf_counter() - t0) * 1000.0, 1)

        arr = np.squeeze(raw, axis=0)
        # YOLO11/dense YOLO26 output shape is [4 + num_classes, num_anchors] -> transpose to [num_anchors, 4 + num_classes]
        if arr.ndim == 2 and arr.shape[0] < arr.shape[1]:
            arr = arr.T

        if arr.ndim != 2 or arr.shape[1] < 5:
            return [], (time.perf_counter() - t0) * 1000.0

        boxes_xywh = arr[:, :4]
        cls_scores = arr[:, 4:]
        # Guard argmax against NaN/Inf class scores so invalid channels never mask valid detections
        safe_scores = np.where(np.isfinite(cls_scores), cls_scores, -np.inf)
        cls_ids = np.argmax(safe_scores, axis=1)
        confs = cls_scores[np.arange(len(cls_ids)), cls_ids]

        mask = (
            np.isfinite(confs)
            & (confs >= float(conf_th))
            & (confs <= 1.0)
            & np.all(np.isfinite(boxes_xywh), axis=1)
        )
        if not np.any(mask):
            return [], round((time.perf_counter() - t0) * 1000.0, 1)

        boxes_xywh = boxes_xywh[mask]
        cls_ids = cls_ids[mask]
        confs = confs[mask]

        # Convert center xywh in letterbox coords -> original frame xyxy
        cx = (boxes_xywh[:, 0] - pad_x) / scale
        cy = (boxes_xywh[:, 1] - pad_y) / scale
        bw = boxes_xywh[:, 2] / scale
        bh = boxes_xywh[:, 3] / scale
        x1 = np.clip(cx - bw / 2.0, 0, orig_w - 1)
        y1 = np.clip(cy - bh / 2.0, 0, orig_h - 1)
        x2 = np.clip(cx + bw / 2.0, 0, orig_w - 1)
        y2 = np.clip(cy + bh / 2.0, 0, orig_h - 1)

        valid_box = (x2 > x1) & (y2 > y1)
        if not np.any(valid_box):
            return [], round((time.perf_counter() - t0) * 1000.0, 1)
        x1, y1, x2, y2 = x1[valid_box], y1[valid_box], x2[valid_box], y2[valid_box]
        cls_ids = cls_ids[valid_box]
        confs = confs[valid_box]

        # Per-class NMS via class coordinate offset so overlapping fire/smoke/person never suppress each other
        class_offset = cls_ids.astype(np.float64) * float(max(4096, orig_w + 1, orig_h + 1))
        boxes_xyxy_nms = np.stack(
            [x1 + class_offset, y1 + class_offset, x2 + class_offset, y2 + class_offset],
            axis=1,
        )
        keep = _numpy_nms(boxes_xyxy_nms, confs, iou_th)

        detections: list[dict[str, Any]] = []
        for idx in keep:
            cid = int(cls_ids[idx])
            bx1, by1, bx2, by2 = float(x1[idx]), float(y1[idx]), float(x2[idx]), float(y2[idx])
            if bx2 <= bx1 or by2 <= by1:
                continue
            detections.append(
                {
                    "class_id": cid,
                    "label": self.names.get(cid, f"class_{cid}"),
                    "confidence": round(float(confs[idx]), 4),
                    "bbox_xyxy": [round(bx1, 1), round(by1, 1), round(bx2, 1), round(by2, 1)],
                    "center_xy": [round((bx1 + bx2) / 2.0, 1), round((by1 + by2) / 2.0, 1)],
                    "area_ratio": round(((bx2 - bx1) * (by2 - by1)) / max(1.0, float(orig_w * orig_h)), 4),
                }
            )
        detections.sort(key=lambda d: d["confidence"], reverse=True)
        return detections, round((time.perf_counter() - t0) * 1000.0, 1)


def _ground_plane_distance_cm(y2: float, h: int, w: int | None = None) -> float | None:
    """
    Size-independent ground-plane contact distance from the car nose / Logitech C925e lens,
    calibrated to the real built PyroBot car (lens height H_cam = 14.5 cm, HFOV = 70.42 deg).
    """
    cy = h * 0.5
    dy = y2 - cy
    if dy <= h * 0.035:
        return None
    if w is not None and w > 0 and h > 0:
        vfov_rad = 2.0 * math.atan(math.tan(math.radians(CAMERA_HFOV_DEG * 0.5)) * (float(h) / float(w)))
    else:
        vfov_rad = math.radians(CAMERA_VFOV_DEG)
    fy = (h * 0.5) / math.tan(vfov_rad * 0.5)
    # Z_cam = H_cam * fy / dy from car nose/camera lens
    z_cm = (CAMERA_HEIGHT_CM * fy) / dy
    return float(_clamp(z_cm, 3.0, 450.0))


def _estimate_fire_standoff_cm(bbox: list[float], w: int, h: int, ultrasonic_cm: float | None = None) -> float:
    """
    Calibrated distance from the PyroBot car nose / Logitech C925e lens to the fire (in cm):
      - Real car lens height H_cam = 14.5 cm, HFOV = 70.42 deg (fx = fy ~ 906 px @ 720p).
      - Because the front yellow fire blanket extends ~16.5 cm ahead of the car nose, driving
        until car-to-fire distance reaches exact 0.27 ft (8.23 cm) places the yellow fire blanket
        DIRECTLY ON TOP OF THE FIRE to smother it while keeping the chassis safely back!
    """
    x1, y1, x2, y2 = bbox
    bw = max(8.0, x2 - x1)
    bh = max(8.0, y2 - y1)
    fx = (w * 0.5) / math.tan(math.radians(CAMERA_HFOV_DEG * 0.5))
    apparent_px = max(bw, bh * 0.85)
    size_cm = (9.5 * fx) / apparent_px
    ground_cm = _ground_plane_distance_cm(y2, h, w)

    is_large_or_close = (apparent_px / max(1.0, float(w)) >= 0.25) or (y2 >= h * 0.88)
    if is_large_or_close:
        if ground_cm is not None and ground_cm < 60.0:
            fused = min(size_cm, ground_cm)
        else:
            fused = size_cm
    elif ground_cm is not None:
        fused = 0.55 * ground_cm + 0.45 * size_cm
        if ground_cm < 60.0:
            fused = min(fused, size_cm, ground_cm)
    else:
        fused = size_cm

    cx_norm = abs(((x1 + x2) * 0.5 / max(1.0, float(w))) - 0.5) * 2.0
    if ultrasonic_cm is not None and 2.5 <= ultrasonic_cm <= 250.0 and cx_norm < 0.30:
        u_weight = 0.90 if ultrasonic_cm <= 25.0 else 0.80
        fused = u_weight * ultrasonic_cm + (1.0 - u_weight) * fused

    return round(_clamp(fused, 3.0, 350.0), 2)


def _estimate_obstacle_cm(bbox: list[float], w: int, h: int, label: str = "obstacle", ultrasonic_cm: float | None = None) -> float:
    x1, y1, x2, y2 = bbox
    bw = max(10.0, x2 - x1)
    bh = max(10.0, y2 - y1)
    fx = (w * 0.5) / math.tan(math.radians(CAMERA_HFOV_DEG * 0.5))
    if label == "person":
        ref_cm = 48.0  # Average shoulder width / visible torso span
        size_cm = (ref_cm * fx) / max(bw, bh * 0.45)
    elif label == "dynamic_pet":
        size_cm = (30.0 * fx) / max(bw, bh)
    else:
        size_cm = (42.0 * fx) / max(bw, bh * 0.85)
    ground_cm = _ground_plane_distance_cm(y2, h, w)
    fused = (0.65 * ground_cm + 0.35 * size_cm) if ground_cm is not None else size_cm
    cx_norm = abs(((x1 + x2) * 0.5 / max(1.0, float(w))) - 0.5) * 2.0
    if ultrasonic_cm is not None and 5.0 <= ultrasonic_cm <= 250.0 and cx_norm < 0.28:
        fused = 0.75 * ultrasonic_cm + (1.0 - 0.75) * fused
    return round(_clamp(fused, 10.0, 400.0), 1)


def _estimate_person_cm(bbox: list[float], w: int, h: int) -> float:
    return _estimate_obstacle_cm(bbox, w, h, label="person")


class Stm32BridgeDriver:
    """Safe wrapper around Arduino UNO Q's Arduino_RouterBridge to STM32U585."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.connected = False
        self.last_error: str | None = None
        self._last_alert: int | None = None
        self._last_drive_ts = 0.0

    def _call(self, fn: str, *args: Any) -> Any:
        with self._lock:
            try:
                res = Bridge.call(fn, *args)
                self.connected = True
                self.last_error = None
                return res
            except Exception as exc:
                self.connected = False
                self.last_error = str(exc)
                return None

    def set_drive(self, left_pct: int, right_pct: int, force: bool = False) -> bool:
        with self._lock:
            now = time.monotonic()
            is_stop = (left_pct == 0 and right_pct == 0)
            if not force and not is_stop and (now - self._last_drive_ts < 0.03):
                return self.connected
            self._last_drive_ts = now
            try:
                res = Bridge.call("set_drive", int(left_pct), int(right_pct))
                self.connected = True
                self.last_error = None
                return bool(res)
            except Exception as exc:
                self.connected = False
                self.last_error = str(exc)
                return False

    def set_alert(self, state_code: int) -> None:
        with self._lock:
            if state_code == self._last_alert:
                return
        if self._call("set_alert", int(state_code)):
            with self._lock:
                self._last_alert = state_code

    def trigger_estop(self) -> None:
        if self._call("trigger_estop"):
            with self._lock:
                self._last_alert = ALERT_ESTOP

    def clear_estop(self) -> bool:
        res = self._call("clear_estop")
        if res:
            with self._lock:
                self._last_alert = ALERT_CLEAR
        return bool(res)

    def poll_hardware_estop(self) -> bool:
        res = self._call("get_estop")
        return bool(res) if res is not None else False

    def read_battery_mv(self) -> int | None:
        res = self._call("get_battery_mv")
        try:
            mv = int(res)
            return mv if mv > 0 else None
        except Exception:
            return None

    def read_distance_cm(self) -> float | None:
        res = self._call("get_distance_cm")
        try:
            cm = float(res)
            return round(cm, 2) if 2.0 <= cm <= 320.0 else None
        except Exception:
            return None


class AtharvSceneVerifier:
    """Atharv's v5 INT8 multi-task fire/candle/smoke scene verifier (e.g. swin_small_224_v5_int8.onnx)."""

    DEFAULT_CLASSES = ["no_fire", "safe_controlled_fire", "dangerous_fire", "smoke_hazard"]
    DEFAULT_LEVELS = ["none", "candle_level", "small_contained", "medium", "severe", "smoke_only"]

    def __init__(self, model_path: Path, threads: int = 2) -> None:
        self.path = Path(model_path)
        self.name = self.path.name
        self.backend = "none"
        self.imgsz = 224
        self.mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        self.std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        self.class_names = list(self.DEFAULT_CLASSES)
        self.level_names = list(self.DEFAULT_LEVELS)
        self.input_name = "pixel_values"
        self.output_names: list[str] = []
        self.session: Any = None
        self._lock = threading.Lock()
        self._load(threads=threads)

    def _load(self, threads: int) -> None:
        if not self.path.is_file() or ort is None:
            raise FileNotFoundError(f"Verifier model unavailable: {self.path}")
        meta_path = self.path.with_suffix(".meta.json")
        if meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                self.imgsz = int(meta.get("img_size", self.imgsz))
                if isinstance(meta.get("mean"), list) and len(meta["mean"]) == 3:
                    self.mean = np.array(meta["mean"], dtype=np.float32)
                if isinstance(meta.get("std"), list) and len(meta["std"]) == 3:
                    self.std = np.array(meta["std"], dtype=np.float32)
                if isinstance(meta.get("class_names_4"), list):
                    self.class_names = [str(c) for c in meta["class_names_4"]]
                if isinstance(meta.get("fire_level_names"), list):
                    self.level_names = [str(l) for l in meta["fire_level_names"]]
            except Exception:
                pass
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(1, min(CPU_THREAD_CAP, int(threads)))
        opts.inter_op_num_threads = 1
        opts.enable_mem_pattern = False
        opts.enable_cpu_mem_arena = False
        sess = ort.InferenceSession(str(self.path), sess_options=opts, providers=["CPUExecutionProvider"])
        self.input_name = sess.get_inputs()[0].name
        self.output_names = [o.name for o in sess.get_outputs()]
        self.session = sess
        self.backend = "onnxruntime"

    def classify(self, bgr: np.ndarray) -> dict[str, Any]:
        t0 = time.perf_counter()
        rgb = cv2.cvtColor(cv2.resize(bgr, (self.imgsz, self.imgsz), interpolation=cv2.INTER_LINEAR), cv2.COLOR_BGR2RGB)
        arr = (rgb.astype(np.float32) / 255.0 - self.mean) / self.std
        tensor = np.ascontiguousarray(arr.transpose(2, 0, 1)[None, ...], dtype=np.float32)
        with self._lock:
            outs = self.session.run(None, {self.input_name: tensor})
        out_map = dict(zip(self.output_names, outs))

        def _softmax(x: np.ndarray) -> np.ndarray:
            v = x.reshape(-1).astype(np.float64)
            v = v - np.max(v)
            e = np.exp(v)
            return e / (np.sum(e) + 1e-12)

        def _sigmoid(x: np.ndarray) -> float:
            val = float(np.squeeze(x))
            return float(1.0 / (1.0 + np.exp(-np.clip(val, -40.0, 40.0))))

        p4 = _softmax(out_map.get("logits_4class", outs[0]))
        cls_idx = int(np.argmax(p4))
        scene_class = self.class_names[cls_idx] if cls_idx < len(self.class_names) else f"class_{cls_idx}"

        fire_present_prob = _sigmoid(out_map["logit_fire_present"]) if "logit_fire_present" in out_map else float(1.0 - p4[0])
        is_dangerous_prob = _sigmoid(out_map["logit_is_dangerous"]) if "logit_is_dangerous" in out_map else float(p4[2] if len(p4) > 2 else 0.0)

        fire_level = "none"
        if "logits_fire_level" in out_map:
            pl = _softmax(out_map["logits_fire_level"])
            lidx = int(np.argmax(pl))
            fire_level = self.level_names[lidx] if lidx < len(self.level_names) else f"level_{lidx}"

        return {
            "model": self.name,
            "scene_class": scene_class,
            "class_probs": {self.class_names[i]: round(float(p4[i]), 4) for i in range(min(len(self.class_names), len(p4)))},
            "fire_level": fire_level,
            "fire_present_prob": round(fire_present_prob, 4),
            "is_dangerous_prob": round(is_dangerous_prob, 4),
            "inference_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }


class NavPolicyOnnx:
    """
    Trained 2D+3D Vision-to-Control AI driving policy (pyrobot_nav_policy.onnx).
    Takes 16 real-time camera + 3D spatial corridor features and outputs physics-calibrated
    Freenove 4WD wheel velocities [left_cmd, right_cmd, deploy_gate] with embedded
    zero-velocity person-safety gating and anti-stall TT gearmotor mapping.
    """

    def __init__(self, model_path: Path) -> None:
        self.path = Path(model_path)
        self.name = self.path.name
        self.backend = "none"
        self.session = None
        self.input_name = "features"
        self._lock = threading.Lock()
        self._load()

    def _load(self) -> None:
        if not self.path.is_file():
            raise FileNotFoundError(f"Nav policy model not found: {self.path}")
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        sess = ort.InferenceSession(str(self.path), sess_options=opts, providers=["CPUExecutionProvider"])
        self.input_name = sess.get_inputs()[0].name
        self.session = sess
        self.backend = "onnxruntime"

    def predict(self, features_16: list[float]) -> tuple[float, float, float, float]:
        t0 = time.perf_counter()
        x = np.array([features_16], dtype=np.float32)
        with self._lock:
            out = self.session.run(None, {self.input_name: x})[0][0]
        ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return float(out[0]), float(out[1]), float(out[2]), ms


def _compute_spatial_3d_corridor(
    bgr: np.ndarray,
    obs_dets: list[dict[str, Any]],
    det_frame_size: tuple[int, int] | None = None,
) -> dict[str, Any]:
    """
    On-device 2D + 3D spatial corridor analyzer running directly on the Arduino UNO Q.
    Fuses HSV floor-color continuity (catches white baseboard walls, plastic bins, dark backpacks,
    chairs & pillars even when not in YOLO classes), Canny edge clutter, and Atharv's YOLO11s
    3D-projected obstacle boxes across Left / Center / Right corridors.
    """
    h, w = bgr.shape[:2]
    det_w = float(det_frame_size[0]) if (det_frame_size and det_frame_size[0] > 0) else float(w)
    det_h = float(det_frame_size[1]) if (det_frame_size and det_frame_size[1] > 0) else float(h)
    small = cv2.resize(bgr, (240, 135), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    luma = float(np.mean(gray))

    # Sample hardwood/rug floor signature right in front of the front bumper
    floor_patch = hsv[105:130, 80:160]
    med_h = float(np.median(floor_patch[:, :, 0]))
    med_s = float(np.median(floor_patch[:, :, 1]))
    med_v = float(np.median(floor_patch[:, :, 2]))

    band_hsv = hsv[12:105, :]
    edges = cv2.Canny(gray[12:105, :], 45, 130)
    dh_raw = np.abs(band_hsv[:, :, 0].astype(np.float32) - med_h)
    dh = np.minimum(dh_raw, 180.0 - dh_raw)
    ds = np.abs(band_hsv[:, :, 1].astype(np.float32) - med_s)
    dv = np.abs(band_hsv[:, :, 2].astype(np.float32) - med_v)
    non_floor = (dh > 22.0) | (ds > 48.0) | (dv > 48.0)

    top_edges = float(np.mean(edges[0:38, 40:200] > 0))
    top_nonfloor = float(np.mean(non_floor[0:42, 40:200]))

    obs_occ: list[float] = []
    for x0, x1 in ((0, 80), (80, 160), (160, 240)):
        nf = float(np.mean(non_floor[:, x0:x1]))
        ed = float(np.mean(edges[:, x0:x1] > 0))
        occ = _clamp(nf * 0.90 + ed * 2.1, 0.0, 1.0)
        obs_occ.append(occ)

    for ob in obs_dets:
        # Never freeze/block movement merely because people are visible in the room
        if ob["label"] in ("furniture_obstacle", "kitchen_appliance", "dynamic_pet"):
            ox1, oy1, ox2, oy2 = ob["bbox_xyxy"]
            ocx = ((ob["center_xy"][0] / max(1.0, det_w)) - 0.5) * 2.0
            prox = _clamp((oy2 / max(1.0, det_h) - 0.35) * 1.45, 0.0, 1.0)
            mass = _clamp(ob["area_ratio"] * 3.8 * prox, 0.0, 1.0)
            if ocx < -0.25:
                obs_occ[0] = max(obs_occ[0], mass)
            elif ocx > 0.25:
                obs_occ[2] = max(obs_occ[2], mass)
            else:
                obs_occ[1] = max(obs_occ[1], mass)

    free_l = round(_clamp(1.0 - obs_occ[0], 0.0, 1.0), 3)
    free_c = round(_clamp(1.0 - obs_occ[1], 0.0, 1.0), 3)
    free_r = round(_clamp(1.0 - obs_occ[2], 0.0, 1.0), 3)
    wall_ahead = bool(
        (top_nonfloor > 0.42 and free_c < 0.58)
        or (free_c < 0.40)
        or (top_edges > 0.085 and top_nonfloor > 0.35)
    )
    return {
        "obs_left": round(obs_occ[0], 3),
        "obs_center": round(obs_occ[1], 3),
        "obs_right": round(obs_occ[2], 3),
        "free_left": free_l,
        "free_center": free_c,
        "free_right": free_r,
        "wall_ahead": wall_ahead,
        "luma": round(luma, 1),
    }


class DualCameraTriangulator:
    """
    On-device 2D/3D Position Triangulator running natively on the Arduino UNO Q.
    - Works right now with ONLY the Car Cam (monocular 3D ray + calibrated standoff + wheel odometry).
    - Automatically upgrades to true 2-view geometric 3D ray-intersection triangulation the instant an
      External Camera (2nd USB webcam, IP/MJPEG/RTSP URL, or Wi-Fi phone/overhead frame push) connects!
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        # Robot chassis pose in world frame (meters, degrees; +X right, +Y forward, +Z up)
        self.robot_x_m: float = 0.0
        self.robot_y_m: float = 0.0
        self.robot_heading_deg: float = 0.0
        self.robot_speed_mps: float = 0.0
        self.distance_traveled_m: float = 0.0
        self.car_cam_height_m: float = 0.16
        self.car_cam_hfov_deg: float = CAMERA_HFOV_DEG
        self.car_cam_vfov_deg: float = CAMERA_VFOV_DEG

        # External camera (optional — disconnected right now, ready plug-and-play!)
        self.ext_source: str = "disconnected"
        self.ext_url: str = ""
        self.ext_connected: bool = False
        self.ext_frame_count: int = 0
        self.ext_last_frame_mono: float = 0.0
        self.ext_fps: float = 0.0
        self.ext_pose: dict[str, float] = {
            "x_m": 0.0,
            "y_m": 2.5,
            "z_m": 2.2,
            "yaw_deg": 180.0,    # Facing back toward room center
            "pitch_deg": -38.0,  # Tilted downward from ceiling/tripod mount
            "hfov_deg": 65.0,
            "vfov_deg": 40.0,
        }
        self.ext_fire_dets: list[dict[str, Any]] = []
        self.ext_fire_last_mono: float = 0.0
        self.ext_frame_size: tuple[int, int] = (1280, 720)
        self.latest_triangulation: dict[str, Any] = {
            "mode": "car_cam_monocular_triangulation",
            "fire_world_xyz_m": None,
            "fire_bearing_from_robot_deg": None,
            "fire_distance_from_robot_cm": None,
            "ray_residual_cm": None,
            "external_guided_only": False,
        }

    def reset_pose(self, x_m: float = 0.0, y_m: float = 0.0, heading_deg: float = 0.0) -> None:
        with self._lock:
            self.robot_x_m = float(x_m)
            self.robot_y_m = float(y_m)
            self.robot_heading_deg = float(heading_deg) % 360.0
            self.distance_traveled_m = 0.0

    def update_odometry(self, left_pct: float, right_pct: float, dt: float) -> None:
        """Integrate differential-drive Freenove 4WD kinematics at 20 Hz on-device."""
        if dt <= 0.0 or dt > 0.5:
            return
        # Calibrated from live floor tests: 50% PWM ~ 0.46 m/s; 75% pivot ~ 65 deg/s
        def _wheel_v(pct: float) -> float:
            if abs(pct) < 30.0:
                return 0.0
            return math.copysign(0.46 * (abs(pct) / 50.0), pct)

        vl = _wheel_v(left_pct)
        vr = _wheel_v(right_pct)
        v_lin = 0.5 * (vl + vr)
        wheelbase_m = 0.165
        omega_rad = (vl - vr) / wheelbase_m * 0.42  # Account for 4WD skid-steer lateral slip factor
        with self._lock:
            self.robot_heading_deg = (self.robot_heading_deg + math.degrees(omega_rad * dt)) % 360.0
            rad = math.radians(self.robot_heading_deg)
            dx = v_lin * math.sin(rad) * dt
            dy = v_lin * math.cos(rad) * dt
            self.robot_x_m += dx
            self.robot_y_m += dy
            self.robot_speed_mps = abs(v_lin)
            self.distance_traveled_m += abs(v_lin * dt)

    @staticmethod
    def _pixel_to_world_ray(
        cx: float,
        cy: float,
        w: int,
        h: int,
        origin_xyz: tuple[float, float, float],
        yaw_deg: float,
        pitch_deg: float,
        hfov_deg: float,
        vfov_deg: float,
    ) -> tuple[np.ndarray, np.ndarray]:
        """Convert image pixel (cx, cy) into a normalized 3D world-space ray (origin, unit_dir)."""
        nx = ((cx / max(1.0, float(w))) - 0.5) * 2.0  # -1 left .. +1 right
        ny = (0.5 - (cy / max(1.0, float(h)))) * 2.0  # +1 top .. -1 bottom
        az_local = math.radians(nx * (hfov_deg * 0.5))
        el_local = math.radians(ny * (vfov_deg * 0.5))
        # Local camera ray (+X right, +Y forward, +Z up)
        d_local = np.array(
            [
                math.sin(az_local) * math.cos(el_local),
                math.cos(az_local) * math.cos(el_local),
                math.sin(el_local),
            ],
            dtype=np.float64,
        )
        # Rotate by camera pitch around X, then yaw around Z (0 deg = +Y, +90 deg = +X)
        pr = math.radians(pitch_deg)
        cp, sp = math.cos(pr), math.sin(pr)
        d_pitch = np.array(
            [d_local[0], cp * d_local[1] - sp * d_local[2], sp * d_local[1] + cp * d_local[2]],
            dtype=np.float64,
        )
        yr = math.radians(yaw_deg)
        cyw, syw = math.cos(yr), math.sin(yr)
        d_world = np.array(
            [cyw * d_pitch[0] + syw * d_pitch[1], -syw * d_pitch[0] + cyw * d_pitch[1], d_pitch[2]],
            dtype=np.float64,
        )
        norm = float(np.linalg.norm(d_world))
        if norm > 1e-9:
            d_world = d_world / norm
        return np.array(origin_xyz, dtype=np.float64), d_world

    @staticmethod
    def intersect_rays(
        p1: np.ndarray, d1: np.ndarray, p2: np.ndarray, d2: np.ndarray
    ) -> tuple[np.ndarray, float] | None:
        """Closed-form least-squares 3D triangulation of two camera rays. Returns (xyz_m, residual_cm)."""
        w0 = p1 - p2
        a = float(np.dot(d1, d1))
        b = float(np.dot(d1, d2))
        c = float(np.dot(d2, d2))
        d = float(np.dot(d1, w0))
        e = float(np.dot(d2, w0))
        denom = a * c - b * b
        if abs(denom) < 1e-5:
            return None  # Parallel rays
        t1 = (b * e - c * d) / denom
        t2 = (a * e - b * d) / denom
        if t1 <= 0.05 or t2 <= 0.05:
            return None  # Behind one of the cameras
        q1 = p1 + t1 * d1
        q2 = p2 + t2 * d2
        mid = 0.5 * (q1 + q2)
        residual_cm = float(np.linalg.norm(q1 - q2)) * 100.0
        return mid, round(residual_cm, 1)

    def update_external_detections(
        self, fire_dets: list[dict[str, Any]], w: int, h: int, source: str = "external_cam"
    ) -> None:
        now = time.monotonic()
        with self._lock:
            if self.ext_last_frame_mono > 0:
                inst = 1.0 / max(1e-3, now - self.ext_last_frame_mono)
                self.ext_fps = inst if self.ext_fps == 0 else (0.75 * self.ext_fps + 0.25 * inst)
            self.ext_last_frame_mono = now
            self.ext_frame_count += 1
            self.ext_connected = True
            self.ext_source = source
            self.ext_frame_size = (int(w), int(h))
            self.ext_fire_dets = list(fire_dets)
            if fire_dets:
                self.ext_fire_last_mono = now

    def compute(
        self,
        car_fire_dets: list[dict[str, Any]],
        car_w: int,
        car_h: int,
    ) -> dict[str, Any]:
        """Compute triangulated 3D fire position using Car Cam + optional External Cam."""
        now = time.monotonic()
        with self._lock:
            ext_alive = self.ext_connected and (now - self.ext_last_frame_mono) < 5.0
            if not ext_alive:
                self.ext_connected = False
            rx, ry, rhead = self.robot_x_m, self.robot_y_m, self.robot_heading_deg
            rspeed = self.robot_speed_mps
            rdist = self.distance_traveled_m
            car_origin = (rx, ry, self.car_cam_height_m)
            ep = dict(self.ext_pose)
            ext_src = self.ext_source
            ext_url = self.ext_url
            ext_fps = self.ext_fps
            ext_fc = self.ext_frame_count
            ext_dets = list(self.ext_fire_dets) if (ext_alive and (now - self.ext_fire_last_mono) < 2.0) else []
            ew, eh = self.ext_frame_size

        car_danger = [d for d in car_fire_dets if d.get("label") == "dangerous_fire"]
        ext_danger = [d for d in ext_dets if d.get("label") == "dangerous_fire"]

        fire_xyz: list[float] | None = None
        bearing_deg: float | None = None
        dist_cm: float | None = None
        residual_cm: float | None = None
        mode = "dual_camera_triangulation" if ext_alive else "car_cam_monocular_triangulation"
        ext_only = False

        if car_danger and ext_danger:
            # TRUE 2-CAMERA GEOMETRIC 3D RAY TRIANGULATION!
            cd = car_danger[0]
            ed = ext_danger[0]
            p1, d1 = self._pixel_to_world_ray(
                cd["center_xy"][0], cd["center_xy"][1], car_w, car_h,
                car_origin, rhead, 0.0, self.car_cam_hfov_deg, self.car_cam_vfov_deg,
            )
            p2, d2 = self._pixel_to_world_ray(
                ed["center_xy"][0], ed["center_xy"][1], ew, eh,
                (ep["x_m"], ep["y_m"], ep["z_m"]), ep["yaw_deg"], ep["pitch_deg"], ep["hfov_deg"], ep["vfov_deg"],
            )
            hit = self.intersect_rays(p1, d1, p2, d2)
            if hit is not None:
                pt, res_cm = hit
                fire_xyz = [round(float(pt[0]), 3), round(float(pt[1]), 3), round(float(pt[2]), 3)]
                residual_cm = res_cm
                dx_w = float(pt[0]) - rx
                dy_w = float(pt[1]) - ry
                dist_cm = round(math.hypot(dx_w, dy_w) * 100.0, 1)
                world_ang = math.degrees(math.atan2(dx_w, dy_w))
                rel = ((world_ang - rhead + 180.0) % 360.0) - 180.0
                bearing_deg = round(rel, 1)

        if fire_xyz is None and car_danger:
            # Monocular Car-Cam 3D ray triangulation using calibrated standoff depth
            cd = car_danger[0]
            st_cm = float(cd.get("distance_cm") or _estimate_fire_standoff_cm(cd["bbox_xyxy"], car_w, car_h))
            p1, d1 = self._pixel_to_world_ray(
                cd["center_xy"][0], cd["center_xy"][1], car_w, car_h,
                car_origin, rhead, 0.0, self.car_cam_hfov_deg, self.car_cam_vfov_deg,
            )
            pt = p1 + (st_cm / 100.0) * d1
            fire_xyz = [round(float(pt[0]), 3), round(float(pt[1]), 3), round(max(0.0, float(pt[2])), 3)]
            dist_cm = round(st_cm, 1)
            dx_n = _clamp(((cd["center_xy"][0] / max(1.0, float(car_w))) - 0.5) * 2.0, -1.0, 1.0)
            bearing_deg = round(dx_n * (self.car_cam_hfov_deg * 0.5), 1)
        elif fire_xyz is None and ext_danger:
            # External Cam sees fire outside Car Cam FOV -> ground-plane ray intersection guides PyroBot to turn!
            ed = ext_danger[0]
            p2, d2 = self._pixel_to_world_ray(
                ed["center_xy"][0], ed["center_xy"][1], ew, eh,
                (ep["x_m"], ep["y_m"], ep["z_m"]), ep["yaw_deg"], ep["pitch_deg"], ep["hfov_deg"], ep["vfov_deg"],
            )
            if d2[2] < -0.05:
                t_g = (0.12 - p2[2]) / d2[2]
                if 0.1 < t_g < 15.0:
                    pt = p2 + t_g * d2
                    fire_xyz = [round(float(pt[0]), 3), round(float(pt[1]), 3), round(float(pt[2]), 3)]
                    dx_w = float(pt[0]) - rx
                    dy_w = float(pt[1]) - ry
                    dist_cm = round(math.hypot(dx_w, dy_w) * 100.0, 1)
                    world_ang = math.degrees(math.atan2(dx_w, dy_w))
                    rel = ((world_ang - rhead + 180.0) % 360.0) - 180.0
                    bearing_deg = round(rel, 1)
                    ext_only = True

        res = {
            "mode": mode,
            "robot_pose": {
                "x_m": round(rx, 3),
                "y_m": round(ry, 3),
                "heading_deg": round(rhead, 1),
                "speed_mps": round(rspeed, 2),
                "distance_traveled_m": round(rdist, 2),
            },
            "external_camera": {
                "connected": ext_alive,
                "source": ext_src if ext_alive else "not_connected (ready for 2nd USB / IP / Wi-Fi cam)",
                "url": ext_url,
                "fps": round(ext_fps, 1) if ext_alive else 0.0,
                "frame_count": ext_fc,
                "pose": ep,
            },
            "fire_world_xyz_m": fire_xyz,
            "fire_bearing_from_robot_deg": bearing_deg,
            "fire_distance_from_robot_cm": dist_cm,
            "ray_residual_cm": residual_cm,
            "external_guided_only": ext_only,
        }
        with self._lock:
            self.latest_triangulation = res
        return res


_PATROL_GUARD_ACTIONS = frozenset({
    "PATROL_CLEAR",
    "AI_PATROL_CRUISE",
    "AI_ESCAPE_REVERSE",
    "AI_PIVOT_LEFT",
    "AI_PIVOT_RIGHT",
    "AI_AVOID_LEFT",
    "AI_AVOID_RIGHT",
    "AI_DARK_LENS_HOLD",
})
MAX_MODEL_UPLOAD_BYTES = 120 * 1024 * 1024


def _clone_det(d: dict[str, Any]) -> dict[str, Any]:
    """Deep-copy detection dict including nested bbox_xyxy / center_xy lists."""
    out = dict(d)
    if isinstance(out.get("bbox_xyxy"), list):
        out["bbox_xyxy"] = list(out["bbox_xyxy"])
    if isinstance(out.get("center_xy"), list):
        out["center_xy"] = list(out["center_xy"])
    return out


def _sorted_video_devices() -> list[str]:
    """Return /dev/video* paths sorted numerically (video2 before video10)."""
    def _key(path: str) -> tuple[int, str]:
        m = re.search(r"(\d+)$", path)
        return (int(m.group(1)) if m else 999999, path)
    return sorted(glob.glob("/dev/video*"), key=_key)


class PyroBotVisionRuntime:
    """Coordinates local ONNX models, camera inputs, movement planner, and STM32 Bridge."""

    def __init__(self, start_threads: bool | None = None) -> None:
        self._lock = threading.RLock()
        self._stop_event = threading.Event()
        self.stm32 = Stm32BridgeDriver()
        self.triangulator = DualCameraTriangulator()

        self.fire_detector: OnnxYoloDetector | None = None
        self.obstacle_detector: OnnxYoloDetector | None = None
        self.scene_verifier: AtharvSceneVerifier | None = None
        self.nav_policy: NavPolicyOnnx | None = None
        self.last_policy_ms: float = 0.0
        self.latest_spatial_3d: dict[str, float] = {
            "obs_left": 0.0,
            "obs_center": 0.0,
            "obs_right": 0.0,
            "free_left": 1.0,
            "free_center": 1.0,
            "free_right": 1.0,
        }
        self.latest_ultrasonic_cm: float | None = None
        self._ultrasonic_last_ts: float = 0.0
        self._prev_ai_lr: tuple[float, float] = (0.0, 0.0)
        self.model_error: str | None = None
        self._manual_drive_until = 0.0
        self._manual_drive_lr = (0, 0)
        self._ai_pulse_until = 0.0
        self._active_primary_dev: str | None = None
        self._probing_primary_dev: str | None = None
        self._primary_cam_ready = threading.Event()
        self._estop_op_lock = threading.Lock()
        self._battery_poll_thread: threading.Thread | None = None

        self.conf_threshold = DEFAULT_CONFIDENCE
        self.obstacle_threshold = DEFAULT_OBSTACLE_CONF
        self.deploy_threshold = AUTO_DEPLOY_THRESHOLD
        self.fire_confirm_seconds = FIRE_CONFIRM_SECONDS
        self._fire_confirmed_since: float | None = None
        self._last_fire_seen_mono: float = 0.0
        self._close_fire_approach_mono: float = 0.0
        self._smother_glide_until: float = 0.0
        self.fire_hold_seconds: float = 0.0
        self.zone = DEFAULT_ZONE
        self.speed_limit = 0.68
        self.motors_armed = True
        self.auto_patrol = False
        # On-device autonomous wall/stall escape state machine (runs 100% locally on UNO Q!)
        self._prev_motion_gray: np.ndarray | None = None
        self._ai_prev_motion_gray: np.ndarray | None = None
        self._stall_frames: int = 0
        self._escape_rev_until: float = 0.0
        self._escape_piv_until: float = 0.0
        self._escape_dir: int = 1  # -1 = left pivot, +1 = right pivot
        self._active_control_id: int | None = None
        self._control_seq: int = 0
        self.manual_stop = False
        self._estop_clear_seq: int = 0
        self._last_fire_dets_cache: list[dict[str, Any]] = []
        self._last_fire_dets_mono: float = 0.0
        self._models_cache: list[tuple[str, str, float]] = []
        self._models_cache_ts: float = 0.0
        self._models_cache_lock = threading.Lock()
        self._cpu_pacer = _CpuBudgetPacer(target_cap=CPU_USAGE_CAP_FRAC)

        self.camera_source = "waiting_for_webcam"
        self.frame_count = 0
        self.last_frame_ts = 0.0
        self.fps = 0.0
        self.last_fire_ms = 0.0
        self.last_obstacle_ms = 0.0
        self.last_verifier_ms = 0.0
        self.latest_scene_verifier: dict[str, Any] | None = None
        self._battery_cache: dict[str, Any] = {
            "measured": False,
            "percent": None,
            "voltage_v": None,
            "source": "checking",
            "status": "unknown",
            "low_battery": False,
            "note": "Tap Check Battery (reads Freenove onboard 2S divider on A0)",
        }
        self._battery_last_ts = 0.0
        self._last_low_bat_warn_ts = 0.0
        self.latest_annotated_jpg: bytes | None = None
        self.latest_raw_jpg: bytes | None = None
        self._stream_jpg_cache: bytes | None = None
        self._stream_jpg_seq: int = -1
        self._stream_encode_lock = threading.Lock()
        self.frame_size: list[int] = [1280, 720]
        self._annotated_clients: int = 0
        self._pending_jpg: bytes | None = None
        self._pending_source: str = "usb_bridge"
        self._pending_event = threading.Event()
        self._listeners_lock = threading.Lock()
        self._stream_listeners: set[tuple[asyncio.AbstractEventLoop, asyncio.Event]] = set()
        self._frame_cond = threading.Condition()
        self._frame_seq = 0
        self.ai_count = 0
        self.latest_fire_dets: list[dict[str, Any]] = []
        self.latest_obstacle_dets: list[dict[str, Any]] = []
        self.latest_event: dict[str, Any] | None = None
        self.event_log: list[dict[str, Any]] = []
        self.latest_navigation: dict[str, Any] = {
            "action": "WAITING_FOR_CAMERA",
            "arrow": "•",
            "direction_text": "Waiting for live webcam frames (USB bridge or UNO Q USB camera)...",
            "throttle": 0.0,
            "steer": 0.0,
            "motor_left_pct": 0,
            "motor_right_pct": 0,
            "bearing_deg": 0.0,
            "dx_norm": 0.0,
            "standoff_cm": None,
            "target_standoff_cm": DEPLOY_TARGET_CM,
            "person_clear": True,
            "obstacle_blocking": False,
            "ready_to_deploy": False,
            "standoff_locked": False,
            "passive_drag_mode": True,
            "is_dangerous_fire": False,
            "confidence": 0.0,
            "timestamp": _utc_now(),
        }

        self._target_ai_lr: tuple[int, int] = (0, 0)
        self._smooth_lr: list[float] = [0.0, 0.0]
        self._latest_async_obs_dets: list[dict[str, Any]] = []
        self._obs_pending_jpg: bytes | None = None
        self._obs_event = threading.Event()
        self._fast_guard_ms: float = 0.0
        self._bg_threads: list[threading.Thread] = []
        self._load_initial_models()
        self.stm32.poll_hardware_estop()
        should_start = (
            start_threads
            if start_threads is not None
            else os.environ.get("PYRO_DISABLE_BG_THREADS", "0") != "1"
        )
        if should_start:
            for target in (
                self._fast_vision_guard_loop,
                self._ai_worker_loop,
                self._obstacle_worker_loop,
                self._motor_control_loop,
                self._battery_poll_loop,
            ):
                t = threading.Thread(target=target, daemon=True)
                if target == self._battery_poll_loop:
                    self._battery_poll_thread = t
                t.start()
                self._bg_threads.append(t)

    def stop(self) -> None:
        """Cleanly stop background worker threads (used during shutdown & unit test teardown)."""
        self._stop_event.set()
        self._primary_cam_ready.set()
        self._pending_event.set()
        self._obs_event.set()
        with self._frame_cond:
            self._frame_cond.notify_all()
        for t in self._bg_threads:
            if t.is_alive() and t is not threading.current_thread():
                t.join(timeout=0.5)
        self._bg_threads.clear()

    def _fresh_ultrasonic_cm(self) -> float | None:
        now = time.monotonic()
        with self._lock:
            if self.latest_ultrasonic_cm is not None and (now - self._ultrasonic_last_ts) <= ULTRASONIC_TTL_S:
                return float(self.latest_ultrasonic_cm)
            return None

    def _warn_low_battery_cutoff(self, voltage_v: float, context: str) -> None:
        now = time.monotonic()
        should_log = False
        with self._lock:
            if (now - self._last_low_bat_warn_ts) >= 5.0:
                self._last_low_bat_warn_ts = now
                should_log = True
        if should_log:
            msg = f"LOW BATTERY CUTOFF ({voltage_v:.2f}V < {LOW_BATTERY_CUTOFF_V:.2f}V) — motors halted during {context}."
            print(f"[pyrobot][WARN] {msg}", flush=True)
            self._push_log("estop", msg)

    def apply_manual_safety_guards(self, left_pct: int, right_pct: int) -> tuple[int, int]:
        """Enforce HC-SR04 front ultrasonic (<26 cm) & under-load low-battery (<5.80 V) guards on manual drive."""
        u_cm = self._fresh_ultrasonic_cm()
        with self._lock:
            bat_measured = bool(self._battery_cache.get("measured"))
            bat_v = self._battery_cache.get("voltage_v")
        if u_cm is not None and u_cm < 26.0 and left_pct > 0 and right_pct > 0:
            return 0, 0
        if bat_measured and bat_v is not None and float(bat_v) < LOW_BATTERY_CUTOFF_V:
            if left_pct != 0 or right_pct != 0:
                self._warn_low_battery_cutoff(float(bat_v), "manual drive")
            return 0, 0
        return left_pct, right_pct

    def _fast_vision_guard_loop(self) -> None:
        """
        Dedicated 12-15 Hz real-time OpenCV wall/obstacle/stall reflex loop on UNO Q.
        Uses IMREAD_REDUCED_COLOR_4 (320x180 libjpeg DCT decode = 8x faster than 720p) so
        the 60 FPS HD camera feed NEVER drops frames even while the robot is moving fast!
        """
        try:
            os.nice(6)
        except Exception:
            pass
        last_seq = 0
        while not self._stop_event.is_set():
            work_s = 0.0
            try:
                seq, raw_jpg = self.wait_next_frame(last_seq, annotated=False, timeout=0.25)
                if self._stop_event.is_set():
                    break
                if raw_jpg is None or seq == last_seq:
                    self._stop_event.wait(0.03)
                    continue
                last_seq = seq
                t0 = time.perf_counter()
                arr = np.frombuffer(raw_jpg, dtype=np.uint8)
                bgr = cv2.imdecode(arr, cv2.IMREAD_REDUCED_COLOR_4)
                if bgr is None:
                    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                if bgr is None:
                    continue
                with self._lock:
                    obs_dets = [_clone_det(d) for d in self._latest_async_obs_dets]
                    fw = int(self.frame_size[0] or (bgr.shape[1] * 4))
                    fh = int(self.frame_size[1] or (bgr.shape[0] * 4))
                u_cm_raw = self._fresh_ultrasonic_cm()
                sp = _compute_spatial_3d_corridor(bgr, obs_dets, det_frame_size=(fw, fh))
                g_small = cv2.cvtColor(cv2.resize(bgr, (120, 68), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
                mdiff = (
                    float(np.mean(cv2.absdiff(g_small, self._prev_motion_gray)))
                    if self._prev_motion_gray is not None
                    else 10.0
                )
                self._prev_motion_gray = g_small
                sp["motion_diff"] = round(mdiff, 2)
                if u_cm_raw is not None:
                    u_cm = float(u_cm_raw)
                    sp["ultrasonic_cm"] = u_cm
                    if u_cm < 90.0:
                        u_occ = _clamp((90.0 - u_cm) / 65.0, 0.0, 1.0)
                        sp["obs_center"] = round(max(float(sp["obs_center"]), u_occ), 3)
                        sp["free_center"] = round(_clamp(1.0 - float(sp["obs_center"]), 0.0, 1.0), 3)
                else:
                    sp["ultrasonic_cm"] = None
                sp["front_clearance_cm"] = round(_clamp(35.0 + float(sp["free_center"]) * 215.0, 25.0, 250.0), 1)
                work_s = time.perf_counter() - t0
                self._fast_guard_ms = round(work_s * 1000.0, 1)

                with self._lock:
                    self.latest_spatial_3d = sp
                    patrol_on = self.auto_patrol and self.motors_armed and not self.manual_stop
                    cur_action = str(self.latest_navigation.get("action") or "")
                    has_fire_or_hazard = (
                        bool(self.latest_navigation.get("is_dangerous_fire"))
                        or bool(self.latest_fire_dets)
                        or (cur_action not in _PATROL_GUARD_ACTIONS)
                    )
                    cur_l, cur_r = self._target_ai_lr

                if patrol_on and not has_fire_or_hazard:
                    with self._lock:
                        if cur_l > 25 and cur_r > 25 and mdiff < 1.35:
                            self._stall_frames += 1
                        else:
                            self._stall_frames = 0
                    # Recompute patrol steering at full 15 Hz in full-res coords (never freezes for people!)
                    nav_fast = self._compute_navigation([], obs_dets, fw, fh, spatial_3d=sp)
                    nav_fast["spatial_3d"] = sp
                    nav_fast["triangulation"] = dict(self.triangulator.latest_triangulation)
                    nav_fast["policy_model"] = self.nav_policy.name if self.nav_policy else None
                    nav_fast["policy_ms"] = self.last_policy_ms
                    # Re-check under lock so fire/candle/smoke/E-STOP updates from AI worker are NEVER overwritten
                    with self._lock:
                        still_patrol = self.auto_patrol and self.motors_armed and not self.manual_stop
                        latest_action = str(self.latest_navigation.get("action") or "")
                        still_clear = (
                            not bool(self.latest_navigation.get("is_dangerous_fire"))
                            and not bool(self.latest_fire_dets)
                            and (latest_action in _PATROL_GUARD_ACTIONS)
                        )
                        if still_patrol and still_clear:
                            self._target_ai_lr = (int(nav_fast["motor_left_pct"]), int(nav_fast["motor_right_pct"]))
                            self.latest_navigation = nav_fast
                with self._lock:
                    patrol_active = self.auto_patrol and self.motors_armed and not self.manual_stop
            except Exception:
                patrol_active = False
            base_wait = 0.08 if patrol_active else 0.25
            self._stop_event.wait(self._cpu_pacer.pacing_delay(work_s, base_wait, max_sleep_s=0.35))

    def get_stream_jpg(self, annotated: bool = False, hq: bool = False) -> tuple[int, bytes | None]:
        """
        Return the raw JPEG zero-copy directly whenever <= 95 KB (eliminates 15-25 ms per-frame
        decode/re-encode CPU latency), falling back to a cached reduced JPEG only for huge frames.
        """
        with self._lock:
            seq = self._frame_seq
            raw = self.latest_raw_jpg
            ann = self.latest_annotated_jpg
        if annotated:
            return seq, ann or raw
        if not raw:
            return seq, ann
        if hq or (len(raw) <= 95_000 and raw[:2] == b"\xff\xd8"):
            return seq, raw
        with self._stream_encode_lock:
            if self._stream_jpg_seq == seq and self._stream_jpg_cache is not None:
                return seq, self._stream_jpg_cache
            try:
                arr = np.frombuffer(raw, dtype=np.uint8)
                half = cv2.imdecode(arr, cv2.IMREAD_REDUCED_COLOR_2)
                if half is not None:
                    ok, buf = cv2.imencode(".jpg", half, [int(cv2.IMWRITE_JPEG_QUALITY), 64])
                    if ok:
                        out = buf.tobytes()
                        self._stream_jpg_cache = out
                        self._stream_jpg_seq = seq
                        return seq, out
            except Exception:
                pass
        return seq, raw

    def _obstacle_worker_loop(self) -> None:
        """
        Runs Atharv's YOLO11s obstacle/person detector (1 thread, nice 12) continuously back-to-back
        (0.12 s cadence) whenever clear so people & obstacles update fast, while yielding 0.6 s
        during active fire emergencies so fire pursuit gets 100% of the 2-thread CPU budget!
        """
        try:
            os.nice(12)
        except Exception:
            pass
        while not self._stop_event.is_set():
            self._obs_event.wait(timeout=0.5)
            self._obs_event.clear()
            if self._stop_event.is_set():
                break
            with self._lock:
                fire_active = bool(self.latest_navigation.get("is_dangerous_fire"))
                if fire_active:
                    self._obs_pending_jpg = None
                    raw_jpg = None
                    obs_det = None
                    obs_th = self.obstacle_threshold
                else:
                    raw_jpg = self._obs_pending_jpg
                    self._obs_pending_jpg = None
                    obs_det = self.obstacle_detector
                    obs_th = self.obstacle_threshold
            if fire_active:
                self._stop_event.wait(0.6)
                continue
            if raw_jpg is None or obs_det is None:
                continue
            work_s = 0.0
            try:
                t_obs0 = time.perf_counter()
                arr = np.frombuffer(raw_jpg, dtype=np.uint8)
                bgr = cv2.imdecode(arr, cv2.IMREAD_REDUCED_COLOR_2)
                if bgr is None:
                    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                if bgr is not None:
                    h, w = bgr.shape[:2]
                    with self._lock:
                        fw, fh = self.frame_size[0] or w, self.frame_size[1] or h
                    sx, sy = float(fw) / max(1.0, float(w)), float(fh) / max(1.0, float(h))
                    u_cm_live = self._fresh_ultrasonic_cm()
                    dets, obs_ms = obs_det.detect(bgr, conf_th=obs_th)
                    for ob in dets:
                        x1, y1, x2, y2 = ob["bbox_xyxy"]
                        ob["bbox_xyxy"] = [round(x1 * sx, 1), round(y1 * sy, 1), round(x2 * sx, 1), round(y2 * sy, 1)]
                        ob["center_xy"] = [round(ob["center_xy"][0] * sx, 1), round(ob["center_xy"][1] * sy, 1)]
                        d_cm = _estimate_obstacle_cm(ob["bbox_xyxy"], fw, fh, label=ob.get("label", "obstacle"), ultrasonic_cm=u_cm_live)
                        ob["distance_cm"] = d_cm
                        ob["distance_ft"] = round(d_cm / 30.48, 2)
                    with self._lock:
                        if self.obstacle_detector is obs_det:
                            self._latest_async_obs_dets = [_clone_det(ob) for ob in dets]
                            self.latest_obstacle_dets = [_clone_det(ob) for ob in dets]
                            if obs_ms > 0:
                                self.last_obstacle_ms = round(float(obs_ms), 1)
                work_s = time.perf_counter() - t_obs0
            except Exception:
                pass
            with self._lock:
                fire_now = bool(self.latest_navigation.get("is_dangerous_fire"))
            if fire_now:
                self._stop_event.wait(1.0)
            else:
                # Pace heavy 640px obstacle model (yolo11s ~4-5s on Cortex-A53) so camera (60 FPS) & fire AI stay instant!
                self._stop_event.wait(self._cpu_pacer.pacing_delay(work_s, 1.8, max_sleep_s=3.5))

    def _battery_poll_loop(self) -> None:
        """Low-priority background battery monitor (every 4.5s) so 20 Hz motor heartbeats never stall."""
        try:
            os.nice(15)
        except Exception:
            pass
        while not self._stop_event.is_set():
            try:
                self.read_battery_status(force=True)
            except Exception:
                pass
            self._stop_event.wait(4.5)

    def _motor_control_loop(self) -> None:
        """
        Dedicated 20 Hz continuous STM32 motor heartbeat on the Arduino UNO Q.
        Feeds smooth, zero-jerk wheel speeds directly to STM32U585 every 50 ms so
        Atharv's local AI models drive the car continuously without ever hitting the
        650 ms dead-man watchdog or stopping every few inches between inference frames.
        """
        MAX_STEP = 14.0  # Smooth slew limit per 50 ms tick (zero wheel jerk)
        prev_tick = time.monotonic()
        while not self._stop_event.is_set():
            try:
                now = time.monotonic()
                dt = _clamp(now - prev_tick, 0.01, 0.25)
                prev_tick = now
                with self._lock:
                    estop = self.manual_stop
                    armed = self.motors_armed
                    manual_active = now < self._manual_drive_until
                    manual_lr = self._manual_drive_lr
                    if not manual_active and self._manual_drive_until > 0.0:
                        self._manual_drive_lr = (0, 0)
                        self._manual_drive_until = 0.0
                    ai_lr = self._target_ai_lr
                    ai_pulse_until = self._ai_pulse_until
                    if ai_pulse_until > 0.0 and now >= ai_pulse_until:
                        # Timed micro-pivot finished -> brake cleanly so next camera frame is crisp & unblurred!
                        ai_lr = (0, 0)
                        self._target_ai_lr = (0, 0)
                        self._ai_pulse_until = 0.0
                    fire_approaching = bool(self.latest_navigation.get("is_dangerous_fire"))
                    u_cm = (
                        self.latest_ultrasonic_cm
                        if (self.latest_ultrasonic_cm is not None and (now - self._ultrasonic_last_ts) <= ULTRASONIC_TTL_S)
                        else None
                    )
                    bat_measured = bool(self._battery_cache.get("measured"))
                    bat_v = self._battery_cache.get("voltage_v")

                if estop:
                    with self._lock:
                        self._smooth_lr = [0.0, 0.0]
                    self.stm32.set_drive(0, 0)
                    self._stop_event.wait(0.06)
                    continue

                if manual_active:
                    tgt_l, tgt_r = float(manual_lr[0]), float(manual_lr[1])
                elif armed:
                    tgt_l, tgt_r = float(ai_lr[0]), float(ai_lr[1])
                else:
                    tgt_l, tgt_r = 0.0, 0.0

                # Real HC-SR04 ultrasonic bumper guard (7.2 cm / 0.236 ft during fire approach so car reaches exact 0.25 ft / 7.62 cm stop; 26 cm otherwise)
                ultra_stop_cm = 7.2 if (fire_approaching and not manual_active) else 26.0
                if u_cm is not None and u_cm < ultra_stop_cm and tgt_l > 0.0 and tgt_r > 0.0:
                    tgt_l, tgt_r = 0.0, 0.0
                if bat_measured and bat_v is not None and float(bat_v) < LOW_BATTERY_CUTOFF_V:
                    if tgt_l != 0.0 or tgt_r != 0.0:
                        self._warn_low_battery_cutoff(float(bat_v), "motor control loop")
                    tgt_l, tgt_r = 0.0, 0.0

                # Immediate response on exact stop, direct manual joystick, fire emergency, or any differential turn/pivot (zero ramp lag!)
                is_turn_or_pivot = (tgt_l != tgt_r)
                with self._lock:
                    if tgt_l == 0.0 and tgt_r == 0.0:
                        self._smooth_lr = [0.0, 0.0]
                    elif manual_active or is_turn_or_pivot or fire_approaching:
                        self._smooth_lr = [tgt_l, tgt_r]
                    else:
                        for idx, tgt in enumerate((tgt_l, tgt_r)):
                            cur = self._smooth_lr[idx]
                            delta = tgt - cur
                            if abs(delta) > MAX_STEP:
                                cur += MAX_STEP if delta > 0 else -MAX_STEP
                            else:
                                cur = tgt
                            self._smooth_lr[idx] = cur
                    out_l = int(round(self._smooth_lr[0]))
                    out_r = int(round(self._smooth_lr[1]))

                self.stm32.set_drive(out_l, out_r, force=(out_l == 0 and out_r == 0))
                self.triangulator.update_odometry(out_l, out_r, dt)
            except Exception:
                pass
            # Use crisp 20 ms ticks while a timed micro-pivot pulse is active so braking angle is dead-accurate!
            with self._lock:
                pulse_active = self._ai_pulse_until > 0.0
            self._stop_event.wait(0.02 if pulse_active else 0.05)

    def wait_next_frame(self, last_seq: int, annotated: bool = False, timeout: float = 0.5) -> tuple[int, bytes | None]:
        """Instant condition-variable wake when a fresh camera frame arrives (zero polling delay)."""
        with self._frame_cond:
            if self._frame_seq == last_seq and not self._stop_event.is_set():
                self._frame_cond.wait(timeout=timeout)
        with self._lock:
            seq = self._frame_seq
            jpg = self.latest_annotated_jpg if annotated else (self.latest_raw_jpg or self.latest_annotated_jpg)
        return seq, jpg

    def _ai_worker_loop(self) -> None:
        """Continuously decodes & runs local ONNX AI at lower scheduling priority so 60 FPS HD video never lags."""
        try:
            os.nice(8)
        except Exception:
            pass
        while not self._stop_event.is_set():
            self._pending_event.wait(timeout=1.0)
            self._pending_event.clear()
            if self._stop_event.is_set():
                break
            with self._lock:
                raw_jpg = self._pending_jpg
                src = self._pending_source
                self._pending_jpg = None
            if raw_jpg is not None:
                work_s = 0.0
                try:
                    t_ai0 = time.perf_counter()
                    arr = np.frombuffer(raw_jpg, dtype=np.uint8)
                    # 3x faster libjpeg half-res decode (640x360) for 416x416 YOLO26n while stream stays untouched 1280x720 HD!
                    decode_scale = 2
                    bgr = cv2.imdecode(arr, cv2.IMREAD_REDUCED_COLOR_2)
                    if bgr is None:
                        decode_scale = 1
                        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                    if bgr is not None:
                        with self._lock:
                            self.frame_size = [int(bgr.shape[1] * decode_scale), int(bgr.shape[0] * decode_scale)]
                        self._run_ai_on_frame(bgr, src)
                    work_s = time.perf_counter() - t_ai0
                except Exception:
                    pass
                with self._lock:
                    fire_active = bool(self.latest_navigation.get("is_dangerous_fire"))
                if fire_active:
                    # Immediate fire-emergency tracking cadence (minimal 5 ms yield, bypass CPU pacer delay)
                    self._stop_event.wait(0.005)
                else:
                    # Adaptive CPU <= 70% pacing so 60 FPS HD streaming & FastAPI responses stay rock-solid
                    self._stop_event.wait(self._cpu_pacer.pacing_delay(work_s, 0.06, max_sleep_s=0.30))

    def _notify_async_streamers(self) -> None:
        with self._listeners_lock:
            listeners = list(self._stream_listeners)
        for loop, ev in listeners:
            try:
                if not loop.is_closed():
                    loop.call_soon_threadsafe(ev.set)
            except Exception:
                pass

    def ingest_live_jpg(self, raw_jpg: bytes, source: str = "usb_bridge") -> dict[str, Any]:
        """Zero-copy HD frame ingestion: stores raw JPEG immediately with ZERO re-encode overhead."""
        now_mono = time.monotonic()
        with self._lock:
            if self.last_frame_ts > 0:
                dt = max(1e-3, now_mono - self.last_frame_ts)
                inst_fps = 1.0 / dt
                self.fps = inst_fps if self.fps == 0 else (0.75 * self.fps + 0.25 * inst_fps)
            self.last_frame_ts = now_mono
            self.camera_source = source
            # Store latest_raw_jpg BEFORE incrementing _frame_seq so get_stream_jpg() never caches stale bytes under a new seq
            self.latest_raw_jpg = raw_jpg
            self.frame_count += 1
            self._frame_seq += 1
            self._pending_jpg = raw_jpg
            self._pending_source = source
            self._obs_pending_jpg = raw_jpg
            self._obs_event.set()

        with self._frame_cond:
            self._frame_cond.notify_all()
        self._notify_async_streamers()
        self._pending_event.set()
        with self._lock:
            return {
                "ok": True,
                "frame_count": self.frame_count,
                "ai_count": self.ai_count,
                "fps": round(self.fps, 1),
                "frame_size": list(self.frame_size),
                "inference_ms": {
                    "fire": self.last_fire_ms,
                    "obstacle": self.last_obstacle_ms,
                    "verifier": (round(float(self.last_verifier_ms), 1) if self.scene_verifier is not None else None),
                },
                "fire_detections": list(self.latest_fire_dets),
                "obstacle_detections": list(self.latest_obstacle_dets),
                "navigation": dict(self.latest_navigation),
                "event": self.latest_event,
            }

    def _run_ai_on_frame(self, bgr: np.ndarray, source: str) -> dict[str, Any]:
        """Run on-device ONNX fire + obstacle models, movement planner, and STM32 Bridge."""
        with self._lock:
            self.ai_count += 1
            ai_tick = self.ai_count
            clear_seq = self._estop_clear_seq
            unified_det = self.fire_detector
            verifier = self.scene_verifier
            conf_th = self.conf_threshold

        if ai_tick % 5 == 0:
            hw_estop = self.stm32.poll_hardware_estop()
            if hw_estop:
                with self._lock:
                    # Only latch manual_stop if api_clear_estop() did not run while poll was in flight
                    if self._estop_clear_seq == clear_seq:
                        self.manual_stop = True

        fire_dets: list[dict[str, Any]] = []
        obs_dets: list[dict[str, Any]] = []
        fire_ms = 0.0
        obs_ms = 0.0
        verifier_ms = 0.0
        verifier_res = self.latest_scene_verifier

        h, w = bgr.shape[:2]
        with self._lock:
            fw = int(self.frame_size[0] or w)
            fh = int(self.frame_size[1] or h)
            if fw < w or fh < h:
                fw, fh = int(w), int(h)
                self.frame_size = [fw, fh]
        sx = float(fw) / max(1.0, float(w))
        sy = float(fh) / max(1.0, float(h))
        need_scale = abs(sx - 1.0) > 0.01 or abs(sy - 1.0) > 0.01

        if unified_det is not None:
            raw_dets, fire_ms = unified_det.detect(bgr, conf_th=conf_th)
            for d in raw_dets:
                group, canonical = _categorize_unified_label(d["label"])
                item = _clone_det(d)
                item["raw_label"] = d["label"]
                item["label"] = canonical
                if need_scale:
                    x1, y1, x2, y2 = item["bbox_xyxy"]
                    item["bbox_xyxy"] = [round(x1 * sx, 1), round(y1 * sy, 1), round(x2 * sx, 1), round(y2 * sy, 1)]
                    item["center_xy"] = [round(item["center_xy"][0] * sx, 1), round(item["center_xy"][1] * sy, 1)]
                if group == "fire":
                    fire_dets.append(item)
                else:
                    obs_dets.append(item)

        has_fire_candidate = any(d["label"] in ("dangerous_fire", "smoke") for d in fire_dets)

        # Use latest asynchronous obstacle/human detections (deep-copied; already in full (fw, fh) coords!)
        with self._lock:
            obs_dets.extend([_clone_det(ob) for ob in self._latest_async_obs_dets])
            obs_ms = self.last_obstacle_ms

        # Zero-delay fire-track momentum: ONLY cache CENTERED fire boxes for 0.30s so straight charging
        # stays smooth while off-center turns NEVER ghost-spin on stale boxes!
        now_mono = time.monotonic()
        with self._lock:
            if self.fire_detector is unified_det:
                fresh_fires = [d for d in fire_dets if d["label"] == "dangerous_fire"]
                if fresh_fires:
                    top_cx = float(fresh_fires[0]["center_xy"][0])
                    top_dx = abs(((top_cx / max(1.0, float(fw))) - 0.5) * 2.0)
                    if top_dx <= CENTER_DEADBAND_NORM:
                        self._last_fire_dets_cache = [_clone_det(d) for d in fresh_fires]
                        self._last_fire_dets_mono = now_mono
                    else:
                        self._last_fire_dets_cache = []
                        self._last_fire_dets_mono = 0.0
                elif self._last_fire_dets_cache and (now_mono - self._last_fire_dets_mono) <= 0.30:
                    fire_dets = [_clone_det(d) for d in self._last_fire_dets_cache] + fire_dets
            else:
                fire_dets = []

        # Optional verifier ONLY runs when Atharv's YOLO26n fire detector actually sees a fire/smoke candidate
        if verifier is not None and has_fire_candidate:
            try:
                verifier_res = verifier.classify(bgr)
                verifier_ms = float(verifier_res.get("inference_ms", 0.0))
            except Exception:
                verifier_res = None
        else:
            verifier_res = None

        # Refresh real HC-SR04 ultrasonic front distance BEFORE computing detection distances (~5 Hz)
        with self._lock:
            need_u_refresh = (time.monotonic() - self._ultrasonic_last_ts) >= 0.18
        if need_u_refresh:
            u_val = self.stm32.read_distance_cm()
            with self._lock:
                self._ultrasonic_last_ts = time.monotonic()
                self.latest_ultrasonic_cm = u_val

        u_cm_live = self._fresh_ultrasonic_cm()

        # Attach calibrated real-world distance_cm & distance_ft to EVERY Atharv fire & obstacle detection
        for fd in fire_dets:
            d_cm = _estimate_fire_standoff_cm(fd["bbox_xyxy"], fw, fh, ultrasonic_cm=u_cm_live)
            fd["distance_cm"] = d_cm
            fd["distance_ft"] = round(d_cm / 30.48, 2)
        for ob in obs_dets:
            d_cm = _estimate_obstacle_cm(ob["bbox_xyxy"], fw, fh, label=ob.get("label", "obstacle"), ultrasonic_cm=u_cm_live)
            ob["distance_cm"] = d_cm
            ob["distance_ft"] = round(d_cm / 30.48, 2)

        # Real-time 2D + 3D spatial corridor occupancy (using full-res det_frame_size so obs_dets align accurately!)
        spatial_3d = _compute_spatial_3d_corridor(bgr, obs_dets, det_frame_size=(fw, fh))
        g_small = cv2.cvtColor(cv2.resize(bgr, (120, 68), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        motion_diff = (
            float(np.mean(cv2.absdiff(g_small, self._ai_prev_motion_gray)))
            if self._ai_prev_motion_gray is not None
            else 10.0
        )
        self._ai_prev_motion_gray = g_small
        spatial_3d["motion_diff"] = round(motion_diff, 2)
        if u_cm_live is not None:
            u_cm = float(u_cm_live)
            spatial_3d["ultrasonic_cm"] = u_cm
            if u_cm < 90.0:
                u_occ = _clamp((90.0 - u_cm) / 65.0, 0.0, 1.0)
                spatial_3d["obs_center"] = round(max(spatial_3d["obs_center"], u_occ), 3)
                spatial_3d["free_center"] = round(_clamp(1.0 - spatial_3d["obs_center"], 0.0, 1.0), 3)
        else:
            spatial_3d["ultrasonic_cm"] = None
        # Compute unified front clearance estimate in cm (ultrasonic if available, else camera obstacle/corridor depth)
        cam_front_cm = round(_clamp(35.0 + spatial_3d["free_center"] * 215.0, 25.0, 250.0), 1)
        det_min_cm = min([float(d["distance_cm"]) for d in (fire_dets + obs_dets) if d.get("distance_cm")], default=None)
        candidates_cm = [c for c in (u_cm_live, det_min_cm, cam_front_cm) if c is not None]
        front_clearance_cm = round(min(candidates_cm), 1) if candidates_cm else cam_front_cm
        spatial_3d["front_clearance_cm"] = front_clearance_cm
        with self._lock:
            self.latest_spatial_3d = spatial_3d

        # 5-second continuous fire confirmation timer (protected under _lock; only advances for conf >= deploy_threshold)
        now_mono = time.monotonic()
        with self._lock:
            deploy_th = self.deploy_threshold
            has_confirmed_fire = any(
                d["label"] == "dangerous_fire" and float(d.get("confidence", 0.0)) >= deploy_th
                for d in fire_dets
            )
            if has_confirmed_fire:
                if self._fire_confirmed_since is None:
                    self._fire_confirmed_since = now_mono
                self._last_fire_seen_mono = now_mono
                self.fire_hold_seconds = round(max(0.0, now_mono - self._fire_confirmed_since), 2)
            else:
                if (
                    self._fire_confirmed_since is not None
                    and (now_mono - self._last_fire_seen_mono) > FIRE_CONFIRM_GRACE_SECONDS
                ):
                    self._fire_confirmed_since = None
                    self.fire_hold_seconds = 0.0
            confirm_req = max(0.0, float(self.fire_confirm_seconds))
            confirm_elapsed = round(float(self.fire_hold_seconds), 2)
            fire_zone = self.zone

        # Fire held long enough to count as confirmed: tell the team on Telegram.
        if has_confirmed_fire and confirm_elapsed >= confirm_req:
            best_conf = max(
                (float(d.get("confidence", 0.0)) for d in fire_dets if d["label"] == "dangerous_fire"),
                default=0.0,
            )
            send_telegram_alert(
                "fire",
                "Fire detected",
                detail="Pyro confirmed a fire and is heading over with the blanket.",
                confidence=best_conf,
                zone=fire_zone,
            )

        # IMPORTANT: fire_dets & obs_dets are in full-res (fw, fh) coordinates — pass (fw, fh), NOT half-res (w, h)!
        nav = self._compute_navigation(fire_dets, obs_dets, fw, fh, spatial_3d=spatial_3d)
        tri = self.triangulator.compute(fire_dets, fw, fh)
        # If External Cam sees a fire outside Car Cam FOV, autonomously pivot toward the triangulated world bearing!
        if tri.get("external_guided_only") and not nav.get("is_dangerous_fire") and not self.manual_stop:
            rel_deg = float(tri.get("fire_bearing_from_robot_deg") or 0.0)
            dist_c = float(tri.get("fire_distance_from_robot_cm") or 120.0)
            drive_piv = int(round(_clamp(self.speed_limit, 0.50, 0.78) * 100))
            turn_piv = int(round(_clamp(0.95 + 0.05 * self.speed_limit, 0.95, 1.0) * 100))
            if abs(rel_deg) > 18.0:
                nav["action"] = "TRIANGULATED_TURN_LEFT" if rel_deg < 0 else "TRIANGULATED_TURN_RIGHT"
                nav["arrow"] = "↰" if rel_deg < 0 else "↱"
                nav["motor_left_pct"] = -turn_piv if rel_deg < 0 else turn_piv
                nav["motor_right_pct"] = turn_piv if rel_deg < 0 else -turn_piv
                nav["steer"] = -round(turn_piv / 100.0, 2) if rel_deg < 0 else round(turn_piv / 100.0, 2)
                nav["direction_text"] = f"EXTERNAL CAM TRIANGULATION — Turning {'LEFT' if rel_deg < 0 else 'RIGHT'} {abs(rel_deg):.0f}° toward fire (~{dist_c:.0f} cm)"
            else:
                nav["action"] = "TRIANGULATED_APPROACH"
                nav["arrow"] = "↑"
                nav["motor_left_pct"] = drive_piv
                nav["motor_right_pct"] = drive_piv
                nav["throttle"] = round(drive_piv / 100.0, 2)
                nav["direction_text"] = f"EXTERNAL CAM TRIANGULATION — Approaching triangulated fire (~{dist_c:.0f} cm)"
            nav["bearing_deg"] = rel_deg
            nav["standoff_cm"] = dist_c
        nav["spatial_3d"] = spatial_3d
        nav["triangulation"] = tri
        nav["ultrasonic_cm"] = u_cm_live
        nav["front_clearance_cm"] = front_clearance_cm
        if nav.get("standoff_cm") is None and u_cm_live is not None:
            nav["standoff_cm"] = u_cm_live
        nav["policy_model"] = self.nav_policy.name if self.nav_policy else None
        nav["policy_ms"] = self.last_policy_ms
        confirm_ready = (confirm_req <= 0.0) or (confirm_elapsed >= confirm_req)
        nav["fire_hold_seconds"] = confirm_elapsed
        nav["fire_confirm_required_seconds"] = confirm_req
        nav["fire_confirm_progress"] = round(min(1.0, confirm_elapsed / confirm_req), 3) if confirm_req > 0 else 1.0
        nav["fire_confirm_ready"] = bool(confirm_ready)
        nav["passive_drag_mode"] = True

        # Yellow-blanket cover glide: when the yellow front blanket (~16.5 cm ahead of camera) slides over
        # a close centered flame (<= 26 cm) and hides it from the camera, finish gliding 0.35s so the yellow
        # blanket sits squarely ON TOP OF the fire before halting!
        with self._lock:
            if (
                nav.get("is_dangerous_fire")
                and abs(float(nav.get("dx_norm", 1.0))) <= CENTER_DEADBAND_NORM
                and nav.get("standoff_cm") is not None
                and DEPLOY_MAX_CM < float(nav["standoff_cm"]) <= 28.0
            ):
                self._close_fire_approach_mono = now_mono
                self._smother_glide_until = 0.0
            elif nav.get("standoff_locked") or self.manual_stop:
                self._close_fire_approach_mono = 0.0
                self._smother_glide_until = 0.0
            elif (
                not nav.get("is_dangerous_fire")
                and not self.manual_stop
                and self.motors_armed
                and self._close_fire_approach_mono > 0.0
                and (now_mono - self._close_fire_approach_mono) <= 0.55
            ):
                if self._smother_glide_until <= 0.0:
                    self._smother_glide_until = now_mono + 0.35
                self._close_fire_approach_mono = 0.0
            smother_active = (
                not nav.get("is_dangerous_fire")
                and not self.manual_stop
                and self.motors_armed
                and now_mono < self._smother_glide_until
            )
        if smother_active:
            nav["action"] = "YELLOW_BLANKET_SMOTHER"
            nav["arrow"] = "🔥"
            nav["throttle"] = 0.78
            nav["steer"] = 0.0
            nav["motor_left_pct"] = 78
            nav["motor_right_pct"] = 78
            nav["direction_text"] = "PLACING YELLOW FIRE BLANKET ON FIRE — finishing final cover glide"
            nav["alert_code"] = ALERT_STANDOFF_HOLD

        # Passive AEGIS-DRAG standoff confirmation state (ZERO servo sweep — yellow blanket covers fire at 0.25 ft!)
        if nav.get("standoff_locked"):
            st_cm = float(nav.get("standoff_cm") or DEPLOY_TARGET_CM)
            st_ft = round(st_cm / 30.48, 2)
            if not confirm_ready or float(nav.get("confidence", 0.0)) < deploy_th:
                remaining = max(0.0, confirm_req - confirm_elapsed)
                nav["action"] = "CONFIRMING_FIRE"
                nav["arrow"] = "⏱"
                nav["direction_text"] = (
                    f"CONFIRMING FIRE ({confirm_elapsed:.1f}s / {confirm_req:.1f}s) — "
                    f"Braked at 0.25 ft (7.62 cm) camera-to-fire (~{st_ft:.2f} ft / {st_cm:.2f} cm); lock in {remaining:.1f}s"
                )
            else:
                nav["action"] = "DRAG_BLANKET_READY"
                nav["arrow"] = "🔥"
                nav["direction_text"] = (
                    f"YELLOW BLANKET ON FIRE · 0.25 FT (~{st_ft:.2f} ft / {st_cm:.2f} cm, {nav['confidence']*100:.0f}%) — "
                    "Motors braked · passive fire blanket positioned over flame"
                )
            nav["ready_to_deploy"] = False

        shared_event: dict[str, Any] | None = None
        if fire_dets:
            # Match _compute_navigation priority: dangerous_fire > safe_candle_or_flame > smoke
            dangerous_first = [d for d in fire_dets if d["label"] == "dangerous_fire"]
            top = dangerous_first[0] if dangerous_first else fire_dets[0]
            ev_type = "smoke" if top["label"] == "smoke" else "fire"
            is_danger = top["label"] == "dangerous_fire"
            shared_event = {
                "type": ev_type,
                "label": top["label"],
                "confidence": top["confidence"],
                "zone": self.zone,
                "is_dangerous": is_danger,
                "recommended_action": (
                    "drag_blanket_hold"
                    if nav.get("standoff_locked")
                    else ("approach_fire" if is_danger else ("ignore_benign_flame" if top["label"] == "safe_candle_or_flame" else "monitor_watch"))
                ),
                "no_water_suppression": True,
                "passive_drag_mode": True,
                "manual_estop_override": True,
                "navigation": nav,
                "timestamp": nav["timestamp"],
            }

        fire_model_name = unified_det.name if unified_det is not None else "no-model"
        annotated = (
            self._annotate_frame(bgr, fire_dets, obs_dets, nav, fire_model_name=fire_model_name)
            if self._annotated_clients > 0
            else b""
        )

        # Commit detections, navigation, and motor target ONLY if fire_detector was not swapped/unloaded mid-frame
        do_trigger_estop = False
        do_set_alert: int | None = None
        do_stop_unarmed = False
        immediate_fire_lr: tuple[int, int] | None = None
        low_bat_warn_v: float | None = None
        with self._lock:
            model_still_current = (self.fire_detector is unified_det)
            is_estop = self.manual_stop
            now_drive = time.monotonic()
            manual_active = now_drive < self._manual_drive_until
            if is_estop:
                self._target_ai_lr = (0, 0)
                # Never call stm32.trigger_estop() redundantly if manual_stop was just cleared concurrently
                do_trigger_estop = (self._estop_clear_seq == clear_seq)
            elif model_still_current:
                do_set_alert = int(nav.get("alert_code", ALERT_CLEAR))
                tgt_l = int(nav["motor_left_pct"])
                tgt_r = int(nav["motor_right_pct"])
                pulse_s = float(nav.get("turn_pulse_s") or 0.0)
                self._target_ai_lr = (tgt_l, tgt_r)
                self._ai_pulse_until = (now_drive + pulse_s) if (pulse_s > 0.0 and (tgt_l != 0 or tgt_r != 0)) else 0.0
                self._prev_ai_lr = (
                    float(tgt_l) / 100.0,
                    float(tgt_r) / 100.0,
                )
                if not self.motors_armed and not manual_active:
                    do_stop_unarmed = True
                elif nav.get("is_dangerous_fire") and self.motors_armed and not manual_active:
                    imm_l, imm_r = tgt_l, tgt_r
                    if u_cm_live is not None and u_cm_live < 7.2 and imm_l > 0 and imm_r > 0:
                        imm_l, imm_r = 0, 0
                    bat_measured = bool(self._battery_cache.get("measured"))
                    bat_v = self._battery_cache.get("voltage_v")
                    if bat_measured and bat_v is not None and float(bat_v) < LOW_BATTERY_CUTOFF_V:
                        low_bat_warn_v = float(bat_v) if (imm_l != 0 or imm_r != 0) else None
                        imm_l, imm_r = 0, 0
                    self._smooth_lr = [float(imm_l), float(imm_r)]
                    immediate_fire_lr = (imm_l, imm_r)

            if model_still_current:
                if fire_ms > 0:
                    self.last_fire_ms = round(float(fire_ms), 1)
                if obs_ms > 0:
                    self.last_obstacle_ms = round(float(obs_ms), 1)
                if verifier is not None and verifier_ms > 0:
                    self.last_verifier_ms = round(float(verifier_ms), 1)
                self.latest_fire_dets = fire_dets
                self.latest_obstacle_dets = obs_dets
                self.latest_scene_verifier = verifier_res
                self.latest_navigation = nav
                self.latest_event = shared_event
                if annotated:
                    self.latest_annotated_jpg = annotated

        if do_trigger_estop:
            # Serialize against concurrent api_clear_estop() so stale AI frames can NEVER re-latch STM32 E-STOP
            with self._estop_op_lock:
                with self._lock:
                    still_trigger = self.manual_stop and (self._estop_clear_seq == clear_seq)
                if still_trigger:
                    self.stm32.trigger_estop()
        else:
            if low_bat_warn_v is not None:
                self._warn_low_battery_cutoff(low_bat_warn_v, "immediate fire drive")
            if do_set_alert is not None:
                self.stm32.set_alert(do_set_alert)
            if immediate_fire_lr is not None:
                self.stm32.set_drive(immediate_fire_lr[0], immediate_fire_lr[1], force=True)
            elif do_stop_unarmed:
                self.stm32.set_drive(0, 0)

        return {
            "ok": True,
            "frame_count": self.frame_count,
            "ai_count": self.ai_count,
            "fps": round(self.fps, 1),
            "inference_ms": {
                "fire": round(float(fire_ms), 1),
                "obstacle": round(float(obs_ms), 1),
                "verifier": (round(float(verifier_ms), 1) if verifier is not None else None),
            },
            "fire_detections": fire_dets,
            "obstacle_detections": obs_dets,
            "scene_verifier": verifier_res,
            "navigation": nav,
            "event": shared_event,
        }

    def invalidate_models_cache(self) -> None:
        with self._models_cache_lock:
            self._models_cache_ts = 0.0

    def list_available_models(self, force: bool = False) -> list[dict[str, Any]]:
        """Return installed .onnx models using a 2 s TTL cache scanned strictly OUTSIDE self._lock."""
        now = time.monotonic()
        with self._models_cache_lock:
            if force or (now - self._models_cache_ts) >= 2.0 or self._models_cache_ts == 0.0:
                scanned: list[tuple[str, str, float]] = []
                for p in sorted(MODELS_DIR.glob("*.onnx")):
                    if p.name.startswith("."):
                        continue
                    low = p.name.lower()
                    if "policy" in low or "nav" in low:
                        role = "policy"
                    elif "obstacle" in low:
                        role = "obstacle"
                    elif any(k in low for k in ("swin", "convnext", "dinov2", "eva02", "specialist")):
                        role = "verifier"
                    else:
                        role = "fire"
                    try:
                        size_mb = round(p.stat().st_size / (1024 * 1024), 2)
                    except OSError:
                        continue
                    scanned.append((p.name, role, size_mb))
                self._models_cache = scanned
                self._models_cache_ts = now
            cached_entries = list(self._models_cache)

        with self._lock:
            fire_name = self.fire_detector.name if self.fire_detector is not None else None
            obs_name = self.obstacle_detector.name if self.obstacle_detector is not None else None
            ver_name = self.scene_verifier.name if self.scene_verifier is not None else None
            pol_name = self.nav_policy.name if self.nav_policy is not None else None

        items: list[dict[str, Any]] = []
        for name, role, size_mb in cached_entries:
            is_fire = fire_name == name
            is_obs = obs_name == name
            is_ver = ver_name == name
            is_pol = pol_name == name
            items.append(
                {
                    "name": name,
                    "role": role,
                    "size_mb": size_mb,
                    "active": is_fire or is_obs or is_ver or is_pol,
                    "active_fire": is_fire,
                    "active_obstacle": is_obs,
                    "active_verifier": is_ver,
                    "active_policy": is_pol,
                }
            )
        return items

    def _load_initial_models(self) -> None:
        # 1. Load Atharv's Fire & Smoke Spotter (prefer PyroBot-Fire-Spotter-YOLO26n.onnx)
        fire_candidates = [
            MODELS_DIR / DEFAULT_MODEL if DEFAULT_MODEL else None,
            MODELS_DIR / "PyroBot-Fire-Spotter-YOLO26n.onnx",
            MODELS_DIR / "yolo11s_fire.onnx",
            MODELS_DIR / "yolo11m_fire_v5.onnx",
            MODELS_DIR / "yolo11m_fire.onnx",
        ]
        for cand in fire_candidates:
            if cand is not None and cand.is_file():
                try:
                    self.load_fire_model(cand.name)
                    break
                except Exception as exc:
                    self.model_error = str(exc)

        # 2. Load Atharv's Obstacle & Human detector
        obs_candidates = [
            MODELS_DIR / DEFAULT_OBSTACLE_MODEL if DEFAULT_OBSTACLE_MODEL else None,
            MODELS_DIR / "yolo11s_obstacles_v5.onnx",
            MODELS_DIR / "yolo11s_obstacles.onnx",
        ]
        for cand in obs_candidates:
            if cand is not None and cand.is_file():
                try:
                    self.load_obstacle_model(cand.name)
                    break
                except Exception:
                    pass

        # 3. Optional scene verifier ONLY when explicitly configured via PYRO_VERIFIER_MODEL
        self.nav_policy = None
        if DEFAULT_VERIFIER_MODEL:
            cand = MODELS_DIR / DEFAULT_VERIFIER_MODEL
            if cand.is_file():
                try:
                    self.scene_verifier = AtharvSceneVerifier(cand, threads=CPU_THREAD_CAP)
                except Exception:
                    pass

    def load_fire_model(self, filename: str) -> dict[str, Any]:
        safe_name = Path(filename).name
        target = MODELS_DIR / safe_name
        low = safe_name.lower()
        default_names = {0: "smoke", 1: "fire"} if ("yolo26" in low or "spotter" in low) else UNIFIED_DEFAULT_NAMES
        # Keep CPU <= 70% cap (2 threads on 4-core UNO Q) so 60 FPS capture & instant STOP stay rock-solid
        det = OnnxYoloDetector(target, default_names, threads=CPU_THREAD_CAP)
        with self._lock:
            self.fire_detector = det
            self.model_error = None
            self.latest_fire_dets = []
            self._last_fire_dets_cache = []
            self._last_fire_dets_mono = 0.0
            self._fire_confirmed_since = None
            self.fire_hold_seconds = 0.0
        self.invalidate_models_cache()
        return {"loaded": det.name, "backend": det.backend, "imgsz": det.imgsz, "classes": det.names}

    def load_obstacle_model(self, filename: str) -> dict[str, Any]:
        safe_name = Path(filename).name
        target = MODELS_DIR / safe_name
        det = OnnxYoloDetector(target, OBSTACLE_DEFAULT_NAMES, threads=1)
        with self._lock:
            self.obstacle_detector = det
            self.latest_obstacle_dets = []
            self._latest_async_obs_dets = []
        self.invalidate_models_cache()
        return {"loaded": det.name, "backend": det.backend, "imgsz": det.imgsz, "classes": det.names}

    def _compute_navigation(
        self,
        fire_dets: list[dict[str, Any]],
        obs_dets: list[dict[str, Any]],
        w: int,
        h: int,
        spatial_3d: dict[str, float] | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        sp = spatial_3d or self.latest_spatial_3d

        # 1. E-STOP overrides everything
        if self.manual_stop:
            return {
                "action": "ESTOP_HALT",
                "arrow": "🛑",
                "direction_text": "E-STOP LATCHED — all drive motors locked out (AEGIS-DRAG passive mode)",
                "throttle": 0.0,
                "steer": 0.0,
                "motor_left_pct": 0,
                "motor_right_pct": 0,
                "bearing_deg": 0.0,
                "dx_norm": 0.0,
                "standoff_cm": None,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "obstacle_blocking": False,
                "ready_to_deploy": False,
                "standoff_locked": False,
                "passive_drag_mode": True,
                "is_dangerous_fire": False,
                "confidence": 0.0,
                "alert_code": ALERT_ESTOP,
                "timestamp": now,
            }

        # 0. If no fire AI model is loaded on the UNO Q yet, keep motors halted and prompt user
        if self.fire_detector is None:
            return {
                "action": "AWAITING_MODEL",
                "arrow": "⬇",
                "direction_text": "Camera connected — load Atharv's .onnx AI model onto the Arduino UNO Q to enable fire detection & robot movement.",
                "throttle": 0.0,
                "steer": 0.0,
                "motor_left_pct": 0,
                "motor_right_pct": 0,
                "bearing_deg": 0.0,
                "dx_norm": 0.0,
                "standoff_cm": None,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "obstacle_blocking": False,
                "ready_to_deploy": False,
                "standoff_locked": False,
                "passive_drag_mode": True,
                "is_dangerous_fire": False,
                "confidence": 0.0,
                "alert_code": ALERT_CLEAR,
                "timestamp": now,
            }

        # 2. Track people in frame for visibility/telemetry only — NEVER freeze or block robot movement/fire response!
        person_clear = True
        person_detected = False
        nearest_person_cm: float | None = None
        for ob in obs_dets:
            if ob["label"] == "person":
                person_detected = True
                p_cm = _estimate_person_cm(ob["bbox_xyxy"], w, h)
                if nearest_person_cm is None or p_cm < nearest_person_cm:
                    nearest_person_cm = p_cm

        # Partition fire detections
        dangerous = [d for d in fire_dets if d["label"] == "dangerous_fire"]
        candles = [d for d in fire_dets if d["label"] == "safe_candle_or_flame"]
        smokes = [d for d in fire_dets if d["label"] == "smoke"]

        # 3. Dangerous fire tracking & clean deterministic symmetric movement control
        if dangerous:
            target = dangerous[0]
            conf = float(target["confidence"])
            cx = float(target["center_xy"][0])
            dx_norm = _clamp(((cx / max(1.0, float(w))) - 0.5) * 2.0, -1.0, 1.0)
            bearing_deg = round(dx_norm * (CAMERA_HFOV_DEG / 2.0), 1)
            u_cm_fresh = self._fresh_ultrasonic_cm()
            standoff_cm = float(target.get("distance_cm") or _estimate_fire_standoff_cm(target["bbox_xyxy"], w, h, ultrasonic_cm=u_cm_fresh))
            standoff_ft = round(standoff_cm / 30.48, 2)

            throttle = 0.0
            steer = 0.0
            standoff_locked = False
            alert_code = ALERT_FIRE_TRACKING

            if abs(dx_norm) <= CENTER_DEADBAND_NORM:
                if standoff_cm > DEPLOY_MAX_CM:
                    # Emergency fire charge: ALWAYS FULL 100% MAX SPEED down to 16 cm, smoothly decelerating 55% -> 38% across 16..8.3 cm so car stops dead-on exact 0.25 ft (7.62 cm) camera-to-fire with yellow blanket ON the fire!
                    if standoff_cm < 16.0:
                        t_brake = _clamp((standoff_cm - DEPLOY_MAX_CM) / (16.0 - DEPLOY_MAX_CM), 0.0, 1.0)
                        drive_pct = int(round(38 + t_brake * (55 - 38)))
                    else:
                        drive_pct = 100
                    action = "MOVE_FORWARD"
                    arrow = "↑"
                    throttle = round(drive_pct / 100.0, 2)
                    steer = 0.0
                    left_pct = drive_pct
                    right_pct = drive_pct
                    direction_text = f"MAX SPEED STRAIGHT FORWARD toward fire (~{standoff_ft:.2f} ft / {standoff_cm:.2f} cm → stop at 0.25 ft / 7.62 cm)"
                elif standoff_cm < DEPLOY_MIN_CM:
                    action = "BACK_UP_SLIGHTLY"
                    arrow = "↓"
                    throttle = -0.42
                    steer = 0.0
                    left_pct = -42
                    right_pct = -42
                    direction_text = f"BACK UP TO 0.25 FT (~{standoff_ft:.2f} ft / {standoff_cm:.2f} cm is too close → hold at 0.25 ft / 7.62 cm)"
                else:
                    action = "FIRE_STANDOFF_HOLD"
                    arrow = "🔥"
                    throttle = 0.0
                    steer = 0.0
                    left_pct = 0
                    right_pct = 0
                    standoff_locked = True
                    alert_code = ALERT_STANDOFF_HOLD
                    direction_text = (
                        f"YELLOW BLANKET ON FIRE · 0.25 FT (7.62 CM) (~{standoff_ft:.2f} ft / {standoff_cm:.2f} cm, {conf*100:.0f}%) — "
                        "AEGIS-DRAG Passive Blanket Positioned Over Flame"
                    )
            else:
                # Off-center fire (|dx_norm| > ±22%): timed micro-pulse opposing tank-pivot so the car
                # rotates cleanly ONTO the fire and BRAKES BEFORE the next ~500 ms frame (zero 180° overshoot/random spinning!).
                abs_dx = abs(dx_norm)
                if abs_dx <= 0.42:
                    turn_pulse_s = 0.075
                    piv_pct = 92
                elif abs_dx <= 0.72:
                    turn_pulse_s = 0.120
                    piv_pct = 96
                else:
                    turn_pulse_s = 0.170
                    piv_pct = 100
                if dx_norm < 0:
                    action = "TURN_LEFT"
                    arrow = "↰"
                    steer = -1.0
                    left_pct = -piv_pct
                    right_pct = piv_pct
                    direction_text = f"CENTER LEFT {abs(bearing_deg):.0f}° ({int(turn_pulse_s*1000)}ms pulse) toward fire (~{standoff_ft:.2f} ft / {standoff_cm:.2f} cm, {conf*100:.0f}%)"
                else:
                    action = "TURN_RIGHT"
                    arrow = "↱"
                    steer = 1.0
                    left_pct = piv_pct
                    right_pct = -piv_pct
                    direction_text = f"CENTER RIGHT {abs(bearing_deg):.0f}° ({int(turn_pulse_s*1000)}ms pulse) toward fire (~{standoff_ft:.2f} ft / {standoff_cm:.2f} cm, {conf*100:.0f}%)"

            return {
                "action": action,
                "arrow": arrow,
                "direction_text": direction_text,
                "throttle": round(throttle, 3),
                "steer": round(steer, 3),
                "motor_left_pct": left_pct,
                "motor_right_pct": right_pct,
                "turn_pulse_s": turn_pulse_s if abs(dx_norm) > CENTER_DEADBAND_NORM else 0.0,
                "bearing_deg": bearing_deg,
                "dx_norm": round(dx_norm, 3),
                "standoff_cm": standoff_cm,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "person_detected": person_detected,
                "nearest_person_cm": nearest_person_cm,
                "obstacle_blocking": False,
                "ready_to_deploy": False,
                "standoff_locked": standoff_locked,
                "passive_drag_mode": True,
                "is_dangerous_fire": True,
                "confidence": conf,
                "alert_code": alert_code,
                "timestamp": now,
            }

        # 4. Safe candle / benign flame immunity
        if candles:
            c = candles[0]
            return {
                "action": "IGNORE_SAFE_FLAME",
                "arrow": "🕯️",
                "direction_text": f"HOLD — Benign candle / safe flame detected ({c['confidence']*100:.0f}%). Ignoring.",
                "throttle": 0.0,
                "steer": 0.0,
                "motor_left_pct": 0,
                "motor_right_pct": 0,
                "bearing_deg": 0.0,
                "dx_norm": 0.0,
                "standoff_cm": None,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "obstacle_blocking": False,
                "ready_to_deploy": False,
                "standoff_locked": False,
                "passive_drag_mode": True,
                "is_dangerous_fire": False,
                "confidence": float(c["confidence"]),
                "alert_code": ALERT_CANDLE_SAFE,
                "timestamp": now,
            }

        # 5. Smoke only (monitor calmly — NEVER spin randomly on low-confidence smoke when fire threshold is 10%!)
        high_conf_smokes = [s for s in smokes if float(s.get("confidence", 0.0)) >= SMOKE_MIN_CONFIDENCE]
        if high_conf_smokes:
            s = high_conf_smokes[0]
            cx = float(s["center_xy"][0])
            dx_norm = _clamp(((cx / max(1.0, float(w))) - 0.5) * 2.0, -1.0, 1.0)
            bearing_deg = round(dx_norm * (CAMERA_HFOV_DEG / 2.0), 1)
            action = "MONITOR_SMOKE"
            arrow = "👁️"
            direction_text = f"SMOKE DETECTED ({s['confidence']*100:.0f}%) — Holding & monitoring for flame"
            return {
                "action": action,
                "arrow": arrow,
                "direction_text": direction_text,
                "throttle": 0.0,
                "steer": 0.0,
                "motor_left_pct": 0,
                "motor_right_pct": 0,
                "bearing_deg": bearing_deg,
                "dx_norm": round(dx_norm, 3),
                "standoff_cm": None,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "obstacle_blocking": False,
                "ready_to_deploy": False,
                "standoff_locked": False,
                "passive_drag_mode": True,
                "is_dangerous_fire": False,
                "confidence": float(s["confidence"]),
                "alert_code": ALERT_CLEAR,
                "timestamp": now,
            }

        # 6. Clear (or 100% Standalone On-Device Autonomous AI Patrol + Wall/Stall Escape via pyrobot_nav_policy.onnx)
        if self.auto_patrol:
            patrol_cap_pct = int(round(_clamp(self.speed_limit, 0.45, 0.78) * 100))
            pivot_pct = 95
            now_m = time.monotonic()
            obs_l = float(sp["obs_left"])
            obs_c = float(sp["obs_center"])
            obs_r = float(sp["obs_right"])
            free_l = float(sp["free_left"])
            free_c = float(sp["free_center"])
            free_r = float(sp["free_right"])
            wall_ahead = bool(sp.get("wall_ahead", False))
            luma = float(sp.get("luma", 128.0))
            go_left = (free_l - obs_l) >= (free_r - obs_r)

            # Dark/covered lens safety stop
            if luma < 18.0:
                return {
                    "action": "AI_DARK_LENS_HOLD",
                    "arrow": "⏸",
                    "direction_text": "AI HOLD — Camera lens covered/dark; holding safely at 0%",
                    "throttle": 0.0, "steer": 0.0, "motor_left_pct": 0, "motor_right_pct": 0,
                    "bearing_deg": 0.0, "dx_norm": 0.0, "standoff_cm": None, "target_standoff_cm": DEPLOY_TARGET_CM,
                    "person_clear": True, "obstacle_blocking": True, "ready_to_deploy": False,
                    "standoff_locked": False, "passive_drag_mode": True, "is_dangerous_fire": False, "confidence": 0.0,
                    "alert_code": ALERT_CLEAR, "timestamp": now,
                }

            # Trigger instant 65ms-reaction autonomous 3-phase escape (0.2s halt -> 0.75s straight rev -> 1.15s symmetric pivot)
            with self._lock:
                if (wall_ahead or obs_c > 0.38 or free_c < 0.62 or self._stall_frames >= 4) and now_m >= self._escape_piv_until:
                    self._escape_dir = -1 if go_left else 1
                    self._escape_rev_until = now_m + 0.90
                    self._escape_piv_until = now_m + 2.10
                    self._stall_frames = 0
                escape_rev_until = self._escape_rev_until
                escape_piv_until = self._escape_piv_until
                escape_dir = self._escape_dir

            if now_m < escape_rev_until:
                rev_p = max(48, min(56, int(patrol_cap_pct * 0.85)))
                left_pct, right_pct = -rev_p, -rev_p  # Strictly symmetric straight reverse (never lopsided!)
                action = "AI_ESCAPE_REVERSE"
                arrow = "↓"
                direction_text = f"AI 15Hz GUARD — Backing straight away from obstacle/wall (L:-{rev_p}% R:-{rev_p}%)"
                blocking = True
            elif now_m < escape_piv_until:
                if escape_dir < 0:
                    left_pct, right_pct = -pivot_pct, pivot_pct
                    action, arrow = "AI_PIVOT_LEFT", "↰"
                else:
                    left_pct, right_pct = pivot_pct, -pivot_pct
                    action, arrow = "AI_PIVOT_RIGHT", "↱"
                direction_text = f"AI 15Hz TURN — Clean symmetric {pivot_pct}% pivot {'LEFT' if escape_dir < 0 else 'RIGHT'}"
                blocking = True
            else:
                # Dead-straight symmetric cruise (L == R, ZERO lopsided drift!)
                cruise_p = min(56, patrol_cap_pct)
                left_pct, right_pct = cruise_p, cruise_p
                blocking = False
                action = "AI_PATROL_CRUISE"
                arrow = "↑"
                direction_text = f"AI DEAD-STRAIGHT CRUISE — Path clear (C:{int(free_c*100)}% L:{int(free_l*100)}% R:{int(free_r*100)}%) L:{cruise_p}% R:{cruise_p}%"

            return {
                "action": action,
                "arrow": arrow,
                "direction_text": direction_text,
                "throttle": round((left_pct + right_pct) / 200.0, 3),
                "steer": round((left_pct - right_pct) / 150.0, 3),
                "motor_left_pct": int(left_pct),
                "motor_right_pct": int(right_pct),
                "bearing_deg": 0.0,
                "dx_norm": 0.0,
                "standoff_cm": None,
                "target_standoff_cm": DEPLOY_TARGET_CM,
                "person_clear": True,
                "obstacle_blocking": bool(blocking),
                "ready_to_deploy": False,
                "standoff_locked": False,
                "passive_drag_mode": True,
                "is_dangerous_fire": False,
                "confidence": 0.0,
                "alert_code": ALERT_CLEAR,
                "timestamp": now,
            }

        return {
            "action": "PATROL_CLEAR",
            "arrow": "✓",
            "direction_text": "KITCHEN CLEAR — No fire detected. AEGIS-DRAG passive blanket ready.",
            "throttle": 0.0,
            "steer": 0.0,
            "motor_left_pct": 0,
            "motor_right_pct": 0,
            "bearing_deg": 0.0,
            "dx_norm": 0.0,
            "standoff_cm": None,
            "target_standoff_cm": DEPLOY_TARGET_CM,
            "person_clear": True,
            "obstacle_blocking": False,
            "ready_to_deploy": False,
            "standoff_locked": False,
            "passive_drag_mode": True,
            "is_dangerous_fire": False,
            "confidence": 0.0,
            "alert_code": ALERT_CLEAR,
            "timestamp": now,
        }

    def _push_log(self, level: str, message: str) -> None:
        with self._lock:
            self.event_log.insert(0, {"level": level, "message": message, "timestamp": _utc_now()})
            del self.event_log[30:]

    def _annotate_frame(
        self,
        bgr: np.ndarray,
        fire_dets: list[dict[str, Any]],
        obs_dets: list[dict[str, Any]],
        nav: dict[str, Any],
        fire_model_name: str | None = None,
    ) -> bytes:
        vis = bgr.copy()
        h, w = vis.shape[:2]
        fw = float(self.frame_size[0] or w)
        fh = float(self.frame_size[1] or h)
        inv_sx = float(w) / max(1.0, fw)
        inv_sy = float(h) / max(1.0, fh)

        # Center target crosshair & alignment corridor
        cx0 = w // 2
        band = int(w * CENTER_DEADBAND_NORM / 2.0)
        cv2.line(vis, (cx0 - band, 54), (cx0 - band, h - 10), (50, 90, 120), 1)
        cv2.line(vis, (cx0 + band, 54), (cx0 + band, h - 10), (50, 90, 120), 1)
        cv2.line(vis, (cx0, 54), (cx0, h - 10), (80, 150, 210), 1)

        # Draw obstacle boxes (scaled from full-res frame_size to vis resolution)
        for ob in obs_dets:
            bx1, by1, bx2, by2 = ob["bbox_xyxy"]
            x1, y1, x2, y2 = int(bx1 * inv_sx), int(by1 * inv_sy), int(bx2 * inv_sx), int(by2 * inv_sy)
            color = (0, 215, 255) if ob["label"] == "person" else (222, 151, 2)
            cv2.rectangle(vis, (x1, y1), (x2, y2), color, 2)
            tag = f"{ob['label']} {ob['confidence']*100:.0f}%"
            cv2.putText(vis, tag, (x1, max(20, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2, cv2.LINE_AA)

        # Draw fire/candle/smoke boxes (scaled from full-res frame_size to vis resolution)
        for fd in fire_dets:
            bx1, by1, bx2, by2 = fd["bbox_xyxy"]
            x1, y1, x2, y2 = int(bx1 * inv_sx), int(by1 * inv_sy), int(bx2 * inv_sx), int(by2 * inv_sy)
            if fd["label"] == "dangerous_fire":
                color = (77, 115, 252)  # #FC734D cantaloupe/ember in BGR
            elif fd["label"] == "safe_candle_or_flame":
                color = (0, 200, 120)
            else:
                color = (180, 180, 195)
            cv2.rectangle(vis, (x1, y1), (x2, y2), color, 3)
            tag = f"{fd['label']} {fd['confidence']*100:.0f}%"
            cv2.putText(vis, tag, (x1, max(22, y1 - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.58, color, 2, cv2.LINE_AA)
            if fd["label"] == "dangerous_fire":
                tcx, tcy = int(fd["center_xy"][0] * inv_sx), int(fd["center_xy"][1] * inv_sy)
                cv2.line(vis, (cx0, h - 20), (tcx, tcy), color, 2)
                cv2.circle(vis, (tcx, tcy), 6, color, -1)

        # Top HUD banner
        overlay = vis.copy()
        cv2.rectangle(overlay, (0, 0), (w, 52), (10, 7, 2), -1)
        cv2.addWeighted(overlay, 0.78, vis, 0.22, 0, vis)

        banner_color = (77, 115, 252) if nav["is_dangerous_fire"] else (222, 151, 2)
        if nav["action"] == "ESTOP_HALT":
            banner_color = (77, 72, 229)
        elif nav["action"] == "HOLD_PERSON_NEARBY":
            banner_color = (0, 215, 255)

        line1 = f"PYROBOT MOVE: {nav['action']}  |  L:{nav['motor_left_pct']:+d}% R:{nav['motor_right_pct']:+d}%"
        if nav.get("standoff_cm") is not None:
            line1 += f"  |  ~{nav['standoff_cm']:.0f} cm"
        if fire_model_name is not None:
            model_label = fire_model_name
        else:
            with self._lock:
                model_label = self.fire_detector.name if self.fire_detector else "no-model"
        line2 = f"Model: {model_label} ({self.last_fire_ms:.0f}ms) | {self.fps:.1f} FPS | {self.camera_source}"
        cv2.putText(vis, line1[:82], (10, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, banner_color, 2, cv2.LINE_AA)
        cv2.putText(vis, line2[:90], (10, 43), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (215, 225, 235), 1, cv2.LINE_AA)

        ok, jpg = cv2.imencode(".jpg", vis, [int(cv2.IMWRITE_JPEG_QUALITY), 78])
        return jpg.tobytes() if ok else b""

    def process_frame(self, bgr: np.ndarray, source: str = "usb_bridge") -> dict[str, Any]:
        now_mono = time.monotonic()
        ok_raw, raw_jpg = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        h, w = bgr.shape[:2]
        with self._lock:
            if self.last_frame_ts > 0:
                dt = max(1e-3, now_mono - self.last_frame_ts)
                inst_fps = 1.0 / dt
                self.fps = inst_fps if self.fps == 0 else (0.75 * self.fps + 0.25 * inst_fps)
            self.last_frame_ts = now_mono
            self.frame_size = [int(w), int(h)]
            self.camera_source = source
            if ok_raw:
                self.latest_raw_jpg = raw_jpg.tobytes()
            self.frame_count += 1
            self._frame_seq += 1
        with self._frame_cond:
            self._frame_cond.notify_all()
        self._notify_async_streamers()
        return self._run_ai_on_frame(bgr, source)

    def read_battery_status(self, force: bool = False) -> dict[str, Any]:
        """Read real battery charge from STM32 A0 Freenove 2S divider or Linux /sys/class/power_supply."""
        now = time.monotonic()
        with self._lock:
            if not force and (now - self._battery_last_ts) < 12.0 and self._battery_last_ts > 0:
                return dict(self._battery_cache)
            self._battery_last_ts = now

        # 1. Try STM32U585 A0 ADC (Freenove 4WD Car Shield onboard battery divider: 6.0V = 0% -> 8.4V = 100%)
        mv = self.stm32.read_battery_mv()
        if mv is not None and 3500 <= mv <= 10500:
            volts = round(mv / 1000.0, 2)
            pct = int(round(_clamp((volts - 6.0) / (8.4 - 6.0) * 100.0, 0.0, 100.0)))
            info = {
                "measured": True,
                "percent": pct,
                "voltage_v": volts,
                "source": "freenove_a0_2s_18650",
                "status": "low" if pct <= 20 else "ok",
                "low_battery": pct <= 20,
                "note": f"2S 18650 pack ({volts:.2f}V · {pct}%)",
            }
            with self._lock:
                self._battery_cache = info
            return dict(info)

        # 2. Try UNO Q Linux /sys/class/power_supply/* (e.g. battery / USB-C PD telemetry)
        ps_root = Path("/sys/class/power_supply")
        if ps_root.is_dir():
            for dev in sorted(ps_root.iterdir()):
                cap_f = dev / "capacity"
                volt_f = dev / "voltage_now"
                stat_f = dev / "status"
                if cap_f.is_file():
                    try:
                        pct = int(cap_f.read_text(encoding="utf-8").strip())
                        volts = (
                            round(int(volt_f.read_text(encoding="utf-8").strip()) / 1_000_000.0, 2)
                            if volt_f.is_file()
                            else None
                        )
                        st = stat_f.read_text(encoding="utf-8").strip().lower() if stat_f.is_file() else "ok"
                        info = {
                            "measured": True,
                            "percent": pct,
                            "voltage_v": volts,
                            "source": f"linux:{dev.name}",
                            "status": st,
                            "low_battery": pct <= 20,
                            "note": f"{dev.name} ({pct}%{f' · {volts:.2f}V' if volts else ''})",
                        }
                        with self._lock:
                            self._battery_cache = info
                        return dict(info)
                    except Exception:
                        pass
            # Check if USB-C external power supply voltage is exposed
            for dev in sorted(ps_root.iterdir()):
                volt_f = dev / "voltage_now"
                if volt_f.is_file():
                    try:
                        volts = round(int(volt_f.read_text(encoding="utf-8").strip()) / 1_000_000.0, 2)
                        if volts > 1.0:
                            info = {
                                "measured": False,
                                "percent": None,
                                "voltage_v": volts,
                                "source": f"usb_power:{dev.name}",
                                "status": "usb_powered",
                                "low_battery": False,
                                "note": f"USB-C power ({volts:.2f}V) — switch Freenove 2S pack ON for A0 battery %",
                            }
                            with self._lock:
                                self._battery_cache = info
                            return dict(info)
                    except Exception:
                        pass

        info = {
            "measured": False,
            "percent": None,
            "voltage_v": None,
            "source": "unwired_a0",
            "status": "external_power",
            "low_battery": False,
            "note": "No 2S pack reading on Freenove A0 divider (external power or switch off)",
        }
        with self._lock:
            self._battery_cache = info
        return dict(info)

    def status_snapshot(self) -> dict[str, Any]:
        # Read cached battery telemetry without blocking on STM32 ADC RPC while background polling runs
        poll_thread = self._battery_poll_thread
        if poll_thread is not None and poll_thread.is_alive():
            with self._lock:
                battery_info = dict(self._battery_cache)
        else:
            battery_info = self.read_battery_status(force=False)
        # Never run disk glob/stat inside self._lock (2 s TTL cached outside lock)
        available_models = self.list_available_models(force=False)
        with self._lock:
            if self._latest_async_obs_dets:
                obs_snapshot = [_clone_det(ob) for ob in self._latest_async_obs_dets]
                seen_obs = {(d.get("label"), tuple(d.get("bbox_xyxy") or ())) for d in obs_snapshot}
                for d in self.latest_obstacle_dets:
                    k = (d.get("label"), tuple(d.get("bbox_xyxy") or ()))
                    if k not in seen_obs and d.get("raw_label") is not None:
                        obs_snapshot.append(_clone_det(d))
                self.latest_obstacle_dets = obs_snapshot
            else:
                obs_snapshot = list(self.latest_obstacle_dets)
            return {
                "board": "Qualcomm Arduino UNO Q",
                "camera_source": self.camera_source,
                "frame_size": list(self.frame_size),
                "frame_count": self.frame_count,
                "fps": round(self.fps, 1),
                "battery": battery_info,
                "triangulation": dict(self.triangulator.latest_triangulation),
                "inference_ms": {
                    "fire": self.last_fire_ms,
                    "obstacle": self.last_obstacle_ms,
                    "verifier": (round(float(self.last_verifier_ms), 1) if self.scene_verifier is not None else None),
                },
                "fire_model": (
                    {
                        "name": self.fire_detector.name,
                        "backend": self.fire_detector.backend,
                        "imgsz": self.fire_detector.imgsz,
                        "classes": self.fire_detector.names,
                    }
                    if self.fire_detector
                    else None
                ),
                "obstacle_model": (
                    {
                        "name": self.obstacle_detector.name,
                        "backend": self.obstacle_detector.backend,
                        "imgsz": self.obstacle_detector.imgsz,
                        "classes": self.obstacle_detector.names,
                    }
                    if self.obstacle_detector
                    else None
                ),
                "verifier_model": (
                    {
                        "name": self.scene_verifier.name,
                        "backend": self.scene_verifier.backend,
                        "imgsz": self.scene_verifier.imgsz,
                    }
                    if self.scene_verifier
                    else None
                ),
                "model_error": self.model_error,
                "available_models": available_models,
                "config": {
                    "conf_threshold": self.conf_threshold,
                    "obstacle_threshold": self.obstacle_threshold,
                    "deploy_threshold": self.deploy_threshold,
                    "fire_confirm_seconds": self.fire_confirm_seconds,
                    "zone": self.zone,
                    "speed_limit": self.speed_limit,
                    "motors_armed": self.motors_armed,
                    "auto_patrol": self.auto_patrol,
                },
                "safety": {
                    "manual_stop": self.manual_stop,
                    "passive_drag_mode": True,
                    "blanket_system": "AEGIS-DRAG Passive Blanket · Zero Arm Motors",
                    "stm32_bridge_connected": self.stm32.connected,
                    "stm32_last_error": self.stm32.last_error,
                },
                "fire_detections": list(self.latest_fire_dets),
                "obstacle_detections": obs_snapshot,
                "scene_verifier": dict(self.latest_scene_verifier) if self.latest_scene_verifier else None,
                "navigation": dict(self.latest_navigation),
                "latest_event": self.latest_event,
                "event_log": list(self.event_log[:12]),
                "timestamp": _utc_now(),
            }


def _find_direct_usb_camera(runtime: PyroBotVisionRuntime | None = None) -> str | None:
    """Detect a real USB UVC webcam plugged directly into the UNO Q (skip Qualcomm codec nodes)."""
    for dev in _sorted_video_devices():
        name_file = Path("/sys/class/video4linux") / Path(dev).name / "name"
        try:
            dev_name = name_file.read_text(encoding="utf-8", errors="ignore").strip().lower()
        except Exception:
            dev_name = ""
        if "venus" in dev_name or "codec" in dev_name or "m2m" in dev_name:
            continue
        if runtime is not None:
            with runtime._lock:
                runtime._probing_primary_dev = dev
        cap = cv2.VideoCapture(dev, cv2.CAP_V4L2)
        if cap.isOpened():
            ok, frame = cap.read()
            cap.release()
            if ok and frame is not None:
                return dev
    if runtime is not None:
        with runtime._lock:
            runtime._probing_primary_dev = None
    return None


def _apply_v4l2_max_fps_quality(dev: str) -> None:
    """
    Pure-Python Linux V4L2 ioctl configurator (works natively inside Docker without v4l2-ctl!).
    Locks Logitech C925e to full 60 FPS (exposure_dynamic_framerate=0) and max optical HD quality
    both while stationary and while moving.
    """
    if fcntl is None:
        return
    VIDIOC_S_CTRL = 0xC008561C
    controls = [
        (0x009A0901, 3),    # V4L2_CID_EXPOSURE_AUTO = Aperture Priority (auto-exposure + auto-gain)
        (0x009A0903, 0),    # V4L2_CID_EXPOSURE_AUTO_PRIORITY = 0 (LOCK FULL 60 FPS — never halve FPS!)
        (0x0098091B, 220),  # V4L2_CID_SHARPNESS = 220/255 (razor-sharp HD optics)
        (0x0098091C, 1),    # V4L2_CID_BACKLIGHT_COMPENSATION = 1
        (0x00980901, 136),  # V4L2_CID_CONTRAST = 136
        (0x00980902, 134),  # V4L2_CID_SATURATION = 134
        (0x00980918, 2),    # V4L2_CID_POWER_LINE_FREQUENCY = 60 Hz anti-flicker
        (0x0098090C, 1),    # V4L2_CID_AUTO_WHITE_BALANCE = 1
        (0x009A090C, 1),    # V4L2_CID_FOCUS_AUTO = 1 (continuous autofocus while moving)
    ]
    try:
        with open(dev, "rb+", buffering=0) as fd:
            for cid, val in controls:
                try:
                    fcntl.ioctl(fd, VIDIOC_S_CTRL, struct.pack("Ii", cid, val))
                except Exception:
                    pass
    except Exception:
        pass


def _start_local_usb_camera_watcher(runtime: PyroBotVisionRuntime, ui: WebUI) -> None:
    """Primary robot camera loop: reads USB webcam directly on UNO Q at native 1280x720 60 FPS MJPG."""

    def _loop() -> None:
        cap = None
        active_dev: str | None = None
        cam_label = "uno_q_usb"
        try:
            while not runtime._stop_event.is_set():
                try:
                    # Pause direct V4L2 polling only if an optional PC bench bridge is actively pushing frames
                    if time.monotonic() - runtime.last_frame_ts < 2.5 and runtime.camera_source.startswith("usb_bridge"):
                        if cap is not None:
                            cap.release()
                            cap = None
                            active_dev = None
                            with runtime._lock:
                                runtime._active_primary_dev = None
                                runtime._probing_primary_dev = None
                        runtime._primary_cam_ready.set()
                        runtime._stop_event.wait(0.5)
                        continue

                    if cap is None:
                        dev = _find_direct_usb_camera(runtime)
                        if dev:
                            with runtime._lock:
                                runtime._probing_primary_dev = dev
                            cap = cv2.VideoCapture(dev, cv2.CAP_V4L2)
                            if not cap.isOpened():
                                cap.release()
                                cap = None
                                with runtime._lock:
                                    runtime._probing_primary_dev = None
                                runtime._primary_cam_ready.set()
                                runtime._stop_event.wait(1.0)
                                continue
                            mjpg_fourcc = cv2.VideoWriter_fourcc(*"MJPG")
                            # Native hardware MJPG 1280x720 @ 60.000 FPS (Logitech C925e max FPS + crisp HD 720p!)
                            cap.set(cv2.CAP_PROP_FOURCC, mjpg_fourcc)
                            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
                            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
                            cap.set(cv2.CAP_PROP_FPS, 60)
                            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                            # Request zero-copy raw MJPG bytes; probe 1 frame and fall back cleanly to RGB only on non-MJPG cams
                            cap.set(cv2.CAP_PROP_CONVERT_RGB, 0)
                            ok_probe, probe_frame = cap.read()
                            if ok_probe and probe_frame is not None:
                                is_raw_jpg = (
                                    probe_frame.ndim <= 2
                                    or (probe_frame.ndim == 3 and probe_frame.shape[0] == 1)
                                )
                                if is_raw_jpg:
                                    pb = probe_frame.tobytes()
                                    if len(pb) < 512 or pb[:2] != b"\xff\xd8":
                                        cap.set(cv2.CAP_PROP_CONVERT_RGB, 1)
                                else:
                                    cap.set(cv2.CAP_PROP_CONVERT_RGB, 1)
                            # Apply pure-Python V4L2 controls AFTER opening so OpenCV never overrides dyn_fps=0!
                            _apply_v4l2_max_fps_quality(dev)
                            active_dev = dev
                            name_file = Path("/sys/class/video4linux") / Path(dev).name / "name"
                            try:
                                hw_name = name_file.read_text(encoding="utf-8", errors="ignore").strip()
                            except Exception:
                                hw_name = Path(dev).name
                            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1280)
                            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 720)
                            with runtime._lock:
                                runtime.frame_size = [w, h]
                                runtime._active_primary_dev = active_dev
                                runtime._probing_primary_dev = None
                            runtime._primary_cam_ready.set()
                            cam_label = f"uno_q_usb:{hw_name} ({w}x{h})"
                        else:
                            runtime._primary_cam_ready.set()
                            runtime._stop_event.wait(1.0)
                            continue

                    ok, frame = cap.read()
                    if not ok or frame is None:
                        cap.release()
                        cap = None
                        active_dev = None
                        with runtime._lock:
                            runtime._active_primary_dev = None
                            runtime._probing_primary_dev = None
                        runtime._stop_event.wait(0.5)
                        continue

                    # If V4L2 delivers raw MJPG bytes directly, pass through with zero CPU re-encoding
                    if frame.ndim == 2 and frame.shape[0] == 1 and frame.dtype == np.uint8:
                        raw_bytes = frame.tobytes()
                        if len(raw_bytes) > 2 and raw_bytes[0] == 0xFF and raw_bytes[1] == 0xD8:
                            runtime.ingest_live_jpg(raw_bytes, source=cam_label)
                            continue

                    ok_enc, jpg = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
                    if ok_enc:
                        runtime.ingest_live_jpg(jpg.tobytes(), source=cam_label)
                except Exception:
                    if cap is not None:
                        try:
                            cap.release()
                        except Exception:
                            pass
                        cap = None
                    active_dev = None
                    with runtime._lock:
                        runtime._active_primary_dev = None
                        runtime._probing_primary_dev = None
                    runtime._primary_cam_ready.set()
                    runtime._stop_event.wait(1.0)
        finally:
            if cap is not None:
                cap.release()
            with runtime._lock:
                runtime._active_primary_dev = None
                runtime._probing_primary_dev = None
            runtime._primary_cam_ready.set()

    t = threading.Thread(target=_loop, daemon=True)
    t.start()
    runtime._bg_threads.append(t)


# --- Initialize Runtime & Arduino App Lab WebUI (port 7000) ---
runtime = PyroBotVisionRuntime()
ui = WebUI(port=7000)
# Skip GZipMiddleware on port 7000 so MJPEG / JPEG video frames stream directly with zero buffer delay


@ui.app.middleware("http")
async def _fast_static_cache_headers(request: Request, call_next: Any) -> Response:
    resp = await call_next(request)
    p = request.url.path
    if p.startswith("/vendor/"):
        resp.headers["Cache-Control"] = "public, max-age=604800, immutable"
    elif p.startswith("/js/") or p in ("/app.js", "/style.css"):
        resp.headers["Cache-Control"] = "public, max-age=300"
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    return resp


@ui.app.get("/api/health")
async def api_health() -> JSONResponse:
    return JSONResponse({"ok": True, "board": "Qualcomm Arduino UNO Q", "fps": round(runtime.fps, 1), "timestamp": _utc_now()})


@ui.app.get("/api/status")
async def api_status() -> JSONResponse:
    snap = await asyncio.to_thread(runtime.status_snapshot)
    return JSONResponse(snap)


@ui.app.get("/api/battery")
async def api_battery() -> JSONResponse:
    info = await asyncio.to_thread(runtime.read_battery_status, True)
    return JSONResponse({"ok": True, "battery": info, "timestamp": _utc_now()})


@ui.app.get("/api/distance")
async def api_distance() -> JSONResponse:
    u_cm = await asyncio.to_thread(runtime.stm32.read_distance_cm)
    now_u = time.monotonic()
    with runtime._lock:
        runtime._ultrasonic_last_ts = now_u
        runtime.latest_ultrasonic_cm = u_cm
        sp = dict(runtime.latest_spatial_3d)
        fire_d = [{"label": d["label"], "confidence": d["confidence"], "distance_cm": d.get("distance_cm")} for d in runtime.latest_fire_dets]
        obs_d = [{"label": d["label"], "confidence": d["confidence"], "distance_cm": d.get("distance_cm")} for d in runtime.latest_obstacle_dets]
    return JSONResponse({
        "ok": True,
        "ultrasonic_cm": u_cm,
        "front_clearance_cm": sp.get("front_clearance_cm"),
        "spatial_3d": sp,
        "fire_distances": fire_d,
        "obstacle_distances": obs_d,
        "timestamp": _utc_now(),
    })


@ui.app.get("/api/triangulation")
async def api_triangulation() -> JSONResponse:
    with runtime._lock:
        tri = dict(runtime.triangulator.latest_triangulation)
    return JSONResponse({"ok": True, "triangulation": tri, "timestamp": _utc_now()})


@ui.app.post("/api/triangulation/reset_pose")
async def api_reset_pose(request: Request) -> JSONResponse:
    try:
        raw_body = await request.body()
        body = json.loads(raw_body.decode("utf-8")) if raw_body.strip() else {}
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Expected JSON object")
    vals: dict[str, float] = {}
    for k in ("x_m", "y_m", "heading_deg"):
        try:
            v = float(body.get(k, 0.0))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Invalid numeric value for {k}")
        if not math.isfinite(v):
            raise HTTPException(status_code=400, detail=f"Non-finite value for {k}")
        vals[k] = v
    runtime.triangulator.reset_pose(vals["x_m"], vals["y_m"], vals["heading_deg"])
    with runtime._lock:
        car_dets = list(runtime.latest_fire_dets)
        fw, fh = int(runtime.frame_size[0]), int(runtime.frame_size[1])
    tri = runtime.triangulator.compute(car_dets, fw, fh)
    return JSONResponse({"ok": True, "triangulation": tri})


@ui.app.post("/api/external_camera/config")
async def api_external_camera_config(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Expected JSON object")
    with runtime.triangulator._lock:
        if "url" in body:
            runtime.triangulator.ext_url = str(body["url"]).strip()
        for k in ("x_m", "y_m", "z_m", "yaw_deg", "pitch_deg", "hfov_deg", "vfov_deg"):
            if k in body:
                try:
                    val = float(body[k])
                except (TypeError, ValueError):
                    raise HTTPException(status_code=400, detail=f"Invalid numeric value for {k}")
                if not math.isfinite(val):
                    raise HTTPException(status_code=400, detail=f"Non-finite value for {k}")
                runtime.triangulator.ext_pose[k] = val
    with runtime._lock:
        car_dets = list(runtime.latest_fire_dets)
        fw, fh = int(runtime.frame_size[0]), int(runtime.frame_size[1])
    tri = runtime.triangulator.compute(car_dets, fw, fh)
    return JSONResponse({"ok": True, "external_camera": tri.get("external_camera"), "triangulation": tri})


@ui.app.post("/api/external_camera/frame")
async def api_external_camera_frame(request: Request) -> JSONResponse:
    raw = await request.body()
    if not raw:
        return JSONResponse({"ok": False, "error": "Empty JPEG body"}, status_code=400)
    arr = np.frombuffer(raw, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return JSONResponse({"ok": False, "error": "Invalid JPEG"}, status_code=400)
    h, w = bgr.shape[:2]
    fire_dets: list[dict[str, Any]] = []
    with runtime._lock:
        det = runtime.fire_detector
        conf_th = runtime.conf_threshold
    if det is not None:
        raw_d, _ = await asyncio.to_thread(det.detect, bgr, conf_th)
        for d in raw_d:
            grp, canon = _categorize_unified_label(d["label"])
            if grp == "fire":
                item = dict(d)
                item["label"] = canon
                fire_dets.append(item)
    src = request.query_params.get("source", "external_wifi_cam")
    runtime.triangulator.update_external_detections(fire_dets, w, h, source=src)
    with runtime._lock:
        car_dets = list(runtime.latest_fire_dets)
        fw, fh = int(runtime.frame_size[0]), int(runtime.frame_size[1])
    tri = runtime.triangulator.compute(car_dets, fw, fh)
    return JSONResponse({"ok": True, "external_fire_detections": fire_dets, "triangulation": tri})


@ui.app.get("/api/move")
async def api_move() -> JSONResponse:
    snap = await asyncio.to_thread(runtime.status_snapshot)
    return JSONResponse(
        {
            "navigation": snap["navigation"],
            "safety": snap["safety"],
            "fire_detections": snap["fire_detections"],
            "obstacle_detections": snap["obstacle_detections"],
            "timestamp": snap["timestamp"],
        }
    )


@ui.app.get("/api/models")
async def api_models() -> JSONResponse:
    models = await asyncio.to_thread(runtime.list_available_models, True)
    return JSONResponse({"models": models, "models_dir": str(MODELS_DIR)})


@ui.app.post("/api/model")
async def api_select_model(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Expected JSON object")
    out: dict[str, Any] = {}
    if "fire_model" in body:
        fname = str(body["fire_model"] or "").strip()
        if not fname:
            with runtime._lock:
                runtime.fire_detector = None
                runtime.latest_fire_dets = []
                runtime._last_fire_dets_cache = []
                runtime._last_fire_dets_mono = 0.0
                runtime._fire_confirmed_since = None
                runtime.fire_hold_seconds = 0.0
                runtime._push_log("info", "Unloaded fire AI model (waiting for model).")
            runtime.invalidate_models_cache()
            out["fire_model"] = None
        else:
            try:
                out["fire_model"] = await asyncio.to_thread(runtime.load_fire_model, fname)
                runtime._push_log("info", f"Loaded fire AI model: {out['fire_model']['loaded']}")
            except Exception as exc:
                raise HTTPException(status_code=400, detail=str(exc))
    if "obstacle_model" in body:
        oname = str(body["obstacle_model"] or "").strip()
        if not oname:
            with runtime._lock:
                runtime.obstacle_detector = None
                runtime.latest_obstacle_dets = []
                runtime._latest_async_obs_dets = []
                runtime._push_log("info", "Unloaded obstacle AI model.")
            runtime.invalidate_models_cache()
            out["obstacle_model"] = None
        else:
            try:
                out["obstacle_model"] = await asyncio.to_thread(runtime.load_obstacle_model, oname)
                runtime._push_log("info", f"Loaded obstacle AI model: {out['obstacle_model']['loaded']}")
            except Exception as exc:
                raise HTTPException(status_code=400, detail=str(exc))
    snap = await asyncio.to_thread(runtime.status_snapshot)
    ui.send_message("state_update", snap)
    return JSONResponse({"ok": True, **out})


@ui.app.post("/api/models/upload")
async def api_upload_model(file: UploadFile = File(...), role: str = "fire", activate: bool = True) -> JSONResponse:
    safe_name = Path(file.filename or "custom_model.onnx").name
    if not safe_name.lower().endswith(".onnx") or len(safe_name) <= 5 or safe_name.startswith("."):
        raise HTTPException(status_code=400, detail="Only .onnx model files are supported.")
    dest = MODELS_DIR / safe_name
    tmp_dest = MODELS_DIR / f".upload-{os.getpid()}-{time.monotonic_ns()}-{safe_name}"

    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > MAX_MODEL_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Model exceeds 120 MB upload limit.")
        chunks.append(chunk)
    if total_bytes == 0:
        raise HTTPException(status_code=400, detail="Empty model upload.")
    data = b"".join(chunks)

    def _stage_and_validate() -> dict[str, Any] | None:
        try:
            tmp_dest.write_bytes(data)
            default_names = OBSTACLE_DEFAULT_NAMES if role == "obstacle" else UNIFIED_DEFAULT_NAMES
            # Validate ONNX graph in temp path BEFORE moving into MODELS_DIR
            OnnxYoloDetector(tmp_dest, default_names, threads=1)
            os.replace(tmp_dest, dest)
        except Exception:
            try:
                tmp_dest.unlink(missing_ok=True)
            except Exception:
                pass
            raise
        runtime.invalidate_models_cache()
        if activate:
            if role == "obstacle":
                return runtime.load_obstacle_model(safe_name)
            return runtime.load_fire_model(safe_name)
        return None

    try:
        loaded = await asyncio.to_thread(_stage_and_validate)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or unloadable ONNX model {safe_name}: {exc}")

    runtime._push_log("info", f"Uploaded & saved local AI model: {safe_name} ({total_bytes / (1024 * 1024):.1f} MB)")
    snap = await asyncio.to_thread(runtime.status_snapshot)
    ui.send_message("state_update", snap)
    return JSONResponse({"ok": True, "saved": safe_name, "size_mb": round(total_bytes / (1024 * 1024), 2), "loaded": loaded})


@ui.app.post("/api/frame")
async def api_ingest_frame(request: Request, sync: int = 0) -> JSONResponse:
    raw = await request.body()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty frame payload")
    source = request.headers.get("X-Pyro-Camera", "usb_bridge:Logitech-C925e")
    if sync:
        arr = np.frombuffer(raw, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None:
            raise HTTPException(status_code=400, detail="Invalid JPEG image")
        result = await asyncio.to_thread(runtime.process_frame, bgr, source)
    else:
        result = runtime.ingest_live_jpg(raw, source)
    return JSONResponse(result)


@ui.app.get("/api/snapshot.jpg")
async def api_snapshot(annotated: int = 0, hq: int = 0) -> Response:
    _, jpg = await asyncio.to_thread(runtime.get_stream_jpg, bool(annotated), bool(hq))
    if not jpg:
        placeholder = np.full((360, 640, 3), (10, 7, 2), dtype=np.uint8)
        cv2.putText(
            placeholder,
            "PyroBot UNO Q — Waiting for Webcam Stream...",
            (55, 185),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            (222, 151, 2),
            2,
            cv2.LINE_AA,
        )
        _, buf = cv2.imencode(".jpg", placeholder)
        jpg = buf.tobytes()
    return Response(content=jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store, max-age=0"})


@ui.app.websocket("/ws/camera")
async def ws_camera_zero_lag(websocket: WebSocket) -> None:
    """
    INSTANTANEOUS zero-copy binary JPEG WebSocket stream with 2-credit pipelined flow control.
    Overlaps network transit with client GPU decode (~30-45 FPS over Cloudflare WSS & 50+ FPS on LAN)
    while keeping in-flight buffer capped at 2 frames so latency stays ultra-low!
    """
    await websocket.accept()
    loop = asyncio.get_running_loop()
    ev = asyncio.Event()
    ack_ev = asyncio.Event()
    entry = (loop, ev)
    with runtime._listeners_lock:
        runtime._stream_listeners.add(entry)
    credits = [2]  # 2-credit pipelining: saturates LAN & Cloudflare WSS without bufferbloat!
    closed = [False]

    async def _ack_reader() -> None:
        try:
            while not closed[0]:
                await websocket.receive_text()
                credits[0] = min(2, credits[0] + 1)
                ack_ev.set()
        except Exception:
            closed[0] = True
            ack_ev.set()
            ev.set()

    reader_task = asyncio.create_task(_ack_reader())
    last_seq = -1
    try:
        while not closed[0]:
            if credits[0] <= 0:
                ack_ev.clear()
                if credits[0] <= 0:
                    try:
                        await asyncio.wait_for(ack_ev.wait(), timeout=0.35)
                    except asyncio.TimeoutError:
                        credits[0] = 1
                continue
            ev.clear()
            # Zero-copy fast path directly on event loop (takes <0.05 ms — avoids thread-pool wakeup lag!)
            with runtime._lock:
                seq = runtime._frame_seq
                raw_jpg = runtime.latest_raw_jpg
            if raw_jpg and seq != last_seq and len(raw_jpg) <= 130_000 and raw_jpg[:2] == b"\xff\xd8":
                jpg = raw_jpg
            elif raw_jpg and seq != last_seq:
                seq, jpg = await asyncio.to_thread(runtime.get_stream_jpg, False, False)
            else:
                jpg = b""
            if jpg and seq != last_seq:
                last_seq = seq
                credits[0] -= 1
                await websocket.send_bytes(jpg)
            else:
                try:
                    await asyncio.wait_for(ev.wait(), timeout=0.12)
                except asyncio.TimeoutError:
                    pass
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        closed[0] = True
        reader_task.cancel()
        await asyncio.gather(reader_task, return_exceptions=True)
        with runtime._listeners_lock:
            runtime._stream_listeners.discard(entry)


@ui.app.get("/api/stream.mjpg")
async def api_mjpeg_stream(annotated: int = 0) -> StreamingResponse:
    """Zero-bufferbloat MJPEG stream (~35 KB compact HD frames, paced cleanly to prevent Wi-Fi TCP queue buildup)."""
    want_ann = bool(annotated)

    async def _gen():
        loop = asyncio.get_running_loop()
        ev = asyncio.Event()
        entry = (loop, ev)
        with runtime._listeners_lock:
            runtime._stream_listeners.add(entry)
            if want_ann:
                runtime._annotated_clients += 1
        last_seq = -1
        last_sent = 0.0
        try:
            while True:
                ev.clear()
                now = time.monotonic()
                if now - last_sent < 0.015:
                    await asyncio.sleep(0.015 - (now - last_sent))
                seq, jpg = await asyncio.to_thread(runtime.get_stream_jpg, want_ann, False)
                if jpg and seq != last_seq:
                    last_seq = seq
                    last_sent = time.monotonic()
                    yield (
                        b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                        + str(len(jpg)).encode("ascii")
                        + b"\r\n\r\n"
                        + jpg
                        + b"\r\n"
                    )
                try:
                    await asyncio.wait_for(ev.wait(), timeout=0.5)
                except asyncio.TimeoutError:
                    pass
        finally:
            with runtime._listeners_lock:
                runtime._stream_listeners.discard(entry)
                if want_ann:
                    runtime._annotated_clients = max(0, runtime._annotated_clients - 1)

    return StreamingResponse(
        _gen(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


def _mix_freenove_manual_drive(throttle: float, steer: float, speed_limit: float) -> tuple[int, int]:
    """
    Calibrated Freenove 4WD manual joystick mixer (shared by /ws/control and /api/drive).
    4WD skid-steer left/right turns must overcome 4-wheel lateral tire scrub + dragging blanket,
    so pure turns boost straight to 92%..100% opposing pivot and diagonal turns counter-drive inner wheels.
    """
    if abs(throttle) < 0.08 and abs(steer) < 0.08:
        return 0, 0
    # Pure or near-pure left/right turn -> ALWAYS full ±100% opposing tank pivot so 4WD + dragging blanket turns immediately!
    if abs(steer) >= 0.12 and abs(throttle) < 0.45:
        if steer > 0:
            return 100, -100   # Turn RIGHT (left forward 100%, right reverse -100%)
        return -100, 100       # Turn LEFT  (left reverse -100%, right forward 100%)

    cap = int(round(_clamp(speed_limit, 0.15, 1.0) * 100))
    # Diagonal turns while driving -> drive outer wheels at max(95, cap) and counter-drive inner wheels at -55
    if abs(steer) >= 0.22 and abs(throttle) >= 0.45:
        outer = max(95, cap)
        inner = -55
        if throttle > 0:
            return (outer, inner) if steer > 0 else (inner, outer)
        return (-inner, -outer) if steer > 0 else (-outer, -inner)

    # Straight or gentle curving drive with full 1.0 steering authority
    left_raw = _clamp(throttle + steer, -1.0, 1.0)
    right_raw = _clamp(throttle - steer, -1.0, 1.0)
    left_pct = int(round(left_raw * cap))
    right_pct = int(round(right_raw * cap))
    floor = min(34, cap)
    if abs(left_pct) > 0 and abs(left_pct) < floor:
        left_pct = floor if left_pct > 0 else -floor
    if abs(right_pct) > 0 and abs(right_pct) < floor:
        right_pct = floor if right_pct > 0 else -floor
    left_pct = int(_clamp(left_pct, -cap, cap))
    right_pct = int(_clamp(right_pct, -cap, cap))
    return left_pct, right_pct


@ui.app.websocket("/ws/control")
async def ws_control_zero_lag(websocket: WebSocket) -> None:
    """Zero-RTT WebSocket joystick & instant E-STOP/brake channel for Web & iOS controllers."""
    await websocket.accept()
    with runtime._lock:
        runtime._control_seq += 1
        conn_id = runtime._control_seq
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                body = json.loads(raw)
            except Exception:
                await websocket.send_text('{"ok":false,"error":"Invalid JSON"}')
                continue
            if not isinstance(body, dict):
                await websocket.send_text('{"ok":false,"error":"Expected JSON object"}')
                continue

            cmd = str(body.get("cmd", "drive")).lower()
            if cmd == "estop":
                def _ws_latch_estop() -> None:
                    with runtime._estop_op_lock:
                        with runtime._lock:
                            runtime._estop_clear_seq += 1
                            runtime.manual_stop = True
                            runtime._manual_drive_lr = (0, 0)
                            runtime._manual_drive_until = 0.0
                            runtime._target_ai_lr = (0, 0)
                            runtime._smooth_lr = [0.0, 0.0]
                            runtime.latest_navigation["motor_left_pct"] = 0
                            runtime.latest_navigation["motor_right_pct"] = 0
                        runtime.stm32.trigger_estop()
                    send_telegram_alert("estop", "E-stop pressed", detail="All drive motors halted.")

                await asyncio.to_thread(_ws_latch_estop)
                await websocket.send_text('{"ok":true,"manual_stop":true,"motor_left_pct":0,"motor_right_pct":0}')
                continue

            estop_latched = False
            force_drive = False
            try:
                now_m = time.monotonic()
                with runtime._lock:
                    if runtime.manual_stop:
                        estop_latched = True
                    elif cmd == "stop":
                        left_pct, right_pct = 0, 0
                        force_drive = True
                        runtime._active_control_id = conn_id
                        runtime._manual_drive_lr = (0, 0)
                        runtime._manual_drive_until = 0.0
                        runtime._smooth_lr = [0.0, 0.0]
                    else:
                        throttle = float(_clamp(float(body.get("throttle", 0.0)), -1.0, 1.0))
                        steer = float(_clamp(float(body.get("steer", 0.0)), -1.0, 1.0))
                        speed_limit = float(_clamp(float(body.get("speed_limit", runtime.speed_limit)), 0.15, 1.0))
                        duration_ms = int(_clamp(float(body.get("duration_ms", 350)), 0, 2000))
                        prev_lr = runtime._manual_drive_lr
                        prev_active = now_m < runtime._manual_drive_until
                        if duration_ms <= 0:
                            left_pct, right_pct = 0, 0
                        else:
                            left_pct, right_pct = _mix_freenove_manual_drive(throttle, steer, speed_limit)
                            left_pct, right_pct = runtime.apply_manual_safety_guards(left_pct, right_pct)
                        force_drive = (
                            (left_pct == 0 and right_pct == 0)
                            or (not prev_active)
                            or ((left_pct, right_pct) != prev_lr)
                        )
                        runtime._active_control_id = conn_id
                        runtime._manual_drive_lr = (left_pct, right_pct)
                        runtime._manual_drive_until = now_m + (duration_ms / 1000.0) if (left_pct or right_pct) else 0.0
                        runtime._smooth_lr = [float(left_pct), float(right_pct)]
            except (TypeError, ValueError):
                await websocket.send_text('{"ok":false,"error":"Invalid numeric drive parameter"}')
                continue

            if estop_latched:
                def _ws_ensure_estop() -> None:
                    with runtime._estop_op_lock:
                        with runtime._lock:
                            still_estop = runtime.manual_stop
                        if still_estop:
                            runtime.stm32.trigger_estop()

                await asyncio.to_thread(_ws_ensure_estop)
                await websocket.send_text('{"ok":false,"manual_stop":true,"motor_left_pct":0,"motor_right_pct":0}')
                continue

            # Instant direct STM32 write off the event loop (< 15 ms wheel reaction / instant brake!)
            await asyncio.to_thread(runtime.stm32.set_drive, left_pct, right_pct, force_drive)
            await websocket.send_text(json.dumps({"ok": True, "motor_left_pct": left_pct, "motor_right_pct": right_pct}))
    except (WebSocketDisconnect, Exception):
        # Auto-brake safely if the active driving controller WebSocket disconnects!
        should_brake = False
        with runtime._lock:
            if runtime._active_control_id == conn_id:
                runtime._active_control_id = None
                runtime._manual_drive_lr = (0, 0)
                runtime._manual_drive_until = 0.0
                runtime._smooth_lr = [0.0, 0.0]
                should_brake = True
        if should_brake:
            await asyncio.to_thread(runtime.stm32.set_drive, 0, 0, True)


@ui.app.post("/api/drive")
async def api_manual_drive(request: Request) -> JSONResponse:
    """Direct operator / chatbot drive command with E-STOP interlock (20 Hz motor loop handles auto-brake expiry)."""
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Expected JSON object")

    estop_latched = False
    try:
        with runtime._lock:
            if runtime.manual_stop:
                estop_latched = True
            else:
                throttle = float(_clamp(float(body.get("throttle", 0.0)), -1.0, 1.0))
                steer = float(_clamp(float(body.get("steer", 0.0)), -1.0, 1.0))
                speed_limit = float(_clamp(float(body.get("speed_limit", runtime.speed_limit)), 0.15, 1.0))
                duration_ms = int(_clamp(float(body.get("duration_ms", 650)), 0, 2000))
                if duration_ms <= 0:
                    left_pct, right_pct = 0, 0
                else:
                    left_pct, right_pct = _mix_freenove_manual_drive(throttle, steer, speed_limit)
                    left_pct, right_pct = runtime.apply_manual_safety_guards(left_pct, right_pct)
                # Clear WS owner so a stale /ws/control disconnect cannot brake active HTTP driving
                runtime._active_control_id = None
                runtime._manual_drive_lr = (left_pct, right_pct)
                runtime._manual_drive_until = time.monotonic() + (duration_ms / 1000.0) if (left_pct != 0 or right_pct != 0) else 0.0
                runtime._smooth_lr = [float(left_pct), float(right_pct)]
                runtime.latest_navigation["motor_left_pct"] = left_pct
                runtime.latest_navigation["motor_right_pct"] = right_pct
                if left_pct == 0 and right_pct == 0:
                    runtime._push_log("info", "Operator/chatbot stopped drive wheels.")
                else:
                    runtime._push_log("info", f"Operator/chatbot drive L:{left_pct:+d}% R:{right_pct:+d}% ({duration_ms}ms)")
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid numeric drive parameter")

    if estop_latched:
        def _http_ensure_estop() -> None:
            with runtime._estop_op_lock:
                with runtime._lock:
                    still_estop = runtime.manual_stop
                if still_estop:
                    runtime.stm32.trigger_estop()

        await asyncio.to_thread(_http_ensure_estop)
        return JSONResponse(
            {"ok": False, "error": "E-STOP is latched. Clear E-STOP first.", "manual_stop": True},
            status_code=409,
        )

    await asyncio.to_thread(runtime.stm32.set_drive, left_pct, right_pct, force=True)
    return JSONResponse({"ok": True, "motor_left_pct": left_pct, "motor_right_pct": right_pct, "duration_ms": duration_ms})


@ui.app.post("/api/estop")
async def api_estop() -> JSONResponse:
    def _latch_estop() -> None:
        with runtime._estop_op_lock:
            with runtime._lock:
                runtime._estop_clear_seq += 1
                runtime.manual_stop = True
                runtime._manual_drive_lr = (0, 0)
                runtime._manual_drive_until = 0.0
                runtime._target_ai_lr = (0, 0)
                runtime._smooth_lr = [0.0, 0.0]
                runtime.latest_navigation["motor_left_pct"] = 0
                runtime.latest_navigation["motor_right_pct"] = 0
                runtime._push_log("estop", "Manual E-STOP latched — all drive motors halted.")
            runtime.stm32.trigger_estop()
        send_telegram_alert("estop", "E-stop pressed", detail="All drive motors halted.")

    await asyncio.to_thread(_latch_estop)
    snap = await asyncio.to_thread(runtime.status_snapshot)
    ui.send_message("state_update", snap)
    return JSONResponse({"ok": True, "manual_stop": True})


@ui.app.post("/api/clear_estop")
async def api_clear_estop() -> JSONResponse:
    def _clear_estop() -> tuple[bool, bool]:
        with runtime._estop_op_lock:
            with runtime._lock:
                runtime._estop_clear_seq += 1
                my_seq = runtime._estop_clear_seq
            was_connected = bool(runtime.stm32.connected)
            cleared = bool(runtime.stm32.clear_estop())
            is_connected = bool(runtime.stm32.connected)
            if not cleared and (was_connected or is_connected):
                with runtime._lock:
                    runtime.manual_stop = True
                    runtime._push_log("estop", "STM32 failed to clear E-STOP — keeping E-STOP latched.")
                return False, True
            with runtime._lock:
                if runtime._estop_clear_seq == my_seq:
                    runtime._estop_clear_seq += 1
                    runtime.manual_stop = False
                    runtime._push_log("clear", "E-STOP cleared — PyroBot ready.")
                return True, runtime.manual_stop

    ok, manual_stop = await asyncio.to_thread(_clear_estop)
    snap = await asyncio.to_thread(runtime.status_snapshot)
    ui.send_message("state_update", snap)
    if not ok:
        return JSONResponse(
            {"ok": False, "manual_stop": True, "detail": "STM32 failed to clear E-STOP"},
            status_code=503,
        )
    return JSONResponse({"ok": True, "manual_stop": manual_stop})


@ui.app.post("/api/config")
async def api_config(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Expected JSON object")
    stop_motors_now = False
    try:
        with runtime._lock:
            if "conf_threshold" in body:
                runtime.conf_threshold = float(_clamp(float(body["conf_threshold"]), 0.05, 0.95))
            if "deploy_threshold" in body:
                runtime.deploy_threshold = float(_clamp(float(body["deploy_threshold"]), 0.05, 0.99))
            if "fire_confirm_seconds" in body:
                runtime.fire_confirm_seconds = float(_clamp(float(body["fire_confirm_seconds"]), 0.0, 30.0))
            if "speed_limit" in body:
                runtime.speed_limit = float(_clamp(float(body["speed_limit"]), 0.20, 1.0))
            if "auto_patrol" in body:
                runtime.auto_patrol = bool(body["auto_patrol"])
                if not runtime.auto_patrol:
                    runtime._target_ai_lr = (0, 0)
                    runtime._smooth_lr = [0.0, 0.0]
                    runtime.latest_navigation["motor_left_pct"] = 0
                    runtime.latest_navigation["motor_right_pct"] = 0
                    stop_motors_now = True
            if "motors_armed" in body:
                runtime.motors_armed = bool(body["motors_armed"])
                if not runtime.motors_armed:
                    runtime._smooth_lr = [0.0, 0.0]
                    stop_motors_now = True
            if "zone" in body:
                runtime.zone = str(body["zone"]).strip() or DEFAULT_ZONE
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid numeric config value")
    if stop_motors_now:
        await asyncio.to_thread(runtime.stm32.set_drive, 0, 0)
    snap = await asyncio.to_thread(runtime.status_snapshot)
    ui.send_message("state_update", snap)
    return JSONResponse({"ok": True, "config": snap["config"]})


def _start_external_camera_watcher(runtime: PyroBotVisionRuntime) -> None:
    """
    Background watcher for an optional 2nd External Camera (2nd USB webcam or configured
    IP/RTSP/MJPEG URL). Automatically upgrades triangulation to dual-camera 3D mode
    whenever the external camera connects — stays completely idle when disconnected!
    """

    def _dev_num(dev_path: str | None) -> int | None:
        if not dev_path:
            return None
        m = re.search(r"(\d+)$", dev_path)
        return int(m.group(1)) if m else None

    def _loop() -> None:
        cap = None
        active_src = ""
        try:
            # Wait for primary USB camera probe to finish (max 4 s) so external watcher never hijacks /dev/video2
            wait_deadline = time.monotonic() + 4.0
            while not runtime._stop_event.is_set() and not runtime._primary_cam_ready.is_set():
                rem = wait_deadline - time.monotonic()
                if rem <= 0:
                    break
                runtime._primary_cam_ready.wait(timeout=min(0.25, rem))

            while not runtime._stop_event.is_set():
                try:
                    with runtime.triangulator._lock:
                        ext_url = runtime.triangulator.ext_url
                    target = ext_url
                    if not target:
                        # Auto-detect a 2nd physical UVC USB camera (skip codec nodes & active/probing primary camera)
                        with runtime._lock:
                            primary_dev = runtime._active_primary_dev
                            probing_dev = runtime._probing_primary_dev
                            bridge_active = (
                                time.monotonic() - runtime.last_frame_ts < 2.5
                                and runtime.camera_source.startswith("usb_bridge")
                            )
                        primary_ready = runtime._primary_cam_ready.is_set()
                        primary_idx = _dev_num(primary_dev)
                        probing_idx = _dev_num(probing_dev)
                        for dev in _sorted_video_devices():
                            if dev == primary_dev or dev == probing_dev:
                                continue
                            idx = _dev_num(dev)
                            # Skip Qualcomm video0/video1 codec nodes and primary UVC camera's metadata sibling (idx+1)
                            if idx is not None and idx < 2:
                                continue
                            if primary_idx is not None and idx in (primary_idx, primary_idx + 1):
                                continue
                            if probing_idx is not None and idx in (probing_idx, probing_idx + 1):
                                continue
                            # Reserve default primary USB webcam index 2 (+ metadata sibling 3) until primary is claimed
                            if (not primary_ready or (primary_dev is None and not bridge_active)) and idx in (2, 3):
                                continue
                            nf = Path("/sys/class/video4linux") / Path(dev).name / "name"
                            try:
                                dname = nf.read_text(encoding="utf-8", errors="ignore").strip().lower()
                            except Exception:
                                dname = ""
                            if not dname or "venus" in dname or "codec" in dname or "m2m" in dname:
                                continue
                            target = dev
                            break

                    if not target:
                        if cap is not None:
                            cap.release()
                            cap = None
                            active_src = ""
                        runtime._stop_event.wait(3.0)
                        continue

                    if cap is None or active_src != target:
                        if cap is not None:
                            cap.release()
                        cap = cv2.VideoCapture(target, cv2.CAP_V4L2) if target.startswith("/dev/") else cv2.VideoCapture(target)
                        active_src = target
                        if not cap.isOpened():
                            cap.release()
                            cap = None
                            active_src = ""
                            runtime._stop_event.wait(3.0)
                            continue

                    ok, bgr = cap.read()
                    if not ok or bgr is None:
                        cap.release()
                        cap = None
                        active_src = ""
                        runtime._stop_event.wait(2.0)
                        continue

                    h, w = bgr.shape[:2]
                    fire_dets: list[dict[str, Any]] = []
                    with runtime._lock:
                        det = runtime.fire_detector
                        conf_th = runtime.conf_threshold
                    if det is not None:
                        raw_d, _ = det.detect(bgr, conf_th=conf_th)
                        for d in raw_d:
                            grp, canon = _categorize_unified_label(d["label"])
                            if grp == "fire":
                                item = dict(d)
                                item["label"] = canon
                                fire_dets.append(item)
                    runtime.triangulator.update_external_detections(fire_dets, w, h, source=f"external:{active_src}")
                    runtime._stop_event.wait(0.35)
                except Exception:
                    runtime._stop_event.wait(2.0)
        finally:
            if cap is not None:
                cap.release()

    t = threading.Thread(target=_loop, daemon=True)
    t.start()
    runtime._bg_threads.append(t)


ui.on_connect(lambda sid: ui.send_message("state_update", runtime.status_snapshot(), sid))
if os.environ.get("PYRO_DISABLE_BG_THREADS", "0") != "1":
    _start_local_usb_camera_watcher(runtime, ui)
    _start_external_camera_watcher(runtime)

App.run()
