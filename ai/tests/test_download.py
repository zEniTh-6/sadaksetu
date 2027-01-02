import hashlib
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import ClassVar

import pytest

import download_models

CONTENT = bytes(range(256)) * 40


class Server(BaseHTTPRequestHandler):
    # How many bytes each answer sends before the connection is lost.
    limits: ClassVar[list[int]] = []
    ranges: ClassVar[list[str]] = []
    knows_ranges = True

    def do_GET(self):
        wanted = self.headers["Range"]
        self.ranges.append(wanted)
        start = int(wanted[6:-1]) if self.knows_ranges else 0
        if start >= len(CONTENT):
            self.send_error(416)
            return
        body = CONTENT[start:]
        self.send_response(206 if self.knows_ranges else 200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body[: self.limits.pop(0)] if self.limits else body)

    def log_message(self, *args):
        pass


@pytest.fixture
def files(tmp_path, monkeypatch):
    server = HTTPServer(("127.0.0.1", 0), Server)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(download_models, "MODELS", tmp_path)
    monkeypatch.setattr(download_models, "WAIT_SECONDS", 0)
    monkeypatch.setattr(Server, "limits", [])
    monkeypatch.setattr(Server, "ranges", [])
    url = f"http://127.0.0.1:{server.server_port}/model"
    yield {"a.onnx": {"url": url, "sha256": hashlib.sha256(CONTENT).hexdigest()}}
    server.shutdown()
    server.server_close()


def test_continues_after_a_lost_connection(files, tmp_path):
    Server.limits = [1000, 500]

    download_models.download(files)

    assert (tmp_path / "a.onnx").read_bytes() == CONTENT
    assert Server.ranges == ["bytes=0-", "bytes=1000-", "bytes=1500-"]
    assert not (tmp_path / "a.onnx.part").exists()


def test_starts_again_if_the_server_cannot_continue(files, tmp_path, monkeypatch):
    monkeypatch.setattr(Server, "knows_ranges", False)
    Server.limits = [1000]

    download_models.download(files)

    assert (tmp_path / "a.onnx").read_bytes() == CONTENT


def test_a_finished_part_is_not_loaded_again(files, tmp_path):
    (tmp_path / "a.onnx.part").write_bytes(CONTENT)

    download_models.download(files)

    assert (tmp_path / "a.onnx").read_bytes() == CONTENT


def test_keeps_the_part_after_the_last_try(files, tmp_path):
    Server.limits = [10] * download_models.TRIES

    with pytest.raises(SystemExit, match="Run this again"):
        download_models.download(files)

    assert (tmp_path / "a.onnx.part").stat().st_size == 10 * download_models.TRIES


def test_deletes_a_file_with_a_wrong_checksum(files, tmp_path):
    files["a.onnx"]["sha256"] = "0" * 64

    with pytest.raises(SystemExit, match="checksum is wrong"):
        download_models.download(files)

    assert list(tmp_path.iterdir()) == []
