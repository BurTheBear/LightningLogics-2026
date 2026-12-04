"""Pranav's SigLIP Fire-Type Identification Model — On-Device Arduino UNO Q Engine.

Runs `Xenova/siglip-base-patch16-224` (quantized vision encoder ONNX + precomputed
normalized text embeddings for the exact 16 phrases from WEB APP (PRANAV)/hero-site/server/fireType.mjs)
locally on the Qualcomm Arduino UNO Q via ARM64 `onnxruntime`.

STRICT SAFETY INVARIANTS (matches WEB APP (PRANAV)/hero-site/FIRE-TYPE.md):
  - INFORMATION ONLY ("AI guess, not verified").
  - NEVER triggers, enables, gates, or blocks robot driving, obstacle avoidance,
    fire-blanket arm deployment, stop, or E-STOP. Only Atharv's unified model controls motion & blanket.
  - Runs strictly asynchronously on a single background worker thread so camera streaming
    and motor control never wait on it. Any error cleanly falls back to "unknown".
"""

from __future__ import annotations

import json
import threading
import time
from collections import deque
from datetime import datetime, UTC
from pathlib import Path
from typing import Any

import cv2
import numpy as np

try:
    import onnxruntime as ort  # type: ignore
except Exception:
    ort = None

MODEL_ID = "Xenova/siglip-base-patch16-224"
NOTE = "AI guess, not verified"
FIRE_TYPES = ("grease", "oven_microwave", "electrical", "combustible")
MARGIN = 0.05
MIN_VOTES = 3
FRAMES_WANTED = 5
COOLDOWN_SEC = 30.0

CLASS_PHRASES: dict[str, list[str]] = {
    "grease": [
        "a frying pan on fire on a stove",
        "flames rising from a pot of cooking oil",
        "a grease fire on a kitchen stovetop",
    ],
    "oven_microwave": [
        "flames inside an oven",
        "a fire inside a microwave oven",
        "fire behind the glass door of an oven",
    ],
    "electrical": [
        "a burning electrical outlet",
        "a power cord on fire",
        "sparks and flames from a toaster plug",
    ],
    "combustible": [
        "a burning paper towel in a kitchen",
        "a dish towel on fire",
        "burning cardboard box in a kitchen",
    ],
    "no_fire": [
        "a normal kitchen with no fire",
        "steam rising from a pot",
        "a red glowing stove burner",
        "a lit candle on a table",
    ],
}

FIRE_TYPE_LABELS: dict[str, str] = {
    "grease": "Grease fire",
    "oven_microwave": "Oven or microwave",
    "electrical": "Electrical",
    "combustible": "Paper or cloth",
    "unknown": "Unknown type",
}

LAST_LINE = "If it is spreading or not out, get everyone out and call 911."
FIRE_TYPE_TIPS: dict[str, str] = {
    "grease": f"Turn off the burner, slide a lid or baking sheet over the pan, never water. {LAST_LINE}",
    "oven_microwave": f"Oven: keep the door closed, turn it off. Microwave: keep the door closed, unplug it. {LAST_LINE}",
    "electrical": f"Never water; unplug only if safe. {LAST_LINE}",
    "combustible": f"Water is okay on a small paper or cloth fire. {LAST_LINE}",
    "unknown": LAST_LINE,
}


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def score_frame(phrase_scores: dict[str, float], margin: float = MARGIN) -> tuple[str, dict[str, float]]:
    """Exact port of Pranav's scoreFrame() from fireType.mjs."""
    class_scores: dict[str, float] = {}
    for cls, phrases in CLASS_PHRASES.items():
        vals = [float(phrase_scores[p]) for p in phrases if p in phrase_scores and np.isfinite(phrase_scores[p])]
        class_scores[cls] = float(sum(vals) / len(vals)) if vals else float("-inf")

    ranked = sorted(((c, class_scores[c]) for c in FIRE_TYPES), key=lambda kv: kv[1], reverse=True)
    best_cls, best_score = ranked[0]
    second_score = ranked[1][1]
    no_fire_vals = [float(phrase_scores[p]) for p in CLASS_PHRASES["no_fire"] if p in phrase_scores and np.isfinite(phrase_scores[p])]
    no_fire_best = max(no_fire_vals) if no_fire_vals else float("-inf")

    if not np.isfinite(best_score):
        return "unknown", class_scores
    if (best_score - second_score) < margin:
        return "unknown", class_scores
    if best_score <= no_fire_best:
        return "unknown", class_scores
    return best_cls, class_scores


def vote_frames(labels: list[str], min_votes: int = MIN_VOTES) -> dict[str, Any]:
    """Exact port of Pranav's voteFrames() from fireType.mjs."""
    frames = len(labels)
    counts: dict[str, int] = {}
    for lbl in labels:
        if lbl in FIRE_TYPES:
            counts[lbl] = counts.get(lbl, 0) + 1
    best_cls = None
    best_count = 0
    for cls, n in counts.items():
        if n > best_count:
            best_cls = cls
            best_count = n
    if best_cls and best_count >= min_votes:
        return {"fireType": best_cls, "agreement": f"{best_count}/{frames}", "frames": frames}
    unknown_count = sum(1 for lbl in labels if lbl not in FIRE_TYPES)
    return {"fireType": "unknown", "agreement": f"{unknown_count}/{frames}", "frames": frames}


class SiglipFireTypeClassifier:
    """Async on-device SigLIP fire-type identifier (information only)."""

    def __init__(self, model_dir: Path) -> None:
        self.model_dir = Path(model_dir)
        self._lock = threading.Lock()
        self._session: Any = None
        self._input_name: str = "pixel_values"
        self._phrases: list[str] = []
        self._text_embeds: np.ndarray | None = None
        self._logit_scale: float = 117.3
        self._logit_bias: float = -12.9
        self._image_size: int = 224
        self._mean = np.array([0.5, 0.5, 0.5], dtype=np.float32)
        self._std = np.array([0.5, 0.5, 0.5], dtype=np.float32)

        self.loaded = False
        self.load_error: str | None = None
        self._running = False
        self._last_run_ts = 0.0
        self._frame_ring: deque[np.ndarray] = deque(maxlen=10)
        self.latest_result: dict[str, Any] | None = None

        self._try_load()

    def _try_load(self) -> None:
        vision_path = self.model_dir / "vision_model_quantized.onnx"
        embeds_path = self.model_dir / "fire_type_embeddings.npz"
        meta_path = self.model_dir / "fire_type_meta.json"
        if not vision_path.is_file() or not embeds_path.is_file():
            self.loaded = False
            return
        if ort is None:
            self.load_error = "onnxruntime not available"
            self.loaded = False
            return
        try:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = 2
            opts.inter_op_num_threads = 1
            opts.enable_mem_pattern = False
            opts.enable_cpu_mem_arena = False
            sess = ort.InferenceSession(str(vision_path), sess_options=opts, providers=["CPUExecutionProvider"])
            self._input_name = sess.get_inputs()[0].name
            data = np.load(str(embeds_path), allow_pickle=False)
            self._text_embeds = data["text_embeds"].astype(np.float32)
            if meta_path.is_file():
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                self._phrases = [str(p) for p in meta.get("phrases", [])]
                self._logit_scale = float(meta.get("logit_scale", self._logit_scale))
                self._logit_bias = float(meta.get("logit_bias", self._logit_bias))
                self._image_size = int(meta.get("image_size", 224))
                if isinstance(meta.get("mean"), list) and len(meta["mean"]) == 3:
                    self._mean = np.array(meta["mean"], dtype=np.float32)
                if isinstance(meta.get("std"), list) and len(meta["std"]) == 3:
                    self._std = np.array(meta["std"], dtype=np.float32)
            self._session = sess
            self.loaded = True
            self.load_error = None
        except Exception as exc:
            self.load_error = str(exc)
            self.loaded = False

    def push_frame(self, bgr: np.ndarray) -> None:
        if not self.loaded:
            return
        small = cv2.resize(bgr, (self._image_size, self._image_size), interpolation=cv2.INTER_AREA)
        with self._lock:
            self._frame_ring.append(small)

    def classify_bgr(self, bgr: np.ndarray) -> tuple[str, dict[str, float]]:
        if not self.loaded or self._session is None or self._text_embeds is None:
            return "unknown", {}
        if bgr.shape[0] != self._image_size or bgr.shape[1] != self._image_size:
            bgr = cv2.resize(bgr, (self._image_size, self._image_size), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        norm = (rgb - self._mean) / self._std
        pixel_values = np.ascontiguousarray(norm.transpose(2, 0, 1)[None, ...], dtype=np.float32)

        outputs = self._session.run(None, {self._input_name: pixel_values})
        # SigLIP vision model outputs pooler_output (index 1) or last_hidden_state mean (index 0)
        img_emb = outputs[1] if len(outputs) > 1 and outputs[1].ndim == 2 else outputs[0]
        if img_emb.ndim == 3:
            img_emb = img_emb.mean(axis=1)
        img_emb = img_emb.astype(np.float32)
        img_emb = img_emb / (np.linalg.norm(img_emb, axis=-1, keepdims=True) + 1e-8)

        logits = (img_emb @ self._text_embeds.T)[0] * self._logit_scale + self._logit_bias
        probs = 1.0 / (1.0 + np.exp(-np.clip(logits, -40.0, 40.0)))
        phrase_scores = {self._phrases[i]: float(probs[i]) for i in range(min(len(self._phrases), len(probs)))}
        return score_frame(phrase_scores)

    def _build_payload(self, vote: dict[str, Any], elapsed_ms: float) -> dict[str, Any]:
        ft = str(vote.get("fireType", "unknown"))
        return {
            "fireType": ft,
            "label": FIRE_TYPE_LABELS.get(ft, "Unknown type"),
            "agreement": vote.get("agreement", "0/0"),
            "frames": int(vote.get("frames", 0)),
            "tip": FIRE_TYPE_TIPS.get(ft, LAST_LINE),
            "note": NOTE,
            "model": MODEL_ID,
            "inference_ms": round(elapsed_ms, 1),
            "info_only": True,
            "timestamp": _utc_now(),
        }

    def identify_single(self, bgr: np.ndarray) -> dict[str, Any]:
        """Run an immediate single-frame info-only fire-type guess (e.g. from API)."""
        t0 = time.perf_counter()
        try:
            lbl, _ = self.classify_bgr(bgr)
            vote = {"fireType": lbl, "agreement": "1/1", "frames": 1}
        except Exception:
            vote = {"fireType": "unknown", "agreement": "0/1", "frames": 1}
        payload = self._build_payload(vote, (time.perf_counter() - t0) * 1000.0)
        with self._lock:
            self.latest_result = payload
        return payload

    def trigger_on_fire(self, force: bool = False) -> bool:
        """Async 5-frame majority vote when Atharv's fire detector spots fire (never blocks main loop)."""
        if not self.loaded:
            return False
        now = time.monotonic()
        with self._lock:
            if self._running:
                return False
            if not force and (now - self._last_run_ts) < COOLDOWN_SEC:
                return False
            self._running = True
            self._last_run_ts = now

        def _worker() -> None:
            t0 = time.perf_counter()
            labels: list[str] = []
            try:
                for i in range(FRAMES_WANTED):
                    with self._lock:
                        frame = self._frame_ring[-1].copy() if self._frame_ring else None
                    if frame is None:
                        labels.append("unknown")
                    else:
                        try:
                            lbl, _ = self.classify_bgr(frame)
                            labels.append(lbl)
                        except Exception:
                            labels.append("unknown")
                    if i + 1 < FRAMES_WANTED:
                        time.sleep(0.55)
                vote = vote_frames(labels, MIN_VOTES)
                payload = self._build_payload(vote, (time.perf_counter() - t0) * 1000.0)
                with self._lock:
                    self.latest_result = payload
            finally:
                with self._lock:
                    self._running = False

        threading.Thread(target=_worker, daemon=True).start()
        return True

    def status_dict(self) -> dict[str, Any]:
        with self._lock:
            return {
                "loaded": self.loaded,
                "model": MODEL_ID,
                "running": self._running,
                "error": self.load_error,
                "info_only": True,
                "note": NOTE,
                "latest": dict(self.latest_result) if self.latest_result else None,
            }
