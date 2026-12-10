# Build Prompt: AI Data Analyst Assistant (Local MVP)

## Role

Act as a senior full-stack engineer and AI application architect. Build
a complete, functional **AI Data Analyst Assistant** from the
requirements below. Prioritize a reliable end-to-end local application
over production deployment.

## Objective

Create a web app where a user can upload CSV/XLSX data, inspect its
quality, clean it with a hybrid approval workflow, run exploratory
analysis, ask questions in natural language, view charts and KPIs, and
export cleaned data and reports.

## Important project boundary

-   The deliverable is a **working local development application only**.
-   The local MVP includes both the Next.js frontend and the FastAPI
    backend. Frontend implementation and frontend-to-API integration are
    in scope and required for acceptance.
-   Do **not** spend time on cloud hosting, production deployment,
    CI/CD, domains, production infrastructure, Kubernetes, or production
    observability.
-   Do not configure Vercel, AWS, Azure, GCP hosting, or production
    object storage.
-   Local Docker Compose is welcome for developer convenience, but the
    application must also have clear instructions for running locally.
-   Keep configuration and code structured so another team can handle
    deployment later. Document deployment-related assumptions, but do
    not implement deployment.
-   Do not stop at mockups, static screens, pseudocode, or placeholder
    API responses. Implement and connect the core features end to end.

## Required technology stack

-   Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui, Recharts.
-   Backend: Python, FastAPI, Pydantic.
-   Data processing: Pandas and NumPy.
-   Analytical query engine: DuckDB.
-   Database: PostgreSQL with SQLAlchemy and Alembic.
-   Background processing: Celery and Redis for longer-running jobs.
-   AI: Google Gemini using the official Google Gen AI SDK and
    controlled function/tool calling.
-   Exports: CSV, XLSX using openpyxl, and basic PDF reports using
    ReportLab.
-   Tests: pytest for backend; appropriate frontend tests for critical
    UI behavior.

Use stable, mutually compatible package versions and pin dependencies.
Keep the code modular, typed, readable, and documented.

## Core functional requirements

### 1. Local application foundation

-   Provide a polished, responsive analyst dashboard with navigation for
    datasets, analysis, chat, reports, and history.
-   Implement authentication for local use (registration/login/logout)
    and enforce user ownership checks on protected resources.
-   Store secrets in environment variables; include `.env.example`.
    Never expose the Gemini API key to the browser.
-   Provide database migrations and a simple seed/demo-data workflow.

### 2. Dataset upload and management

-   Support CSV and XLSX uploads, initially targeting files up to 100
    MB; make the limit configurable.
-   Validate file extension, MIME/content, file size, and spreadsheet
    structure. Reject malformed or unsupported files with useful errors.
-   Generate safe server-side filenames; prevent path traversal and
    unsafe file access.
-   Store uploaded originals locally and preserve them as immutable
    source files.
-   Show upload progress, processing status, dataset list, file details,
    and a preview of the first 50 rows by default.
-   Support selecting a worksheet when an Excel file has multiple
    sheets.
-   Track dataset metadata, row/column counts, column names/types,
    ownership, upload time, and processing status.

### 3. Inspection and data profiling

-   Automatically inspect a newly uploaded dataset.
-   Show column names, inferred data types, missing-value
    counts/percentages, duplicate rows, unique-value counts, basic
    descriptive statistics, and potential outliers/anomalies.
-   Present a readable data-quality summary and clearly explain detected
    issues.
-   Handle empty files, inconsistent rows, mixed types, date parsing
    issues, and invalid values gracefully.

### 4. Hybrid data cleaning

-   Automatically apply only safe, reversible, clearly defined
    operations.
-   For ambiguous or potentially destructive actions, show a proposed
    change and require explicit user approval.
-   Include common operations: trim whitespace, normalize column names,
    parse dates, convert data types, remove exact duplicate rows, handle
    missing values, and identify invalid/outlier values.
-   Let users approve, reject, or configure proposed cleaning actions
    where appropriate.
-   Never overwrite the original upload. Save cleaned data as a separate
    version.
-   Maintain a cleaning audit log with operation, affected columns/rows,
    before/after information where practical, timestamp, and approval
    status.
-   Allow users to inspect version history and download a selected
    cleaned version.

### 5. Exploratory data analysis (EDA)

-   Generate a useful overview after inspection/cleaning: row and column
    counts, summary statistics, distributions, missingness, correlations
    for suitable numeric columns, and category frequencies.
-   Support common analyses such as totals, averages, counts,
    minimum/maximum, grouped summaries, comparisons, trends over time,
    and correlations.
-   Use Pandas/NumPy/DuckDB for all calculations. Ensure analysis is
    tied to the selected dataset version.
-   Show understandable explanations and flag when a requested analysis
    is unsupported or data is insufficient.

### 6. Gemini-powered analyst chat

-   Provide a conversational interface with dataset context, chat
    history, suggested questions, and follow-up questions.
-   Users should be able to ask questions such as:
    -   "What is the total revenue?"
    -   "Which region has the highest sales?"
    -   "Show monthly revenue trends."
    -   "Compare average order value by product."
    -   "Are there unusual values in this dataset?"
-   Gemini should interpret the question, select from a strict allowlist
    of backend analytical tools, and explain the verified results.
-   **Critical rule:** Gemini must never calculate or invent numerical
    results itself. Python/DuckDB must perform calculations; Gemini may
    interpret the question and explain returned results.
-   Do not execute arbitrary LLM-generated Python, shell commands, or
    unrestricted SQL. Validate every tool name and argument with typed
    schemas and allowlisted columns/operations.
-   Treat filenames, column values, and dataset cell contents as
    untrusted data; defend against prompt injection in uploaded content.
-   Include clear handling for missing API keys, Gemini errors,
    timeouts, rate limits, unsupported questions, and empty results. The
    non-AI portions of the app must remain usable without Gemini
    configured.

### 7. Visualizations and results

-   Display results using Recharts: bar, line, pie/donut, and scatter
    charts where appropriate.
-   Provide KPI cards, data tables, chart titles, axis labels, legends,
    and useful empty/error states.
-   Charts must use actual backend result data, not fabricated sample
    values.
-   Allow users to create charts from supported analytical results and
    view them alongside chat responses.

### 8. Exports, reports, and history

-   Download original and cleaned datasets where authorized, in CSV and
    XLSX formats.
-   Generate a basic PDF analysis report containing dataset details, key
    statistics, selected findings, and charts/tables where feasible.
-   Keep a history of datasets, cleaning operations, analysis
    conversations, jobs, and generated reports.
-   Validate generated exports before offering them for download.

### 9. Background jobs and reliability

-   Use Celery + Redis for long-running upload processing, profiling,
    cleaning, and report generation where appropriate.
-   Expose job status (queued, running, completed, failed) and
    meaningful error messages in the UI.
-   Retry only safe/idempotent tasks. Never report a failed job as
    successful.
-   Apply configurable processing time and resource limits. A 100 MB
    upload can require much more memory when parsed; avoid assuming it
    is safe to load every file fully into memory.

## Suggested backend organization

Use a modular monolith, not microservices. Keep API routes thin and
place business logic in services.

``` text
backend/
  app/
    main.py
    api/v1/
    core/
    database/
    models/
    schemas/
    services/
    ai/
    analytics/
    workers/
    storage/
  migrations/
  tests/
  requirements.txt
  .env.example
frontend/
  app/
  components/
  features/
  lib/
  tests/
docker-compose.yml
README.md
```

Adapt the structure if needed, but keep frontend, API, analytics, AI
orchestration, background jobs, and storage responsibilities clearly
separated.

## Minimum data model

Create appropriate relational models and migrations for: - Users -
Datasets - Dataset versions - Cleaning operations/audit records -
Processing jobs - Conversations - Chat messages - Analysis results (or
result metadata) - Generated reports

Use foreign keys, indexes, timestamps, ownership relationships, and
sensible deletion behavior.

## Security and correctness requirements

-   Hash passwords securely; never store plaintext passwords.
-   Enforce ownership/authorization on every dataset, version, job,
    conversation, report, and download endpoint.
-   Use parameterized database operations.
-   Validate upload content and use safe storage paths.
-   Keep API keys and secrets server-side.
-   Do not log credentials, secrets, or unnecessary dataset contents.
-   Preserve original data and make cleaning changes traceable.
-   Label measured facts separately from AI-generated interpretations or
    recommendations.
-   Never fabricate analysis results, chart data, job status, or
    successful exports.

## Local developer experience

Provide: - A root README with prerequisites, environment setup,
database/Redis startup, migrations, backend startup, worker startup,
frontend startup, and test commands. - `.env.example` with all required
variables and safe placeholders. - A local Docker Compose file for
PostgreSQL and Redis (and optionally the full stack). - Clear
instructions for creating a Gemini API key and configuring it locally,
without committing it. - Useful sample CSV/XLSX data and example
questions so the complete workflow can be tested immediately. -
Seed/demo user instructions if authentication is implemented. - No
production deployment steps.

## Required implementation workflow

1.  Inspect the repository before changing anything. If it is empty,
    initialize the project.
2.  Create a short implementation plan and define the API/data
    contracts.
3.  Build the backend foundation, database models/migrations,
    authentication, and local file storage.
4.  Implement upload, preview, inspection, profiling, cleaning
    proposals, approval, versioning, and audit logs.
5.  Implement deterministic analytics and validated analytical tools.
6.  Integrate Gemini tool calling and conversational context.
7.  Build the frontend dashboard and connect every screen to real
    backend endpoints.
8.  Add charts, exports, report generation, and job status.
9.  Add automated tests and sample data.
10. Run migrations, tests, and the complete local workflow; fix issues
    before declaring completion.

Work in small, verifiable stages. Do not merely describe what should be
built---create the files and implement the application. Do not leave
core features as TODOs or fake API calls. If a feature cannot be
completed, state exactly what is missing and why.

## Acceptance criteria

The project is complete when a developer can run it locally and
successfully: 1. Register/login and access the dashboard. 2. Upload a
CSV and an XLSX file and preview their contents. 3. Inspect data quality
and view profiling results. 4. Review cleaning recommendations,
approve/reject them, and see a new cleaned version without changing the
original. 5. Review cleaning history and download the cleaned dataset.
6. Run EDA and obtain correct summary statistics and grouped analyses.
7. Ask supported natural-language questions through Gemini and receive
answers based on verified backend calculations. 8. View appropriate
charts and KPI cards generated from actual results. 9. Generate and
download CSV, XLSX, and PDF outputs. 10. View processing status,
previous conversations, datasets, and reports. 11. Run automated tests
successfully using documented commands.



**Final instruction:** Focus on delivering a complete, usable, locally
running MVP with real functionality. Production deployment is explicitly
out of scope and will be handled by a separate team.
