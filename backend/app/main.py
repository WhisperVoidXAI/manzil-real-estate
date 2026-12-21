import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .config import get_settings
from .db import Base, SessionLocal, engine
from .routers import admin, ai, auth, dashboard, leads, leases, maintenance, notifications, properties
from .seed import seed

log = logging.getLogger("manzil")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if get_settings().seed_demo_data:
        with SessionLocal() as db:
            if seed(db):
                log.info("Seeded the demo market")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Manzil API",
        version=__version__,
        description="Real-estate marketplace and property management: listings with natural-language search, "
        "an automated valuation model, a sales pipeline, leases with rent schedules, maintenance with AI triage, "
        "portfolio analytics and live notifications over WebSocket.",
        lifespan=lifespan,
    )
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["x-request-id", "content-disposition"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request_id = request.headers.get("x-request-id", uuid.uuid4().hex[:12])
        start = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            log.exception("Unhandled error on %s %s [%s]", request.method, request.url.path, request_id)
            response = JSONResponse({"detail": "Internal server error", "request_id": request_id}, status_code=500)
        response.headers["x-request-id"] = request_id
        response.headers["x-response-time-ms"] = f"{(time.perf_counter() - start) * 1000:.1f}"
        response.headers["x-content-type-options"] = "nosniff"
        return response

    for module in (auth, properties, ai, leads, leases, maintenance, dashboard, notifications, admin):
        app.include_router(module.router)

    @app.get("/api/health", tags=["meta"])
    def health() -> dict:
        return {"status": "ok", "version": __version__}

    return app


app = create_app()
