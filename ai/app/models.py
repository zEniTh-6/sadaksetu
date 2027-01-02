import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

from onnxruntime import InferenceSession, SessionOptions
from safetensors.numpy import load_file
from tokenizers import Tokenizer

from .potholes import PotholeModel
from .road import RoadModel
from .text import TextModel

ROOT = Path(__file__).parent.parent
MODELS = ROOT / "models"
ROAD_PROMPTS_FILE = ROOT / "road-prompts.safetensors"
PINNED = json.loads((ROOT / "models.json").read_text("utf-8"))


@dataclass(frozen=True)
class Models:
    road: RoadModel
    pothole: PotholeModel
    text: TextModel


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


# The service does not start with a missing or changed file.
def check_files(folder: Path = MODELS) -> None:
    for name, file in PINNED["files"].items():
        path = folder / name
        if not path.exists():
            raise SystemExit(f"models/{name} is missing. Run download_models.py.")
        if sha256(path) != file["sha256"]:
            raise SystemExit(f"models/{name} is not the file in models.json.")


def describe(model: str) -> dict[str, str]:
    return {"name": PINNED[model]["name"], "version": PINNED[model]["version"]}


def load_models(threads: int, folder: Path = MODELS) -> Models:
    check_files(folder)
    options = SessionOptions()
    options.intra_op_num_threads = threads

    def session(name: str) -> InferenceSession:
        return InferenceSession(
            folder / name, options, providers=["CPUExecutionProvider"]
        )

    return Models(
        road=RoadModel(
            session("road.onnx"),
            load_file(ROAD_PROMPTS_FILE)["prompts"],
        ),
        pothole=PotholeModel(session("pothole.onnx")),
        text=TextModel(
            session("text.onnx"),
            Tokenizer.from_file(str(folder / "text-tokenizer.json")),
            load_file(folder / "text-last-layer.safetensors"),
        ),
    )
