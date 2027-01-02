import hmac
from threading import BoundedSemaphore, Lock
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse

from . import fingerprint as photo_hash
from .models import Models, describe
from .photo import UnreadablePhoto, read_photo
from .risk import rate_risk
from .settings import Settings
from .speech import UnreadableRecording, read_recording
from .validate import judge

Description = Annotated[str, Field(min_length=1, max_length=1000)]


class Texts(BaseModel):
    text: Description
    others: Annotated[list[Description], Field(min_length=1, max_length=50)]


def create_app(settings: Settings, models: Models) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    places = BoundedSemaphore(settings.max_requests)
    # Recordings have places of their own and go one after the other, so that
    # they never take one from the photos.
    speech_places = BoundedSemaphore(settings.speech_waiting + 1)
    speech_turn = Lock()

    # Before anything of the request is read.
    @app.middleware("http")
    async def check_caller(request: Request, call_next):
        client = request.client.host if request.client else ""
        key = request.headers.get("x-ai-key", "")
        if client in settings.allowed_clients and hmac.compare_digest(
            key.encode(), settings.key.encode()
        ):
            return await call_next(request)
        return JSONResponse({"detail": "Only the backend may use this service"}, 403)

    async def read_body(request: Request) -> bytes:
        content = bytearray()
        async for chunk in request.stream():
            content += chunk
            if len(content) > settings.max_photo_bytes:
                raise HTTPException(413, "The file is too large")
        return bytes(content)

    # Answers at once when there is too much work, instead of making the worker
    # wait.
    async def run(work, *args, places=places):
        if not places.acquire(blocking=False):
            raise HTTPException(503, "Busy")
        try:
            return await run_in_threadpool(work, *args)
        except UnreadablePhoto:
            raise HTTPException(422, "The photo cannot be read") from None
        except UnreadableRecording:
            raise HTTPException(422, "The recording cannot be read") from None
        finally:
            places.release()

    def validate(content: bytes) -> dict:
        photo = read_photo(content)
        road = models.road.look(photo)
        potholes = models.pothole.find(photo, settings.pothole_from)
        verdict = judge(photo, road, potholes, settings)
        return {
            "verdict": verdict.verdict,
            "reason": verdict.reason,
            "confidence": verdict.confidence,
            "model": describe(verdict.decided_by),
        }

    def risk(content: bytes) -> dict:
        photo = read_photo(content)
        potholes = models.pothole.find(photo, settings.pothole_from)
        result = rate_risk(potholes, settings)
        return {
            "result": result.to_json() if result else None,
            "model": describe("pothole"),
        }

    def hash_photo(content: bytes) -> dict:
        return {
            "fingerprint": photo_hash.fingerprint(read_photo(content)),
            "model": {"name": photo_hash.NAME, "version": photo_hash.VERSION},
        }

    def compare(texts: Texts) -> dict:
        return {
            "similarities": models.text.similarities(texts.text, texts.others),
            "model": describe("text"),
        }

    # The text is null when nothing was understood.
    def write_out(content: bytes, language: str) -> dict:
        samples = read_recording(content, settings.speech_max_seconds)
        with speech_turn:
            speech = models.speech.write_out(samples, language)
        is_understood = speech.text and speech.confidence >= settings.speech_from
        return {
            "text": speech.text if is_understood else None,
            "confidence": round(speech.confidence, 3),
            "model": describe(f"speech-{language}"),
        }

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok"}

    @app.post("/validate-photo")
    async def validate_photo(request: Request) -> dict:
        return await run(validate, await read_body(request))

    @app.post("/risk")
    async def photo_risk(request: Request) -> dict:
        return await run(risk, await read_body(request))

    @app.post("/fingerprint")
    async def photo_fingerprint(request: Request) -> dict:
        return await run(hash_photo, await read_body(request))

    @app.post("/text-similarity")
    async def text_similarity(texts: Texts) -> dict:
        return await run(compare, texts)

    @app.post("/speech-to-text/{language}")
    async def speech_to_text(
        language: Literal["mr", "hi", "en"], request: Request
    ) -> dict:
        if not models.speech:
            raise HTTPException(503, "Voice to text is switched off")
        content = await read_body(request)
        return await run(write_out, content, language, places=speech_places)

    return app
