"""Run the model service: `python -m plainsight_ai` from `services/ai`.

Binds to 127.0.0.1 by default. In Docker the compose file sets
PLAINSIGHT_AI_HOST=0.0.0.0 on a network with no published port (S6.1).
"""

from __future__ import annotations

import json
import logging
import os
import time

import uvicorn

from .app import create_app
from .service import build


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    log = logging.getLogger("plainsight_ai")
    started = time.perf_counter()
    built = build()
    log.info(
        json.dumps(
            {
                "event": "models_loaded",
                "mode": built.settings.mode,
                "seconds": round(time.perf_counter() - started, 1),
                "models": [f"{m['stage']}:{m['model_id']}" for m in built.models],
            }
        )
    )
    app = create_app(built.pipeline, lambda: built.models)
    uvicorn.run(
        app,
        host=os.environ.get("PLAINSIGHT_AI_HOST", "127.0.0.1"),
        port=int(os.environ.get("PLAINSIGHT_AI_PORT", "8000")),
        # uvicorn's access log holds the client address. Leave it off.
        access_log=False,
        log_level="warning",
    )


if __name__ == "__main__":
    main()
