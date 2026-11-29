import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import analyses, auth, comparison, dashboard, evaluation, sentiment, uploads
from app.core.config import settings
from app.db.database import Base, engine

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="Understand the voice of your audience — Sentiment Analytics API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal error occurred."},
    )


api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(auth.router)
api_v1.include_router(sentiment.router)
api_v1.include_router(analyses.router)
api_v1.include_router(uploads.router)
api_v1.include_router(dashboard.router)
api_v1.include_router(comparison.router)
api_v1.include_router(evaluation.router)

app.include_router(api_v1)


@app.get("/health")
def health_check():
    return {"status": "ok", "app": settings.APP_NAME}
