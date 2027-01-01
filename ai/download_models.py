"""Downloads the model files once, on a machine with internet."""

import argparse
import urllib.request

from app.models import MODELS, PINNED, sha256


def download(files: dict[str, dict[str, str]]) -> None:
    MODELS.mkdir(exist_ok=True)
    for name, file in files.items():
        path = MODELS / name
        if path.exists() and sha256(path) == file["sha256"]:
            print(f"{name}: already there")
            continue
        print(f"{name}: downloading")
        part = path.with_suffix(".part")
        request = urllib.request.Request(file["url"], headers={"User-Agent": "client"})
        with (
            urllib.request.urlopen(request, timeout=60) as source,
            part.open("wb") as target,
        ):
            while chunk := source.read(1 << 20):
                target.write(chunk)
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
    download(PINNED["files"])
    if parser.parse_args().for_prompts:
        download(PINNED["prompt_files"])
