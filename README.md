# WARROOM AI

**One Problem. Multiple Minds. One Coordinated Solution.**

WARROOM AI is an autonomous multi-agent problem-solving platform built for Hackathon Track **PS-AI-03**. Five specialized AI agents (**Manager**, **Researcher**, **Planner**, **Developer**, and **Critic**) collaborate through a stateful **LangGraph** workflow backed by **Google Gemini**, **FastAPI**, **SQLAlchemy**, and a real-time **React + TypeScript + React Flow** dashboard.

---

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for full technical diagrams, schema definitions, and sequence flows.

```text
React + Vite + TypeScript (UI + React Flow + SSE)
        │
        ├── REST (/api/tasks, /status, /logs, /result, /cancel, /health)
        └── SSE  (/api/tasks/{task_id}/stream)
        ▼
FastAPI + Async TaskRunner + EventBus
        │
        ├── SQLAlchemy ORM (SQLite dev / PostgreSQL prod)
        └── LangGraph StateGraph (WarroomState)
                Manager -> Researcher -> Planner -> Developer -> Critic
                  ▲                                                │
                  └─────── Manager Revision (max 2 attempts) ◄─────┘
```

---

## Technology Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, React Router, Zustand, React Flow (`@xyflow/react`), Axios, Lucide React, React Markdown, React Syntax Highlighter
- **Backend:** Python 3.12, FastAPI, Pydantic v2, LangGraph, LangChain, `langchain-google-genai`, `sse-starlette`, SQLAlchemy 2.x
- **Database:** SQLite (`warroom.db` local default), PostgreSQL-compatible schema
- **AI Model:** Google Gemini API (configured via `GEMINI_MODEL`, default `gemini-3.6-flash`)

---
     
## Folder Structure

```text
.
├── ARCHITECTURE.md
├── TESTING_REPORT.md
├── README.md
├── render.yaml
├── .gitignore
├── backend/
│   ├── .env.example
│   ├── Dockerfile
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── agents/
│   │   │   ├── llm.py
│   │   │   ├── manager.py
│   │   │   ├── researcher.py
│   │   │   ├── planner.py
│   │   │   ├── developer.py
│   │   │   └── critic.py
│   │   ├── orchestration/
│   │   │   ├── state.py
│   │   │   └── graph.py
│   │   ├── routers/
│   │   │   └── tasks.py
│   │   └── services/
│   │       ├── event_bus.py
│   │       └── task_runner.py
│   ├── benchmark/
│   │   ├── scenarios.py
│   │   └── run_benchmark.py
│   └── tests/
│       ├── conftest.py
│       ├── test_agents.py
│       ├── test_api.py
│       ├── test_qa_reliability.py
│       └── test_workflow.py
└── frontend/
    ├── .env.example
    ├── vercel.json
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── api/
        ├── components/
        ├── data/
        ├── pages/
        ├── store/
        ├── test/
        └── types/
```

---

## Installation & Environment Setup

### Prerequisites
- Python **3.11+** (tested with 3.12.15)
- Node.js **20+** & npm
- A Google Gemini API key (`GOOGLE_API_KEY`)

### 1. Backend Setup

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and set your Gemini key:

```env
GOOGLE_API_KEY=your_real_gemini_api_key
GEMINI_MODEL=gemini-3.6-flash
DATABASE_URL=sqlite:///./warroom.db
FRONTEND_URL=http://localhost:5173
BACKEND_HOST=0.0.0.0
BACKEND_PORT=8000
```

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
```

---

## Running Locally

### Start Backend
```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
FastAPI interactive docs: `http://localhost:8000/docs`  
Health check: `http://localhost:8000/api/health`

### Start Frontend
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173`. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Database Setup

Tables (`tasks`, `agent_executions`, `agent_logs`, `critic_reviews`, `revisions`) are automatically created at backend startup via SQLAlchemy's `init_db()`.

- **Local Development:** `DATABASE_URL=sqlite:///./warroom.db`
- **Production PostgreSQL:** Set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/warroom` (and install `psycopg[binary]` if using PostgreSQL).

---

## Agent Workflow

1. **Manager (`manager_decompose`)**: Classifies category/complexity, establishes success criteria, and decomposes subtasks.
2. **Researcher (`researcher`)**: Extracts requirements, isolates verified facts vs. explicit assumptions, maps constraints and risks.
3. **Planner (`planner`)**: Creates a phased strategy with dependencies, priority order, and measurable completion criteria.
4. **Developer (`developer`)**: Consumes Research + Plan to produce architecture, DB schema, API specs, and code artifacts.
5. **Critic (`critic`)**: Independently evaluates completeness, correctness, and security (`approved`, `score`, `issues`, `suggestions`).
6. **Conditional Loop**:
   - If `approved == true` → Manager consolidates the final report (`completed`).
   - If `approved == false` and `iteration_count < 2` → Manager records feedback and routes back to Developer (`revising`).
   - If `iteration_count >= 2` without approval → Manager consolidates with explicit unapproved warnings (`completed_with_warnings`).

---

## API Documentation

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend, DB, and Gemini config status |
| `POST` | `/api/tasks` | Submit problem & launch background LangGraph task |
| `GET` | `/api/tasks` | List task history (`category`, `status`, `search`) |
| `GET` | `/api/tasks/{task_id}` | Full task details |
| `GET` | `/api/tasks/{task_id}/status` | Live task & per-agent status snapshot |
| `GET` | `/api/tasks/{task_id}/logs` | Chronological execution logs |
| `GET` | `/api/tasks/{task_id}/result` | Final report, artifacts, critic reviews, revisions |
| `GET` | `/api/tasks/{task_id}/stream` | Server-Sent Events (SSE) live stream |
| `POST` | `/api/tasks/{task_id}/cancel` | Cooperatively cancel an active task |

---

## Testing & Benchmark Instructions

### Backend Automated Tests (Mocked LLM)
```bash
cd backend
.venv/bin/pytest -v
```

### Optional Live Gemini Integration Test
```bash
cd backend
GOOGLE_API_KEY=your_key RUN_LIVE_GEMINI_TESTS=1 .venv/bin/pytest -v -k live_gemini
```

### Frontend Automated Tests & Production Build
```bash
cd frontend
npm test
npm run build
```

### 10-Scenario Benchmark (Single-Agent vs WARROOM Multi-Agent)
Requires a valid `GOOGLE_API_KEY` in `backend/.env` or environment:
```bash
cd backend
.venv/bin/python -m benchmark.run_benchmark --live
```

---

## Deployment Instructions

### Backend (Render)
1. Push repository to GitHub and create a Render Web Service from `render.yaml` (or Docker using `backend/Dockerfile`).
2. Set `GOOGLE_API_KEY`, `GEMINI_MODEL=gemini-3.6-flash`, `DATABASE_URL` (Render PostgreSQL connection string), and `FRONTEND_URL` (your Vercel URL) in Render Environment Variables.
3. Render verifies readiness via `/api/health`.

### Frontend (Vercel)
1. Import the `frontend` directory into Vercel.
2. Build Command: `npm run build` | Output Directory: `dist` | SPA routing handled by `frontend/vercel.json`.
3. Set `VITE_API_URL` to your deployed Render backend URL (e.g., `https://warroom-ai-backend.onrender.com`).
4. Redeploy so production API requests target your Render backend.
