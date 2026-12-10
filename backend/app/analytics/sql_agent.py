# Validates and executes read-only DuckDB SQL against an in-memory dataframe.

import re
from typing import Any

import duckdb
import numpy as np
import pandas as pd

from app.analytics.engine import AnalyticsError


_BLOCKED_SQL_TOKENS_RE = re.compile(
    r"\b("
    r"insert|update|delete|drop|alter|create|replace|truncate|attach|detach|"
    r"copy|export|import|pragma|call|load|install|set|vacuum|execute|prepare|"
    r"read_csv|read_csv_auto|read_parquet|read_json|read_text|glob|getenv"
    r")\b",
    re.IGNORECASE,
)


def _strip_sql_comments(sql: str) -> str:
    # Remove comments before keyword and statement-count validation.
    no_block = re.sub(r"/\*.*?\*/", " ", sql, flags=re.DOTALL)
    no_line = re.sub(r"--[^\r\n]*", " ", no_block)
    return no_line.strip()


def validate_read_only_sql(sql: str) -> str:
    """Validate that a SQL query is a single read-only SELECT or WITH query."""
    # Reject writes, external file readers, and multiple statements before execution.
    if not sql or not sql.strip():
        raise AnalyticsError("SQL query cannot be empty")
    if len(sql) > 4000:
        raise AnalyticsError("SQL query exceeds 4,000 character limit")

    cleaned = _strip_sql_comments(sql)
    if cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()
    if not cleaned:
        raise AnalyticsError("SQL query cannot be empty")
    if ";" in cleaned:
        raise AnalyticsError("Only a single SQL statement is permitted")

    if not re.match(r"^(SELECT|WITH)\b", cleaned, re.IGNORECASE):
        raise AnalyticsError("Only read-only SELECT / WITH queries are permitted")

    match = _BLOCKED_SQL_TOKENS_RE.search(cleaned)
    if match:
        raise AnalyticsError(f"Disallowed SQL keyword: {match.group(1).upper()}")
    return cleaned


def _json_safe(val: Any) -> Any:
    # Convert NumPy, pandas, and non-finite values into JSON-compatible output.
    if val is None or (isinstance(val, float) and not np.isfinite(val)):
        return None
    if pd.isna(val):
        return None
    if hasattr(val, "item"):
        return val.item()
    if isinstance(val, (int, float, bool, str)):
        return val
    return str(val)


def run_sql_query(frame: pd.DataFrame, sql: str, limit: int = 100) -> dict[str, Any]:
    """Execute a sandboxed read-only DuckDB SQL query against the dataset registered as table `dataset`."""
    # Register a copy with external access disabled and cap returned rows for safety.
    safe_sql = validate_read_only_sql(sql)
    row_cap = max(1, min(int(limit), 500))

    # Avoid mutating original frame when registering in DuckDB
    dataset = frame.copy()
    with duckdb.connect(":memory:", config={"enable_external_access": False}) as conn:
        conn.register("dataset", dataset)
        try:
            cursor = conn.execute(safe_sql)
        except Exception as exc:
            raise AnalyticsError(f"SQL execution error: {exc}") from exc
        if cursor.description is None:
            raise AnalyticsError("SQL query did not return tabular columns")
        columns = [str(col[0]) for col in cursor.description]
        fetched = cursor.fetchmany(row_cap + 1)

    truncated = len(fetched) > row_cap
    records = fetched[:row_cap]
    rows = [
        {col: _json_safe(val) for col, val in zip(columns, row)}
        for row in records
    ]

    return {
        "table_name": "dataset",
        "sql": safe_sql,
        "columns": columns,
        "rows": rows,
        "row_count": len(rows),
        "truncated": truncated,
    }
