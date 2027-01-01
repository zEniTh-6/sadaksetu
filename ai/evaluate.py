"""Runs both photo models on labelled photos and prints how often they are right.

The folder needs these folders with .jpg files: pothole, normal_road,
wet_or_night_road, not_a_road."""

import argparse
from collections import Counter
from pathlib import Path

from app.fingerprint import fingerprint
from app.models import load_models, sha256
from app.photo import UnreadablePhoto, read_photo
from app.settings import Settings
from app.validate import judge

# The answers that are right for each folder. A wet or dark road may or may not
# have a pothole, so there only "not a road" is wrong.
RIGHT = {
    "pothole": {"VALID"},
    "normal_road": {"UNCERTAIN"},
    "wet_or_night_road": {"VALID", "UNCERTAIN"},
    "not_a_road": {"INVALID"},
}
SAME_PHOTO_BITS = 4


def photos_in(folder: Path) -> list[Path]:
    return sorted(
        path
        for path in folder.rglob("*")
        if path.suffix.lower() in {".jpg", ".jpeg"} and path.is_file()
    )


def hash_of(path: Path) -> int | None:
    try:
        return int(fingerprint(read_photo(path.read_bytes())), 16)
    except UnreadablePhoto:
        return None


# A model already knows the photos it was trained on, so testing with them gives
# a result that is too good.
def find_training_photos(tests: list[Path], training: Path) -> list[Path]:
    known = photos_in(training)
    sums = {sha256(path) for path in known}
    hashes = [value for value in map(hash_of, known) if value is not None]

    def is_known(path: Path) -> bool:
        if sha256(path) in sums:
            return True
        value = hash_of(path)
        return value is not None and any(
            (value ^ other).bit_count() <= SAME_PHOTO_BITS for other in hashes
        )

    return [path for path in tests if is_known(path)]


def evaluate(folder: Path, settings: Settings, models) -> dict[str, Counter]:
    counts = {}
    for label in RIGHT:
        count = counts[label] = Counter()
        for path in photos_in(folder / label):
            try:
                photo = read_photo(path.read_bytes())
            except UnreadablePhoto:
                count["unreadable"] += 1
                continue
            road = models.road.look(photo)
            potholes = models.pothole.find(photo, settings.pothole_from)
            count[judge(photo, road, potholes, settings).verdict] += 1
            count["seen as road"] += road.not_road < settings.not_road_from
            count["pothole found"] += bool(potholes)
    return counts


def report(counts: dict[str, Counter]) -> str:
    columns = ["VALID", "UNCERTAIN", "INVALID", "seen as road", "pothole found"]
    lines = [
        "folder".ljust(19) + "photos  right  " + "  ".join(columns),
    ]
    for label, right in RIGHT.items():
        count = counts[label]
        total = sum(count[verdict] for verdict in columns[:3])
        if total == 0:
            lines.append(label.ljust(19) + "no photos")
            continue
        share = sum(count[verdict] for verdict in right) / total
        cells = "  ".join(str(count[name]).rjust(len(name)) for name in columns)
        lines.append(f"{label:<19}{total:>6}  {share:>5.0%}  {cells}")
        if count["unreadable"]:
            lines.append(f"  {count['unreadable']} could not be read")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--training", type=Path, help="photos used for fine-tuning")
    parser.add_argument("--not-road-from", type=float, default=Settings.not_road_from)
    parser.add_argument("--pothole-from", type=float, default=Settings.pothole_from)
    args = parser.parse_args()

    tests = [path for label in RIGHT for path in photos_in(args.folder / label)]
    if not tests:
        raise SystemExit(f"No .jpg photos in the folders of {args.folder}.")
    if args.training:
        known = find_training_photos(tests, args.training)
        if known:
            names = "\n".join(str(path) for path in known)
            raise SystemExit(f"Also in the training photos, so remove them:\n{names}")
    settings = Settings(
        key="", not_road_from=args.not_road_from, pothole_from=args.pothole_from
    )
    print(report(evaluate(args.folder, settings, load_models(settings.threads))))


if __name__ == "__main__":
    main()
