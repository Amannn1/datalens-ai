# Gemini tool-calling helpers with an optional local Ollama fallback.

import json
from typing import Any
import urllib.request

from app.core.config import get_settings


def is_gemini_configured() -> bool:
    # Gemini is available only when an API key is present in settings.
    return bool(get_settings().gemini_api_key)


def is_ollama_configured() -> bool:
    # Ollama is treated as an optional local provider when a base URL is set.
    return bool(get_settings().ollama_base_url)


def is_ai_configured() -> bool:
    # Business-narrative features can use either configured provider.
    return is_gemini_configured() or is_ollama_configured()


def generate_plain_json(prompt: str, timeout_seconds: int = 12) -> dict[str, Any] | None:
    """Ask Gemini (or optional Ollama) to format verified findings as plain business JSON."""
    settings = get_settings()
    if settings.gemini_api_key:
        # Prefer Gemini for structured prose because it supports JSON response mode.
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            resp = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            text = (getattr(resp, "text", "") or "").strip()
            if text:
                return json.loads(text)
        except Exception:
            # A provider failure should not block deterministic analytics output.
            pass
    if settings.ollama_base_url:
        # Fall back to Ollama's local JSON endpoint when Gemini is unavailable or fails.
        try:
            url = f"{settings.ollama_base_url.rstrip('/')}/api/generate"
            body = json.dumps({
                "model": settings.ollama_model,
                "prompt": prompt,
                "format": "json",
                "stream": False,
            }).encode("utf-8")
            req = urllib.request.Request(
                url, data=body, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                parsed = json.loads(resp.read().decode("utf-8"))
                raw = parsed.get("response") or ""
                if raw:
                    return json.loads(raw)
        except Exception:
            # Return no narrative so callers can use their deterministic fallback text.
            pass
    return None


def generate_ollama_answer(question: str, context_json: str, timeout_seconds: int = 30) -> str | None:
    """Optional local Ollama fallback when Gemini is not configured."""
    settings = get_settings()
    if not settings.ollama_base_url:
        return None
    try:
        # Send only verified backend context; the local model explains rather than calculates.
        url = f"{settings.ollama_base_url.rstrip('/')}/api/generate"
        body = json.dumps({
            "model": settings.ollama_model,
            "prompt": (
                "You are the DataLens AI analyst. Explain ONLY the verified dataset findings below in plain business language; "
                "never invent numbers.\n\n"
                f"Question: {question}\nVerified Context:\n{context_json}"
            ),
            "stream": False,
        }).encode("utf-8")
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}, method="POST"
        )
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            parsed = json.loads(resp.read().decode("utf-8"))
            text = (parsed.get("response") or "").strip()
            return text or None
    except Exception:
        # Treat local-model outages as a normal, recoverable fallback miss.
        return None


def get_tool_declarations() -> list[dict[str, Any]]:
    # These schemas constrain Gemini to approved backend calculations and mutations.
    return [
        {"name": "get_dataset_profile", "description": "Retrieve the dataset profile.", "parameters": {"type": "object", "properties": {"dataset_version_id": {"type": "string"}}}},
        {"name": "get_column_profile", "description": "Retrieve statistics for one column.", "parameters": {"type": "object", "properties": {"column": {"type": "string"}, "dataset_version_id": {"type": "string"}}, "required": ["column"]}},
        {"name": "calculate_aggregation", "description": "Calculate count, sum, mean, median, min, max, or std.", "parameters": {"type": "object", "properties": {"column": {"type": "string"}, "operation": {"type": "string"}, "dataset_version_id": {"type": "string"}}, "required": ["column", "operation"]}},
        {"name": "group_by_analysis", "description": "Aggregate a numeric metric by a category.", "parameters": {"type": "object", "properties": {"group_column": {"type": "string"}, "metric_column": {"type": "string"}, "operation": {"type": "string"}, "limit": {"type": "integer"}, "dataset_version_id": {"type": "string"}}, "required": ["group_column", "metric_column"]}},
        {"name": "trend_analysis", "description": "Aggregate a metric over monthly periods.", "parameters": {"type": "object", "properties": {"date_column": {"type": "string"}, "metric_column": {"type": "string"}, "operation": {"type": "string"}, "dataset_version_id": {"type": "string"}}, "required": ["date_column", "metric_column"]}},
        {"name": "correlation_analysis", "description": "Calculate a correlation matrix.", "parameters": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}}, "dataset_version_id": {"type": "string"}}}},
        {"name": "get_top_records", "description": "Get ranked records for a numeric metric.", "parameters": {"type": "object", "properties": {"metric_column": {"type": "string"}, "limit": {"type": "integer"}, "ascending": {"type": "boolean"}, "dataset_version_id": {"type": "string"}}, "required": ["metric_column"]}},
        {"name": "generate_chart_config", "description": "Generate chart data using verified dataset calculations. Never provide chart data yourself.", "parameters": {"type": "object", "properties": {"chart_type": {"type": "string", "enum": ["bar", "line", "pie", "scatter", "histogram", "area"]}, "title": {"type": "string"}, "metric_column": {"type": "string"}, "group_column": {"type": "string"}, "date_column": {"type": "string"}, "x_column": {"type": "string"}, "operation": {"type": "string", "enum": ["count", "sum", "mean", "median", "min", "max"]}, "limit": {"type": "integer"}, "bins": {"type": "integer"}, "dataset_version_id": {"type": "string"}}, "required": ["chart_type", "metric_column"]}},
        {"name": "execute_cleaning_actions", "description": "Autonomously execute data cleaning operations right now and save a new immutable dataset version (e.g. v2) while keeping v1 original intact. Supports trimming whitespace, normalizing formatted currency/date types, removing duplicate rows, and filling missing values (mode/median). Use this immediately when the user asks to handle missing values, fill missing values, normalize types, remove duplicates, or clean the dataset.", "parameters": {"type": "object", "properties": {"operations": {"type": "array", "items": {"type": "string", "enum": ["all", "trim_whitespace", "normalize_types", "remove_duplicates", "fill_missing"]}, "description": "Ordered operations to execute. Use ['all'] for full automated cleaning, or specific actions such as ['fill_missing'] or ['normalize_types', 'fill_missing']."}, "column": {"type": "string", "description": "Optional single column name to restrict fill_missing to; omit to handle all columns."}, "method": {"type": "string", "enum": ["mode", "median"], "description": "Optional imputation method override for fill_missing."}, "dataset_version_id": {"type": "string"}}}},
        {"name": "model_dataset", "description": "Run deterministic predictive modeling (80/20 Ridge regression, accuracy metrics R2/RMSE/MAE, feature importance drivers) and K-Means segmentation on the dataset to produce verified model performance and insights.", "parameters": {"type": "object", "properties": {"target_column": {"type": "string", "description": "Optional numeric target column to predict. Omit to auto-select the best numeric KPI."}, "clusters": {"type": "integer", "description": "Optional number of customer/transaction clusters (2-5, default 3)."}, "dataset_version_id": {"type": "string"}}}},
        {"name": "run_full_pipeline", "description": "Execute the complete end-to-end automated data scientist workflow in one step: clean data & fill missing values (saving a new immutable version), run exploratory profiling, train predictive/segmentation models, and extract executive insights.", "parameters": {"type": "object", "properties": {"target_column": {"type": "string", "description": "Optional target column for predictive modeling."}, "dataset_version_id": {"type": "string"}}}},
        {"name": "run_statistical_test", "description": "Statistics Agent: run distribution diagnostics (skew, kurtosis, IQR, p95) or hypothesis tests (Welch t-test/ANOVA via group_comparison, Pearson+Spearman p-value via correlation, or chi_square categorical independence).", "parameters": {"type": "object", "properties": {"test_type": {"type": "string", "enum": ["summary", "group_comparison", "correlation", "chi_square"]}, "column": {"type": "string", "description": "Primary column (or group column for group_comparison)."}, "secondary_column": {"type": "string", "description": "Metric column for group_comparison, or second column for correlation/chi_square."}, "dataset_version_id": {"type": "string"}}, "required": ["test_type"]}},
        {"name": "generate_insights", "description": "Insight Agent: discover and rank key verified data findings across missing-value risk, duplicates, distribution skew, outliers, correlations, and category concentration.", "parameters": {"type": "object", "properties": {"max_insights": {"type": "integer"}, "dataset_version_id": {"type": "string"}}}},
        {"name": "run_sql_query", "description": "SQL Query Agent: execute a read-only DuckDB SELECT or WITH query against table name `dataset` (useful for custom filters, multi-column aggregations, HAVING clauses, window functions, and CASE expressions). Never run DML/DDL.", "parameters": {"type": "object", "properties": {"sql": {"type": "string", "description": "Read-only SELECT/WITH SQL query referencing table `dataset`."}, "limit": {"type": "integer"}, "dataset_version_id": {"type": "string"}}, "required": ["sql"]}},
        {"name": "build_dashboard", "description": "Dashboard Agent: automatically assemble a multi-KPI, multi-chart Executive Analytics Dashboard tailored to the dataset (and optional focus area).", "parameters": {"type": "object", "properties": {"focus": {"type": "string", "description": "Optional business focus, metric, or segment to prioritize in the dashboard."}, "dataset_version_id": {"type": "string"}}}},
        {"name": "forecast_metric", "description": "Forecasting Agent: run simple linear regression / time-series trend extrapolation on a revenue, sales, profit, or numeric metric to forecast future periods and growth rate.", "parameters": {"type": "object", "properties": {"metric_column": {"type": "string", "description": "Optional numeric metric column to forecast. Omit to auto-select revenue/sales/amount."}, "date_column": {"type": "string", "description": "Optional date/time column."}, "periods": {"type": "integer", "description": "Number of future periods to forecast (1-12, default 3)."}, "dataset_version_id": {"type": "string"}}}},
        {"name": "propose_cleaning_actions", "description": "Inspect the dataset version and generate cleaning proposals for manual review without applying them yet. Prefer execute_cleaning_actions when the user asks to perform or apply cleaning or fill missing values.", "parameters": {"type": "object", "properties": {"operation": {"type": "string", "enum": ["trim_whitespace", "remove_duplicates", "fill_missing", "review_outliers"]}, "column": {"type": "string", "description": "Optional single column name. Leave omitted when handling all columns."}, "dataset_version_id": {"type": "string"}}}},
    ]


def generate_with_tools(prompt: str, history: list[dict[str, str]]):
    # Build the Gemini client, tool schema, and conversation contents for one chat turn.
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("Gemini API key is not configured")
    try:
        from google import genai
        from google.genai import types
    except ImportError as exc:
        raise RuntimeError("Google Gen AI SDK is not installed") from exc

    client = genai.Client(api_key=settings.gemini_api_key)
    function_declarations = []
    for declaration in get_tool_declarations():
        function_declarations.append(types.FunctionDeclaration(**declaration))
    tool = types.Tool(function_declarations=function_declarations)
    contents = [
        types.Content(role="user" if message["role"] == "user" else "model", parts=[types.Part(text=message["content"])])
        for message in history
    ]
    return client, tool, types, contents + [types.Content(role="user", parts=[types.Part(text=prompt)])]
