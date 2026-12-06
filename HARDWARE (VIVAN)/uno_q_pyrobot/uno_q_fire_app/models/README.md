# On-Chip Local AI Model Slot (Qualcomm Arduino UNO Q)

This directory maps directly to `/home/arduino/ArduinoApps/pyrobot-fire-vision/models/` on the **Qualcomm Arduino UNO Q** (`QRB2210` Linux MPU, 32 GB eMMC).

## Active On-Device Models (`≤ 70%` CPU & Thread Cap)
- **Fire & Smoke Spotter (default):** `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`, `{0: smoke, 1: fire}`) — triggers immediate autonomous fire chase at **`20%`** confidence (`DEFAULT_CONFIDENCE = 0.20`).
- **People & Obstacle Tracker (default):** `yolo11s_obstacles_v5.onnx` — tracks people and obstacles in real time for HUD/telemetry awareness without ever freezing or blocking fire response.
- **Optional Navigation Policy:** `pyrobot_nav_policy.onnx` (standalone autonomous patrol / wall escape when no fire is active).

All ONNX Runtime, OpenCV, and PyTorch workers enforce the strict **`≤ 70%` CPU & GPU cap** (70% thread caps, 0.70 CUDA memory cap during host export/eval, and `/proc/stat` adaptive pacing on the UNO Q) so `1280×720 @ 60 FPS` `/ws/camera` streaming and zero-RTT `/ws/control` E-STOP stay instantaneous.

## How to load an `.onnx` model onto the Arduino UNO Q

1. **From the Next.js Dashboard (`UNO Q AI Studio` tab) or UNO Q Live Studio (`:7000`):**
   Open `http://10.0.0.24:7000` (`Virus` Wi-Fi), `http://q.local:7000`, `http://192.168.68.82:7000`, or `https://holder-stopped-performing-microphone.trycloudflare.com` and drag-and-drop the `.onnx` file into **Local AI Model Loader** — it uploads directly onto the UNO Q chip and activates immediately.
2. **From the CLI (supports `.onnx` or auto-exports PyTorch `.pt` → `.onnx`):**
   ```bash
   python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --load-model "AI VISION (ATHARV)/models/PyroBot-Fire-Spotter-YOLO26n.onnx"
   ```
3. **Standalone on the robot (no laptop required):**
   With the `.onnx` models stored in `/home/arduino/ArduinoApps/pyrobot-fire-vision/models/` and the Logitech Webcam C925e plugged into the UNO Q, the board runs 100% locally on-chip — capturing `1280×720 @ 60 FPS` MJPG frames, computing calibrated `~X.XX ft (XX cm)` fire distances, and driving the `STM32U585` Freenove `FNK0041` 4WD chassis straight to the exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` band) so the front-mounted **100% passive `AEGIS-DRAG` floor-dragging yellow fire blanket** (extending `~16.5 cm` ahead of the camera, **zero servo arms, zero arm-actuator motors**) lands directly on top of the fire.

> Note: Large `.onnx` model binaries are excluded from this directory in Git (see `.gitignore`); Atharv's published fire spotter lives in `AI VISION (ATHARV)/models/` via Git LFS and can be pushed straight to the UNO Q chip.
