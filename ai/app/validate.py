from dataclasses import dataclass

import numpy as np

from .potholes import Pothole
from .road import RoadAnswer
from .settings import Settings


@dataclass(frozen=True)
class Verdict:
    verdict: str
    reason: str
    confidence: float
    # Which of the two models decided.
    decided_by: str


# Only a confident "not a road" is INVALID. A road without a pothole is never
# more than UNCERTAIN, because the pothole model misses many.
def judge(
    photo: np.ndarray, road: RoadAnswer, potholes: list[Pothole], settings: Settings
) -> Verdict:
    is_dark = float(photo.mean()) < settings.dark_below
    if road.not_road >= settings.not_road_from and not is_dark:
        return Verdict("INVALID", road.subject, round(road.not_road, 3), "road")
    best = max((pothole.confidence for pothole in potholes), default=0.0)
    if potholes and road.not_road < 0.5:
        return Verdict("VALID", "POTHOLE", round(best, 3), "pothole")
    return Verdict("UNCERTAIN", "UNSURE", round(best, 3), "pothole")
