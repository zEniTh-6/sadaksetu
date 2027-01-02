import uvicorn

from .main import create_app
from .models import load_models
from .settings import load_settings

settings = load_settings()
# The address in X-Forwarded-For is ignored, because anyone can write it.
uvicorn.run(
    create_app(
        settings,
        load_models(
            settings.threads, settings.speech_threads if settings.speech else None
        ),
    ),
    host=settings.host,
    port=settings.port,
    proxy_headers=False,
)
