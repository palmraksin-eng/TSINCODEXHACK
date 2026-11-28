PYTHON := $(CURDIR)/.venv/bin/python
NPM_CACHE := $(CURDIR)/.cache/npm
PYTHONPATH_VALUE := $(CURDIR)/engine:$(CURDIR)

.PHONY: dev seed simulate-next-day test

dev:
	@trap 'kill 0' INT TERM EXIT; \
	PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -m uvicorn backend.app:app --reload --port 8000 & \
	npm_config_cache="$(NPM_CACHE)" npm --prefix frontend run dev -- --host 127.0.0.1

seed:
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" scripts/seed.py

simulate-next-day:
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -c 'from backend.db import init_db; init_db(); from fastapi.testclient import TestClient; from backend.app import app; print(TestClient(app).post("/api/demo/simulate-next-day").json())'

test:
	@cd engine && "../.venv/bin/python" -m pytest -q
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -m pytest -q backend/tests
