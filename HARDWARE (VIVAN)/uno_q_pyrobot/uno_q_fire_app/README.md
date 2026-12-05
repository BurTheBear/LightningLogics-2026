# PyroBot Fire Vision — Arduino UNO Q App Lab App

On-device local AI fire detection, obstacle/person avoidance, live webcam feed, and autonomous robot movement guidance for **PyroBot (LightningLogics 2026)**.

## Features
- **Local AI Models on Arduino UNO Q** (`/app/models/`):
  - Fire & Smoke Detector (`yolo11s_fire.onnx` / `yolo11m_fire_v5.onnx`): distinguishes `dangerous_fire` vs `safe_candle_or_flame` vs `smoke`
  - Obstacle & Person Avoidance (`yolo11s_obstacles.onnx`): detects `person`, `furniture_obstacle`, `kitchen_appliance`, `dynamic_pet`
  - Hot-swap or upload new `.onnx` models anytime via the WebUI or `pyrobot_unoq_bridge.py --load-model`
- **Dual Camera Support**:
  - Works with a USB webcam plugged into your laptop/PC via USB bridge (`pyrobot_unoq_bridge.py`, auto-selects Logitech C925e)
  - Also auto-detects a USB webcam plugged directly into the UNO Q (`/dev/video2+`)
- **Robot Movement Guidance + STM32U585 Bridge**:
  - Computes real-time bearing (`deg`), standoff distance (`cm`, targeting `1.0 ft / 30.5 cm`), and dead-straight symmetric differential-drive motor commands (`left_pct`, `right_pct`, `throttle`, `steer`)
  - Uses the **100% passive AEGIS-DRAG floor-dragging fire blanket** (zero arm motors) on the Freenove 4WD car with a 2"×3" power bank bay and Logitech C925e webcam
  - Sends live motor, LED, and E-STOP commands to the UNO Q STM32U585 MCU via `Arduino_RouterBridge`

## Quick Start (from PC)
```bash
python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge
```
Then open `http://127.0.0.1:7000` (or preview in Arduino App Lab) to see the live webcam feed, fire bounding boxes, and robot movement guidance.
