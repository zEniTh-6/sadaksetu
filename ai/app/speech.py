"""Writes out short recordings in Marathi, Hindi and English."""

import io
import wave
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from onnxruntime import InferenceSession

RATE = 16000
LANGUAGES = ("mr", "hi", "en")
MIN_SECONDS = 0.3

FFT = 512
WINDOW = 400
STEP = 160
MELS = 80
PREEMPHASIS = 0.97
BLANKS = ("<blk>", "<blank>")


class UnreadableRecording(Exception):
    pass


@dataclass(frozen=True)
class Speech:
    text: str
    # From 0 to 1, how sure the model is of the parts of the words.
    confidence: float


def read_recording(content: bytes, max_seconds: float) -> np.ndarray:
    try:
        with wave.open(io.BytesIO(content)) as file:
            if (file.getnchannels(), file.getsampwidth()) != (1, 2):
                raise UnreadableRecording
            rate = file.getframerate()
            frames = file.readframes(int(rate * max_seconds))
    except (wave.Error, EOFError, RuntimeError):
        raise UnreadableRecording from None
    samples = np.frombuffer(frames[: len(frames) // 2 * 2], "<i2") / 32768
    if not 8000 <= rate <= 48000 or len(samples) < rate * MIN_SECONDS:
        raise UnreadableRecording
    if rate == RATE:
        return samples
    size = (1, round(len(samples) * RATE / rate))
    # Averages when it makes the recording shorter, so high tones do not turn
    # into noise.
    return cv2.resize(samples.reshape(-1, 1), size, interpolation=cv2.INTER_AREA)[:, 0]


def mel_filters() -> np.ndarray:
    def to_hz(mel):
        return np.where(mel < 15, mel * 200 / 3, 1000 * 6.4 ** ((mel - 15) / 27))

    top = 15 + 27 * np.log(RATE / 2 / 1000) / np.log(6.4)
    points = to_hz(np.linspace(0, top, MELS + 2))[:, None]
    tones = np.linspace(0, RATE / 2, FFT // 2 + 1)[None]
    left, middle, right = points[:-2], points[1:-1], points[2:]
    rising = (tones - left) / (middle - left)
    falling = (right - tones) / (right - middle)
    return np.maximum(0, np.minimum(rising, falling)) * 2 / (right - left)


FILTERS = mel_filters()
HANN = np.pad(np.hanning(WINDOW), (FFT - WINDOW) // 2)


# The same features that the models were trained with in NVIDIA NeMo.
def features(samples: np.ndarray) -> np.ndarray:
    sharper = np.append(samples[0], samples[1:] - PREEMPHASIS * samples[:-1])
    padded = np.pad(sharper, FFT // 2)
    frames = np.lib.stride_tricks.sliding_window_view(padded, FFT)[::STEP]
    power = np.abs(np.fft.rfft(frames * HANN)) ** 2
    mels = np.log(FILTERS @ power.T + 2**-24)
    mean = mels.mean(axis=1, keepdims=True)
    spread = mels.std(axis=1, ddof=1, keepdims=True) + 1e-5
    return ((mels - mean) / spread).astype(np.float32)


class SpeechModel:
    def __init__(self, sessions: dict[str, InferenceSession], words: dict[str, Path]):
        self.sessions = sessions
        self.words = {
            language: [
                line.rsplit(" ", 1)[0]
                for line in path.read_text("utf-8").rstrip("\n").split("\n")
            ]
            for language, path in words.items()
        }

    def write_out(self, samples: np.ndarray, language: str) -> Speech:
        mels = features(samples)
        length = np.array([mels.shape[1]], np.int64)
        scores = self.sessions[language].run(
            ["logprobs"], {"audio_signal": mels[None], "length": length}
        )[0][0]
        return join_parts(scores, self.words[language])


# Each moment has the likeliest part of a word. The same part twice in a row is
# one, unless there is a blank in between.
def join_parts(scores: np.ndarray, words: list[str]) -> Speech:
    best = scores.argmax(axis=1)
    is_new = np.append(True, best[1:] != best[:-1])
    parts, sure = [], []
    for moment in np.flatnonzero(is_new):
        part = words[best[moment]]
        if part not in BLANKS:
            parts.append(part)
            sure.append(np.exp(scores[moment, best[moment]]))
    text = " ".join("".join(parts).replace("▁", " ").split())
    return Speech(text, float(np.mean(sure)) if text else 0)
