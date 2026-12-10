# Dispatches allowlisted analytical tools against user-owned dataset versions.

from typing import Any

from fastapi import HTTPException, status
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.analytics.dashboard_agent import build_executive_dashboard
from app.analytics.engine import (
    calculate_aggregation,
    correlation_analysis,
    group_by_analysis,
    top_records,
    trend_analysis,
)
from app.analytics.forecasting import forecast_metric as run_forecast_metric
from app.analytics.insights import generate_dataset_insights
from app.analytics.modeling import model_dataset as run_model_dataset
from app.analytics.profiling import profile_dataframe
from app.analytics.sql_agent import run_sql_query as execute_sql_agent
from app.analytics.statistics import run_statistics_agent
from app.api.v1.datasets import (
    ensure_cleaning_proposals,
    frame_for_version,
    owned_dataset,
    serialize_cleaning_proposal,
)
from app.models.models import User
from app.services.pipeline import execute_cleaning_pipeline, run_automated_pipeline


# The dispatcher is intentionally allowlisted so the model cannot call arbitrary code.
ALLOWED_TOOLS = {
    "get_dataset_profile",
    "get_column_profile",
    "calculate_aggregation",
    "group_by_analysis",
    "trend_analysis",
    "correlation_analysis",
    "get_top_records",
    "generate_chart_config",
    "execute_cleaning_actions",
    "model_dataset",
    "run_full_pipeline",
    "run_statistical_test",
    "generate_insights",
    "run_sql_query",
    "build_dashboard",
    "forecast_metric",
    "propose_cleaning_actions",
}


def execute_analytical_tool(
    db: Session,
    user: User,
    dataset_id: str,
    tool_name: str,
    arguments: dict[str, Any],
) -> dict[str, Any]:
    # Enforce tool, dataset ownership, version selection, and column authorization centrally.
    if tool_name not in ALLOWED_TOOLS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Analytical tool is not allowlisted")

    dataset = owned_dataset(db, dataset_id, user)
    version_id = arguments.get("dataset_version_id")
    frame, version = frame_for_version(db, dataset, str(version_id) if version_id else None)
    allowed_columns = set(frame.columns)

    try:
        if tool_name == "get_dataset_profile":
            return {"dataset_version_id": str(version.id), **profile_dataframe(frame)}
        if tool_name == "get_column_profile":
            column = arguments.get("column")
            if column not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            profile = profile_dataframe(frame)
            result = next((item for item in profile["columns"] if item["name"] == column), None)
            return {"dataset_version_id": str(version.id), "column_profile": result}
        if tool_name == "calculate_aggregation":
            column = arguments.get("column")
            operation = arguments.get("operation")
            if column not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            return {"dataset_version_id": str(version.id), **calculate_aggregation(frame, column, operation)}
        if tool_name == "group_by_analysis":
            group_column = arguments.get("group_column")
            metric_column = arguments.get("metric_column")
            if group_column not in allowed_columns or metric_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            return {
                "dataset_version_id": str(version.id),
                **group_by_analysis(
                    frame,
                    group_column,
                    metric_column,
                    arguments.get("operation", "sum"),
                    min(int(arguments.get("limit", 20)), 100),
                ),
            }
        if tool_name == "trend_analysis":
            date_column = arguments.get("date_column")
            metric_column = arguments.get("metric_column")
            if date_column not in allowed_columns or metric_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            return {
                "dataset_version_id": str(version.id),
                **trend_analysis(frame, date_column, metric_column, arguments.get("operation", "sum")),
            }
        if tool_name == "correlation_analysis":
            columns = arguments.get("columns")
            if columns is not None:
                if not isinstance(columns, list) or any(column not in allowed_columns for column in columns):
                    raise ValueError("Unknown or unauthorized column")
            return {"dataset_version_id": str(version.id), **correlation_analysis(frame, columns)}
        if tool_name == "get_top_records":
            metric_column = arguments.get("metric_column")
            if metric_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            return {
                "dataset_version_id": str(version.id),
                **top_records(
                    frame,
                    metric_column,
                    min(int(arguments.get("limit", 10)), 100),
                    bool(arguments.get("ascending", False)),
                ),
            }
        if tool_name == "generate_chart_config":
            # Chart data is derived here from the dataframe; the model supplies no numbers.
            chart_type = arguments.get("chart_type")
            if chart_type not in {"bar", "line", "pie", "scatter", "histogram", "area"}:
                raise ValueError("Unsupported chart type")
            title = str(arguments.get("title", "Analysis result"))
            metric_column = arguments.get("metric_column")
            if metric_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized metric column")

            if chart_type == "histogram":
                numeric = pd.to_numeric(frame[metric_column], errors="coerce").dropna()
                if numeric.empty:
                    raise ValueError("The selected column has no numeric values")
                counts, edges = np.histogram(numeric, bins=min(20, max(1, int(arguments.get("bins", 10)))))
                data = [
                    {"bin": f"{edges[index]:g}-{edges[index + 1]:g}", "count": int(counts[index])}
                    for index in range(len(counts))
                ]
            elif chart_type == "scatter":
                x_column = arguments.get("x_column")
                if x_column not in allowed_columns:
                    raise ValueError("Unknown or unauthorized x-axis column")
                x_values = pd.to_numeric(frame[x_column], errors="coerce")
                y_values = pd.to_numeric(frame[metric_column], errors="coerce")
                points = pd.DataFrame({"x": x_values, "y": y_values}).dropna().head(1000)
                data = points.to_dict(orient="records")
            elif chart_type == "line" and arguments.get("date_column"):
                date_column = arguments["date_column"]
                if date_column not in allowed_columns:
                    raise ValueError("Unknown or unauthorized date column")
                trend = trend_analysis(
                    frame,
                    date_column,
                    metric_column,
                    arguments.get("operation", "sum"),
                )
                data = [{"period": row["period"], "value": row["value"]} for row in trend["rows"]]
            else:
                group_column = arguments.get("group_column")
                if group_column not in allowed_columns:
                    raise ValueError("A valid category column is required")
                grouped = group_by_analysis(
                    frame,
                    group_column,
                    metric_column,
                    arguments.get("operation", "sum"),
                    min(int(arguments.get("limit", 20)), 100),
                )
                data = [{"category": row["category"], "value": row["value"]} for row in grouped["rows"]]
            return {
                "dataset_version_id": str(version.id),
                "chart": {
                    "type": chart_type,
                    "title": title[:200],
                    "data": data,
                    "x_axis": "period" if chart_type == "line" and arguments.get("date_column") else ("x" if chart_type == "scatter" else "category"),
                    "y_axis": "count" if chart_type == "histogram" else "value",
                },
            }
        if tool_name == "execute_cleaning_actions":
            # Approved AI cleaning writes a new immutable version and leaves the source intact.
            col_filter = arguments.get("column")
            if col_filter is not None and col_filter not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            raw_ops = arguments.get("operations")
            ops_list = [raw_ops] if isinstance(raw_ops, str) else raw_ops
            return execute_cleaning_pipeline(
                db,
                user,
                dataset,
                version,
                frame,
                operations=ops_list,
                column=col_filter,
                method=arguments.get("method"),
            )
        if tool_name == "model_dataset":
            target_column = arguments.get("target_column")
            if target_column is not None and target_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized target column")
            clusters = int(arguments.get("clusters", 3))
            return {
                "dataset_version_id": str(version.id),
                **run_model_dataset(frame, target_column=target_column, clusters=clusters),
            }
        if tool_name == "run_full_pipeline":
            target_column = arguments.get("target_column")
            if target_column is not None and target_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized target column")
            return run_automated_pipeline(db, user, dataset, version, frame, target_column=target_column)
        if tool_name == "run_statistical_test":
            test_type = str(arguments.get("test_type") or "summary")
            col = arguments.get("column")
            sec = arguments.get("secondary_column")
            if col is not None and col not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            if sec is not None and sec not in allowed_columns:
                raise ValueError("Unknown or unauthorized secondary column")
            return {
                "dataset_version_id": str(version.id),
                **run_statistics_agent(frame, test_type=test_type, column=col, secondary_column=sec),
            }
        if tool_name == "generate_insights":
            max_insights = int(arguments.get("max_insights", 8))
            return {
                "dataset_version_id": str(version.id),
                **generate_dataset_insights(frame, max_insights=max_insights),
            }
        if tool_name == "run_sql_query":
            # The SQL agent performs its own read-only validation before DuckDB execution.
            sql = str(arguments.get("sql") or "")
            limit = int(arguments.get("limit", 100))
            return {
                "dataset_version_id": str(version.id),
                **execute_sql_agent(frame, sql=sql, limit=limit),
            }
        if tool_name == "build_dashboard":
            focus = arguments.get("focus")
            return {
                "dataset_version_id": str(version.id),
                **build_executive_dashboard(frame, focus=str(focus) if focus else None),
            }
        if tool_name == "forecast_metric":
            metric_column = arguments.get("metric_column")
            date_column = arguments.get("date_column")
            if metric_column is not None and metric_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized metric column")
            if date_column is not None and date_column not in allowed_columns:
                raise ValueError("Unknown or unauthorized date column")
            periods = int(arguments.get("periods", 3))
            return {
                "dataset_version_id": str(version.id),
                **run_forecast_metric(
                    frame,
                    metric_column=metric_column,
                    date_column=date_column,
                    periods=periods,
                ),
            }
        if tool_name == "propose_cleaning_actions":
            # Proposal mode records reviewable operations without changing the dataset.
            op_filter = arguments.get("operation")
            col_filter = arguments.get("column")
            if col_filter is not None and col_filter not in allowed_columns:
                raise ValueError("Unknown or unauthorized column")
            operations = ensure_cleaning_proposals(db, dataset, version, frame)
            proposals = [serialize_cleaning_proposal(item).model_dump() for item in operations]
            if op_filter:
                proposals = [item for item in proposals if item["operation"] == op_filter]
            if col_filter:
                proposals = [item for item in proposals if item["column"] == col_filter]
            return {
                "dataset_version_id": str(version.id),
                "cleaning_proposals": proposals,
            }
    except (KeyError, TypeError, ValueError) as exc:
        # Convert malformed model arguments into a client-safe validation response.
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
