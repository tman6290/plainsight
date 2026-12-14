"""The HTTP face of the model service.

Internal network only (S6.1): Docker Compose publishes no host port for it and
the development server binds to 127.0.0.1. The service logs timings and model
ids, never report text (S6.7).
"""

from __future__ import annotations

import json
import logging
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from .audio import AudioDecodeError
from .pipeline import MAX_AUDIO_SECONDS, AudioTooLong, Pipeline

# The same caps the API applies to an upload (packages/shared/src/report.ts).
MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_TEXT_CHARS = 2000

log = logging.getLogger("plainsight_ai")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message}}, status_code=status
    )


def create_app(
    pipeline: Pipeline,
    loaded_models: Callable[[], list[dict[str, str]]],
) -> FastAPI:
    app = FastAPI(
        title="Plain Sight AI service", docs_url=None, redoc_url=None, openapi_url=None
    )

    @app.exception_handler(ApiError)
    async def _api_error(_request: Request, error: ApiError) -> JSONResponse:
        return _error(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def _invalid(
        _request: Request, _error_: RequestValidationError
    ) -> JSONResponse:
        # The default handler echoes the input back. Report text stays out.
        return _error(
            422, "invalid_request", "The request does not fit POST /v1/process."
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(_request: Request, error: StarletteHTTPException) -> JSONResponse:
        return _error(
            error.status_code,
            "not_found" if error.status_code == 404 else "http_error",
            "No such route.",
        )

    @app.exception_handler(Exception)
    async def _crash(_request: Request, error: Exception) -> JSONResponse:
        # The class name only. A message could carry text or a path.
        log.error(json.dumps({"event": "process_error", "type": type(error).__name__}))
        return _error(500, "internal_error", "The AI service failed on this report.")

    @app.get("/v1/health")
    def health() -> dict[str, object]:
        return {"status": "ok", "version": __version__, "models": loaded_models()}

    @app.post("/v1/process")
    # `async def` on purpose: the handler then runs on the event loop's thread,
    # which is the thread that loaded the models. On Python 3.15 for Windows a
    # model called from a worker thread crashes the process (access violation,
    # seen 1 Dec 2026). The cost: one report at a time, and the health route
    # waits while a report runs. The pipeline's lock asked for that already.
    async def process(
        audio: Annotated[UploadFile | None, File()] = None,
        text: Annotated[str | None, Form()] = None,
        language_hint: Annotated[str | None, Form()] = None,
    ) -> dict[str, object]:
        if (audio is None) == (text is None):
            raise ApiError(
                422, "invalid_request", "Send an audio file or text, one of the two."
            )
        if language_hint is not None and language_hint not in pipeline.lists.languages:
            raise ApiError(
                422, "invalid_language", "The language hint is not a known code."
            )
        if text is not None and not 0 < len(text) <= MAX_TEXT_CHARS:
            raise ApiError(422, "invalid_text", "The text is empty or too long.")

        started = time.perf_counter()
        if audio is None:
            result = pipeline.process(
                audio_path=None, text=text, language_hint=language_hint
            )
        else:
            data = await audio.read(MAX_AUDIO_BYTES + 1)
            if not data or len(data) > MAX_AUDIO_BYTES:
                raise ApiError(
                    413, "audio_too_large", "The audio file is empty or too large."
                )
            # A private folder with a fixed file name: nothing from the request names a path.
            with tempfile.TemporaryDirectory(prefix="plainsight-ai-") as folder:
                path = Path(folder) / "clip"
                path.write_bytes(data)
                try:
                    result = pipeline.process(
                        audio_path=path, text=None, language_hint=language_hint
                    )
                except AudioTooLong:
                    raise ApiError(
                        422,
                        "audio_too_long",
                        f"The recording runs past {MAX_AUDIO_SECONDS} seconds.",
                    ) from None
                except AudioDecodeError:
                    raise ApiError(
                        422, "audio_undecodable", "The audio could not be decoded."
                    ) from None

        triage = result["triage"]
        assert isinstance(triage, dict)
        log.info(
            json.dumps(
                {
                    "event": "processed",
                    "input": "audio" if audio is not None else "text",
                    "ms": round((time.perf_counter() - started) * 1000),
                    "timings_ms": result["timings_ms"],
                    "abstained": triage["abstained"],
                    "triage_model": triage["model_id"],
                }
            )
        )
        return result

    return app
