"""Writes road-prompts.safetensors again after a change to the prompts in
app/road.py. Run download_models.py --for-prompts first."""

import numpy as np
from onnxruntime import InferenceSession
from safetensors.numpy import save_file
from tokenizers import Tokenizer

from app.models import MODELS, ROAD_PROMPTS_FILE
from app.road import PROMPTS

LENGTH = 64
END = 1


def main() -> None:
    tokenizer = Tokenizer.from_file(str(MODELS / "prompt-tokenizer.json"))
    rows = []
    for prompt in PROMPTS:
        ids = [token for token in tokenizer.encode(prompt).ids if token != END]
        rows.append((ids + [END] + [0] * LENGTH)[:LENGTH])
    session = InferenceSession(MODELS / "prompt-text.onnx")
    [vectors] = session.run(["pooler_output"], {"input_ids": np.array(rows, np.int64)})
    vectors = vectors.astype(np.float32)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    save_file({"prompts": vectors}, ROAD_PROMPTS_FILE)
    print(f"Wrote {len(PROMPTS)} prompts")


if __name__ == "__main__":
    main()
