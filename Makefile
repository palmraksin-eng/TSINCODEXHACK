PYTHON := $(CURDIR)/.venv/bin/python
NPM_CACHE := $(CURDIR)/.cache/npm
PYTHONPATH_VALUE := $(CURDIR)/engine:$(CURDIR)
API_PORT ?= 8000

.PHONY: dev seed simulate-next-day test test-dashboard

dev:
	@api_url="http://127.0.0.1:$(API_PORT)"; \
	PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -m uvicorn backend.app:app --reload --port "$(API_PORT)" & \
	api_pid=$$!; \
	trap 'kill "$$api_pid" 2>/dev/null; wait "$$api_pid" 2>/dev/null' EXIT; \
	trap 'exit 130' INT; \
	trap 'exit 143' TERM; \
	attempt=0; \
	until curl --noproxy 127.0.0.1 --fail --silent --max-time 1 "$$api_url/health" >/dev/null; do \
		attempt=$$((attempt + 1)); \
		if ! kill -0 "$$api_pid" 2>/dev/null || [ "$$attempt" -ge 20 ]; then \
			echo "Doolae API did not start on port $(API_PORT). To use a different port, run make dev API_PORT=8002." >&2; \
			exit 1; \
		fi; \
		sleep 1; \
	done; \
	DOO_API_TARGET="$$api_url" npm_config_cache="$(NPM_CACHE)" npm --prefix frontend run dev -- --host 127.0.0.1

seed:
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" scripts/seed.py

simulate-next-day:
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -c 'from backend.db import init_db; init_db(); from fastapi.testclient import TestClient; from backend.app import app; print(TestClient(app).post("/api/demo/simulate-next-day").json())'

test:
	@cd engine && "../.venv/bin/python" -m pytest -q
	@$(MAKE) test-dashboard

test-dashboard:
	@PYTHONPATH="$(PYTHONPATH_VALUE)" "$(PYTHON)" -m pytest -q backend/tests
