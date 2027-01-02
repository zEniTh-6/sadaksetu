import io
import wave

import numpy as np
import pytest

from app.speech import (
    RATE,
    UnreadableRecording,
    features,
    join_parts,
    read_recording,
)
from evaluate_speech import count_errors, evaluate, in_words


def recording(seconds=1.0, rate=RATE, channels=1, width=2, tone=440):
    moments = np.arange(round(seconds * rate)) / rate
    samples = (8000 * np.sin(2 * np.pi * tone * moments)).astype("<i2")
    file = io.BytesIO()
    with wave.open(file, "wb") as out:
        out.setnchannels(channels)
        out.setsampwidth(width)
        out.setframerate(rate)
        out.writeframes(samples.tobytes() * channels * (width // 2))
    return file.getvalue()


@pytest.mark.parametrize("rate", [8000, 16000, 44100, 48000])
def test_every_rate_ends_at_the_rate_of_the_models(rate):
    samples = read_recording(recording(rate=rate), 60)
    assert abs(len(samples) - RATE) <= 1
    spectrum = np.abs(np.fft.rfft(samples))
    assert abs(spectrum.argmax() * RATE / len(samples) - 440) < 2


def test_a_long_recording_is_cut_off():
    assert len(read_recording(recording(seconds=3), 2)) == 2 * RATE


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"hello",
        recording()[:30],
        recording(seconds=0.1),
        recording(channels=2),
        recording(rate=4000),
    ],
)
def test_other_files_are_refused(content):
    with pytest.raises(UnreadableRecording):
        read_recording(content, 60)


def test_features_have_80_rows_and_100_moments_a_second():
    assert features(read_recording(recording(), 60)).shape == (80, 101)


def test_repeated_parts_are_one_and_blanks_split_them():
    words = ["▁pot", "ho", "l", "<blk>"]
    likeliest = [3, 0, 0, 1, 2, 3, 2, 3]
    scores = np.log(np.full((8, 4), 0.1 / 3))
    scores[range(8), likeliest] = np.log(0.9)
    speech = join_parts(scores, words)
    assert speech.text == "pothol" + "l"
    assert speech.confidence == pytest.approx(0.9)
    assert join_parts(scores[:1], words).text == ""


def test_errors_are_counted_without_punctuation():
    assert in_words("मोठा खड्डा, इथे!") == ["मोठा", "खड्डा", "इथे"]
    assert count_errors(["a", "b", "c"], ["a", "x", "c", "d"]) == 2
    assert count_errors("", "ab") == 2


def test_the_measuring_script_reads_a_folder_for_each_language(tmp_path):
    from types import SimpleNamespace

    (tmp_path / "mr").mkdir()
    (tmp_path / "mr/a.wav").write_bytes(recording())
    (tmp_path / "mr/a.txt").write_text("मोठा खड्डा", "utf-8")
    (tmp_path / "mr/b.wav").write_bytes(recording())
    speech = SimpleNamespace(
        write_out=lambda samples, language: SimpleNamespace(
            text="मोठा रस्ता", confidence=0.8
        )
    )
    [line, *notes] = evaluate(tmp_path, speech, 0.7)
    assert "mr" in line and "50%" in line
    assert notes == ["mr/b.wav has no b.txt with the right words"]
