"""Downloads the model files once, on a machine with internet."""

import argparse
import time
import urllib.error
import urllib.request
from pathlib import Path

from app.models import MODELS, PINNED, sha256

TRIES = 10
WAIT_SECONDS = 5


# Adds what is still missing, so that a lost connection does not start again
# from nothing.
def fetch(url: str, part: Path) -> None:
    start = part.stat().st_size if part.exists() else 0
    headers = {"User-Agent": "client", "Range": f"bytes={start}-"}
    try:
        source = urllib.request.urlopen(
            urllib.request.Request(url, headers=headers), timeout=60
        )
    except urllib.error.HTTPError as error:
        # There is nothing left to load.
        if error.code == 416 and start > 0:
            return
        raise
    with source, part.open("ab" if source.status == 206 else "wb") as target:
        missing = int(source.headers["Content-Length"])
        while chunk := source.read(1 << 20):
            target.write(chunk)
            missing -= len(chunk)
    if missing > 0:
        raise ConnectionError("the connection ended too early")


def fetch_with_retries(name: str, url: str, part: Path) -> None:
    for attempt in range(1, TRIES + 1):
        try:
            return fetch(url, part)
        except OSError as error:
            if attempt == TRIES:
                raise SystemExit(
                    f"{name}: {error}\nRun this again to continue the download."
                ) from None
            print(f"{name}: connection lost, trying again")
            time.sleep(WAIT_SECONDS)


def download(files: dict[str, dict[str, str]]) -> None:
    MODELS.mkdir(exist_ok=True)
    for name, file in files.items():
        path = MODELS / name
        if path.exists() and sha256(path) == file["sha256"]:
            print(f"{name}: already there")
            continue
        print(f"{name}: downloading")
        part = path.with_name(f"{name}.part")
        fetch_with_retries(name, file["url"], part)
        if sha256(part) != file["sha256"]:
            part.unlink()
            raise SystemExit(f"{name}: the checksum is wrong, so it was deleted")
        part.replace(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--for-prompts",
        action="store_true",
        help="also the files that make_road_prompts.py needs",
    )
    parser.add_argument(
        "--without-speech",
        action="store_true",
        help="not the files for voice to text",
    )
    args = parser.parse_args()
    download(PINNED["files"])
    if not args.without_speech:
        download(PINNED["speech_files"])
    if args.for_prompts:
        download(PINNED["prompt_files"])
