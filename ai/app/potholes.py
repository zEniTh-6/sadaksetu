from dataclasses import dataclass

import numpy as np
from onnxruntime import InferenceSession

from .photo import to_input

SIZE = 384
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


@dataclass(frozen=True)
class Pothole:
    confidence: float
    # The part of the photo it fills, from 0 to 1.
    area: float


class PotholeModel:
    def __init__(self, session: InferenceSession):
        self.session = session

    def find(self, photo: np.ndarray, least_confidence: float) -> list[Pothole]:
        boxes, scores = self.session.run(
            ["dets", "labels"], {"input": to_input(photo, SIZE, MEAN, STD)}
        )
        confidences = (1 / (1 + np.exp(-scores[0]))).max(axis=1)
        return [
            Pothole(float(confidence), float(np.clip(box[2] * box[3], 0, 1)))
            for box, confidence in zip(boxes[0], confidences, strict=True)
            if confidence >= least_confidence
        ]
