# PyroBot fire-spotting model

`PyroBot-Fire-Spotter-YOLO26n.onnx` is the 9.3 MB file for the fire-spotting model after 45 training epochs. It uses the dense YOLO output layout expected by the repository’s current UNO Q loader. The model input is 416 × 416 pixels, and the model reports smoke and fire with bounding boxes.

The separate SigLIP model assigns an informational fire-type guess after a fire alert or on request.

## Verification

- The UNO Q application’s Python detector loaded this exact file with ONNX Runtime on the Mac. It identified the demo pan fire at 0.7585 and returned an in-frame bounding box.
- In the NIST stovetop time-lapse replay, the file emitted a fire alert at 12.8 seconds of playback at a 0.50 score cutoff. With a 0.80 cutoff, the first alert was at 18.0 seconds of playback. These are times in a compressed video. [NIST stovetop test](https://www.nist.gov/el/fcd/stovetop-cooking-pan-fire-safety/stovetoptestmassloss14c)
- Training used 14,109 images with 3,098 validation images. The held-out test for this export uses 4,294 images. [D-Fire dataset](https://github.com/gaia-solutions-on-demand/DFireDataset)
- The dense ONNX export reached **72.8% mAP50**, **40.7% mAP50–95**, and **65.7% recall** on the held-out test set. Per-class mAP50 was 79.6% for smoke and 66.0% for fire.

## Limits

This model has two labels. It cannot distinguish normal burner flames from hazardous flames or provide the person and obstacle classes expected by the unified navigation design. On-device latency and behavior are still pending physical UNO Q testing. Use this artifact for detector testing with autonomous movement and blanket deployment disabled.

SHA-256: `270385b1e5b80db50e11f8082ce90ed1c9e78d7233e8be112c1a9abea4d4863b`
