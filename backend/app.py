from contextlib import asynccontextmanager

from fastapi import FastAPI
from ser_engine import __version__ as ser_engine_version

from backend.api import router
from backend.calls.ingest import router as calls_router
from backend.db import init_db

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Doolae API", version="0.1.0", lifespan=lifespan)
app.include_router(router)
app.include_router(calls_router, prefix=router.prefix)


@app.get("/health")
def health() -> dict[str, str]:
    """A dependency-free readiness endpoint used by the local demo and tests."""
    return {"status": "ok", "service": "doo-api"}
