"""Run a YOLO26 ONNX fire/smoke model and emit PyroBot detection events."""

import argparse
import ast
import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
import onnxruntime as ort

CPU_USAGE_CAP_FRAC = 0.70
CPU_THREAD_CAP = max(1, int((os.cpu_count() or 4) * CPU_USAGE_CAP_FRAC))


def _apply_compute_caps(requested_threads: int | None = None) -> int:
    """Cap CPU threads (OpenCV/ONNX/PyTorch) and CUDA memory fraction to 70%."""
    threads = (
        max(1, min(CPU_THREAD_CAP, int(requested_threads)))
        if requested_threads is not None
        else CPU_THREAD_CAP
    )
    try:
        cv2.setNumThreads(threads)
    except Exception:
        pass
    try:
        import torch  # type: ignore
        torch.set_num_threads(threads)
        if torch.cuda.is_available():
            torch.cuda.set_per_process_memory_fraction(CPU_USAGE_CAP_FRAC)
    except Exception:
        pass
    return threads


class Detector:
    def __init__(self, weights, threshold, threads):
        capped_threads = _apply_compute_caps(threads)
        options = ort.SessionOptions()
        options.intra_op_num_threads = capped_threads
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(weights), sess_options=options, providers=["CPUExecutionProvider"]
        )
        source, = self.session.get_inputs()
        batch, channels, self.height, self.width = source.shape
        if batch != 1 or channels != 3 or not all(
            isinstance(value, int) and value > 0 for value in (self.height, self.width)
        ) or source.type != "tensor(float)":
            raise ValueError("Expected a static, batch-1, FP32 NCHW YOLO26 export")
        self.input_name = source.name
        metadata = self.session.get_modelmeta().custom_metadata_map
        head = metadata.get("end2end")
        if head not in {"True", "False"}:
            raise ValueError("Expected YOLO26 detection head metadata")
        self.end_to_end = head == "True"
        self.classes = ast.literal_eval(metadata.get("names", "{}"))
        if sorted(self.classes) != [0, 1] or set(self.classes.values()) != {"fire", "smoke"}:
            raise ValueError("Expected a two-class fire/smoke checkpoint")
        self.threshold = threshold

    def predict(self, frame):
        height, width = frame.shape[:2]
        scale = min(self.width / width, self.height / height)
        resized_width = round(width * scale)
        resized_height = round(height * scale)
        left = (self.width - resized_width) // 2
        top = (self.height - resized_height) // 2
        canvas = np.full((self.height, self.width, 3), 114, dtype=np.uint8)
        canvas[top:top + resized_height, left:left + resized_width] = cv2.resize(
            frame, (resized_width, resized_height), interpolation=cv2.INTER_LINEAR
        )
        tensor = np.ascontiguousarray(canvas[:, :, ::-1].transpose(2, 0, 1)[None], dtype=np.float32)
        tensor /= 255
        predictions, = self.session.run(None, {self.input_name: tensor})
        if predictions.ndim != 3 or predictions.shape[0] != 1:
            raise ValueError("Expected rank-3, batch-1 YOLO26 predictions")
        if not self.end_to_end:
            if predictions.shape[1] != 4 + len(self.classes):
                raise ValueError("Expected dense YOLO26 class score channels")
            # The event contract needs one score per class. Suppressing overlapping
            # boxes would retain the highest-scoring box and leave this max unchanged.
            raw_scores = predictions[0, 4:, :]
            valid = np.isfinite(raw_scores) & (raw_scores <= 1)
            maxima = np.max(np.where(valid, raw_scores, -np.inf), axis=1)
            return {
                label: float(maxima[class_id])
                for class_id, label in self.classes.items()
                if maxima[class_id] >= self.threshold
            }
        if predictions.shape[2] != 6:
            raise ValueError("Expected end-to-end YOLO26 output shaped [1, detections, 6]")
        scores = {}
        for row in predictions[0]:
            score, class_id = row[-2:]
            if np.isfinite(score) and self.threshold <= score <= 1 and class_id in self.classes:
                label = self.classes[int(class_id)]
                scores[label] = max(scores.get(label, 0.0), float(score))
        return scores


class EventGate:
    def __init__(self, persistence, clear_frames, zone):
        self.persistence = persistence
        self.clear_frames = clear_frames
        self.zone = zone
        self.hits = {"fire": 0, "smoke": 0}
        self.misses = dict.fromkeys(self.hits, 0)
        self.active = set()

    def update(self, scores):
        for label in self.hits:
            if label not in scores:
                self.hits[label] = 0
                self.misses[label] += 1
                if self.misses[label] >= self.clear_frames:
                    self.active.discard(label)
                continue
            self.misses[label] = 0
            self.hits[label] += 1
            if label not in self.active and self.hits[label] >= self.persistence:
                self.active.add(label)
                yield {
                    "type": label,
                    "confidence": round(scores[label], 4),
                    "zone": self.zone,
                    "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds")
                    .replace("+00:00", "Z"),
                }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    parser.add_argument("source", help="Video path or numeric camera ID")
    parser.add_argument("--zone", required=True)
    parser.add_argument("--confidence", type=float, default=0.5)
    parser.add_argument("--persistence", type=int, default=3)
    parser.add_argument("--clear-frames", type=int, default=10)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--report", type=Path, help="Save event frame positions and timing")
    args = parser.parse_args()
    if (
        not math.isfinite(args.confidence)
        or not 0 < args.confidence <= 1
        or min(args.persistence, args.clear_frames, args.threads) < 1
    ):
        parser.error("Confidence must be in (0, 1] and frame/thread counts must be positive")
    zone = args.zone.strip()
    if not zone:
        parser.error("Zone must be nonempty")

    detector = Detector(args.weights, args.confidence, args.threads)
    events = EventGate(args.persistence, args.clear_frames, zone)
    source = int(args.source) if args.source.isdecimal() else args.source
    capture = cv2.VideoCapture(source)
    frames = 0
    recorded_events = []
    inference_seconds = 0.0
    try:
        if not capture.isOpened():
            raise RuntimeError(f"Could not open video source: {args.source}")
        while True:
            success, frame = capture.read()
            if not success:
                if isinstance(source, int):
                    raise RuntimeError(f"Camera {source} stopped returning frames")
                break
            start = perf_counter()
            scores = detector.predict(frame)
            inference_seconds += perf_counter() - start
            frames += 1
            for event in events.update(scores):
                print(json.dumps(event), flush=True)
                if args.report:
                    recorded_events.append({
                        "frame": frames,
                        "video_seconds": capture.get(cv2.CAP_PROP_POS_MSEC) / 1000,
                        **event,
                    })
        if not frames:
            raise RuntimeError(f"No usable frames from {args.source}")
    except KeyboardInterrupt:
        pass
    finally:
        capture.release()
        if frames and args.report:
            report = {
                "frames": frames, "ms_per_frame": 1000 * inference_seconds / frames,
                "confidence": args.confidence, "persistence_frames": args.persistence,
                "clear_frames": args.clear_frames, "events": recorded_events,
            }
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        if frames:
            print(
                f"{frames} frames, {1000 * inference_seconds / frames:.1f} ms/frame",
                file=sys.stderr,
            )


if __name__ == "__main__":
    main()
