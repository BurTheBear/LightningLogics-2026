"""Prepare a D-Fire split, fine-tune YOLO26, and evaluate exported weights."""

import argparse
import hashlib
import json
import math
import os
import re
from collections import Counter
from pathlib import Path

import yaml

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
CLASSES = {"fire", "smoke"}
CPU_USAGE_CAP_FRAC = 0.70
CPU_THREAD_CAP = max(1, int((os.cpu_count() or 4) * CPU_USAGE_CAP_FRAC))


def _apply_compute_caps() -> int:
    """Cap CPU threads and CUDA memory fraction to 70% to avoid thermal/system saturation."""
    os.environ.setdefault("OMP_NUM_THREADS", str(CPU_THREAD_CAP))
    os.environ.setdefault("MKL_NUM_THREADS", str(CPU_THREAD_CAP))
    try:
        import cv2  # type: ignore
        cv2.setNumThreads(CPU_THREAD_CAP)
    except Exception:
        pass
    try:
        import torch  # type: ignore
        torch.set_num_threads(CPU_THREAD_CAP)
        if torch.cuda.is_available():
            torch.cuda.set_per_process_memory_fraction(CPU_USAGE_CAP_FRAC)
    except Exception:
        pass
    return CPU_THREAD_CAP


def image_files(directory):
    return sorted(path for path in directory.iterdir() if path.suffix.lower() in IMAGE_SUFFIXES)


def group_key(path):
    # Keep neighboring camera frames together when numbered names are available.
    return re.sub(r"\d{1,3}$", "", path.stem.casefold())


def dataset_config(root, output, class_order, pilot=False):
    root, output = root.resolve(), output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    classes = class_order.split(",")
    if len(classes) != 2 or set(classes) != CLASSES:
        raise ValueError("Class order must be fire,smoke or smoke,fire")

    train = image_files(root / "train" / "images")
    test = image_files(root / "test" / "images")
    val_dir = root / "valid" / "images"
    if not val_dir.is_dir():
        val_dir = root / "val" / "images"
    if val_dir.is_dir():
        validation = image_files(val_dir)
    else:
        validation = []
        remaining = []
        for image in train:
            bucket = hashlib.sha256(group_key(image).encode()).digest()[0]
            (validation if bucket < 32 else remaining).append(image)
        train = remaining

    seen = set()
    audit = {}
    config = {"path": str(output), "names": dict(enumerate(classes))}
    # Prefer the held-out copies if identical images appear across splits.
    for name, images in (("test", test), ("val", validation), ("train", train)):
        if pilot:
            images = sorted(images, key=lambda p: hashlib.sha256(p.name.encode()).digest())
            images = images[: {"test": 96, "val": 96, "train": 512}[name]]
        counts = Counter()
        kept = []
        invalid_images = []
        for image in images:
            digest = hashlib.sha256(image.read_bytes()).digest()
            if digest in seen:
                counts["duplicates_removed"] += 1
                continue
            label = image.parent.parent / "labels" / image.with_suffix(".txt").name
            if not label.is_file():
                raise ValueError(f"Missing annotation: {label}")
            rows = label.read_text(encoding="utf-8").splitlines()
            annotations = Counter()
            for row in filter(str.strip, rows):
                try:
                    class_id, *coordinates = row.split()
                    category = int(class_id)
                    values = [float(value) for value in coordinates]
                except ValueError:
                    invalid_images.append(str(image))
                    break
                if category not in (0, 1) or len(values) != 4 or not all(
                    math.isfinite(value) and 0 <= value <= 1 for value in values
                ) or min(values[2:]) <= 0:
                    invalid_images.append(str(image))
                    break
                annotations[classes[category]] += 1
            else:
                counts.update(annotations)
            if invalid_images and invalid_images[-1] == str(image):
                continue
            if not annotations:
                counts["negative_images"] += 1
            seen.add(digest)
            kept.append(str(image))
        if not kept or not all(counts[label] for label in classes):
            raise ValueError(f"{name} must contain images and annotations for both classes")
        split_file = output / f"{name}.txt"
        split_file.write_text("\n".join(kept) + "\n", encoding="utf-8")
        config[name] = split_file.name
        audit[name] = {"images": len(kept), **counts, "invalid_images": invalid_images}

    (output / "dataset-audit.json").write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")
    (output / "data.yaml").write_text(yaml.safe_dump(config, sort_keys=False), encoding="utf-8")
    print(json.dumps(audit, indent=2))


def _is_cuda_device(device: str) -> bool:
    dev = str(device).strip().lower()
    if not dev or dev in ("cpu", "mps"):
        return False
    if dev.startswith("cuda"):
        return True
    parts = [p.strip() for p in dev.split(",") if p.strip()]
    return bool(parts) and all(p.isdecimal() for p in parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    tasks = parser.add_subparsers(dest="task", required=True)
    prepare = tasks.add_parser("prepare")
    prepare.add_argument("root", type=Path)
    prepare.add_argument("output", type=Path)
    prepare.add_argument("--classes", required=True, help="Class names in source ID order")
    prepare.add_argument("--pilot", action="store_true", help="Small deterministic pipeline check")

    train = tasks.add_parser("train")
    train.add_argument("data", type=Path)
    train.add_argument("weights", type=Path)
    train.add_argument("run", type=Path)
    train.add_argument("--device", default="cpu")
    train.add_argument("--imgsz", type=int, default=416)
    train.add_argument("--batch", type=int, default=8)
    train.add_argument("--epochs", type=int, default=45)
    train.add_argument("--workers", type=int, default=2)

    resume = tasks.add_parser("resume")
    resume.add_argument("checkpoint", type=Path)
    evaluate = tasks.add_parser("evaluate")
    evaluate.add_argument("data", type=Path)
    evaluate.add_argument("weights", type=Path)
    evaluate.add_argument("report", type=Path)
    evaluate.add_argument("--split", choices=("val", "test"), default="test")
    evaluate.add_argument("--imgsz", type=int, default=416)
    evaluate.add_argument("--device", default="cpu")
    export = tasks.add_parser("export")
    export.add_argument("weights", type=Path)
    export.add_argument("--imgsz", type=int, default=416)
    export.add_argument("--head", choices=("end-to-end", "dense"), default="end-to-end")

    args = parser.parse_args()
    if args.task == "prepare":
        dataset_config(args.root, args.output, args.classes, args.pilot)
        return

    cpu_cap = _apply_compute_caps()
    from ultralytics import YOLO

    if args.task == "resume":
        YOLO(str(args.checkpoint.resolve())).train(resume=True)
        return

    model = YOLO(str(args.weights.resolve()), task="detect")
    if args.task == "train":
        run = args.run.resolve()
        if run.exists():
            parser.error(f"Run directory already exists: {run}. Use resume or choose a new name.")
        capped_workers = max(0, min(int(args.workers), cpu_cap))
        model.train(
            data=str(args.data.resolve()), project=str(run.parent), name=run.name,
            epochs=args.epochs, imgsz=args.imgsz, batch=args.batch, workers=capped_workers,
            device=args.device, seed=26, patience=12, save_period=5, plots=True,
            amp=_is_cuda_device(args.device), fliplr=0.5, flipud=0.0, mosaic=0.5,
        )
    elif args.task == "evaluate":
        metrics = model.val(
            data=str(args.data.resolve()), split=args.split, imgsz=args.imgsz,
            device=args.device, batch=1, workers=0, plots=False,
        )
        report = {
            "weights": str(args.weights.resolve()),
            "data": str(args.data.resolve()),
            "split": args.split,
            "image_size": args.imgsz,
            "metrics": metrics.results_dict,
            "per_class": metrics.summary(),
            "milliseconds_per_image": metrics.speed,
        }
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, default=float) + "\n", encoding="utf-8")
    else:
        model.export(
            format="onnx", imgsz=args.imgsz, batch=1, dynamic=False,
            nms=False if args.head == "end-to-end" else None, device="cpu",
        )


if __name__ == "__main__":
    main()
