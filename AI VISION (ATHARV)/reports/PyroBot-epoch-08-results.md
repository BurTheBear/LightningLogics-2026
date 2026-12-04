# PyroBot epoch-eight model

The YOLO26n model trained for eight epochs on 14,109 D-Fire images. On the 3,098-image validation split, the training evaluator reported **60.1% mAP50**, **30.6% mAP50–95**, **67.4% precision**, and **54.7% recall**. Training continued from this checkpoint.

## Full ONNX validation

The end-to-end export reached **58.4% mAP50**, **29.0% mAP50–95**, and **53.7% recall** on the 3,098-image validation set. Per-class mAP50 was 64.2% for smoke and 52.6% for fire.

## D-Fire frame scores

These counts use the full validation split, before the video persistence filter. A background false positive is an image with neither class labeled that received at least one detection.

| Score cutoff | Fire images found | Smoke images found | Background images flagged |
| --- | ---: | ---: | ---: |
| 0.25 | 670 / 878 | 1,056 / 1,549 | 37 / 1,375 |
| 0.5 | 339 / 878 | 609 / 1,549 | 5 / 1,375 |
| 0.8 | 71 / 878 | 38 / 1,549 | 0 / 1,375 |

## Indoor images

The 416 × 416 ONNX export was tested on 750 labeled images from a second dataset. The counts below refer to individual images. Some images contain both classes.

| Model score cutoff | Fire images found | Smoke images found |
| --- | ---: | ---: |
| 0.25 | 153 / 392 | 78 / 424 |
| 0.50 | 54 / 392 | 18 / 424 |
| 0.80 | 0 / 392 | 0 / 424 |

The indoor set contains only images labeled with at least one class. Its numbers help measure missed detections. Typical cooking footage is still needed to estimate how often the model raises a false alert in a kitchen. [Indoor Fire Smoke Dataset](https://doi.org/10.5281/zenodo.15826133)

## ONNX export comparison

On the same 96-image development subset, the dense detection head reached **63.6% mAP50** and **32.4% mAP50–95**. The end-to-end head reached **60.0% mAP50** and **32.3% mAP50–95**. At a 0.25 cutoff on the indoor images, the dense head found 182 of 392 fire images and 82 of 424 smoke images. Both heads alerted at the same playback point on the stovetop video at that cutoff. The interleaved Mac check during training measured 101 ms median for the end-to-end head and 107 ms for the dense head. UNO Q speed and full-set dense metrics are pending.

## Stovetop video

On a NIST stovetop time-lapse, with three consecutive processed frames required, the export emitted a fire alert at 12.93 seconds into the edited video at a 0.25 score cutoff. It emitted zero alerts at 0.50 and 0.80. The video is time-compressed, so the result measures playback timing only. [NIST test footage](https://www.nist.gov/el/fcd/stovetop-cooking-pan-fire-safety/stovetoptestmassloss14c)

These are development results. The checkpoint needs stronger kitchen validation and a benchmark on the actual UNO Q before integration.
