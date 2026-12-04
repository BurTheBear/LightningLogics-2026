# PyroBot model files

These model files use Git LFS. Run `git lfs pull` in your checkout to download them.

| Path | Purpose |
| --- | --- |
| `PyroBot-Fire-Spotter-YOLO26n.onnx` | Current 416 × 416 detector export in the dense layout accepted by the Arduino UNO Q loader |
| `PyroBot-Fire-Spotter-YOLO26n.pt` | Best PyTorch checkpoint from the 45-epoch training run |
| `fire-type-bundle/` | Separate SigLIP model for informational guesses about grease, oven/microwave, electrical, and paper/cloth fires |
| `checkpoints/` | Pilot, intermediate exports and periodic PyTorch training checkpoints |

The fire spotter detects smoke and fire. The loader checks in the [report](../reports/fire-spotter.md) were run on a Mac using the UNO Q application's detector code. The model does not provide the person and obstacle classes used by the unified navigation design or distinguish a normal burner from a hazardous flame. Test the fire spotter with autonomous motion and blanket deployment disabled.

The Fire Type model can be passed to the UNO Q bridge with `--fire-type-bundle`, or regenerated with `build_fire_type_bundle.py`.

## Sources and licenses

- The spotter uses Ultralytics YOLO26n, fine-tuned on D-Fire. The trained weights are distributed under AGPL-3.0. [Ultralytics license](https://www.ultralytics.com/license) · [D-Fire data and attribution](https://github.com/gaia-solutions-on-demand/DFireDataset)
- The informational bundle uses Google's SigLIP model and Xenova's ONNX conversion, pinned at revision `4649052`. The model is distributed under Apache-2.0. The bundle adds PyroBot's phrase embeddings and runtime metadata. [Google model and license](https://huggingface.co/google/siglip-base-patch16-224) · [Xenova ONNX source](https://huggingface.co/Xenova/siglip-base-patch16-224/tree/4649052)
