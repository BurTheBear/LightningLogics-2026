"""Report scene-level fire, smoke and background false-positive counts."""
import argparse
import json
from collections import Counter
from pathlib import Path

from vision_detect import Detector, cv2

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("weights", type=Path)
parser.add_argument("manifest", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--classes", required=True)
args = parser.parse_args()

classes = args.classes.split(",")
if len(classes) != 2 or set(classes) != {"fire", "smoke"}:
    parser.error("--classes must list fire and smoke in dataset ID order")
thresholds = (0.25, 0.5, 0.8)
counts = {threshold: Counter() for threshold in thresholds}
detector = Detector(args.weights, min(thresholds), threads=2)
frames = 0
for raw_line in args.manifest.read_text(encoding="utf-8").splitlines():
    stripped = raw_line.strip()
    if not stripped:
        continue
    path = Path(stripped)
    image = cv2.imread(str(path))
    if image is None:
        raise ValueError(f"Cannot read {path}")
    label_file = path.parent.parent / "labels" / path.with_suffix(".txt").name
    labels = {
        classes[int(row.split()[0])]
        for row in label_file.read_text(encoding="utf-8").splitlines()
        if row.strip()
    }
    scores = detector.predict(image)
    frames += 1
    for threshold, counter in counts.items():
        predicted = {label for label, score in scores.items() if score >= threshold}
        counter["background_frames"] += not labels
        counter["background_false_positive_frames"] += bool(predicted) and not labels
        for label in classes:
            counter[f"{label}_true_positive"] += label in predicted and label in labels
            counter[f"{label}_false_positive"] += label in predicted and label not in labels
            counter[f"{label}_false_negative"] += label not in predicted and label in labels
report = {
    "model": str(args.weights),
    "manifest": str(args.manifest),
    "frames": frames,
    "scene_level_counts": counts,
}
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
