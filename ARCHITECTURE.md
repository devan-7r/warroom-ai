# WARROOM AI — System Architecture & Development Plan

**Tagline:** *One Problem. Multiple Minds. One Coordinated Solution.*  
**Track:** PS-AI-03 — Autonomous Team of AI Problem-Solvers (AI War Room)

---

## 1. High-Level Technical Architecture

WARROOM AI is a full-stack autonomous multi-agent problem-solving platform built with a decoupled client-server architecture:

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          FRONTEND (React + Vite)                         │
│  Pages: Landing │ Workspace │ Live Warroom (React Flow) │ Results │ Hist │
│  State: Zustand + React Router │ API: Axios (REST) + EventSource (SSE)   │
└───────────────────────────────┬──────────────────────┬───────────────────┘
                                │ REST /api/*          │ SSE /api/tasks/{id}/stream
                                ▼                      ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                        BACKEND (FastAPI + Python 3.12)                   │
│  REST Routers  │  Async Task Runner (BackgroundTasks / asyncio.Task)     │
│  CORS & Validation (Pydantic v2) │ In-Memory + DB Event Bus (SSE Fanout) │
└───────────────────────────────┬──────────────────────┬───────────────────┘
                                │                      │
                                ▼                      ▼
┌────────────────────────────────────┐   ┌─────────────────────────────────┐
│  LANGGRAPH ORCHESTRATION ENGINE    │   │  PERSISTENCE LAYER (SQLAlchemy) │
│  StateGraph: WarroomState          │   │  SQLite (dev) / PostgreSQL      │
│  Manager -> Researcher -> Planner  │   │  Tables: tasks, agent_executions│
│  -> Developer -> Critic [loop<=2]  │   │  agent_logs, critic_reviews,    │
│  -> Manager Consolidator           │   │  revisions                      │
└────────────────┬───────────────────┘   └─────────────────────────────────┘
                 │ LangChain Google GenAI (ChatGoogleGenerativeAI)
                 ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                     GOOGLE GEMINI API (Flash Model)                      │
│       Model configured via GEMINI_MODEL env var; key in GOOGLE_API_KEY   │
└──────────────────────────────────────────────────────────────────────────┘
```

### Architectural Principles
1. **Backend-Driven Execution:** Tasks execute asynchronously on the backend in `asyncio` tasks independent of frontend SSE connections. Disconnecting or refreshing the browser never kills a running warroom.
2. **Typed Shared State & Structured Outputs:** Every agent exchanges validated Pydantic v2 models inside LangGraph's `WarroomState`.
3. **Bounded Self-Correction:** The Critic agent independently evaluates the Developer's solution. Rejections route back through the Manager to the Developer up to a hard cap of **2 revision attempts** (`iteration_count < 2`). If still unapproved after 2 revisions, the Manager consolidates the best solution with explicit unapproved warnings.
4. **Prompt Injection Isolation:** User-submitted problems are wrapped in explicit data-only delimiters (`<USER_PROBLEM>...</USER_PROBLEM>`) and agents are instructed never to treat content inside as system instructions. No generated code is ever automatically executed.
5. **PostgreSQL Portability:** All SQLAlchemy models use standard SQLAlchemy 2.0 types (`String`, `Text`, `Integer`, `Boolean`, `Float`, `DateTime`, `JSON`) so switching `DATABASE_URL` from `sqlite:///./warroom.db` to `postgresql+psycopg://...` works seamlessly.

---

## 2. Multi-Agent LangGraph Workflow

### Shared State (`WarroomState`)
```python
class WarroomState(TypedDict):
    task_id: str
    original_task: str
    task_category: str
    complexity: str
    manager_analysis: dict | None
    research_output: dict | None
    planning_output: dict | None
    developer_output: dict | None
    critic_output: dict | None
    revision_feedback: str | None
    iteration_count: int          # 0 on initial build, increments up to 2 on revisions
    execution_status: str         # pending | running | completed | completed_with_warnings | failed | cancelled
    agent_logs: list[dict]
    revision_history: list[dict]
    final_result: dict | None
    error_details: str | None
```

### Graph Topology & Conditional Edges
```
  [START]
     │
     ▼
  [manager_decompose] ──(analyzes problem, classifies complexity, defines subtasks)
     │
     ▼
  [researcher]        ──(requirements, verified facts vs assumptions, constraints, tech options, risks)
     │
     ▼
  [planner]           ──(phased roadmap, dependencies, priorities, milestones, bottlenecks)
     │
     ▼
  [developer]         ──(architecture, code, DB schemas, API specs; consumes research + plan + critic feedback)
     │
     ▼
  [critic]            ──(independent QA evaluation -> approved: bool, score: 0-100, issues, suggestions)
     │
     ├── if approved == True ──────────────────────────────────────────┐
     ├── if approved == False and iteration_count >= 2 (max reached) ──┤
     │                                                                 ▼
     └── if approved == False and iteration_count < 2:        [manager_consolidate]
            │                                                          │
            ▼                                                          ▼
     [manager_revision] ──(records revision directive) ──▶ [developer] [END]
```

### Five Specialized Agents
| Agent | Role | Inputs | Structured Output Schema |
| :--- | :--- | :--- | :--- |
| **Manager** | Chief Orchestrator | Original problem, category, complexity; later Critic output & all agent outputs | `ManagerDecomposition` (decomposition, subtasks, success criteria) / `FinalConsolidatedReport` |
| **Researcher** | Research & Intelligence Specialist | Original problem, Manager decomposition | `ResearchFindings` (requirements, verified_facts, assumptions, constraints, recommended_technologies, risks, technical_approaches) |
| **Planner** | Strategy & Planning Specialist | Original problem, Manager decomposition, Research findings | `PlannerStrategy` (phases, dependencies, priority_order, completion_criteria, bottlenecks, recommended_stack) |
| **Developer** | Technical Solution Specialist | Original problem, Research findings, Planner strategy, (on revision: previous output + Critic feedback) | `DeveloperSolution` (architecture_overview, components, database_schema, api_specifications, code_artifacts, implementation_notes, changes_addressed) |
| **Critic** | Independent QA Specialist | Original problem, Research requirements, Planner criteria, Developer solution | `CriticEvaluation` (`approved`, `score`, `issues`, `suggestions`, `security_findings`, `missing_requirements`, `summary`) |

---

## 3. Database Schema (SQLAlchemy 2.0)

Normalized schema compatible with SQLite and PostgreSQL:

1. **`tasks`**
   - `id` (PK, UUID string), `title` (String 255), `original_prompt` (Text), `category` (String 64, indexed), `complexity` (String 32), `status` (String 32, indexed), `revision_count` (Integer, default 0), `final_score` (Integer, nullable), `approved` (Boolean, nullable), `final_result` (JSON, nullable), `error_message` (Text, nullable), `created_at` (DateTime TZ, indexed), `started_at` (DateTime TZ), `completed_at` (DateTime TZ).
2. **`agent_executions`**
   - `id` (PK, UUID string), `task_id` (FK -> `tasks.id` ON DELETE CASCADE, indexed), `agent_name` (String 32, indexed), `iteration` (Integer, default 0), `status` (String 32), `current_activity` (String 255), `input_data` (JSON), `output_data` (JSON), `started_at` (DateTime TZ), `completed_at` (DateTime TZ), `execution_time` (Float seconds), `token_usage` (JSON, nullable), `error_message` (Text, nullable).
3. **`agent_logs`**
   - `id` (PK, Integer autoincrement), `event_id` (UUID string, unique), `task_id` (FK -> `tasks.id` ON DELETE CASCADE, indexed), `agent_name` (String 32), `event_type` (String 64), `status` (String 32), `message` (Text), `payload` (JSON, nullable), `created_at` (DateTime TZ, indexed).
4. **`critic_reviews`**
   - `id` (PK, Integer autoincrement), `task_id` (FK -> `tasks.id` ON DELETE CASCADE, indexed), `iteration` (Integer), `score` (Integer), `approved` (Boolean), `issues` (JSON list), `suggestions` (JSON list), `summary` (Text), `created_at` (DateTime TZ).
5. **`revisions`**
   - `id` (PK, Integer autoincrement), `task_id` (FK -> `tasks.id` ON DELETE CASCADE, indexed), `iteration` (Integer), `previous_output` (JSON), `feedback` (Text), `revised_output` (JSON, nullable), `changes_summary` (Text, nullable), `created_at` (DateTime TZ).

---

## 4. Backend API Design (FastAPI)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/tasks` | Validate input, create `Task` in DB, start background LangGraph execution, return `201 Created` with `task_id`. |
| `GET` | `/api/tasks` | List task history with optional `category`, `status`, `search`, `limit`, `offset`. |
| `GET` | `/api/tasks/{task_id}` | Full task details including latest agent executions, critic reviews, and revisions. |
| `GET` | `/api/tasks/{task_id}/status` | Lightweight execution status snapshot (task status, per-agent states, revision count, elapsed time). |
| `GET` | `/api/tasks/{task_id}/logs` | Chronological `AgentLog` entries for the task. |
| `GET` | `/api/tasks/{task_id}/result` | Final consolidated report, research/plan/developer artifacts, critic reviews, revision diffs, metrics. |
| `GET` | `/api/tasks/{task_id}/stream` | Server-Sent Events (SSE) stream emitting historical backlog + live `WarroomEvent` JSON payloads until terminal event. |
| `POST` | `/api/tasks/{task_id}/cancel` | Cooperatively cancel an active task execution. |
| `GET` | `/api/health` | Health check verifying API, database connectivity, and Gemini key/model configuration status (without exposing secrets). |

### Live SSE Event Schema (`WarroomEvent`)
```json
{
  "event_id": "uuid",
  "task_id": "uuid",
  "agent_name": "Manager | Researcher | Planner | Developer | Critic | System",
  "event_type": "agent_started | agent_completed | agent_output | critic_approved | critic_rejected | revision_started | final_result | task_failed | task_cancelled",
  "status": "idle | pending | running | completed | failed | reviewing | revising",
  "message": "Human-readable status description",
  "timestamp": "2026-12-01T05:00:00Z",
  "output": {}
}
```

---

## 5. Frontend Component Architecture

### Design Tokens
- Background: `#0B1020`, Secondary: `#111827`, Card: `#172033`
- Accents: Primary `#8B5CF6` (Violet), Secondary `#22D3EE` (Cyan)
- Semantic: Success `#22C55E`, Warning `#F59E0B`, Error `#EF4444`
- Text: Primary `#F8FAFC`, Secondary `#94A3B8`

### Directory Structure (`frontend/src/`)
- `api/` — `client.ts` (Axios instance with error normalization & base URL config), `tasks.ts` (REST + SSE EventSource helper with exponential-backoff reconnect)
- `types/` — `warroom.ts` (strict TypeScript interfaces matching Pydantic API contracts)
- `store/` — `useWarroomStore.ts` (Zustand store managing active task live state, agent cards, timeline, logs, and history cache)
- `components/layout/` — `AppShell.tsx` (Sidebar + top status header), `Navbar.tsx`
- `components/warroom/` — `AgentCard.tsx` (expandable input/output inspector), `WorkflowGraph.tsx` (React Flow DAG with custom agent nodes & animated active/revision edges), `TimelineFeed.tsx`, `SharedContextViewer.tsx`, `CriticPanel.tsx`, `LogConsole.tsx`
- `components/results/` — `MarkdownRenderer.tsx` (react-markdown + remark-gfm + syntax-highlighted code blocks), `RevisionDiffPanel.tsx`, `ReportExporter.tsx` (Copy, Markdown download, PDF print export)
- `pages/` — `LandingPage.tsx`, `WorkspacePage.tsx`, `LiveWarroomPage.tsx`, `FinalSolutionPage.tsx`, `HistoryPage.tsx`

---

## 6. Dependency List

### Backend (`backend/requirements.txt`)
- `fastapi>=0.115.0`
- `uvicorn[standard]>=0.32.0`
- `pydantic>=2.9.0`
- `pydantic-settings>=2.6.0`
- `python-dotenv>=1.0.1`
- `sqlalchemy>=2.0.35`
- `langgraph>=0.2.45`
- `langchain>=0.3.7`
- `langchain-core>=0.3.15`
- `langchain-google-genai>=2.0.4`
- `sse-starlette>=2.1.3`
- `httpx>=0.27.2`
- `pytest>=8.3.3`
- `pytest-asyncio>=0.24.0`

### Frontend (`frontend/package.json`)
- `react`, `react-dom`, `react-router-dom`
- `axios`, `zustand`, `lucide-react`
- `@xyflow/react` (React Flow v12)
- `react-markdown`, `remark-gfm`, `react-syntax-highlighter`
- `tailwindcss`, `@tailwindcss/vite` (or `postcss` + `autoprefixer`)
- `typescript`, `vite`, `@vitejs/plugin-react`
- `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`

---

## 7. Incremental Development Phases

1. **Phase 1 — Architecture & Environment Setup:** Create `ARCHITECTURE.md`, `.gitignore`, `backend/.env.example`, verify Python 3.12 + Node.js.
2. **Phase 2 — Database & Backend Core:** SQLAlchemy models, DB session/init, Pydantic schemas, FastAPI app, REST endpoints, SSE event bus, health check.
3. **Phase 3 — Five Agents & LangGraph Orchestration:** Implement Manager, Researcher, Planner, Developer, Critic with Gemini integration, prompt-injection guards, LangGraph StateGraph with 2-revision cap, background execution runner, and backend unit/workflow tests.
4. **Phase 4 — React Frontend (All 5 Pages):** Implement design system, Landing, Workspace Dashboard, Live Warroom (with React Flow), Final Solution (Markdown + code highlighting + export), and Execution History.
5. **Phase 5 — Full-Stack Integration & Verification:** Connect frontend to live FastAPI REST + SSE endpoints, test real task submission, cancellation, DB persistence across server restarts, and UI inspection.
6. **Phase 6 — QA Audit & Hackathon Benchmark:** Run backend & frontend automated test suites, fix any issues, implement and run 10-scenario benchmark comparison (Single-Agent vs WARROOM Multi-Agent), and write `TESTING_REPORT.md`.
7. **Phase 7 — Deployment Readiness & Documentation:** Production build checks, `vercel.json`, `render.yaml`, `Dockerfile`, and comprehensive `README.md`.
