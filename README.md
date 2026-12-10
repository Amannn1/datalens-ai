# DataLens AI

This repository contains a local full-stack MVP: a **Next.js** (App Router, TypeScript, Tailwind CSS v4, Recharts) frontend (`DataLens AI`) and a **FastAPI** backend for uploading, profiling, cleaning, analyzing, and reporting on CSV/XLSX datasets. Numerical results are calculated deterministically by the Python analytics backend (Pandas, SciPy, scikit-learn, DuckDB); Gemini (with optional Ollama fallback) is used only for natural-language orchestration and explanations.

## Prerequisites

- **Node.js 22+** (for the Next.js frontend)
- **Python 3.12+** (for the FastAPI backend)
- **Docker Desktop** with Docker Compose v2 (optional, for PostgreSQL/Redis or the full-stack container setup)
- **PostgreSQL 16** (Docker Compose is provided; local SQLite `backend/ai_analyst.db` also works for instant zero-Docker startup)
- **Redis 7** for background Celery workers (optional; endpoints use synchronous fallbacks without it)
- Optional **Gemini API key** (or local **Ollama** URL)

## Local Setup

### 1. Backend (FastAPI)

Run these commands from the repository root in PowerShell:

```powershell
python -m venv backend\venv
.\backend\venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

Edit `backend\.env` to set a unique `SECRET_KEY` and, optionally, `GEMINI_API_KEY`.

Start PostgreSQL and Redis (or set `$env:DATABASE_URL="sqlite:///./ai_analyst.db"` for zero-Docker local SQLite):

```powershell
docker compose up -d postgres redis
cd backend
alembic upgrade head
uvicorn app.main:app --reload
```

API documentation: `http://localhost:8000/docs`

### 2. Frontend (Next.js)

In a separate terminal from the repository root:

```powershell
cd frontend
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm install
npm run dev
```

Open `http://localhost:3000`. The app launches directly into the **Home** workspace (`/`) using an auto-provisioned Guest Workspace session, with quick navigation to **Chart Studio**, **Power BI Dashboard**, **Analysis & EDA**, **Reports & Export**, **Others** (AI Analyst, Cleaning Studio, Datasets, Account), plus top-left **Help** and **Settings**.

## Run the entire project with Docker

```powershell
Copy-Item docker-compose.env.example docker.env
# Edit docker.env if needed, then:
docker compose --env-file docker.env up --build -d
docker compose --env-file docker.env ps
```

Open `http://localhost:3000` for the web application and `http://localhost:8000/docs` for the API. Note that `NEXT_PUBLIC_API_BASE_URL` defaults to `http://localhost:8000/api/v1` because client-side requests originate from the user's browser.

## Checks

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest -q tests

cd ..\frontend
npm run lint
npm test
npm run build
```

## Sample Data

`backend/sample_data/sales.csv` contains 8 known sales records for profiling, interactive Power BI slicing, forecasting, and analytics checks, and can be loaded in 1 click directly from the Home screen.
