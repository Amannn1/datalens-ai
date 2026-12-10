# Core deterministic aggregations, trends, correlations, and EDA summaries.

from typing import Any

import numpy as np
import pandas as pd
import duckdb
from pandas.api.types import is_datetime64_any_dtype, is_numeric_dtype


# Domain error returned when a requested calculation cannot be verified.
class AnalyticsError(ValueError):
    pass


def validate_column(frame: pd.DataFrame, column: str) -> None:
    # Keep all analytical tools from reading a column outside the active dataframe.
    if column not in frame.columns:
        raise AnalyticsError(f"Unknown column: {column}")


def calculate_aggregation(frame: pd.DataFrame, column: str, operation: str) -> dict[str, Any]:
    # Normalize values and use DuckDB for consistent scalar aggregation semantics.
    validate_column(frame, column)
    allowed = {"count", "sum", "mean", "average", "median", "min", "max", "std"}
    if operation not in allowed:
        raise AnalyticsError(f"Unsupported aggregation: {operation}")
    work = frame[[column]].copy()
    if operation != "count":
        work[column] = pd.to_numeric(work[column], errors="coerce").replace([np.inf, -np.inf], np.nan)
    else:
        work = work.dropna(subset=[column])
    sql_operation = {
        "count": "count",
        "sum": "sum",
        "mean": "avg",
        "average": "avg",
        "median": "median",
        "min": "min",
        "max": "max",
        "std": "stddev_samp",
    }[operation]
    quoted_column = '"' + column.replace('"', '""') + '"'
    query = f"SELECT {sql_operation}({quoted_column}) AS value FROM work"
    with duckdb.connect(":memory:") as connection:
        connection.register("work", work)
        value = connection.execute(query).fetchone()[0]
    if value is None:
        raise AnalyticsError("The column has no usable numeric values")
    return {
        "operation": operation,
        "column": column,
        "value": int(value) if operation == "count" else float(value),
    }


def group_by_analysis(frame: pd.DataFrame, group_column: str, metric_column: str, operation: str = "sum", limit: int = 20) -> dict:
    # Aggregate a numeric metric by a user-selected categorical dimension.
    validate_column(frame, group_column)
    validate_column(frame, metric_column)
    if operation not in {"count", "sum", "mean", "average", "median", "min", "max"}:
        raise AnalyticsError(f"Unsupported aggregation: {operation}")
    if group_column == metric_column:
        grouped = frame[[group_column]].copy()
        metric_key = "_metric_value"
        grouped[metric_key] = grouped[group_column]
    else:
        grouped = frame[[group_column, metric_column]].copy()
        metric_key = metric_column

    if operation != "count":
        grouped[metric_key] = pd.to_numeric(grouped[metric_key], errors="coerce").replace([np.inf, -np.inf], np.nan)
        grouped = grouped.dropna(subset=[group_column])
    else:
        grouped = grouped.dropna(subset=[group_column, metric_key])
    method = "average" if operation == "average" else operation
    aggregation = getattr(grouped.groupby(group_column, dropna=True)[metric_key], method, None)
    if aggregation is None:
        raise AnalyticsError("Unsupported grouped aggregation")
    if operation == "count":
        grouped_result = grouped.groupby(group_column, dropna=True)[metric_key].count()
    else:
        grouped_result = aggregation()
    grouped_result = grouped_result.sort_values(ascending=False).head(max(1, min(limit, 100)))
    rows = [
        {"category": str(category), "value": float(value) if pd.notna(value) else None}
        for category, value in grouped_result.items()
    ]
    return {"group_column": group_column, "metric_column": metric_column, "operation": operation, "rows": rows}


def trend_analysis(frame: pd.DataFrame, date_column: str, metric_column: str, operation: str = "sum") -> dict:
    # Bucket dated records by month before calculating the requested metric.
    validate_column(frame, date_column)
    validate_column(frame, metric_column)
    work = frame[[date_column, metric_column]].copy()
    work[date_column] = pd.to_datetime(work[date_column], errors="coerce")
    work[metric_column] = pd.to_numeric(work[metric_column], errors="coerce")
    work = work.dropna(subset=[date_column, metric_column])
    if work.empty:
        raise AnalyticsError("No usable dated numeric records")
    work["_month"] = work[date_column].dt.to_period("M").astype(str)
    if operation not in {"sum", "count", "mean", "median", "min", "max"}:
        raise AnalyticsError(f"Unsupported trend aggregation: {operation}")
    if operation == "count":
        grouped = work.groupby("_month")[metric_column].count()
    else:
        grouped = getattr(work.groupby("_month")[metric_column], operation)()
    rows = [{"period": period, "value": float(value)} for period, value in grouped.sort_index().items()]
    return {"date_column": date_column, "metric_column": metric_column, "operation": operation, "rows": rows}


def correlation_analysis(frame: pd.DataFrame, columns: list[str] | None = None) -> dict:
    # Restrict correlation input to numeric, authorized columns.
    numeric_columns = [str(name) for name in frame.columns if is_numeric_dtype(frame[name])]
    if columns:
        for column in columns:
            validate_column(frame, column)
            if not is_numeric_dtype(frame[column]):
                raise AnalyticsError(f"Column is not numeric: {column}")
        numeric_columns = columns
    if len(numeric_columns) < 2:
        raise AnalyticsError("At least two numeric columns are required")
    matrix = frame[numeric_columns].replace([np.inf, -np.inf], np.nan).corr()
    return {
        "columns": numeric_columns,
        "matrix": {
            str(row): {
                str(column): round(float(value), 6) if pd.notna(value) and np.isfinite(float(value)) else None
                for column, value in matrix.loc[row].items()
            }
            for row in numeric_columns
        },
    }


def top_records(frame: pd.DataFrame, metric_column: str, limit: int = 10, ascending: bool = False) -> dict:
    # Return ranked source rows while retaining their original fields for explanation.
    validate_column(frame, metric_column)
    numeric = pd.to_numeric(frame[metric_column], errors="coerce")
    work = frame.copy()
    work["_metric"] = numeric
    work = work.dropna(subset=["_metric"]).sort_values("_metric", ascending=ascending).head(max(1, min(limit, 100)))
    work["_metric"] = work["_metric"].astype(float)
    rows = [
        {str(key): (None if pd.isna(value) else value.item() if hasattr(value, "item") else str(value) if not isinstance(value, (int, float, bool)) else value)
         for key, value in record.items() if key != "_metric"}
        | {"metric_value": float(record["_metric"])}
        for record in work.to_dict(orient="records")
    ]
    return {"metric_column": metric_column, "ascending": ascending, "rows": rows}


def eda_summary(frame: pd.DataFrame) -> dict[str, Any]:
    """Generate structured Exploratory Data Analysis across numerical, categorical, relationship, and time dimensions."""
    # Compose one frontend-ready payload from the independent deterministic analyzers.
    from app.analytics.profiling import profile_dataframe

    profile = profile_dataframe(frame)
    row_count = max(1, profile["row_count"])

    numerical_analysis: list[dict[str, Any]] = []
    categorical_analysis: list[dict[str, Any]] = []
    # Translate the profile into numeric summaries and top categorical values.
    for col in profile["columns"]:
        stats = col.get("statistics")
        if stats:
            series = pd.to_numeric(frame[col["name"]], errors="coerce").dropna()
            numerical_analysis.append({
                "column": col["name"],
                "mean": round(stats["mean"], 4),
                "median": round(stats["median"], 4),
                "mode": round(stats["mode"], 4) if stats.get("mode") is not None else None,
                "std": round(stats["std"], 4),
                "variance": round(stats["variance"], 4),
                "percentiles": {
                    "p5": round(float(series.quantile(0.05)), 4) if not series.empty else None,
                    "p25": round(stats["q1"], 4),
                    "p50": round(stats["median"], 4),
                    "p75": round(stats["q3"], 4),
                    "p95": round(stats["p95"], 4),
                },
            })
        elif col.get("frequent_values"):
            categorical_analysis.append({
                "column": col["name"],
                "unique_count": col["unique_count"],
                "top_categories": [
                    {
                        "value": item["value"],
                        "count": item["count"],
                        "share_percent": round(item["count"] / row_count * 100.0, 2),
                    }
                    for item in col["frequent_values"][:5]
                ],
            })

    # Keep only meaningful pairwise relationships for the executive summary.
    strong_relationships: list[dict[str, Any]] = []
    correlations = profile.get("correlations") or {}
    for col_a, nested in correlations.items():
        for col_b, val in nested.items():
            if col_a < col_b and abs(val) >= 0.25:
                strong_relationships.append({
                    "column_a": col_a,
                    "column_b": col_b,
                    "correlation": round(float(val), 4),
                    "strength": "strong" if abs(val) >= 0.7 else "moderate",
                })
    strong_relationships.sort(key=lambda item: abs(item["correlation"]), reverse=True)

    # Detect likely date columns and summarize the first useful metric over time.
    time_series_analysis: list[dict[str, Any]] = []
    date_cols = [
        str(c) for c in frame.columns
        if is_datetime64_any_dtype(frame[c]) or any(tok in str(c).lower() for tok in ("date", "time", "created", "month"))
    ]
    metric_cols = profile.get("numeric_columns") or []
    if date_cols and metric_cols:
        target_metric = next(
            (m for m in metric_cols if any(k in m.lower() for k in ("revenue", "amount", "sales", "profit", "balance"))),
            metric_cols[0],
        )
        for dcol in date_cols[:2]:
            try:
                tr = trend_analysis(frame, dcol, target_metric, operation="sum")
                rows = tr["rows"]
                if len(rows) >= 2:
                    first_val = rows[0]["value"]
                    last_val = rows[-1]["value"]
                    growth_pct = round(((last_val - first_val) / abs(first_val)) * 100.0, 2) if abs(first_val) > 1e-12 else 0.0
                    vals = [r["value"] for r in rows]
                    spread = (max(vals) - min(vals)) / abs(float(np.mean(vals))) if abs(float(np.mean(vals))) > 1e-12 else 0.0
                    peak_row = max(rows, key=lambda r: r["value"])
                    time_series_analysis.append({
                        "date_column": dcol,
                        "metric_column": target_metric,
                        "periods": len(rows),
                        "trend_direction": "upward" if growth_pct > 3 else ("downward" if growth_pct < -3 else "stable"),
                        "overall_growth_percent": growth_pct,
                        "peak_period": peak_row["period"],
                        "seasonality_indicator": "high_seasonal_variation" if spread >= 0.35 else "moderate_variation",
                    })
            except AnalyticsError:
                continue

    return {
        "dataset": profile,
        "numerical_analysis": numerical_analysis,
        "categorical_analysis": categorical_analysis,
        "relationship_analysis": {
            "strong_correlations": strong_relationships[:10],
        },
        "time_series_analysis": time_series_analysis,
        "suggested_questions": [
            "Clean this dataset and fill all missing values.",
            "Why are key metrics changing across segments and over time?",
            "Generate an executive dashboard with forecasts and recommendations.",
            "Run statistical tests and identify top drivers.",
        ],
    }
