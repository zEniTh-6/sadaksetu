import cv2
import numpy as np
import pytest

from app import models
from app.settings import load_settings
from evaluate import RIGHT, evaluate, find_training_photos, report
from tests.test_rules import SETTINGS, scene


def write(path, photo, quality=90):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), photo, [cv2.IMWRITE_JPEG_QUALITY, quality])


def test_a_missing_or_changed_model_file_stops_the_start(tmp_path):
    with pytest.raises(SystemExit, match="missing"):
        models.check_files(tmp_path)
    for name in models.PINNED["files"]:
        (tmp_path / name).write_bytes(b"other")
    with pytest.raises(SystemExit, match="is not the file"):
        models.check_files(tmp_path)


def test_settings_need_a_long_key_and_sensible_limits(monkeypatch, tmp_path):
    monkeypatch.setattr("app.settings.ENV_FILE", tmp_path / ".env")
    monkeypatch.delenv("AI_KEY", raising=False)
    with pytest.raises(SystemExit, match="AI_KEY"):
        load_settings()
    (tmp_path / ".env").write_text("# a comment\nAI_KEY=" + "k" * 32 + "\n")
    assert load_settings().host == "127.0.0.1"
    monkeypatch.setenv("AI_NOT_ROAD_FROM", "95")
    with pytest.raises(SystemExit, match="AI_NOT_ROAD_FROM"):
        load_settings()


def test_training_photos_are_found_even_when_compressed_again(tmp_path):
    write(tmp_path / "test/pothole/a.jpg", scene(1))
    write(tmp_path / "test/pothole/b.jpg", scene(2))
    write(tmp_path / "training/x.jpg", scene(1), quality=60)
    tests = [tmp_path / "test/pothole/a.jpg", tmp_path / "test/pothole/b.jpg"]
    assert find_training_photos(tests, tmp_path / "training") == tests[:1]


def test_the_report_gives_the_share_per_folder(tmp_path):
    from types import SimpleNamespace

    from app.road import RoadAnswer

    write(tmp_path / "normal_road/a.jpg", scene(1))
    write(tmp_path / "pothole/a.jpg", scene(2))
    fake = SimpleNamespace(
        road=SimpleNamespace(look=lambda photo: RoadAnswer(0.01, "OBJECT")),
        pothole=SimpleNamespace(find=lambda photo, least: []),
    )
    counts = evaluate(tmp_path, SETTINGS, fake)
    text = report(counts)
    assert set(counts) == set(RIGHT)
    assert np.all([counts["normal_road"]["UNCERTAIN"], counts["pothole"]["UNCERTAIN"]])
    lines = {line.split()[0]: line for line in text.splitlines()}
    assert "100%" in lines["normal_road"] and " 0%" in lines["pothole"]
    assert "no photos" in lines["not_a_road"]
