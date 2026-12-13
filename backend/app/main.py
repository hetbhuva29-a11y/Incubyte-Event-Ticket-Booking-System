import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from app.core.config import get_settings
from app.core.errors import error_response, register_exception_handlers
from app.core.logging import configure_logging, get_logger, request_id_ctx
from app.db.session import engine
from app.dependencies.database import get_db
from fastapi import APIRouter, Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

logger = get_logger(__name__)

health_router = APIRouter(tags=["health"])


@health_router.get("/health", summary="Liveness probe")
def health_check() -> dict[str, str]:
    """Return basic process liveness status."""
    return {"status": "ok"}


@health_router.get("/ready", summary="Readiness probe")
def readiness_check(db: Session = Depends(get_db)) -> Response:
    """Verify database connectivity before reporting ready."""
    try:
        db.execute(text("SELECT 1"))
        return Response(
            content='{"status":"ready","database":"ok"}',
            media_type="application/json",
            status_code=200,
        )
    except Exception:
        logger.warning("Readiness check failed: database unreachable")
        return error_response(
            status_code=503,
            code="SERVICE_UNAVAILABLE",
            message="Database connection is not ready.",
        )


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info("Starting application", extra={"extra_fields": {"env": settings.app_env}})
    yield
    engine.dispose()
    logger.info("Application shutdown complete")


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_context_and_limits(request: Request, call_next) -> Response:
        content_length = request.headers.get("content-length")
        if content_length and int(content_length) > settings.max_request_body_bytes:
            return error_response(
                status_code=413,
                code="PAYLOAD_TOO_LARGE",
                message="Request payload exceeds the maximum allowed size.",
            )

        req_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        token = request_id_ctx.set(req_id)
        start = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            request_id_ctx.reset(token)

        response.headers["X-Request-ID"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        logger.info(
            "Request completed",
            extra={
                "extra_fields": {
                    "method": request.method,
                    "route": request.url.path,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                    "request_id": req_id,
                }
            },
        )
        return response

    app.include_router(health_router)

    # Mount API routes if available
    from app.api.router import api_router

    app.include_router(api_router, prefix="/api")
    app.include_router(api_router, prefix="/api/v1", include_in_schema=False)

    return app


app = create_app()
