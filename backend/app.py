from fastapi import FastAPI
from ser_engine import __version__ as ser_engine_version

app = FastAPI(title="Doo API", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    """A dependency-free readiness endpoint used by the local demo and tests."""
    return {"status": "ok", "service": "doo-api"}
