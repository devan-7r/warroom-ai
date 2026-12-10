# Contributing to WARROOM AI

1. Fork or branch from `main`.
2. Run `./scripts/setup.sh` to initialize Python (`backend/.venv` or `backend/venv`) and Node (`frontend/node_modules`) dependencies.
3. Verify both suites before opening a pull request:
   - Backend: `cd backend && ./venv/bin/pytest -q`
   - Frontend: `cd frontend && npm test && npm run build`
4. Never commit `.env`, `.dev_jwt_secret`, or real OAuth/LLM credentials.
