from dataclasses import dataclass

import numpy as np
from onnxruntime import InferenceSession

from .photo import to_input

SIZE = 224
# The model compares a photo with sentences. make_road_prompts.py turns these into
# numbers once, so the service does not need the large text half of the model.
ROAD_PROMPTS = [
    "a photo of a road",
    "a photo of a pothole in a road",
    "a close-up photo of a damaged road surface",
    "a photo of a street with traffic",
    "a photo of a flooded road",
    "a photo of a road at night",
    "a photo of broken asphalt or gravel on the ground",
]
OTHER_PROMPTS = {
    "PERSON": ["a selfie", "a portrait photo of a person's face"],
    "SCREEN": [
        "a screenshot of an app",
        "a photo of a computer or phone screen",
        "a photo of a laptop keyboard",
    ],
    "INDOOR": [
        "a photo of a room inside a house",
        "a photo of furniture indoors",
        "a photo of an office interior",
    ],
    "DOCUMENT": ["a photo of a document with text"],
    "OBJECT": [
        "a photo of food on a table",
        "a photo of an animal",
        "a photo of a household object",
    ],
}
SUBJECTS = ["ROAD"] * len(ROAD_PROMPTS) + [
    subject for subject, prompts in OTHER_PROMPTS.items() for _ in prompts
]
PROMPTS = ROAD_PROMPTS + [
    prompt for prompts in OTHER_PROMPTS.values() for prompt in prompts
]
# exp(logit_scale) of the published model.
SCALE = 112.67


@dataclass(frozen=True)
class RoadAnswer:
    # From 0 to 1.
    not_road: float
    # What it looks like, if it is not a road.
    subject: str


class RoadModel:
    def __init__(self, session: InferenceSession, prompts: np.ndarray):
        self.session = session
        self.prompts = prompts

    def look(self, photo: np.ndarray) -> RoadAnswer:
        [vector] = self.session.run(
            ["pooler_output"], {"pixel_values": to_input(photo, SIZE, 0.5, 0.5)}
        )
        vector = vector[0] / np.linalg.norm(vector[0])
        scores = self.prompts @ vector * SCALE
        shares = np.exp(scores - scores.max())
        shares /= shares.sum()
        others = shares[len(ROAD_PROMPTS) :]
        return RoadAnswer(
            not_road=float(others.sum()),
            subject=SUBJECTS[len(ROAD_PROMPTS) + int(others.argmax())],
        )
