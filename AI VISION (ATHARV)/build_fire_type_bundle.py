"""Build the information-only Arduino UNO Q SigLIP fire-type bundle.

Install numpy, onnxruntime, tokenizers and opencv-python-headless, then run:

    python build_fire_type_bundle.py /path/to/fire-type-bundle

The output contains only the vision encoder and its text embeddings and
configuration. The full model is used temporarily to generate the bundle.
Use --sources with a local directory containing the five source files to
build offline. The deployment bridge accepts --fire-type-bundle OUTPUT.
"""

import argparse
import json
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

SOURCE = "https://huggingface.co/Xenova/siglip-base-patch16-224/resolve/4649052"
VISION_FILE = "vision_model_quantized.onnx"
FILES = {
    "tokenizer.json": "tokenizer.json",
    "tokenizer_config.json": "tokenizer_config.json",
    "preprocessor_config.json": "preprocessor_config.json",
    "model_quantized.onnx": "onnx/model_quantized.onnx",
    VISION_FILE: f"onnx/{VISION_FILE}",
}


def build(sources: Path, output: Path) -> None:
    classifier_dir = Path(__file__).resolve().parent.parent / (
        "HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/python"
    )
    sys.path.insert(0, str(classifier_dir))
    from fire_type_classifier import CLASS_PHRASES

    phrases = [phrase for group in CLASS_PHRASES.values() for phrase in group]
    tokenizer = Tokenizer.from_file(str(sources / "tokenizer.json"))
    tokenizer_config = json.loads((sources / "tokenizer_config.json").read_text(encoding="utf-8"))
    pad = tokenizer_config["pad_token"]
    length = tokenizer_config["model_max_length"]
    tokenizer.enable_padding(length=length, pad_id=tokenizer.token_to_id(pad), pad_token=pad)
    tokenizer.enable_truncation(max_length=length)
    inputs = np.asarray([item.ids for item in tokenizer.encode_batch(phrases)], dtype=np.int64)

    processor = json.loads((sources / "preprocessor_config.json").read_text(encoding="utf-8"))
    size = processor["size"]["height"]
    if processor["size"]["width"] != size:
        raise ValueError("The Arduino UNO Q classifier expects square images")

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        str(sources / "model_quantized.onnx"), options, providers=["CPUExecutionProvider"]
    )
    logits, text, image = session.run(
        ["logits_per_image", "text_embeds", "image_embeds"],
        {"input_ids": inputs, "pixel_values": np.zeros((1, 3, size, size), dtype=np.float32)},
    )
    # Recover the model's learned scale and bias from its normalized embeddings.
    cosines = (image @ text.T)[0]
    design = np.column_stack((cosines, np.ones_like(cosines)))
    coeffs, _, rank, _ = np.linalg.lstsq(design, logits[0], rcond=None)
    scale, bias = map(float, coeffs)
    if rank != 2 or not np.isfinite(coeffs).all() or scale <= 0 or not np.allclose(
        design @ coeffs, logits[0], atol=1e-3
    ):
        raise ValueError("Could not recover SigLIP score scaling")
    text = text / np.linalg.norm(text, axis=1, keepdims=True)

    with TemporaryDirectory(prefix=".fire-type-", dir=output.parent) as temp:
        staging = Path(temp) / "bundle"
        staging.mkdir()
        shutil.copyfile(sources / VISION_FILE, staging / VISION_FILE)
        np.savez_compressed(staging / "fire_type_embeddings.npz", text_embeds=text)
        metadata = {
            "phrases": phrases,
            "logit_scale": scale,
            "logit_bias": bias,
            "image_size": size,
            "mean": processor["image_mean"],
            "std": processor["image_std"],
        }
        (staging / "fire_type_meta.json").write_text(
            json.dumps(metadata, indent=2) + "\n", encoding="utf-8"
        )
        staging.rename(output)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New bundle directory")
    parser.add_argument("--sources", type=Path, help="Use downloaded source files")
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        parser.error(f"Output already exists: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)

    if args.sources:
        build(args.sources, output)
    else:
        with TemporaryDirectory() as temp:
            sources = Path(temp)
            for filename, remote_path in FILES.items():
                print(f"Downloading {filename}...", flush=True)
                urlretrieve(f"{SOURCE}/{remote_path}", sources / filename)
            build(sources, output)
    print(f"Built fire-type bundle in {output}")


if __name__ == "__main__":
    main()
