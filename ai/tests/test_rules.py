import cv2
import numpy as np
import pytest

from app.fingerprint import fingerprint
from app.photo import UnreadablePhoto, read_photo
from app.potholes import Pothole
from app.risk import rate_risk
from app.road import RoadAnswer
from app.settings import Settings
from app.validate import judge

SETTINGS = Settings(key="k" * 32)
PHOTO = np.full((60, 80, 3), 120, np.uint8)
ROAD = RoadAnswer(not_road=0.02, subject="OBJECT")
SELFIE = RoadAnswer(not_road=0.99, subject="PERSON")


def scene(seed: int) -> np.ndarray:
    noise = np.random.default_rng(seed).integers(0, 255, (6, 8, 3), np.uint8)
    return cv2.resize(noise, (640, 480), interpolation=cv2.INTER_CUBIC)


def distance(one: np.ndarray, other: np.ndarray) -> int:
    return (int(fingerprint(one), 16) ^ int(fingerprint(other), 16)).bit_count()


def test_a_selfie_is_invalid_with_what_it_looks_like():
    verdict = judge(PHOTO, SELFIE, [], SETTINGS)
    assert (verdict.verdict, verdict.reason) == ("INVALID", "PERSON")
    assert verdict.confidence == 0.99


def test_a_road_without_a_pothole_is_uncertain():
    assert judge(PHOTO, ROAD, [], SETTINGS).verdict == "UNCERTAIN"


def test_a_pothole_on_a_road_is_valid():
    verdict = judge(PHOTO, ROAD, [Pothole(0.8, 0.1), Pothole(0.5, 0.1)], SETTINGS)
    assert (verdict.verdict, verdict.confidence) == ("VALID", 0.8)


@pytest.mark.parametrize("not_road", [0.5, 0.8, 0.949])
def test_an_unsure_road_check_is_never_invalid(not_road):
    answer = RoadAnswer(not_road, "INDOOR")
    assert judge(PHOTO, answer, [], SETTINGS).verdict == "UNCERTAIN"


def test_a_pothole_on_what_may_not_be_a_road_is_uncertain():
    answer = RoadAnswer(0.7, "OBJECT")
    assert judge(PHOTO, answer, [Pothole(0.9, 0.2)], SETTINGS).verdict == "UNCERTAIN"


def test_a_dark_photo_is_never_invalid():
    dark = np.full((60, 80, 3), 5, np.uint8)
    assert judge(dark, SELFIE, [], SETTINGS).verdict == "UNCERTAIN"


def test_no_pothole_gives_no_risk():
    assert rate_risk([], SETTINGS) is None


def test_risk_grows_with_size_count_and_confidence():
    small = rate_risk([Pothole(0.5, 0.01)], SETTINGS)
    large = rate_risk([Pothole(0.5, 0.12)], SETTINGS)
    many = rate_risk([Pothole(0.5, 0.04)] * 3, SETTINGS)
    sure = rate_risk([Pothole(0.9, 0.2)] * 3, SETTINGS)
    assert small.risk < large.risk < many.risk < sure.risk <= 1
    assert (small.level, sure.level) == ("LOW", "HIGH")
    assert (sure.count, sure.confidence) == (3, 0.9)


def test_fingerprint_survives_resizing_and_compression():
    photo = scene(1)
    small = cv2.resize(photo, (320, 240), interpolation=cv2.INTER_AREA)
    _, jpeg = cv2.imencode(".jpg", photo, [cv2.IMWRITE_JPEG_QUALITY, 60])
    assert len(fingerprint(photo)) == 16
    assert distance(photo, small) <= 4
    assert distance(photo, cv2.imdecode(jpeg, cv2.IMREAD_COLOR)) <= 4
    assert distance(photo, scene(2)) > 15


@pytest.mark.parametrize("content", [b"", b"hello", b"\xff\xd8\xffbroken"])
def test_only_readable_jpegs_are_accepted(content):
    with pytest.raises(UnreadablePhoto):
        read_photo(content)
