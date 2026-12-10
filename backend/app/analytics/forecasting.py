# Forecasts numeric metrics over time using a simple verified trend model.

import re
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_datetime64_any_dtype, is_numeric_dtype

from app.analytics.engine import AnalyticsError, trend_analysis, validate_column
from app.services.cleaning import normalize_dataframe_types


_PRIORITY_METRIC_RE = re.compile(
    r"(revenue|sales|amount|profit|balance|price|total|value|fee|qty|quantity|score)",
    re.IGNORECASE,
)
_ID_RE = re.compile(r"(^|_)(id|code|zip|phone|sku)$", re.IGNORECASE)


def _select_forecast_metric(frame: pd.DataFrame, requested: str | None) -> str:
    # Prefer the caller's metric, then choose business-like numeric columns by name.
    if requested:
        validate_column(frame, requested)
        series = pd.to_numeric(frame[requested], errors="coerce").dropna()
        if len(series) < 4:
            raise AnalyticsError(f"Column '{requested}' needs at least 4 numeric values to forecast")
        return requested
    numeric_cols = [
        str(c) for c in frame.columns
        if is_numeric_dtype(frame[c]) and frame[c].notna().sum() >= 4 and not _ID_RE.search(str(c))
    ]
    prioritized = [c for c in numeric_cols if _PRIORITY_METRIC_RE.search(c)]
    if prioritized:
        return prioritized[0]
    if numeric_cols:
        return numeric_cols[0]
    raise AnalyticsError("Dataset has no suitable numeric columns for forecasting")


def _select_date_column(frame: pd.DataFrame, requested: str | None) -> str | None:
    # Use the requested date column or infer one from dtype and common date labels.
    if requested:
        validate_column(frame, requested)
        return requested
    for col in frame.columns:
        if is_datetime64_any_dtype(frame[col]) or any(
            tok in str(col).lower() for tok in ("date", "time", "created", "month", "period")
        ):
            parsed = pd.to_datetime(frame[col], errors="coerce", format="mixed")
            if parsed.notna().sum() >= 4:
                return str(col)
    return None


def _next_periods(last_period: str, count: int) -> list[str]:
    # Generate month labels for the forecast horizon shown in the UI and reports.
    try:
        period_obj = pd.Period(last_period, freq="M")
        return [str(period_obj + step) for step in range(1, count + 1)]
    except Exception:
        return [f"Next +{step}" for step in range(1, count + 1)]


def forecast_metric(
    frame: pd.DataFrame,
    metric_column: str | None = None,
    date_column: str | None = None,
    periods: int = 3,
) -> dict[str, Any]:
    """Generate beginner-friendly linear trend extrapolation and forecasts with confidence bounds."""
    # Fit a simple least-squares trend to monthly aggregates or sequential windows.
    if frame.empty or len(frame) < 4:
        raise AnalyticsError("At least 4 rows are required to produce a forecast")

    work, _, _ = normalize_dataframe_types(frame.copy())
    metric = _select_forecast_metric(work, metric_column)
    dcol = _select_date_column(work, date_column)
    horizon = max(1, min(int(periods), 12))

    historical: list[dict[str, Any]] = []
    used_mode = "sequential_index_regression"

    if dcol:
        try:
            trend = trend_analysis(work, dcol, metric, operation="sum")
            if len(trend["rows"]) >= 3:
                historical = [
                    {"period": r["period"], "actual": round(float(r["value"]), 2)}
                    for r in trend["rows"]
                ]
                used_mode = "monthly_time_series_regression"
        except AnalyticsError:
            historical = []

    if not historical:
        # Use sequential chunk regression when there are too few dated periods.
        vals = pd.to_numeric(work[metric], errors="coerce").dropna().to_numpy(dtype=float)
        if len(vals) < 4:
            raise AnalyticsError(f"Insufficient numeric values in '{metric}' for forecasting")
        chunk_count = min(10, max(4, len(vals) // max(1, len(vals) // 8)))
        chunks = np.array_split(vals, chunk_count)
        historical = [
            {"period": f"Window {idx + 1}", "actual": round(float(np.mean(chunk)), 2)}
            for idx, chunk in enumerate(chunks)
            if len(chunk) > 0
        ]

    y = np.array([item["actual"] for item in historical], dtype=float)
    x = np.arange(len(y), dtype=float)
    slope, intercept = np.polyfit(x, y, 1)
    fitted = slope * x + intercept
    residuals = y - fitted
    resid_std = float(np.std(residuals, ddof=1)) if len(y) > 2 else 0.0
    ss_res = float(np.sum(residuals ** 2))
    ss_tot = float(np.sum((y - np.mean(y)) ** 2))
    r2 = round(1.0 - ss_res / ss_tot, 4) if ss_tot > 1e-12 else 0.0

    future_labels = (
        _next_periods(historical[-1]["period"], horizon)
        if used_mode == "monthly_time_series_regression"
        else [f"Forecast +{step}" for step in range(1, horizon + 1)]
    )

    forecast_rows: list[dict[str, Any]] = []
    for idx, label in enumerate(future_labels, start=1):
        t_val = float(len(y) - 1 + idx)
        point = float(slope * t_val + intercept)
        margin = 1.645 * resid_std * (1.0 + 0.1 * idx)
        forecast_rows.append({
            "period": label,
            "predicted": round(point, 2),
            "lower_bound": round(point - margin, 2),
            "upper_bound": round(point + margin, 2),
        })

    first_val = float(y[0])
    last_val = float(y[-1])
    growth_pct = round(((last_val - first_val) / abs(first_val)) * 100.0, 2) if abs(first_val) > 1e-12 else 0.0
    direction = (
        "upward" if slope > abs(float(np.mean(y))) * 0.015
        else "downward" if slope < -abs(float(np.mean(y))) * 0.015
        else "stable"
    )

    chart_data = [
        {"period": item["period"], "value": item["actual"]}
        for item in historical[-18:]
    ] + [
        {"period": f"{item['period']} (est)", "value": item["predicted"]}
        for item in forecast_rows
    ]

    summary = (
        f"{metric} shows a {direction} linear trend ({growth_pct:+.1f}% across {len(historical)} periods, "
        f"slope {slope:+,.2f}/period, fit R²={r2:.2f}). "
        f"Next projected period ({forecast_rows[0]['period']}) estimate is {forecast_rows[0]['predicted']:,.2f}."
    )

    return {
        "forecast_generated": True,
        "method": used_mode,
        "metric_column": metric,
        "date_column": dcol,
        "trend_direction": direction,
        "growth_rate_percent": growth_pct,
        "slope_per_period": round(float(slope), 4),
        "r2": r2,
        "historical": historical[-18:],
        "forecast": forecast_rows,
        "chart": {
            "type": "line",
            "title": f"{metric} Trend & {horizon}-Period Forecast",
            "data": chart_data,
            "x_axis": "period",
            "y_axis": "value",
        },
        "summary": summary,
    }
