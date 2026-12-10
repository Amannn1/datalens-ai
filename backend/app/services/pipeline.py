# Persists immutable cleaned versions and runs the end-to-end analytics pipeline.

from typing import Any
import uuid

import pandas as pd
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.analytics.engine import eda_summary
from app.analytics.modeling import model_dataset
from app.analytics.profiling import profile_dataframe
from app.models.models import (
    AnalysisResult,
    CleaningOperation,
    CleaningStatus,
    Dataset,
    DatasetStatus,
    DatasetVersion,
    User,
)
from app.services.cleaning import apply_safe_cleaning, propose_cleaning
from app.storage.local_storage import LocalStorage


_OP_ORDER = {
    "trim_whitespace": 1,
    "normalize_types": 2,
    "remove_duplicates": 3,
    "fill_missing": 4,
}


def persist_cleaned_version(
    db: Session,
    user: User,
    dataset: Dataset,
    source: DatasetVersion,
    cleaned: pd.DataFrame,
    operations: list[CleaningOperation],
    step_summaries: list[dict[str, Any]],
    metadata: dict[str, Any] | None = None,
) -> tuple[DatasetVersion, dict[str, Any]]:
    # Serialize the cleaned copy, create the next version number, and audit each operation.
    max_number = (
        db.query(func.max(DatasetVersion.version_number))
        .filter(DatasetVersion.dataset_id == dataset.id)
        .scalar()
        or 0
    )
    content = cleaned.to_csv(index=False).encode("utf-8")
    storage_key, checksum = LocalStorage().save_version(
        str(user.id), str(dataset.id), f"cleaned-v{max_number + 1}.csv", content
    )
    version = DatasetVersion(
        dataset_id=dataset.id,
        version_number=max_number + 1,
        kind="cleaned",
        storage_key=storage_key,
        checksum=checksum,
        row_count=len(cleaned),
        column_count=len(cleaned.columns),
        metadata_json=metadata or {"source_version_id": str(source.id)},
    )
    db.add(version)
    db.flush()

    for op, step in zip(operations, step_summaries):
        op.decided_by_id = user.id
        op.status = CleaningStatus.applied
        op.result_version_id = version.id
        op.before_summary = step["before_summary"]
        op.after_summary = step["after_summary"]
        op.affected_rows = step["affected_rows"]

    # Update dataset metadata only after the new version and audit records are ready.
    profile = profile_dataframe(cleaned)
    dataset.row_count = len(cleaned)
    dataset.column_count = len(cleaned.columns)
    dataset.profile = profile
    dataset.status = DatasetStatus.completed
    db.commit()
    db.refresh(version)
    return version, profile


def execute_cleaning_pipeline(
    db: Session,
    user: User,
    dataset: Dataset,
    source_version: DatasetVersion,
    frame: pd.DataFrame,
    operations: list[str] | None = None,
    column: str | None = None,
    method: str | None = None,
) -> dict[str, Any]:
    """Autonomously execute deterministic cleaning actions and persist a new cleaned dataset version."""
    # Execute supported operations in a stable order so results are reproducible.
    requested = set(operations or ["all"])
    run_all = "all" in requested
    ordered_ops = ["trim_whitespace", "normalize_types", "remove_duplicates", "fill_missing"]
    active_ops = [op for op in ordered_ops if run_all or op in requested]
    if not active_ops:
        raise ValueError("No supported executable cleaning operations requested")

    working = frame.copy()
    before_rows = len(working)
    created_records: list[CleaningOperation] = []
    step_summaries: list[dict[str, Any]] = []
    applied_labels: list[dict[str, Any]] = []
    total_affected = 0

    for op_name in active_ops:
        # Recompute proposals after each step because later operations see the new frame.
        proposals = [p for p in propose_cleaning(working) if p["operation"] == op_name]
        if column and op_name == "fill_missing":
            proposals = [p for p in proposals if p["column"] == column]
        for proposal in proposals:
            params = dict(proposal["parameters"])
            if op_name == "fill_missing":
                params["column"] = proposal["column"]
                if method in {"mode", "median"}:
                    params["method"] = method
            before_step = {"row_count": len(working), "column_count": len(working.columns)}
            working, summary = apply_safe_cleaning(working, op_name, params)
            after_step = {"row_count": len(working), "column_count": len(working.columns)}
            total_affected += summary["affected_rows"]

            record = CleaningOperation(
                dataset_id=dataset.id,
                source_version_id=source_version.id,
                operation=op_name,
                column_name=proposal["column"],
                parameters=params,
                status=CleaningStatus.proposed,
                impact_preview={**proposal["preview"], "reason": proposal["reason"], "risk": proposal["risk"]},
                affected_rows=summary["affected_rows"],
            )
            db.add(record)
            created_records.append(record)
            step_summaries.append({
                "before_summary": before_step,
                "after_summary": after_step,
                "affected_rows": summary["affected_rows"],
            })
            applied_labels.append({
                "operation": op_name,
                "column": proposal["column"],
                "method": params.get("method"),
                "affected_rows": summary["affected_rows"],
            })

    if not created_records:
        # Preserve the source version when there is nothing to change.
        profile = profile_dataframe(working)
        remaining_missing = sum(c["missing_count"] for c in profile["columns"])
        return {
            "cleaning_applied": False,
            "dataset_version_id": str(source_version.id),
            "version_number": source_version.version_number,
            "applied_operations": [],
            "before_rows": before_rows,
            "after_rows": len(working),
            "total_affected_rows": 0,
            "remaining_missing_total": remaining_missing,
            "message": "No applicable cleaning changes were needed on this version.",
        }

    # Mark matching pending proposals on this source version as superseded/applied.
    pending = (
        db.query(CleaningOperation)
        .filter(
            CleaningOperation.dataset_id == dataset.id,
            CleaningOperation.source_version_id == source_version.id,
            CleaningOperation.status == CleaningStatus.proposed,
        )
        .all()
    )
    applied_keys = {(item["operation"], item["column"]) for item in applied_labels}
    for old_op in pending:
        if old_op not in created_records and (old_op.operation, old_op.column_name) in applied_keys:
            old_op.status = CleaningStatus.applied
            old_op.decided_by_id = user.id

    version, profile = persist_cleaned_version(
        db=db,
        user=user,
        dataset=dataset,
        source=source_version,
        cleaned=working,
        operations=created_records,
        step_summaries=step_summaries,
        metadata={"autonomous_operations": applied_labels, "source_version_id": str(source_version.id)},
    )
    remaining_missing = sum(c["missing_count"] for c in profile["columns"])
    return {
        "cleaning_applied": True,
        "dataset_version_id": str(version.id),
        "version_number": version.version_number,
        "applied_operations": applied_labels,
        "before_rows": before_rows,
        "after_rows": len(working),
        "total_affected_rows": total_affected,
        "remaining_missing_total": remaining_missing,
    }


def run_automated_pipeline(
    db: Session,
    user: User,
    dataset: Dataset,
    source_version: DatasetVersion,
    frame: pd.DataFrame,
    target_column: str | None = None,
) -> dict[str, Any]:
    """Run full end-to-end data science workflow: clean -> profile/EDA -> modeling -> insights."""
    # Re-open the active persisted version before running later analysis stages.
    clean_result = execute_cleaning_pipeline(
        db=db,
        user=user,
        dataset=dataset,
        source_version=source_version,
        frame=frame,
        operations=["all"],
    )
    active_version = (
        db.get(DatasetVersion, uuid.UUID(str(clean_result["dataset_version_id"])))
        or source_version
    )
    path = LocalStorage().resolve(active_version.storage_key)
    from app.analytics.profiling import read_csv, read_excel

    active_frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())

    # Persist EDA first so downstream consumers can trace results to the version.
    eda = eda_summary(active_frame)
    db.add(
        AnalysisResult(
            dataset_id=dataset.id,
            dataset_version_id=active_version.id,
            analysis_type="eda",
            columns=[str(c) for c in active_frame.columns],
            result_json=eda,
        )
    )
    db.commit()

    # Modeling is best-effort; a small or unsuitable dataset still returns cleaning/EDA output.
    modeling: dict[str, Any]
    try:
        modeling = model_dataset(active_frame, target_column=target_column)
        db.add(
            AnalysisResult(
                dataset_id=dataset.id,
                dataset_version_id=active_version.id,
                analysis_type="model",
                columns=[modeling["target_column"]] + [d["feature"] for d in modeling["top_drivers"][:5]],
                result_json=modeling,
            )
        )
        db.commit()
    except Exception as exc:
        modeling = {"error": str(exc), "insights": []}

    insights = list(modeling.get("insights") or [])
    if clean_result["cleaning_applied"]:
        insights.insert(
            0,
            f"Cleaned dataset into v{clean_result['version_number']} ({clean_result['total_affected_rows']:,} cell/row updates; remaining missing values: {clean_result['remaining_missing_total']}).",
        )

    return {
        "pipeline_completed": True,
        "dataset_version_id": str(active_version.id),
        "version_number": active_version.version_number,
        "cleaning": clean_result,
        "eda_summary": {
            "row_count": eda["dataset"]["row_count"],
            "column_count": eda["dataset"]["column_count"],
            "duplicate_row_count": eda["dataset"]["duplicate_row_count"],
            "numeric_columns": eda["dataset"]["numeric_columns"],
        },
        "modeling": modeling,
        "insights": insights,
        "chart": modeling.get("chart"),
    }
