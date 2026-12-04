# PyroBot YOLO26n pilot results

**Status** — Prototype weights for replay and pipeline tests. Full-data training is a separate run.

The neural network started from Ultralytics YOLO26n weights and fine-tuned for three epochs on 512 D-Fire training images at 320 × 320. Evaluation used 96 held-out D-Fire images. The pilot ONNX export was verified with ONNX Runtime on the Mac, using two CPU threads for the demo replay.

| Held-out box metric | PyTorch | ONNX |
| --- | ---: | ---: |
| Precision | 35.9% | 18.8% |
| Recall | 20.0% | 11.2% |
| mAP50 | 15.9% | 9.0% |
| mAP50–95 | 7.1% | 4.3% |

The export uses YOLO26's end-to-end detection head. Score the final deployment export directly because its results can differ from the PyTorch evaluator.

At the runtime's default 0.50 confidence cutoff, this pilot scored a positive in zero of 35 smoke images and zero of 17 fire images. It also produced zero detections in the 58 background-only images. At 0.25, it found one smoke image and one fire image and flagged one background-only image. These are frame scores before temporal filtering.

## Demo video replay

The pilot processed 1,800 frames at 19.8 ms per frame on the Mac. It emitted three fire events and one smoke event. The earliest fire event occurred 11.03 seconds into the edited video. This verifies playback and event formatting. Measuring actual detection delay and false alerts per hour requires timestamped annotations on new continuous kitchen footage. UNO Q performance is pending.

## Indoor dataset check

At the same 0.50 cutoff, the pilot flagged fire in 17 of 392 fire images and smoke in 1 of 424 smoke images. This second-source test contains 750 images with at least one labeled class. It can check missed positives, and a separate background test is needed to measure false alerts in typical kitchen activity.

Sources

- [YOLO26 model documentation](https://docs.ultralytics.com/models/yolo26)
- [D-Fire dataset](https://github.com/gaia-solutions-on-demand/DFireDataset)
- [Indoor Fire Smoke Dataset](https://doi.org/10.5281/zenodo.15826133)
