# Builds executive dashboard KPIs and charts from verified dataframe calculations.

import re
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_datetime64_any_dtype, is_numeric_dtype

from app.analytics.engine import (
    AnalyticsError,
    group_by_analysis,
    trend_analysis,
)
from app.analytics.forecasting import forecast_metric
from app.analytics.insights import generate_dataset_insights
from app.analytics.profiling import profile_dataframe
from app.services.cleaning import normalize_dataframe_types


_ID_RE = re.compile(r"(^|_)(id|code|zip|phone|sku)$", re.IGNORECASE)
_REVENUE_RE = re.compile(r"(revenue|sales|amount|gross|income|turnover|total)", re.IGNORECASE)
_PROFIT_RE = re.compile(r"(profit|margin|net|ebitda|earnings)", re.IGNORECASE)
_PRODUCT_RE = re.compile(r"(product|item|category|service|dept|department|type)", re.IGNORECASE)
_CUSTOMER_RE = re.compile(r"(customer|client|merchant|counterparty|account|buyer)", re.IGNORECASE)
_REGION_RE = re.compile(r"(region|country|state|city|territory|area|market)", re.IGNORECASE)


def _first_match(columns: list[str], pattern: re.Pattern[str]) -> str | None:
    # Select the first column whose name matches a business-oriented pattern.
    return next((c for c in columns if pattern.search(c)), None)


def _pick_columns(
    frame: pd.DataFrame,
    focus: str | None = None,
    allow_filtered: bool = False,
) -> dict[str, Any]:
    # Infer metric, date, and category candidates while excluding identifier-like fields.
    focus_lower = (focus or "").lower()
    min_non_null = 1 if allow_filtered else 3
    numeric_cols = [
        str(c) for c in frame.columns
        if is_numeric_dtype(frame[c])
        and frame[c].notna().sum() >= min_non_null
        and (allow_filtered or frame[c].nunique(dropna=True) > 1)
    ]
    non_id_numeric = [c for c in numeric_cols if not _ID_RE.search(c)] or numeric_cols

    focused_numeric = [c for c in non_id_numeric if c.lower() in focus_lower]
    rev_col = _first_match(non_id_numeric, _REVENUE_RE)
    profit_col = _first_match(non_id_numeric, _PROFIT_RE)
    ordered_metrics = list(
        dict.fromkeys(
            focused_numeric
            + ([rev_col] if rev_col else [])
            + ([profit_col] if profit_col else [])
            + non_id_numeric
        )
    )

    date_cols = [
        str(c) for c in frame.columns
        if is_datetime64_any_dtype(frame[c]) or any(tok in str(c).lower() for tok in ("date", "time", "created", "month", "year"))
    ]
    min_cats = 1 if allow_filtered else 2
    cat_cols = [
        str(c) for c in frame.columns
        if not is_numeric_dtype(frame[c])
        and str(c) not in date_cols
        and not _ID_RE.search(str(c))
        and min_cats <= frame[c].nunique(dropna=True) <= 30
    ]
    focused_cats = [c for c in cat_cols if c.lower() in focus_lower]
    ordered_cats = list(dict.fromkeys(focused_cats + cat_cols))

    return {
        "metrics": ordered_metrics,
        "revenue_col": rev_col or (ordered_metrics[0] if ordered_metrics else None),
        "profit_col": profit_col,
        "categories": ordered_cats,
        "product_col": _first_match(ordered_cats, _PRODUCT_RE),
        "customer_col": _first_match(ordered_cats, _CUSTOMER_RE),
        "region_col": _first_match(ordered_cats, _REGION_RE),
        "dates": date_cols,
    }


def _top_breakdown(work: pd.DataFrame, dim_col: str | None, metric_col: str | None, label: str) -> dict[str, Any] | None:
    # Build one safe top-five breakdown; unsupported dimensions produce no card.
    if not dim_col or not metric_col:
        return None
    try:
        grp = group_by_analysis(work, dim_col, metric_col, operation="sum", limit=5)
        if not grp["rows"]:
            return None
        return {"dimension": dim_col, "title": label, "rows": grp["rows"]}
    except AnalyticsError:
        return None


def _extract_available_slicers(work: pd.DataFrame, picked: dict[str, Any]) -> dict[str, Any]:
    """Discover categorical slicers, date bounds, and metric options from the normalized dataset."""
    category_slicers: list[dict[str, Any]] = []
    for col in picked.get("categories", [])[:4]:
        options = sorted(work[col].dropna().astype(str).unique().tolist())[:50]
        if len(options) >= 2:
            category_slicers.append({"column": col, "options": options})

    date_column: str | None = None
    date_bounds: dict[str, str] | None = None
    for dcol in picked.get("dates", []):
        parsed = pd.to_datetime(work[dcol], errors="coerce", format="mixed").dropna()
        if len(parsed) >= 2:
            date_column = dcol
            date_bounds = {
                "min": parsed.min().strftime("%Y-%m-%d"),
                "max": parsed.max().strftime("%Y-%m-%d"),
            }
            break

    return {
        "category_slicers": category_slicers,
        "date_column": date_column,
        "date_bounds": date_bounds,
        "metric_columns": picked.get("metrics", [])[:8],
    }


def build_executive_dashboard(
    frame: pd.DataFrame,
    focus: str | None = None,
    filters: dict[str, list[str]] | None = None,
    date_column: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict[str, Any]:
    """Automatically design an Executive / Power BI Dashboard with KPIs, slicers, top performers, charts, recommendations & forecast."""
    # Normalize first, discover slicers from the full slice, then apply active slicer filters.
    if frame.empty:
        raise AnalyticsError("Dataset has 0 rows and cannot generate a dashboard")

    full_work, converted_cols, _ = normalize_dataframe_types(frame.copy())
    total_row_count = len(full_work)
    picked_full = _pick_columns(full_work, focus=focus)
    available_slicers = _extract_available_slicers(full_work, picked_full)

    work = full_work
    applied_filters: dict[str, list[str]] = {}
    for col, raw_vals in (filters or {}).items():
        if col in work.columns and isinstance(raw_vals, list) and raw_vals:
            str_vals = [str(v) for v in raw_vals]
            work = work[work[col].astype(str).isin(str_vals)]
            applied_filters[col] = str_vals

    active_dcol = date_column if (date_column and date_column in work.columns) else available_slicers.get("date_column")
    applied_date_range: dict[str, str | None] | None = None
    if active_dcol and (start_date or end_date):
        parsed_dates = pd.to_datetime(work[active_dcol], errors="coerce", format="mixed").dt.date
        mask = pd.Series(True, index=work.index)
        if start_date:
            start_dt = pd.to_datetime(start_date, errors="coerce")
            if pd.notna(start_dt):
                mask &= parsed_dates.notna() & (parsed_dates >= start_dt.date())
        if end_date:
            end_dt = pd.to_datetime(end_date, errors="coerce")
            if pd.notna(end_dt):
                mask &= parsed_dates.notna() & (parsed_dates <= end_dt.date())
        work = work[mask]
        applied_date_range = {"date_column": active_dcol, "start_date": start_date, "end_date": end_date}

    filtered_row_count = len(work)
    if work.empty:
        return {
            "dashboard_generated": True,
            "title": f"Executive Dashboard{f' — {focus}' if focus else ''}",
            "auto_typed_columns": converted_cols,
            "data_quality_score": None,
            "filtered_row_count": 0,
            "total_row_count": total_row_count,
            "available_slicers": available_slicers,
            "active_filters": {"filters": applied_filters, "date_range": applied_date_range},
            "kpis": [
                {
                    "label": "Filtered Records",
                    "value": 0,
                    "subtext": f"of {total_row_count:,} total rows",
                    "format": "number",
                }
            ],
            "top_performers": [],
            "charts": [],
            "executive_summary": "No records match the selected slicer filters. Clear or broaden your filter criteria to restore visuals.",
            "insights": [],
            "recommendations": [],
            "forecast_summary": None,
        }

    profile = profile_dataframe(work)
    is_filtered = bool(applied_filters or applied_date_range)
    picked = _pick_columns(work, focus=focus, allow_filtered=is_filtered)
    revenue_col = picked["revenue_col"] or picked_full["revenue_col"]
    profit_col = picked["profit_col"] or picked_full["profit_col"]
    categories = [c for c in (picked["categories"] or picked_full["categories"]) if c in work.columns]
    dates = [c for c in (picked["dates"] or picked_full["dates"]) if c in work.columns]

    # Forecasting is optional because some datasets have no usable time series.
    forecast_summary: dict[str, Any] | None = None
    try:
        forecast_summary = forecast_metric(work, metric_column=revenue_col, periods=3)
    except Exception:
        forecast_summary = None

    kpis: list[dict[str, Any]] = []
    if revenue_col:
        rev_series = pd.to_numeric(work[revenue_col], errors="coerce").dropna()
        if not rev_series.empty:
            kpis.append({
                "label": f"Total {revenue_col}",
                "value": round(float(rev_series.sum()), 2),
                "subtext": f"Avg {float(rev_series.mean()):,.2f} · Median {float(rev_series.median()):,.2f}",
                "format": "number",
            })

    if profit_col and profit_col != revenue_col:
        prof_series = pd.to_numeric(work[profit_col], errors="coerce").dropna()
        if not prof_series.empty:
            kpis.append({
                "label": f"Total {profit_col}",
                "value": round(float(prof_series.sum()), 2),
                "subtext": f"Avg {float(prof_series.mean()):,.2f}",
                "format": "number",
            })
    elif len(picked["metrics"]) > 1:
        sec = picked["metrics"][1]
        s2 = pd.to_numeric(work[sec], errors="coerce").dropna()
        if not s2.empty:
            kpis.append({
                "label": f"Average {sec}",
                "value": round(float(s2.mean()), 2),
                "subtext": f"Total {float(s2.sum()):,.2f}",
                "format": "number",
            })

    if forecast_summary:
        kpis.append({
            "label": f"{forecast_summary['metric_column']} Growth",
            "value": float(forecast_summary["growth_rate_percent"]),
            "subtext": f"{forecast_summary['trend_direction'].title()} trend · Next est {forecast_summary['forecast'][0]['predicted']:,.2f}",
            "format": "percent",
        })

    kpis.append({
        "label": "Data Quality Score",
        "value": float(profile.get("data_quality_score", 100.0)),
        "subtext": f"{profile.get('quality_grade', 'Good')} · {len(work):,} rows",
        "format": "score",
    })

    # Top performers use semantic columns first and generic category fallbacks second.
    top_performers = [
        item for item in (
            _top_breakdown(work, picked["product_col"] or (categories[0] if categories else None), revenue_col, "Top Categories / Products"),
            _top_breakdown(work, picked["customer_col"], revenue_col, "Top Customers / Accounts"),
            _top_breakdown(work, picked["region_col"] or (categories[1] if len(categories) > 1 else None), revenue_col, "Top Regions / Segments"),
        )
        if item is not None
    ]

    # Each chart is generated from deterministic group/trend calculations.
    charts: list[dict[str, Any]] = []
    if revenue_col and categories:
        try:
            grp = group_by_analysis(work, categories[0], revenue_col, operation="sum", limit=8)
            if grp["rows"]:
                charts.append({
                    "type": "bar",
                    "title": f"{revenue_col} by {categories[0]}",
                    "data": grp["rows"],
                    "x_axis": "category",
                    "y_axis": "value",
                })
        except AnalyticsError:
            pass

    if forecast_summary and forecast_summary.get("chart"):
        charts.append(forecast_summary["chart"])
    elif revenue_col and dates:
        try:
            tr = trend_analysis(work, dates[0], revenue_col, operation="sum")
            if len(tr["rows"]) >= 2:
                charts.append({
                    "type": "area",
                    "title": f"{revenue_col} trend over {dates[0]}",
                    "data": tr["rows"],
                    "x_axis": "period",
                    "y_axis": "value",
                })
        except AnalyticsError:
            pass

    if revenue_col and len(categories) >= 2:
        try:
            grp2 = group_by_analysis(work, categories[1], revenue_col, operation="sum", limit=6)
            if grp2["rows"]:
                charts.append({
                    "type": "pie",
                    "title": f"{revenue_col} share by {categories[1]}",
                    "data": grp2["rows"],
                    "x_axis": "category",
                    "y_axis": "value",
                })
        except AnalyticsError:
            pass

    if revenue_col:
        vals = pd.to_numeric(work[revenue_col], errors="coerce").dropna()
        if len(vals) >= 2:
            bin_count = min(10, len(vals))
            counts, edges = np.histogram(vals, bins=bin_count)
            charts.append({
                "type": "histogram",
                "title": f"{revenue_col} distribution",
                "data": [
                    {"bin": f"{edges[i]:g}-{edges[i + 1]:g}", "count": int(counts[i])}
                    for i in range(len(counts))
                ],
                "x_axis": "bin",
                "y_axis": "count",
            })

    insight_res = generate_dataset_insights(work, max_insights=6, include_ai=False)
    return {
        "dashboard_generated": True,
        "title": f"Executive Dashboard{f' — {focus}' if focus else ''}",
        "auto_typed_columns": converted_cols,
        "data_quality_score": profile.get("data_quality_score"),
        "filtered_row_count": filtered_row_count,
        "total_row_count": total_row_count,
        "available_slicers": available_slicers,
        "active_filters": {"filters": applied_filters, "date_range": applied_date_range},
        "kpis": kpis[:4],
        "top_performers": top_performers,
        "charts": charts[:4],
        "executive_summary": insight_res.get("executive_summary"),
        "insights": insight_res.get("insights", []),
        "recommendations": insight_res.get("recommendations", []),
        "forecast_summary": forecast_summary,
    }
