"""Backend startup entrypoint loading backend/.env and running uvicorn."""

from __future__ import annotations

import uvicorn

from app.config import get_settings, load_environment

if __name__ == "__main__":
    load_environment(override=False)
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.BACKEND_HOST,
        port=settings.BACKEND_PORT,
        reload=False,
    )
