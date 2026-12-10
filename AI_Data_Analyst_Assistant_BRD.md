# Business Requirements Document (BRD)

## AI Data Analyst Assistant

**Document version:** 1.0\
**Status:** Baseline requirements for MVP\
**Project type:** AI-powered web application\
**Primary users:** Business analysts, data analysts, business owners,
students, and non-technical users

------------------------------------------------------------------------

## 1. Executive Summary

The **AI Data Analyst Assistant** is a web-based application that helps
users turn raw CSV and Excel datasets into clean, understandable, and
actionable business insights.

Users upload a dataset, review its quality, clean it through a hybrid
workflow, explore automatically generated analysis, and ask questions in
natural language through an AI chat interface. The application uses
Python-based analytical tools for calculations and Google Gemini for
interpreting questions, selecting approved tools, and explaining
verified results.

The system must not rely on an LLM to perform numerical calculations by
itself. Python and DuckDB perform data operations; Gemini orchestrates
approved tools and communicates the results.

### 1.1 Product vision

Make practical data analysis accessible to users who may not know
Python, SQL, or advanced spreadsheet techniques.

### 1.2 Problem statement

Traditional data analysis often requires users to: - Manually inspect
and clean datasets. - Understand data types, missing values, duplicates,
and anomalies. - Write formulas, SQL queries, or Python code. - Create
charts and summarize findings. - Translate numerical results into
business recommendations.

These activities can be time-consuming and difficult for non-technical
users.

### 1.3 Proposed solution

Provide one application that: 1. Accepts supported datasets. 2.
Preserves the original uploaded file. 3. Profiles and inspects the data.
4. Recommends and performs cleaning through a hybrid approval process.
5. Runs exploratory data analysis (EDA). 6. Answers natural-language
questions using verified calculations. 7. Generates charts and business
insights. 8. Exports cleaned datasets and analytical reports.

------------------------------------------------------------------------

## 2. Project Goals and Objectives

### 2.1 Business objectives

-   Reduce repetitive manual data preparation.
-   Make common analytical tasks accessible through natural language.
-   Improve visibility into data quality before analysis.
-   Help users identify trends, comparisons, and patterns.
-   Produce traceable and explainable analytical results.
-   Provide reusable cleaned datasets and downloadable reports.

### 2.2 Product objectives

-   Deliver a working MVP for CSV and XLSX files up to a proposed 100 MB
    upload limit.
-   Implement a reliable, deterministic Python analytics engine.
-   Integrate Google Gemini through controlled function/tool calling.
-   Provide a responsive dashboard and conversational analysis
    workspace.
-   Preserve original data and record cleaning operations.
-   Establish a modular foundation for future capabilities.

### 2.3 Success measures

The MVP should be evaluated using: - Successful upload and processing
rate. - Correctness of profiling and cleaning operations. - Numerical
accuracy against known test results. - Correct tool selection for
supported user questions. - Successful dataset and report exports. -
Processing time and resource consumption. - User task completion and
usability feedback.

Targets should be established through baseline testing with
representative datasets rather than assumed without measurement.

------------------------------------------------------------------------

## 3. Scope

### 3.1 In scope --- MVP

-   User registration, login, logout, and authorization.
-   Next.js frontend implementation and frontend-to-backend integration.
-   CSV and XLSX upload.
-   File validation and dataset preview.
-   Preservation of original files.
-   Dataset profiling and quality reporting.
-   Hybrid data cleaning.
-   Cleaning operation history and dataset versions.
-   Core EDA and statistical analysis.
-   Google Gemini integration.
-   Natural-language chat about a selected dataset.
-   Controlled analytical tool calling.
-   Interactive charts.
-   Cleaned CSV and XLSX export.
-   Basic PDF analytical report.
-   Dataset and conversation history.
-   Background processing for long-running tasks.
-   Docker-based local development and deployment setup.

### 3.2 Out of scope --- MVP

The following are candidates for later versions: - Real-time streaming
analytics. - Direct connections to enterprise databases and data
warehouses. - Advanced multi-dataset joins. - Predictive machine
learning and forecasting. - Automated model training. - Multi-agent
orchestration. - Team collaboration and shared workspaces. - Scheduled
report delivery. - Voice-based analytics. - Enterprise SSO and advanced
role management. - Integrations with external BI platforms.

### 3.3 Future versions

**Version 2** - Multiple related dataset analysis. - SQL database
connectors. - Advanced filtering and dashboard customization. -
Forecasting and predictive analytics. - Customer segmentation. -
Scheduled reports.

**Version 3** - Advanced agent workflows. - Team collaboration. -
Real-time data sources. - Enterprise integrations and governance. -
Voice-based analysis.

------------------------------------------------------------------------

## 4. Stakeholders and User Roles

### 4.1 Stakeholders

  -----------------------------------------------------------------------
  Stakeholder                         Interest / responsibility
  ----------------------------------- -----------------------------------
  Product owner                       Defines product goals and
                                      priorities

  End user                            Uploads, cleans, analyzes, and
                                      exports data

  Developer                           Implements and maintains the
                                      application

  Platform administrator              Future responsibility for platform
                                      operations
  -----------------------------------------------------------------------

### 4.2 MVP user roles

  -----------------------------------------------------------------------
  Role                                Permissions
  ----------------------------------- -----------------------------------
  Registered user                     Manage and analyze their own
                                      datasets, conversations, and
                                      reports

  Guest                               No access to private analysis
                                      workspace

  Administrator                       Basic platform administration;
                                      detailed admin tooling is future
                                      scope
  -----------------------------------------------------------------------

All dataset, conversation, job, and report access must be authorized
against the authenticated user's ownership.

------------------------------------------------------------------------

## 5. User Journeys

### 5.1 First-time user journey

1.  User registers and logs in.
2.  User opens the dashboard.
3.  User uploads a CSV or XLSX file.
4.  System validates the file and stores an immutable original copy.
5.  System creates a processing job.
6.  System inspects and profiles the dataset.
7.  User reviews the data-quality report.
8.  System applies safe cleaning operations and presents higher-risk
    operations for approval.
9.  User approves, rejects, or adjusts proposed operations.
10. System creates a cleaned dataset version and cleaning log.
11. System runs EDA.
12. User opens the AI analysis workspace.
13. User asks questions and receives answers supported by analytical
    results.
14. User downloads the cleaned dataset or generates a report.

### 5.2 Returning user journey

1.  User logs in.
2.  User selects a previously uploaded dataset.
3.  User views its processing status, versions, and analysis history.
4.  User resumes an existing conversation or starts a new one.
5.  User asks follow-up questions.
6.  User exports results if required.

------------------------------------------------------------------------

## 6. Functional Requirements

Priority definitions:

-   **P0:** Required for MVP release.
-   **P1:** Important enhancement; may follow the core MVP.
-   **P2:** Future capability.

### FR-01 --- Authentication and account management

**Priority:** P0

The system shall: - Allow users to register with valid account
details. - Allow users to log in and log out. - Hash passwords using a
secure password-hashing algorithm. - Enforce authorization on protected
endpoints. - Restrict each user to their own datasets and related
resources. - Support secure session management. - Provide appropriate
authentication and authorization errors.

### FR-02 --- Dataset upload and validation

**Priority:** P0

The system shall: - Accept CSV and XLSX files. - Enforce a configurable
maximum upload size, initially targeted at 100 MB. - Validate file
contents and format, not only the filename extension. - Reject
unsupported, malformed, or unsafe files. - Provide upload progress and
clear error messages. - Store the original file without modifying it. -
Record file name, size, checksum, upload time, owner, and processing
status. - Allow users to select an Excel worksheet when a workbook
contains multiple sheets. - Handle CSV encoding and delimiter issues
where practical. - Display a preview of the first 50 rows by default.

### FR-03 --- Original data preservation and versioning

**Priority:** P0

The system shall: - Preserve an immutable copy of the uploaded original
file. - Perform transformations on a separate working copy. - Create
identifiable dataset versions. - Record the relationship between
original and cleaned versions. - Store checksums or equivalent integrity
metadata. - Prevent cleaning operations from overwriting the original
file. - Support reproducibility of approved cleaning operations where
possible.

### FR-04 --- Dataset inspection and profiling

**Priority:** P0

After a successful upload, the system shall inspect the dataset and
generate a profile containing:

-   Row and column counts.
-   Column names and inferred data types.
-   Missing-value count and percentage per column.
-   Duplicate row count.
-   Unique-value counts.
-   Numeric descriptive statistics.
-   Categorical frequency summaries.
-   Date parsing and validity observations.
-   Potential outlier indicators.
-   Potentially invalid or inconsistent values.

The system shall distinguish detected facts from suspected issues. For
example, an outlier is a candidate for review and must not automatically
be treated as an error.

### FR-05 --- Hybrid data cleaning

**Priority:** P0

The system shall support three classes of cleaning actions.

#### A. Safe automatic actions

Examples: - Trim leading and trailing whitespace. - Standardize column
headers. - Apply clearly unambiguous text normalization. - Convert
values when the target data type is unambiguous. - Normalize clearly
identifiable date formats.

#### B. User-approved actions

Examples: - Remove duplicate records. - Impute missing values. - Drop
rows with missing critical fields. - Remove or cap outliers. - Replace
invalid values. - Apply ambiguous or potentially destructive
transformations.

#### C. Manual review actions

Examples: - Ambiguous date interpretations. - Conflicting business
rules. - Unclear column meanings. - Records that cannot be confidently
corrected.

The system shall: - Show the issue, affected column or records, proposed
action, and reason. - Show an impact preview before approval for
higher-risk actions. - Allow the user to approve or reject proposed
operations. - Record the approval decision and user. - Record affected
row counts and before-and-after summaries. - Generate a cleaned version
only after the applicable workflow is completed. - Keep an audit trail
of cleaning operations. - Support reproducible processing from recorded
operations where possible.

The application must not silently discard potentially meaningful data.

### FR-06 --- Exploratory Data Analysis (EDA)

**Priority:** P0

The system shall provide suitable analyses based on column types,
including:

-   Descriptive statistics: count, sum, mean, median, mode, minimum,
    maximum, and standard deviation where applicable.
-   Numeric distributions and frequency summaries.
-   Categorical frequency analysis.
-   Grouped aggregations.
-   Correlation analysis for suitable numeric columns.
-   Time-based trend analysis where valid date fields exist.
-   Potential outlier analysis.
-   Comparisons between relevant groups.

The system shall avoid applying inappropriate statistics to incompatible
column types. Each result shall identify the dataset version and
relevant columns used.

### FR-07 --- AI assistant and Gemini integration

**Priority:** P0

The system shall integrate Google Gemini through the official Google Gen
AI SDK or its supported successor.

The AI assistant shall: - Interpret natural-language questions. -
Identify the dataset and version being discussed. - Select from approved
analytical tools. - Request analytical calculations from the Python
backend. - Explain returned results in understandable language. -
Suggest relevant follow-up questions. - Maintain conversation context
within the selected analysis session. - Clearly communicate when a
question cannot be answered from the available data. - Distinguish
observed facts, interpretations, and recommendations.

The AI must not invent numerical results or claim that an operation
succeeded when it did not.

### FR-08 --- Controlled analytical tools

**Priority:** P0

The backend shall expose a controlled set of analytical functions to the
AI orchestration layer.

  -----------------------------------------------------------------------
  Tool                                Responsibility
  ----------------------------------- -----------------------------------
  `get_dataset_profile`               Retrieve dataset-level profile

  `get_column_profile`                Retrieve statistics for a selected
                                      column

  `calculate_aggregation`             Calculate sum, count, average,
                                      median, etc.

  `group_by_analysis`                 Aggregate metrics by category

  `trend_analysis`                    Analyze metrics over time

  `correlation_analysis`              Calculate correlations

  `get_top_records`                   Return ranked records or categories

  `generate_chart_config`             Create validated chart
                                      configuration
  -----------------------------------------------------------------------

Tool execution shall: - Validate inputs using typed schemas. - Check
dataset ownership and version. - Validate referenced columns. - Enforce
row, time, and resource limits. - Return structured results. - Log
relevant execution metadata. - Handle failures without fabricating
results.

The LLM must not execute arbitrary Python code, unrestricted shell
commands, or unrestricted SQL against the server.

### FR-09 --- Conversational chat

**Priority:** P0

The system shall: - Create conversations associated with a dataset. -
Store user and assistant messages. - Support follow-up questions. -
Display loading, processing, and error states. - Show analytical results
and relevant explanations. - Render supported charts inside the
conversation. - Allow users to reopen previous conversations. - Ensure
conversation context does not leak across users or unrelated datasets.

### FR-10 --- Data visualization

**Priority:** P0

The application shall support: - Bar charts. - Line charts. - Pie
charts. - Histograms. - Scatter plots. - Area charts. - Heatmaps where
appropriate. - Box plots where appropriate.

The backend shall return validated chart types, labels, and data. The
frontend shall render charts using Recharts. The application shall not
execute arbitrary JavaScript supplied by the LLM.

### FR-11 --- Business insights

**Priority:** P0

The AI shall generate business-oriented insights based on analytical
results.

Where applicable, an insight should include: - Observation. - Supporting
data or calculation. - Business interpretation. - Potential
implication. - Suggested action.

The system shall label recommendations as suggestions and shall not
present unsupported causal claims as facts.

### FR-12 --- Dataset export

**Priority:** P0

The system shall: - Allow download of the cleaned dataset as CSV. -
Allow download of the cleaned dataset as XLSX. - Preserve the original
dataset separately. - Identify the exported dataset version. - Prevent
unauthorized downloads.

### FR-13 --- Reports

**Priority:** P0 for a basic PDF report; P1 for expanded reporting

Reports should include: - Dataset overview. - Data-quality summary. -
Cleaning operations. - EDA results. - Selected charts. - Key business
insights. - Recommendations and limitations. - Dataset version and
report generation time.

The system should support PDF and Excel report outputs.

### FR-14 --- Dashboard and dataset management

**Priority:** P0

The dashboard shall provide: - Dataset upload action. - Total and recent
dataset counts. - Recent datasets. - Dataset processing status. - Links
to analysis workspaces. - Basic analysis history. - Dataset deletion
controls.

### FR-15 --- Background jobs and processing status

**Priority:** P0

The system shall execute long-running inspection, cleaning, EDA, and
report-generation tasks asynchronously.

Supported job states: - `queued` - `processing` - `awaiting_approval` -
`completed` - `failed` - `cancelled`

The system shall: - Return a job identifier when work is queued. -
Expose job status and progress where available. - Record failure details
safely. - Support retry of eligible failed jobs. - Avoid reporting a job
as complete before its output is persisted and validated.

------------------------------------------------------------------------

## 7. Business Rules

1.  The original uploaded dataset must never be overwritten by cleaning
    operations.
2.  Dataset inspection must succeed before the standard cleaning and
    analysis workflow proceeds.
3.  Safe, unambiguous cleaning operations may be applied automatically.
4.  Potentially destructive or meaning-changing operations require user
    approval.
5.  Ambiguous issues must be surfaced for review rather than guessed.
6.  Every applied cleaning operation must be recorded.
7.  Analysis results must identify the dataset version used.
8.  Numerical answers must be calculated by trusted analytical code.
9.  Gemini may select approved tools but must not be treated as the
    source of numerical truth.
10. Users may only access resources they own or are explicitly
    authorized to access.
11. Uploaded file contents must be treated as untrusted input.
12. Failed processing jobs must not be represented as successful.
13. Data-quality scores, if shown, must use a documented and transparent
    methodology.
14. Recommendations must be distinguishable from measured facts.
15. File deletion must follow a defined retention and cleanup policy.

------------------------------------------------------------------------

## 8. Non-Functional Requirements

### NFR-01 --- Performance

Proposed initial targets: - Simple metadata API endpoints: P95 response
time under 500 ms under the defined test load. - Dataset preview: return
a bounded number of rows. - Upload: provide progress feedback. -
Long-running tasks: use background workers. - Processing: enforce
memory, CPU, and execution-time limits.

Actual performance targets must be verified through load and
representative-file testing.

### NFR-02 --- Security

The system shall: - Use secure password hashing. - Enforce authorization
for every protected resource. - Store API keys only on the backend. -
Keep secrets out of source control. - Validate file types and
contents. - Generate safe server-side storage names. - Protect against
path traversal and malicious uploads. - Use parameterized database
queries. - Restrict analytical query execution. - Treat dataset cells
and filenames as untrusted content to reduce prompt-injection risk. -
Use HTTPS in production. - Apply rate limits and sensible request
limits. - Avoid logging passwords, API keys, or unnecessary sensitive
data.

### NFR-03 --- Reliability

The system shall: - Preserve successfully uploaded original files. -
Record processing and cleaning history. - Handle failures without
corrupting original data. - Make background jobs observable. - Use
retries only for operations that are safe to retry. - Validate generated
exports before making them available.

### NFR-04 --- Scalability

The MVP shall use a modular monolith with separately deployable
frontend, API, and worker processes.

The design should permit: - Moving local storage to object storage. -
Increasing worker capacity. - Replacing or extending analytical
engines. - Adding new LLM providers. - Supporting larger datasets in
future versions.

### NFR-05 --- Usability and accessibility

The application shall: - Provide a clear upload and analysis workflow. -
Display understandable error messages. - Use responsive layouts. - Make
cleaning actions and their consequences clear. - Provide chart labels
and readable data summaries. - Support keyboard-accessible core
interactions.

### NFR-06 --- Maintainability

The codebase shall: - Separate API, business logic, analytics, AI, and
storage concerns. - Use typed request and response schemas. - Include
automated tests. - Use database migrations. - Maintain
environment-specific configuration. - Include setup and deployment
documentation.

------------------------------------------------------------------------

## 9. Technical Architecture

### 9.1 Architecture style

Use a **modular monolith** for the MVP. The frontend and backend are
separate applications, while the backend is organized into modules
rather than prematurely split into microservices.

### 9.2 Technology stack

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                Next.js + TypeScript    Web application

  UI                      Tailwind CSS +          Components and styling
                          shadcn/ui

  Charts                  Recharts                Interactive
                                                  visualizations

  Backend                 Python + FastAPI        APIs and business logic

  AI provider             Google Gemini           Language understanding
                                                  and explanations

  AI SDK                  Google Gen AI SDK       Gemini integration and
                                                  function calling

  Data processing         Pandas + NumPy          Cleaning and analysis

  Analytical query engine DuckDB                  Controlled analytical
                                                  queries

  Database                PostgreSQL              Users, metadata, jobs,
                                                  conversations

  ORM                     SQLAlchemy              Database access

  Migrations              Alembic                 Schema migrations

  Background jobs         Celery                  Asynchronous processing

  Queue/cache             Redis                   Job broker and caching

  Initial file storage    Local filesystem        Development and MVP
                                                  file storage

  Future file storage     S3-compatible object    Production file storage
                          storage

  PDF reports             ReportLab               PDF generation

  Excel reports           openpyxl                Excel generation

  Testing                 pytest and frontend     Quality assurance
                          test tooling

  Deployment              Docker                  Reproducible
                                                  environments
  -----------------------------------------------------------------------

### 9.3 Architecture responsibilities

**Next.js frontend** - Dashboard and navigation. - Authentication
screens. - Upload and dataset preview. - Cleaning approval interface. -
AI chat interface. - Charts and reports.

**FastAPI backend** - Authentication and authorization. - Dataset
lifecycle. - API validation. - Processing orchestration. - AI service
integration. - Conversation and report management.

**Analytics engine** - File parsing. - Dataset inspection. - Cleaning
operations. - Statistical analysis. - Controlled analytical queries. -
Chart data preparation.

**AI orchestration** - Interpret user prompts. - Select approved
analytical tools. - Validate tool inputs and outputs. - Explain verified
results. - Generate contextual follow-up suggestions.

**PostgreSQL** - User records. - Dataset metadata. - Dataset versions
and references. - Job records. - Conversations and messages. -
Analytical result metadata. - Report metadata.

**Redis and Celery** - Queue long-running work. - Execute processing
tasks outside request-response cycles. - Track job execution and retry
eligible failures.

### 9.4 AI execution principle

The architecture must follow this separation:

1.  Gemini interprets the user's question.
2.  Gemini requests an approved analytical tool.
3.  The backend validates the requested tool and arguments.
4.  Python or DuckDB performs the calculation.
5.  The tool returns structured results.
6.  Gemini explains the verified result.
7.  The backend validates and returns the final response.

The AI must not directly run arbitrary code generated from a prompt.

------------------------------------------------------------------------

## 10. Data Processing Workflow

### Stage 1 --- Upload and backup

-   Validate uploaded file.
-   Generate a unique internal dataset ID.
-   Store original file.
-   Calculate file checksum.
-   Record metadata.
-   Queue inspection.

### Stage 2 --- Inspect

-   Parse selected file or worksheet.
-   Determine dimensions and column types.
-   Profile missing values, duplicates, and distributions.
-   Identify potential quality issues.
-   Persist the inspection report.

### Stage 3 --- Clean

-   Classify detected issues.
-   Apply approved safe operations.
-   Prepare previews for higher-risk operations.
-   Collect user approval or rejection.
-   Create a cleaned dataset version.
-   Persist cleaning audit records.

### Stage 4 --- Explore and analyze

-   Calculate descriptive statistics.
-   Analyze distributions and relationships.
-   Perform grouped and time-based analysis where applicable.
-   Identify patterns and potential anomalies.
-   Store structured results.

### Stage 5 --- Visualize

-   Select suitable chart types.
-   Produce chart configuration and bounded result data.
-   Render charts in the frontend.

### Stage 6 --- Ask and generate insights

-   Receive natural-language question.
-   Identify the relevant dataset version.
-   Select and execute analytical tools.
-   Explain verified results.
-   Provide follow-up suggestions.

### Stage 7 --- Export

-   Generate cleaned CSV or XLSX.
-   Generate PDF or Excel report.
-   Validate output.
-   Provide an authorized download.

------------------------------------------------------------------------

## 11. Database Requirements

Use PostgreSQL with SQLAlchemy and Alembic.

### 11.1 Proposed tables

  Table                   Purpose
  ----------------------- --------------------------------------------
  `users`                 User accounts
  `datasets`              Dataset metadata and ownership
  `dataset_versions`      Original and cleaned file versions
  `analysis_jobs`         Background job status and metadata
  `analysis_results`      EDA and analytical result metadata
  `cleaning_operations`   Cleaning proposals, approvals, and actions
  `conversations`         Chat sessions
  `messages`              User and AI messages
  `generated_reports`     Exported report metadata

### 11.2 Database design rules

-   Use UUID primary keys.
-   Use foreign keys and appropriate indexes.
-   Use JSONB for suitable structured metadata and results.
-   Store file paths or storage keys, not large file contents, in
    ordinary metadata records.
-   Include creation and update timestamps.
-   Enforce ownership checks.
-   Track dataset versions and processing provenance.
-   Define deletion and retention behavior.

### 11.3 Dataset file organization

Example logical storage layout:

``` text
storage/
  users/
    {user_id}/
      datasets/
        {dataset_id}/
          original/
            source.csv
          versions/
            cleaned_v1.csv
            cleaned_v2.csv
          reports/
            analysis.pdf
          logs/
            cleaning-log.json
```

Use generated internal names and safe storage operations. Never use an
untrusted uploaded filename directly as a filesystem path.

------------------------------------------------------------------------

## 12. API Requirements

All application endpoints should use a versioned prefix such as
`/api/v1`.

  Method   Endpoint                         Purpose
  -------- -------------------------------- -----------------------------
  POST     `/auth/register`                 Register account
  POST     `/auth/login`                    Authenticate
  POST     `/auth/logout`                   End session
  GET      `/auth/me`                       Current user
  POST     `/datasets/upload`               Upload dataset
  GET      `/datasets`                      List owned datasets
  GET      `/datasets/{id}`                 Dataset details
  GET      `/datasets/{id}/preview`         Preview dataset
  POST     `/datasets/{id}/inspect`         Queue inspection
  GET      `/datasets/{id}/profile`         Retrieve data profile
  POST     `/datasets/{id}/clean/preview`   Preview proposed cleaning
  POST     `/datasets/{id}/clean/approve`   Approve selected operations
  GET      `/datasets/{id}/clean/logs`      Retrieve cleaning history
  GET      `/datasets/{id}/eda`             Retrieve EDA results
  POST     `/chat/{dataset_id}`             Submit a chat question
  GET      `/conversations/{id}`            Retrieve conversation
  GET      `/jobs/{id}`                     Retrieve job status
  GET      `/datasets/{id}/download`        Download cleaned data
  POST     `/datasets/{id}/reports`         Queue report generation

### 12.1 API conventions

-   Validate inputs and outputs using Pydantic schemas.
-   Use consistent error response formats.
-   Use appropriate HTTP status codes.
-   Enforce authentication and resource ownership.
-   Use job IDs for asynchronous work.
-   Do not expose internal filesystem paths.
-   Apply pagination to list endpoints.

------------------------------------------------------------------------

## 13. Frontend Requirements

### 13.1 Main pages

1.  **Dashboard**
    -   Welcome section.
    -   Dataset counts.
    -   Recent uploads.
    -   Recent analyses.
    -   New analysis action.
2.  **Dataset upload**
    -   Drag-and-drop upload.
    -   File selection.
    -   Validation feedback.
    -   Upload progress.
    -   Excel worksheet selection.
3.  **Data quality workspace**
    -   Dataset metadata.
    -   Column profiles.
    -   Missing-value and duplicate summaries.
    -   Quality assessment.
    -   Cleaning proposals.
    -   Approval and rejection controls.
    -   Before-and-after summaries.
4.  **AI analysis workspace**
    -   Dataset information.
    -   Column list.
    -   Conversational chat.
    -   Suggested questions.
    -   Analytical responses.
    -   Charts and KPI summaries.
    -   Follow-up prompts.
5.  **Reports and history**
    -   Previous analyses.
    -   Conversations.
    -   Cleaning logs.
    -   Report downloads.
    -   Dataset version history.

### 13.2 Analysis workspace layout

For desktop, use three logical panels:

  Panel             Approximate allocation Content
  --------------- ------------------------ --------------------------------------
  Dataset panel                        20% Dataset details and columns
  Chat panel                           40% Natural-language conversation
  Results panel                        40% Charts, KPIs, and analytical results

On smaller screens, present the panels as tabs or stacked sections.

------------------------------------------------------------------------

## 14. Non-Functional and Operational Limits

Initial product limits are proposed as follows:

  -----------------------------------------------------------------------
  Area                                Initial target
  ----------------------------------- -----------------------------------
  Maximum upload size                 100 MB

  Supported formats                   CSV, XLSX

  Default preview                     50 rows

  API metadata response               P95 under 500 ms under defined test
                                      conditions

  Processing                          Asynchronous for long-running work

  File preservation                   Original retained independently

  AI calculations                     Must use verified backend tools

  Access control                      Per-user resource authorization

  Resource usage                      Configurable memory, CPU, and time
                                      limits
  -----------------------------------------------------------------------

A 100 MB source file can require substantially more memory when parsed.
Benchmark representative datasets and use chunked processing or DuckDB
where appropriate. Do not assume that the upload-size limit is also the
safe in-memory processing limit.

------------------------------------------------------------------------

## 15. Testing and Quality Assurance

### 15.1 Unit testing

Use pytest for backend modules.

Test: - File validation. - CSV and Excel parsing. - Dataset profiling. -
Missing-value detection. - Duplicate detection. - Cleaning operations. -
Approval logic. - Statistical calculations. - Analytical tool
validation. - Export generation.

### 15.2 Integration testing

Validate end-to-end workflows:

-   Upload → backup → inspection.
-   Inspection → cleaning proposal.
-   Approval → cleaned version.
-   Cleaned version → EDA.
-   User prompt → Gemini tool call.
-   Tool call → verified calculation.
-   Verified result → AI response.
-   Dataset version → export.

### 15.3 AI evaluation

Create a known test dataset with independently calculated expected
answers.

Suggested test dataset: - 1,000 sales records. - Multiple regions. -
Multiple products. - Revenue and quantity. - Order dates. - Customer
identifiers.

Create 20--30 questions and compare actual numerical results against
expected results.

Measure: - Numerical correctness. - Column and dataset selection. -
Tool-selection correctness. - Unsupported-claim rate. - Successful
response rate. - Error handling.

### 15.4 Security testing

Test: - Cross-user dataset access. - Unauthorized downloads. - Oversized
and malformed uploads. - Malicious filenames. - SQL injection
attempts. - Prompt injection in dataset cells. - Unauthorized cleaning
approvals. - API abuse and rate limiting.

------------------------------------------------------------------------

## 16. Deployment Requirements

### 16.1 Development environment

The complete local MVP includes the Next.js frontend, FastAPI backend,
PostgreSQL, and the optional Redis/Celery background-processing stack.
Docker Compose is provided for PostgreSQL and Redis. Start the frontend,
API, and Celery worker as separate local processes using the documented
commands. The application must remain usable without Redis by using its
synchronous fallback for supported long-running operations.

### 16.2 Production environment

Suggested deployment arrangement:

  Component      Deployment option
  -------------- --------------------------------
  Frontend       Vercel or equivalent
  API            Docker-based hosting
  Worker         Separate Docker worker process
  Database       Managed PostgreSQL
  Redis          Managed Redis
  File storage   S3-compatible object storage
  AI             Google Gemini API

Keep all secrets in environment configuration or a managed secrets
service. Do not commit `.env` files or API keys.

### 16.3 Environment configuration

Example backend `.env.example`:

``` env
APP_ENV=development
SECRET_KEY=replace_me
API_PREFIX=/api/v1

DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/ai_analyst

GEMINI_API_KEY=replace_me
GEMINI_MODEL=replace_with_supported_model_id

REDIS_URL=redis://localhost:6379/0

STORAGE_BACKEND=local
UPLOAD_DIR=./storage/uploads
MAX_UPLOAD_SIZE_MB=100

ALLOWED_ORIGINS=http://localhost:3000
```

The Gemini model identifier must be configurable. Verify current model
availability, API support, context limits, and pricing before
deployment.

------------------------------------------------------------------------

## 17. Development Roadmap

**Estimated duration:** 8 weeks for one developer working consistently.
Actual duration depends on experience, testing depth, and available
development time.

  ------------------------------------------------------------------------
  Week              Phase             Key activities    Deliverable
  ----------------- ----------------- ----------------- ------------------
  1                 Foundation        Next.js, FastAPI, Running
                                      PostgreSQL, Git,  application
                                      dashboard layout  foundation

  2                 Authentication    Authentication,   Secure dataset
                    and upload        authorization,    upload
                                      CSV/XLSX parsing,
                                      original storage

  3                 Inspection and    Profiling,        Working cleaning
                    cleaning          quality report,   engine
                                      hybrid cleaning,
                                      approval, audit
                                      logs

  4                 EDA               Statistics,       Independent
                                      correlations,     analytics engine
                                      grouping, trends,
                                      DuckDB

  5                 Gemini            SDK, tools,       AI tool-calling
                    integration       orchestration,    workflow
                                      chat APIs,
                                      structured
                                      responses

  6                 Frontend          Chat, charts,     Interactive
                    integration       suggested         analysis workspace
                                      questions, result
                                      rendering

  7                 Exports and       Cleaned           Feature-complete
                    integration       downloads,        MVP
                                      PDF/Excel
                                      reports, history

  8                 QA and deployment Automated tests,  Tested deployed
                                      security checks,  MVP
                                      Docker,
                                      deployment,
                                      documentation
  ------------------------------------------------------------------------

### Recommended development order

Build and validate the deterministic data-processing engine before
connecting Gemini. This makes it easier to distinguish data-processing
bugs from AI orchestration issues.

------------------------------------------------------------------------

## 18. Acceptance Criteria

The MVP will be accepted when all required P0 criteria below are met.

### Authentication

-   [ ] User can register, log in, and log out.
-   [ ] Protected resources require authentication.
-   [ ] Users cannot access another user's datasets.

### Upload and preservation

-   [ ] Valid CSV files can be uploaded.
-   [ ] Valid XLSX files can be uploaded.
-   [ ] Invalid and oversized files are rejected safely.
-   [ ] Original files remain unchanged.
-   [ ] Dataset previews and metadata are available.

### Inspection and cleaning

-   [ ] Row and column counts are correct.
-   [ ] Data types and missing values are profiled.
-   [ ] Duplicate rows are detected.
-   [ ] Safe cleaning operations work.
-   [ ] Risky cleaning operations require approval.
-   [ ] Cleaning operations are logged.
-   [ ] A separate cleaned version is created.

### Analytics

-   [ ] EDA calculations match independently calculated expected values.
-   [ ] Suitable grouped and trend analyses work.
-   [ ] Analytical results identify their dataset version.

### AI

-   [ ] Gemini can interpret supported natural-language questions.
-   [ ] Gemini can call approved analytical tools.
-   [ ] Numerical answers match backend calculations.
-   [ ] Unsupported questions are handled honestly.
-   [ ] Follow-up conversations use the correct dataset context.

### Visualization and export

-   [ ] Supported chart types render correctly.
-   [ ] Cleaned CSV can be downloaded.
-   [ ] Cleaned XLSX can be downloaded.
-   [ ] A basic PDF report can be generated.
-   [ ] Downloads enforce user authorization.

### Reliability and deployment

-   [ ] Long-running tasks execute asynchronously.
-   [ ] Job failures are visible.
-   [ ] Automated tests cover critical workflows.
-   [ ] Docker-based setup is documented.
-   [ ] The deployed application uses secure configuration.

------------------------------------------------------------------------

## 19. Risks and Mitigation

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  LLM hallucinations      Incorrect business      Use deterministic
                          decisions               calculations and
                                                  structured results

  Incorrect cleaning      Data loss or distortion Hybrid approval and
                                                  immutable original

  Large-file memory use   Processing failure      Resource limits,
                                                  chunking, DuckDB

  Prompt injection in     Unsafe AI behavior      Treat data as untrusted
  data                                            and restrict tools

  Gemini API limits or    Interrupted analysis    Timeouts, retries,
  outages                                         clear errors,
                                                  configurable model

  Excessive AI usage      Increased operating     Limit context and tool
                          cost                    calls

  Unauthorized file       Privacy breach          Ownership checks and
  access                                          secure storage

  Worker failures         Incomplete processing   Job state tracking and
                                                  safe retries

  Incorrect chart data    Misleading              Validate chart schemas
                          visualization           and analytical outputs
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 20. Future Enhancement Opportunities

Potential improvements after MVP validation:

-   Multi-dataset joins and cross-dataset analysis.
-   Direct SQL database connections.
-   Predictive analytics and forecasting.
-   Customer segmentation.
-   More advanced anomaly detection.
-   Custom dashboard creation.
-   Scheduled reporting.
-   Multi-user collaboration.
-   Advanced data lineage and governance.
-   Additional LLM providers.
-   Voice-based data analysis.
-   Enterprise integrations.

These should be prioritized based on user feedback and demonstrated
demand.

------------------------------------------------------------------------

## 21. Project Deliverables

The project should produce:

1.  Working Next.js frontend.
2.  Working FastAPI backend.
3.  PostgreSQL database schema and migrations.
4.  Dataset upload and storage module.
5.  Data inspection and profiling engine.
6.  Hybrid cleaning engine.
7.  EDA and analytical query engine.
8.  Gemini integration and controlled tool-calling layer.
9.  Conversational AI workspace.
10. Interactive visualizations.
11. Cleaned dataset export.
12. PDF and Excel report generation.
13. Automated tests.
14. Docker-based development environment.
15. Deployment configuration.
16. Technical documentation and GitHub README.

------------------------------------------------------------------------

## 22. Final Product Definition

The AI Data Analyst Assistant MVP is a conversational data analytics web
application that enables registered users to upload CSV and Excel
datasets, inspect their quality, clean them through a hybrid approval
workflow, perform exploratory analysis, ask natural-language questions,
view interactive visualizations, and export cleaned datasets and
reports.

Its core engineering principle is:

**Python and DuckDB perform the calculations. Google Gemini understands
the user's intent, selects approved analytical tools, and explains the
verified results.**

The first release should prioritize correctness, data preservation,
traceability, security, and usability over advanced agent complexity.

------------------------------------------------------------------------

## 23. Reference Documentation

Use official documentation when implementing and validating the stack:

-   Next.js: https://nextjs.org/docs
-   FastAPI: https://fastapi.tiangolo.com/
-   Google Gemini API: https://ai.google.dev/gemini-api/docs
-   Google Gen AI SDK: https://github.com/googleapis/python-genai
-   Pandas: https://pandas.pydata.org/docs/
-   NumPy: https://numpy.org/doc/
-   DuckDB: https://duckdb.org/docs/
-   PostgreSQL: https://www.postgresql.org/docs/
-   SQLAlchemy: https://docs.sqlalchemy.org/
-   Alembic: https://alembic.sqlalchemy.org/
-   Celery: https://docs.celeryq.dev/
-   Redis: https://redis.io/docs/
-   Recharts: https://recharts.org/
-   Docker: https://docs.docker.com/

------------------------------------------------------------------------

**Document status:** Baseline BRD for AI Data Analyst Assistant MVP\
**Version:** 1.0\
**Next milestone:** Project initialization and development environment
setup.
