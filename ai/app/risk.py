from dataclasses import asdict, dataclass

from .potholes import Pothole
from .settings import Settings


@dataclass(frozen=True)
class Risk:
    risk: float
    level: str
    count: int
    size: float
    confidence: float

    def to_json(self) -> dict:
        return asdict(self)


# A rule, not a trained model. The size depends on how close the photo was
# taken. Without a pothole there is no risk to give, because the model can miss
# one.
def rate_risk(potholes: list[Pothole], settings: Settings) -> Risk | None:
    if not potholes:
        return None
    size = min(1.0, sum(pothole.area for pothole in potholes))
    confidence = max(pothole.confidence for pothole in potholes)
    size_share = min(1.0, size / settings.risk_full_size)
    count_share = min(1.0, len(potholes) / settings.risk_full_count)
    risk = confidence * (0.6 * size_share + 0.4 * count_share)
    if risk >= settings.risk_high_from:
        level = "HIGH"
    elif risk >= settings.risk_medium_from:
        level = "MEDIUM"
    else:
        level = "LOW"
    return Risk(
        risk=round(risk, 3),
        level=level,
        count=len(potholes),
        size=round(size, 4),
        confidence=round(confidence, 3),
    )
