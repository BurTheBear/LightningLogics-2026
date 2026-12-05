# PyroBot fire and smoke vision

YOLO26 learns to locate smoke and fire in camera frames. The runtime uses ONNX Runtime and emits the detection JSON described in the [repository instructions](../AGENTS.md#5-how-the-parts-talk-to-each-other). This folder covers model training, evaluation, and vision events for **fire & smoke only** (no spill detection). Camera zones are supplied by the caller.

## On-device UNO Q deployment summary

On the **Qualcomm Arduino UNO Q** (`HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/python/main.py`):
- **`PyroBot-Fire-Spotter-YOLO26n.onnx`** (`416px`, `{0: smoke, 1: fire}`) runs locally alongside **`yolo11s_obstacles_v5.onnx`** (real-time people & obstacle tracking) on hardware **Logitech Webcam C925e** `1280×720 @ 60 FPS` MJPG frames.
- **`20%` immediate fire-chase threshold:** Immediately chases flames at `≥ 20%` confidence and drives at 100% MAX SPEED (`±100%` opposing tank pivot outside `±14%`, dead-straight `100%` sprint within `±14%`) to stop at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band) so the front-mounted `~16.5 cm` **100% passive `AEGIS-DRAG` floor-dragging yellow fire blanket** (zero servo arms / zero arm actuators) lands directly on top of the fire, with calibrated `~X.XX ft (XX cm)` distance boxes.
- **People-present awareness:** People are tracked and logged continuously in HUD and telemetry **without freezing or blocking** autonomous fire pursuit.
- **Strict `≤ 70%` CPU & GPU cap:** Enforces 70% ONNX/OpenCV/PyTorch thread caps, 0.70 CUDA memory cap on GPU hosts, and `/proc/stat` adaptive pacing on the UNO Q.

## Train and export

Use Python 3.12. Download the [D-Fire archive](https://github.com/gaia-solutions-on-demand/DFireDataset) from the linked Kaggle mirror and extract it to a workspace directory. The archive's data.yaml maps class 0 to smoke and class 1 to fire. The prepare command validates annotations, preserves the supplied split boundaries, and removes exact duplicate images, retaining test copies first. The audit records images excluded for invalid bounding boxes. Keep the data and training runs outside the repository.

```sh
python -m pip install -r requirements.txt
python vision_train.py prepare /path/to/dfire/data /path/to/prepared --classes smoke,fire

# Download yolo26n.pt and yolo26s.pt from the official Ultralytics release.
python vision_train.py train /path/to/prepared/data.yaml /path/to/yolo26n.pt /path/to/runs/pyro-n --device mps
python vision_train.py train /path/to/prepared/data.yaml /path/to/yolo26s.pt /path/to/runs/pyro-s --device mps

# Evaluate a selected checkpoint and export it as static FP32 ONNX.
python vision_train.py evaluate /path/to/prepared/data.yaml /path/to/runs/pyro-n/weights/best.pt test.json
python vision_train.py export /path/to/runs/pyro-n/weights/best.pt
```

Use `--device 0` for the first CUDA GPU or `--device cpu` for CPU. Resume an interrupted run with `python vision_train.py resume /path/to/runs/pyro-n/weights/last.pt`. Use matching image sizes when training, evaluating, and exporting. Pass `export --head dense` to evaluate the alternate YOLO26 detection head. The runtime reads the head type from the model metadata. The `prepare --pilot` option uses a small deterministic sample for pipeline checks.

## Replay footage or connect a camera

Install `requirements-inference.txt` in a runtime environment. Pass an exported ONNX file and a video or camera ID. Each class emits one event when it appears in three consecutive processed frames, and can re-alert after ten processed frames without that class. The confidence threshold (live UNO Q default: `0.20`) and frame counts are CLI options. Event JSON goes to stdout and timing goes to stderr. Pass `--report replay.json` to save event positions for a replay.

```sh
python vision_detect.py /path/to/best.onnx /path/to/video.mp4 --zone grill --confidence 0.20
python vision_detect.py /path/to/best.onnx 0 --zone grill --confidence 0.20
```

## Judge a candidate

Use validation images for checkpoint selection and reserve the test split for reporting. Compare per-class precision and recall, mAP50–95, latency, and false alarms. For a meaningful kitchen test, reserve whole clips from new recordings and annotate when flame or smoke is visible. Include footage of normal cooking, steam, reflections and light changes at the rover's height. Record misses, time to first alert, and false alerts per hour. The edited presentation video can check playback and event output. Benchmark the ONNX model on the actual UNO Q under the `≤ 70%` CPU cap before choosing it over the alternate model size.

## Published models and results

Run `git lfs pull` after cloning to download the ONNX and PyTorch model files. The [model inventory](models/README.md) identifies the current `PyroBot-Fire-Spotter-YOLO26n` detector and archived checkpoints.

The [fire-spotter report](reports/fire-spotter.md) describes the UNO Q loader compatibility check and measured benchmark results. The [training history](reports/training.csv) records all 45 epochs. The frame scoring and replay scripts in this folder reproduce the image and video checks without changing the rover.

```sh
python score_vision_frames.py models/PyroBot-Fire-Spotter-YOLO26n.onnx /path/to/test.txt frame-scores.json --classes smoke,fire
python bench_vision_video.py models/PyroBot-Fire-Spotter-YOLO26n.onnx /path/to/test.mp4 replay.json
```

The image manifest contains one absolute image path per line. The corresponding YOLO labels live in a sibling `labels` directory. `--classes` describes the dataset's annotation order.
