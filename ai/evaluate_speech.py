"""Counts the errors of the speech models in our own recordings.

The folder needs the folders mr, hi and en. Each recording is a .wav file (mono,
16 bit) with the right words in a .txt file of the same name."""

import argparse
import unicodedata
from collections.abc import Iterator, Sequence
from pathlib import Path

from app.models import load_speech
from app.settings import Settings
from app.speech import LANGUAGES, SpeechModel, UnreadableRecording, read_recording


def in_words(text: str) -> list[str]:
    plain = unicodedata.normalize("NFC", text.lower())
    return "".join(
        letter if unicodedata.category(letter)[0] in "LMN" else " " for letter in plain
    ).split()


# How many words or letters have to change to get from one to the other.
def count_errors(right: Sequence, found: Sequence) -> int:
    row = list(range(len(found) + 1))
    for index, expected in enumerate(right, 1):
        before, row[0] = row[0], index
        for place, actual in enumerate(found, 1):
            change = before + (expected != actual)
            before = row[place]
            row[place] = min(change, before + 1, row[place - 1] + 1)
    return row[-1]


def evaluate(folder: Path, speech: SpeechModel, least: float) -> Iterator[str]:
    notes = []
    for language in LANGUAGES:
        count = words = letters = word_errors = letter_errors = unsure = 0
        for path in sorted((folder / language).glob("*.wav")):
            name = f"{language}/{path.name}"
            text = path.with_suffix(".txt")
            if not text.exists():
                notes.append(f"{name} has no {text.name} with the right words")
                continue
            try:
                samples = read_recording(path.read_bytes(), 60)
            except UnreadableRecording:
                notes.append(f"{name} is not a mono WAV file with 16 bit")
                continue
            result = speech.write_out(samples, language)
            right, found = in_words(text.read_text("utf-8")), in_words(result.text)
            count += 1
            words += len(right)
            letters += len(" ".join(right))
            word_errors += count_errors(right, found)
            letter_errors += count_errors(" ".join(right), " ".join(found))
            unsure += result.confidence < least
        if words:
            yield (
                f"{language}: {count} recordings, wrong words {word_errors / words:.0%}, "
                f"wrong letters {letter_errors / letters:.0%}, not understood {unsure}"
            )
    yield from notes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    for entry in evaluate(
        parser.parse_args().folder, load_speech(threads=0), Settings("").speech_from
    ):
        print(entry)
