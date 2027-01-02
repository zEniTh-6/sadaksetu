import os
from dataclasses import dataclass
from pathlib import Path

ENV_FILE = Path(__file__).parent.parent / ".env"


@dataclass(frozen=True)
class Settings:
    key: str
    host: str = "127.0.0.1"
    port: int = 8001
    allowed_clients: tuple[str, ...] = ("127.0.0.1", "::1")
    max_requests: int = 2
    threads: int = 0
    max_photo_bytes: int = 10 * 1024 * 1024
    not_road_from: float = 0.95
    pothole_from: float = 0.4
    dark_below: float = 25
    risk_full_size: float = 0.15
    risk_full_count: int = 3
    risk_medium_from: float = 0.33
    risk_high_from: float = 0.66
    speech: bool = False
    speech_threads: int = 2
    speech_waiting: int = 3
    speech_from: float = 0.7
    speech_max_seconds: int = 65


def read_env_file(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    lines = (line.strip() for line in path.read_text("utf-8").splitlines())
    pairs = (line.split("=", 1) for line in lines if "=" in line and line[0] != "#")
    return {name.strip(): value.strip() for name, value in pairs}


# Variables already set in the environment win over the ones in .env.
def load_settings() -> Settings:
    env = {**read_env_file(ENV_FILE), **os.environ}

    def read(name: str, kind, default):
        text = env.get(name, "")
        try:
            return kind(text) if text else default
        except ValueError:
            raise SystemExit(f"{name} must be a number. See .env.example.") from None

    def share(name: str, default: float) -> float:
        value = read(name, float, default)
        if not 0 < value <= 1:
            raise SystemExit(f"{name} must be above 0 and at most 1.")
        return value

    def at_least(name: str, kind, default, least):
        value = read(name, kind, default)
        if value < least:
            raise SystemExit(f"{name} must be at least {least}.")
        return value

    key = env.get("AI_KEY", "")
    if len(key) < 32:
        raise SystemExit("AI_KEY must have at least 32 characters. See .env.example.")
    clients = env.get("AI_ALLOWED_CLIENTS") or "127.0.0.1,::1"
    return Settings(
        key=key,
        host=env.get("AI_HOST") or "127.0.0.1",
        port=at_least("AI_PORT", int, 8001, 1),
        allowed_clients=tuple(part.strip() for part in clients.split(",")),
        max_requests=at_least("AI_MAX_REQUESTS", int, 2, 1),
        threads=at_least("AI_THREADS", int, 0, 0),
        max_photo_bytes=at_least("AI_MAX_PHOTO_MB", int, 10, 1) * 1024 * 1024,
        not_road_from=share("AI_NOT_ROAD_FROM", 0.95),
        pothole_from=share("AI_POTHOLE_FROM", 0.4),
        dark_below=at_least("AI_DARK_BELOW", float, 25, 0),
        risk_full_size=share("AI_RISK_FULL_SIZE", 0.15),
        risk_full_count=at_least("AI_RISK_FULL_COUNT", int, 3, 1),
        risk_medium_from=share("AI_RISK_MEDIUM_FROM", 0.33),
        risk_high_from=share("AI_RISK_HIGH_FROM", 0.66),
        speech=at_least("AI_SPEECH", int, 0, 0) > 0,
        speech_threads=at_least("AI_SPEECH_THREADS", int, 2, 1),
        speech_waiting=at_least("AI_SPEECH_WAITING", int, 3, 0),
        speech_from=share("AI_SPEECH_FROM", 0.7),
        speech_max_seconds=at_least("AI_SPEECH_MAX_SECONDS", int, 65, 1),
    )
