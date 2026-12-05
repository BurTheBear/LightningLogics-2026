# PyroBot model files

These model files use Git LFS. Run `git lfs pull` in your checkout to download them.

| Path | Purpose |
| --- | --- |
| `PyroBot-Fire-Spotter-YOLO26n.onnx` | Current `416 × 416` dense ONNX detector (`{0: smoke, 1: fire}`) running on the Qualcomm Arduino UNO Q at **`20%`** immediate fire-chase threshold |
| `PyroBot-Fire-Spotter-YOLO26n.pt` | Best PyTorch checkpoint from the 45-epoch D-Fire training run |
| `checkpoints/` | Pilot, intermediate exports, and periodic PyTorch training checkpoints |

## Live UNO Q runtime pairing

- On the Qualcomm Arduino UNO Q (`HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/python/main.py`), `PyroBot-Fire-Spotter-YOLO26n.onnx` (`{0: smoke, 1: fire}`) runs alongside `yolo11s_obstacles_v5.onnx` for real-time people and obstacle tracking (people are logged in HUD/telemetry for awareness without freezing fire pursuit).
- At `≥ 20%` fire confidence, PyroBot chases immediately at 100% MAX SPEED (`±100%` opposing 4WD tank pivot outside `±14%`, dead-straight `100%` sprint within `±14%`) and stops at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band) so its front-mounted `~16.5 cm` **100% passive `AEGIS-DRAG` floor-dragging yellow fire blanket** (zero servo arms / zero arm actuators) lands directly on top of the fire, with calibrated `~X.XX ft (XX cm)` distance overlays.
- Inference runs under the global **`≤ 70%` CPU & GPU cap** (70% ONNX/OpenCV/PyTorch thread cap, 0.70 CUDA memory cap, and `/proc/stat` adaptive pacer).
- See the [fire-spotter report](../reports/fire-spotter.md) for loader compatibility checks and held-out D-Fire benchmark metrics. Always test new checkpoints with E-STOP ready and a safe contained demo flame.

## Sources and licenses

- The fire & smoke spotter uses Ultralytics YOLO26n, fine-tuned on D-Fire. The trained weights are distributed under AGPL-3.0. [Ultralytics license](https://www.ultralytics.com/license) · [D-Fire data and attribution](https://github.com/gaia-solutions-on-demand/DFireDataset)
