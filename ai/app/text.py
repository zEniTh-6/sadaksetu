import numpy as np
from onnxruntime import InferenceSession
from tokenizers import Tokenizer

MAX_TOKENS = 256


class TextModel:
    def __init__(
        self, session: InferenceSession, tokenizer: Tokenizer, last_layer: dict
    ):
        self.session = session
        self.tokenizer = tokenizer
        self.weight = last_layer["linear.weight"]
        self.bias = last_layer["linear.bias"]
        self.tokenizer.enable_truncation(MAX_TOKENS)

    def _vector(self, text: str) -> np.ndarray:
        words = self.tokenizer.encode(text)
        ids = np.array([words.ids], np.int64)
        [states] = self.session.run(
            ["last_hidden_state"],
            {
                "input_ids": ids,
                "attention_mask": np.ones_like(ids),
                "token_type_ids": np.zeros_like(ids),
            },
        )
        vector = np.tanh(self.weight @ states[0][0] + self.bias)
        return vector / np.linalg.norm(vector)

    def similarities(self, text: str, others: list[str]) -> list[float]:
        vector = self._vector(text)
        return [
            round(float(np.clip(vector @ self._vector(other), 0, 1)), 3)
            for other in others
        ]
