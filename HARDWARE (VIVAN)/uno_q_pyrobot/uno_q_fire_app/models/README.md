# On-Chip Local AI Model Slot (Arduino UNO Q)

This directory maps directly to `/home/arduino/ArduinoApps/pyrobot-fire-vision/models/` on the **Qualcomm Arduino UNO Q** (32 GB eMMC / 17 GB free `/home/arduino`).

## How to load Atharv's local AI model onto the Arduino UNO Q

1. **From the Website Dashboard (`UNO Q AI Studio` tab) or UNO Q WebUI (`http://<UNO-Q-IP>:7000`):**
   Drag and drop Atharv's `.onnx` file into **Local AI Model Loader** — it uploads straight onto the Arduino UNO Q chip and activates immediately.
2. **From the CLI (supports `.onnx` or auto-exports PyTorch `.pt` → `.onnx`):**
   ```bash
   python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --load-model path\to\fire_model.onnx
   ```
3. **Standalone on the robot (no laptop required):**
   Once the `.onnx` model is in `/home/arduino/ArduinoApps/pyrobot-fire-vision/models/` and the USB webcam is plugged directly into the Arduino UNO Q, the board runs 100% locally on-chip — reading the camera, running the local AI model, and driving the STM32U585 motors & 180° fire-blanket arm autonomously.

> Note: Large `.onnx` model binaries are excluded from Git (see `.gitignore`); keep them locally on `D:` and push them directly to the Arduino UNO Q chip.
