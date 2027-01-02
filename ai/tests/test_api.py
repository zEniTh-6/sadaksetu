from threading import Event, Thread
from types import SimpleNamespace

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.potholes import Pothole
from app.road import RoadAnswer
from app.settings import Settings
from app.speech import Speech
from tests.test_speech import recording

KEY = "k" * 32
JPEG = cv2.imencode(".jpg", np.full((60, 80, 3), 120, np.uint8))[1].tobytes()


def make_client(
    road=None, potholes=(), speech=None, address="127.0.0.1", key=KEY, **changes
):
    models = SimpleNamespace(
        road=SimpleNamespace(look=road or (lambda photo: RoadAnswer(0.02, "OBJECT"))),
        pothole=SimpleNamespace(find=lambda photo, least: list(potholes)),
        text=SimpleNamespace(similarities=lambda text, others: [0.5] * len(others)),
        speech=speech and SimpleNamespace(write_out=speech),
    )
    app = create_app(Settings(key=KEY, **changes), models)
    return TestClient(app, client=(address, 5000), headers={"x-ai-key": key})


@pytest.mark.parametrize("change", [{"key": "wrong"}, {"address": "10.0.0.9"}])
def test_only_the_backend_may_connect(change):
    client = make_client(**change)
    assert client.get("/health").status_code == 403
    assert client.post("/validate-photo", content=JPEG).status_code == 403
    assert client.post("/text-similarity", json={}).status_code == 403


def test_a_forwarded_address_is_not_trusted():
    client = make_client(address="10.0.0.9")
    headers = {"x-forwarded-for": "127.0.0.1"}
    assert client.get("/health", headers=headers).status_code == 403


def test_validate_photo_names_the_model_that_decided():
    selfie = make_client(road=lambda photo: RoadAnswer(0.99, "PERSON"))
    answer = selfie.post("/validate-photo", content=JPEG).json()
    assert (answer["verdict"], answer["reason"]) == ("INVALID", "PERSON")
    assert answer["model"]["name"] == "siglip2-base-patch16-224"

    pothole = make_client(potholes=[Pothole(0.8, 0.1)])
    answer = pothole.post("/validate-photo", content=JPEG).json()
    assert answer["verdict"] == "VALID"
    assert answer["model"]["name"] == "afroviewz-rfdetr-nano"


def test_risk_is_empty_without_a_pothole():
    assert make_client().post("/risk", content=JPEG).json()["result"] is None
    answer = make_client(potholes=[Pothole(0.8, 0.1)]).post("/risk", content=JPEG)
    assert answer.json()["result"]["count"] == 1


def test_fingerprint_and_text():
    client = make_client()
    answer = client.post("/fingerprint", content=JPEG).json()
    assert len(answer["fingerprint"]) == 16
    answer = client.post("/text-similarity", json={"text": "a", "others": ["b", "c"]})
    assert answer.json()["similarities"] == [0.5, 0.5]
    assert client.post("/text-similarity", json={"text": "a"}).status_code == 422


def test_unreadable_and_too_large_photos_are_refused():
    client = make_client(max_photo_bytes=2000)
    assert client.post("/validate-photo", content=b"hello").status_code == 422
    assert client.post("/validate-photo", content=b"x" * 2001).status_code == 413


def test_answers_busy_above_the_limit():
    started, finish = Event(), Event()

    def slow(photo):
        started.set()
        finish.wait(5)
        return RoadAnswer(0.02, "OBJECT")

    client = make_client(road=slow, max_requests=1)
    answers = []
    first = Thread(
        target=lambda: answers.append(client.post("/validate-photo", content=JPEG))
    )
    first.start()
    assert started.wait(5)
    assert client.post("/fingerprint", content=JPEG).status_code == 503
    finish.set()
    first.join()
    assert answers[0].status_code == 200
    assert client.post("/fingerprint", content=JPEG).status_code == 200


def test_a_recording_is_written_out_in_the_chosen_language():
    client = make_client(speech=lambda samples, language: Speech(language, 0.9))
    answer = client.post("/speech-to-text/mr", content=recording())
    assert answer.json()["text"] == "mr"
    assert answer.json()["model"]["name"] == "indicconformer-stt-mr-large-int8"
    assert client.post("/speech-to-text/kn", content=recording()).status_code == 422
    assert client.post("/speech-to-text/mr", content=JPEG).status_code == 422


@pytest.mark.parametrize("speech", [Speech("something", 0.5), Speech("", 0)])
def test_an_unsure_text_counts_as_not_understood(speech):
    client = make_client(speech=lambda samples, language: speech)
    answer = client.post("/speech-to-text/mr", content=recording())
    assert answer.json()["text"] is None


def test_without_speech_everything_else_works():
    client = make_client()
    assert client.post("/speech-to-text/mr", content=recording()).status_code == 503
    assert client.post("/fingerprint", content=JPEG).status_code == 200


def test_recordings_wait_for_each_other_and_not_the_photos():
    started, finish, running = Event(), Event(), []

    def slow(samples, language):
        running.append(language)
        assert len(running) == 1
        started.set()
        finish.wait(5)
        running.pop()
        return Speech("text", 0.9)

    client = make_client(speech=slow, speech_waiting=1, max_requests=1)
    answers = []

    def send():
        answer = client.post("/speech-to-text/mr", content=recording())
        answers.append(answer.status_code)

    threads = [Thread(target=send) for _ in range(3)]
    threads[0].start()
    assert started.wait(5)
    for thread in threads[1:]:
        thread.start()
    # One is being written out and one waits, so the third is refused at once.
    while not answers:
        finish.wait(0.01)
    assert answers == [503]
    assert client.post("/validate-photo", content=JPEG).status_code == 200
    finish.set()
    for thread in threads:
        thread.join()
    assert sorted(answers) == [200, 200, 503]
