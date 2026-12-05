"""Replay one file under several threshold settings in one inference pass."""
import argparse
import json
import math
from pathlib import Path
from time import perf_counter

from vision_detect import Detector, EventGate, cv2

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("weights", type=Path)
parser.add_argument("video", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--sample-fps", type=float, default=8)
args = parser.parse_args()
if not math.isfinite(args.sample_fps) or args.sample_fps <= 0:
    parser.error("Sample frame rate must be a finite positive number")
thresholds = (.25, .5, .8)
gates = {threshold: EventGate(3, 10, "grill") for threshold in thresholds}
reports = {threshold: [] for threshold in thresholds}
detector = Detector(args.weights, min(thresholds), threads=2)
video = cv2.VideoCapture(str(args.video))
fps = video.get(cv2.CAP_PROP_FPS)
if not video.isOpened() or not fps > 0:
    raise ValueError(f"Cannot read video at {args.video}")
interval = max(1, round(fps / args.sample_fps))
source_frames = 0
sampled_frames = 0
latencies = []
try:
    while video.grab():
        frame = source_frames
        source_frames += 1
        if frame % interval:
            continue
        success, image = video.retrieve()
        if not success:
            raise RuntimeError(f"Could not decode sampled frame {frame}")
        start = perf_counter()
        scores = detector.predict(image)
        latencies.append(1000 * (perf_counter() - start))
        sampled_frames += 1
        for threshold, gate in gates.items():
            for event in gate.update({label: score for label, score in scores.items() if score >= threshold}):
                reports[threshold].append({
                    "video_seconds": round(frame / fps, 3),
                    "type": event["type"],
                    "confidence": event["confidence"],
                })
finally:
    video.release()
if not sampled_frames:
    raise RuntimeError(f"No frames sampled from {args.video}")
steady = sorted(latencies[5:] or latencies)
report = {
    "sampled_frames": sampled_frames, "sample_fps": fps / interval,
    "source_duration": source_frames / fps, "inference_median_ms": steady[len(steady) // 2],
    "inference_p95_ms": steady[round(.95 * (len(steady) - 1))],
    "persistence_frames": 3, "clear_frames": 10, "events": reports,
}
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
