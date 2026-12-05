# AI VISION (ATHARV) — Atharv

Read the root [`AGENTS.md`](../AGENTS.md) first.

**Scope:** everything camera and AI-vision — **fire & smoke detection** (`PyroBot-Fire-Spotter-YOLO26n.onnx`, `416px`, `{0: smoke, 1: fire}`), real-time people & obstacle tracking (`yolo11s_obstacles_v5.onnx`), Logitech Webcam C925e (`1280×720 @ 60 FPS` MJPG) capture, D-Fire datasets, training/export (`vision_train.py`), live inference (`vision_detect.py`), and accuracy/latency benchmarking (`score_vision_frames.py`, `bench_vision_video.py`). (Fire & smoke only — **no spill detection**.)

**Not here:** 4WD motor/STM32 firmware & passive `AEGIS-DRAG` CAD (→ `HARDWARE (VIVAN)/`), web dashboards & 3D showcase (→ `WEB APP (PRANAV)/`), Qwen3 EN/ES assistant & shared APIs (→ `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`), native iOS app (→ `pyrobot app/`).

## Current Runtime Integration Ground Truth
- **On-device UNO Q deployment:** `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416×416` static FP32 dense ONNX, `{0: smoke, 1: fire}`) runs directly on the **Qualcomm Arduino UNO Q** (`QRB2210`) paired with `yolo11s_obstacles_v5.onnx` for real-time people & obstacle awareness.
- **`20%` live immediate fire-chase threshold:** At `≥ 20%` fire confidence, the rover immediately drives at 100% MAX SPEED (`±100%` opposing tank pivot outside `±14%`, dead-straight `100%` sprint inside `±14%`) to the exact calibrated **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` hold band) so the front-mounted `~16.5 cm` passive `AEGIS-DRAG` yellow fire blanket lands directly on top of the fire.
- **People-present policy:** People detected by `yolo11s_obstacles_v5.onnx` are logged and drawn on HUD/telemetry for awareness — they **never freeze or block** fire response.
- **Calibrated distance overlay:** Every bounding box computes `~X.XX ft (XX cm)` range using Logitech C925e optical intrinsics + HC-SR04 fusion.
- **Strict `≤ 70%` CPU & GPU cap:** Enforce 70% ONNX/OpenCV/PyTorch thread caps, 0.70 CUDA memory cap during training/evaluation, and `/proc/stat` adaptive pacing on-device.

## Guidelines
- Output detections using the shared JSON event format (see root `AGENTS.md` §5).
- Don't commit raw datasets — track published `.onnx` and `.pt` weights via Git LFS (`git lfs pull`).
- Document precision, recall, mAP50–95, UNO Q latency, and false-alarm rates in `reports/`; judges will ask.
