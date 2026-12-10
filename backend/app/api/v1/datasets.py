# Dataset upload, versioning, cleaning approval, analysis, and download endpoints.

import shutil
import uuid
from io import BytesIO
from pathlib import Path
import numpy as np
import pandas as pd

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from openpyxl import Workbook
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.analytics.dashboard_agent import build_executive_dashboard
from app.analytics.forecasting import forecast_metric
from app.analytics.insights import generate_dataset_insights
from app.analytics.profiling import clean_column_names, dataframe_preview, profile_dataframe, read_csv, read_excel
from app.analytics.sql_agent import run_sql_query
from app.analytics.statistics import run_statistics_agent
from app.core.config import BACKEND_DIR, get_settings
from app.database.session import get_db
from app.models.models import (
    AnalysisJob,
    AnalysisResult,
    CleaningOperation,
    CleaningStatus,
    Dataset,
    DatasetStatus,
    DatasetVersion,
    User,
    JobStatus,
)
from app.schemas.datasets import (
    CleaningBatchDecision,
    CleaningDecision,
    CleaningProposal,
    DatasetPreview,
    DatasetResponse,
)
from app.services.cleaning import apply_safe_cleaning, propose_cleaning
from app.analytics.engine import (
    calculate_aggregation,
    correlation_analysis,
    eda_summary,
    group_by_analysis,
    top_records,
    trend_analysis,
)
from app.analytics.modeling import model_dataset
from app.services.pipeline import execute_cleaning_pipeline, run_automated_pipeline
from app.storage.local_storage import LocalStorage
from app.services.job_queue import enqueue_task


router = APIRouter(prefix="/datasets", tags=["datasets"])


def owned_dataset(db: Session, dataset_id: str, user: User) -> Dataset:
    # Resolve a dataset only when it belongs to the authenticated user.
    try:
        dataset = db.get(Dataset, uuid.UUID(dataset_id))
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset not found") from exc
    if dataset is None or dataset.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset not found")
    return dataset


def frame_for_version(db: Session, dataset: Dataset, version_id: str | None = None):
    # Load the requested immutable version, defaulting to the latest version.
    query = db.query(DatasetVersion).filter(DatasetVersion.dataset_id == dataset.id)
    try:
        version_uuid = uuid.UUID(version_id) if version_id else None
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset version not found") from exc
    version = (
        query.filter(DatasetVersion.id == version_uuid).first()
        if version_uuid
        else query.order_by(DatasetVersion.version_number.desc()).first()
    )
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset version not found")
    try:
        path = LocalStorage().resolve(version.storage_key)
    except FileNotFoundError as exc:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Dataset version file is unavailable in storage",
        ) from exc
    if path.suffix.lower() == ".csv":
        return read_csv(path.read_bytes()), version
    return read_excel(path.read_bytes()), version


# Inspect workbook sheet names before upload so the user can choose a worksheet.
@router.post("/worksheet-options")
async def worksheet_options(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    del user  # Authentication is required even though discovery does not persist the workbook.
    settings = get_settings()
    filename = Path(file.filename or "").name
    if Path(filename).suffix.lower() != ".xlsx":
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Worksheet discovery requires an XLSX file")
    content = await file.read()
    if len(content) > settings.max_upload_size_mb * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Upload exceeds configured size limit")
    if not content.startswith(b"PK"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid XLSX file content")
    try:
        with pd.ExcelFile(BytesIO(content), engine="openpyxl") as excel:
            sheets = list(excel.sheet_names)
    except Exception as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or unsupported XLSX content") from exc
    return {"worksheets": sheets, "selected": sheets[0] if sheets else None}


# Validate, preserve, profile, and persist a new original dataset upload.
@router.post("/upload", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    file: UploadFile = File(...),
    worksheet: str | None = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DatasetResponse:
    settings = get_settings()
    filename = Path(file.filename or "").name
    suffix = Path(filename).suffix.lower()
    if suffix not in {".csv", ".xlsx"}:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only CSV and XLSX files are supported")
    content = await file.read()
    if len(content) > settings.max_upload_size_mb * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Upload exceeds configured size limit")
    if suffix == ".xlsx" and not content.startswith(b"PK"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid XLSX file content")
    if suffix == ".csv" and b"\x00" in content:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid CSV file content")

    dataset = Dataset(
        owner_id=user.id,
        name=filename,
        original_filename=filename,
        mime_type=file.content_type or ("text/csv" if suffix == ".csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        size_bytes=len(content),
        checksum="",
        storage_key="",
    )
    db.add(dataset)
    db.flush()

    storage_key, checksum = LocalStorage().save_upload(str(user.id), str(dataset.id), filename, content)
    dataset.storage_key = storage_key
    dataset.checksum = checksum
    try:
        frame = read_csv(content) if suffix == ".csv" else read_excel(content, worksheet)
    except ValueError as exc:
        db.delete(dataset)
        db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    frame = clean_column_names(frame)
    dataset.row_count = len(frame)
    dataset.column_count = len(frame.columns)
    dataset.status = DatasetStatus.processing
    db.flush()

    normalized_content = frame.to_csv(index=False).encode("utf-8")
    normalized_key, normalized_checksum = LocalStorage().save_version(
        str(user.id), str(dataset.id), "original_normalized.csv", normalized_content
    )
    original_version = DatasetVersion(
        dataset_id=dataset.id,
        version_number=1,
        kind="original",
        storage_key=normalized_key,
        checksum=normalized_checksum,
        row_count=len(frame),
        column_count=len(frame.columns),
        metadata_json={"original_storage_key": storage_key, "worksheet": worksheet},
    )
    db.add(original_version)
    inspection_job = AnalysisJob(
        dataset_id=dataset.id,
        job_type="inspection",
        status=JobStatus.queued,
        progress=0,
        result_json={"dataset_version_id": str(original_version.id)},
    )
    db.add(inspection_job)
    db.commit()
    try:
        from app.workers.tasks import inspect_dataset_task
        queued = enqueue_task(
            inspect_dataset_task,
            [str(dataset.id), str(user.id), str(inspection_job.id)],
            str(inspection_job.id),
        )
    except Exception:
        db.rollback()
        queued = False
    if not queued:
        profile = profile_dataframe(frame)
        dataset.profile = profile
        dataset.status = DatasetStatus.completed
        inspection_job.status = JobStatus.completed
        inspection_job.progress = 100
        inspection_job.result_json = {
            "dataset_version_id": str(original_version.id),
            "profile_persisted": True,
            "execution": "inline_fallback",
        }
        db.commit()
    db.refresh(dataset)
    return dataset_response(dataset)


# Import the built-in sample dataset directly so first-time Home users can explore in one click.
@router.post("/sample", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
def load_sample_dataset(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DatasetResponse:
    sample_path = BACKEND_DIR / "sample_data" / "sales.csv"
    if not sample_path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sample dataset is unavailable")
    content = sample_path.read_bytes()
    filename = "sales.csv"

    dataset = Dataset(
        owner_id=user.id,
        name=filename,
        original_filename=filename,
        mime_type="text/csv",
        size_bytes=len(content),
        checksum="",
        storage_key="",
    )
    db.add(dataset)
    db.flush()

    storage_key, checksum = LocalStorage().save_upload(str(user.id), str(dataset.id), filename, content)
    dataset.storage_key = storage_key
    dataset.checksum = checksum
    frame = clean_column_names(read_csv(content))
    dataset.row_count = len(frame)
    dataset.column_count = len(frame.columns)
    normalized_content = frame.to_csv(index=False).encode("utf-8")
    normalized_key, normalized_checksum = LocalStorage().save_version(
        str(user.id), str(dataset.id), "original_normalized.csv", normalized_content
    )
    original_version = DatasetVersion(
        dataset_id=dataset.id,
        version_number=1,
        kind="original",
        storage_key=normalized_key,
        checksum=normalized_checksum,
        row_count=len(frame),
        column_count=len(frame.columns),
        metadata_json={"original_storage_key": storage_key, "source": "sample_data"},
    )
    db.add(original_version)
    db.flush()

    dataset.profile = profile_dataframe(frame)
    dataset.status = DatasetStatus.completed
    db.add(
        AnalysisJob(
            dataset_id=dataset.id,
            job_type="inspection",
            status=JobStatus.completed,
            progress=100,
            result_json={
                "dataset_version_id": str(original_version.id),
                "profile_persisted": True,
                "execution": "sample_import",
            },
        )
    )
    db.commit()
    db.refresh(dataset)
    return dataset_response(dataset)


# List only datasets owned by the authenticated user.
@router.get("", response_model=list[DatasetResponse])
def list_datasets(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    datasets = db.query(Dataset).filter(Dataset.owner_id == user.id).order_by(Dataset.created_at.desc()).all()
    return [dataset_response(item) for item in datasets]


# Return metadata for one owned dataset.
@router.get("/{dataset_id}", response_model=DatasetResponse)
def get_dataset(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return dataset_response(owned_dataset(db, dataset_id, user))


# Return a small JSON-safe preview from the selected dataset version.
@router.get("/{dataset_id}/preview", response_model=DatasetPreview)
def preview_dataset(dataset_id: str, version_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    frame, _ = frame_for_version(db, dataset, version_id)
    return DatasetPreview(**dataframe_preview(frame))


# Return the stored or freshly calculated data-quality profile.
@router.get("/{dataset_id}/profile")
def dataset_profile(
    dataset_id: str,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    if version_id:
        frame, _ = frame_for_version(db, dataset, version_id)
        return profile_dataframe(frame)
    if dataset.profile is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Dataset profile is not available")
    return dataset.profile


# Delete an owned dataset and its database-owned child records.
@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    storage_root = LocalStorage().root
    dataset_directory = storage_root / "users" / str(user.id) / "datasets" / str(dataset.id)
    tmp_dir = storage_root / "tmp"
    ds_id_str = str(dataset.id)
    db.delete(dataset)
    db.commit()
    if dataset_directory.exists():
        shutil.rmtree(dataset_directory, ignore_errors=True)
    if tmp_dir.exists():
        for cached_file in tmp_dir.glob(f"{ds_id_str}-*"):
            cached_file.unlink(missing_ok=True)
    return None


# List worksheet names stored for an uploaded workbook.
@router.get("/{dataset_id}/worksheets")
def list_worksheets(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    path = LocalStorage().resolve(dataset.storage_key)
    if path.suffix.lower() != ".xlsx":
        return {"worksheets": [], "selected": None}
    with pd.ExcelFile(path, engine="openpyxl") as excel:
        sheets = list(excel.sheet_names)
    original_version = (
        db.query(DatasetVersion)
        .filter(DatasetVersion.dataset_id == dataset.id, DatasetVersion.kind == "original")
        .order_by(DatasetVersion.version_number.asc())
        .first()
    )
    selected = (original_version.metadata_json or {}).get("worksheet") if original_version else None
    return {
        "worksheets": sheets,
        "selected": selected if selected in sheets else (sheets[0] if sheets else None),
    }


# Inspect the original version synchronously or queue it when Redis is available.
@router.post("/{dataset_id}/inspect")
def inspect_dataset(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset)
    profile = profile_dataframe(frame)
    dataset.profile = profile
    dataset.row_count = len(frame)
    dataset.column_count = len(frame.columns)
    dataset.status = DatasetStatus.completed
    job = AnalysisJob(
        dataset_id=dataset.id,
        job_type="inspection",
        status=JobStatus.completed,
        progress=100,
        result_json={"dataset_version_id": str(version.id), "profile_persisted": True},
    )
    db.add(job)
    db.commit()
    return {"dataset_version_id": str(version.id), "status": "completed", "profile": profile}


# List immutable versions in creation order for version switching in the UI.
@router.get("/{dataset_id}/versions")
def dataset_versions(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    versions = (
        db.query(DatasetVersion)
        .filter(DatasetVersion.dataset_id == dataset.id)
        .order_by(DatasetVersion.version_number.asc())
        .all()
    )
    return [
        {
            "id": str(version.id),
            "version_number": version.version_number,
            "kind": version.kind,
            "checksum": version.checksum,
            "row_count": version.row_count,
            "column_count": version.column_count,
            "created_at": version.created_at.isoformat(),
        }
        for version in versions
    ]


def ensure_cleaning_proposals(
    db: Session, dataset: Dataset, version: DatasetVersion, frame: pd.DataFrame
) -> list[CleaningOperation]:
    # Reuse existing proposals for a version; otherwise persist a fresh review set.
    pending = (
        db.query(CleaningOperation)
        .filter(
            CleaningOperation.dataset_id == dataset.id,
            CleaningOperation.source_version_id == version.id,
            CleaningOperation.status == CleaningStatus.proposed,
        )
        .all()
    )
    if pending:
        return pending

    proposals = propose_cleaning(frame)
    operations: list[CleaningOperation] = []
    for proposal in proposals:
        parameters = dict(proposal["parameters"])
        if proposal["operation"] == "fill_missing":
            parameters["column"] = proposal["column"]
        impact_preview = {
            **proposal["preview"],
            "reason": proposal["reason"],
            "risk": proposal["risk"],
        }
        operation = CleaningOperation(
            dataset_id=dataset.id,
            source_version_id=version.id,
            operation=proposal["operation"],
            column_name=proposal["column"],
            parameters=parameters,
            status=CleaningStatus.proposed,
            impact_preview=impact_preview,
            affected_rows=proposal["affected_rows"],
        )
        db.add(operation)
        operations.append(operation)
    db.commit()
    for operation in operations:
        db.refresh(operation)
    return operations


def serialize_cleaning_proposal(item: CleaningOperation) -> CleaningProposal:
    # Convert the ORM audit record into the frontend's stable proposal shape.
    impact = item.impact_preview or {}
    return CleaningProposal(
        operation_id=str(item.id),
        operation=item.operation,
        column=item.column_name,
        reason=impact.get("reason", "Detected data-quality operation."),
        risk=impact.get("risk", "approved"),
        affected_rows=item.affected_rows,
        parameters=item.parameters,
        preview=impact,
    )


# Generate reviewable cleaning proposals without mutating the dataset.
@router.post("/{dataset_id}/clean/preview", response_model=list[CleaningProposal])
def clean_preview(dataset_id: str, version_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    operations = ensure_cleaning_proposals(db, dataset, version, frame)
    return [serialize_cleaning_proposal(item) for item in operations]


# Apply or reject one proposal and create a new version when approved.
@router.post("/{dataset_id}/clean/approve")
def approve_cleaning(
    dataset_id: str,
    decision: CleaningDecision,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    try:
        operation_id = uuid.UUID(decision.operation_id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cleaning operation not found") from exc
    operation = db.get(CleaningOperation, operation_id)
    if operation is None or operation.dataset_id != dataset.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cleaning operation not found")
    if operation.status != CleaningStatus.proposed:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cleaning operation has already been decided")

    # Record the decision owner before either rejecting or applying the operation.
    operation.decided_by_id = user.id
    if decision.decision == "reject":
        operation.status = CleaningStatus.rejected
        db.commit()
        return {"operation_id": str(operation.id), "status": "rejected"}

    source = db.get(DatasetVersion, operation.source_version_id)
    if source is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cleaning source version is unavailable")
    frame, _ = frame_for_version(db, dataset, str(source.id))
    parameters = dict(operation.parameters)
    if decision.parameters:
        parameters.update(decision.parameters)
    try:
        cleaned, summary = apply_safe_cleaning(frame, operation.operation, parameters)
    except ValueError as exc:
        operation.status = CleaningStatus.failed
        db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    # Allocate the next version number and persist the transformed copy separately.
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
        metadata_json={"source_operation_id": str(operation.id), "source_version_id": str(source.id)},
    )
    db.add(version)
    db.flush()
    operation.status = CleaningStatus.applied
    operation.result_version_id = version.id
    operation.before_summary = {"row_count": len(frame), "column_count": len(frame.columns)}
    operation.after_summary = {"row_count": len(cleaned), "column_count": len(cleaned.columns)}
    operation.affected_rows = summary["affected_rows"]
    dataset.row_count = len(cleaned)
    dataset.column_count = len(cleaned.columns)
    dataset.profile = profile_dataframe(cleaned)
    db.commit()
    return {
        "operation_id": str(operation.id),
        "status": "applied",
        "dataset_version_id": str(version.id),
        "summary": summary,
    }


# Apply or reject multiple proposals in one transaction.
@router.post("/{dataset_id}/clean/approve-batch")
def approve_cleaning_batch(
    dataset_id: str,
    decision: CleaningBatchDecision,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    operations: list[CleaningOperation] = []
    for raw_id in decision.operation_ids:
        try:
            op_uuid = uuid.UUID(raw_id)
        except ValueError as exc:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Cleaning operation not found") from exc
        op = db.get(CleaningOperation, op_uuid)
        if op is None or op.dataset_id != dataset.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Cleaning operation not found")
        if op.status != CleaningStatus.proposed:
            raise HTTPException(status.HTTP_409_CONFLICT, "One or more cleaning operations have already been decided")
        operations.append(op)

    if decision.decision == "reject":
        for op in operations:
            op.decided_by_id = user.id
            op.status = CleaningStatus.rejected
        db.commit()
        return {"status": "rejected", "rejected_count": len(operations)}

    # A batch is applied only when every operation targets the same source version.
    source_id = operations[0].source_version_id
    if source_id is None or any(op.source_version_id != source_id for op in operations):
        raise HTTPException(status.HTTP_409_CONFLICT, "Batch operations must target the same dataset version")
    source = db.get(DatasetVersion, source_id)
    if source is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cleaning source version is unavailable")

    frame, _ = frame_for_version(db, dataset, str(source.id))
    working = frame.copy()
    total_affected = 0
    step_summaries: list[dict] = []
    overrides = decision.parameters_by_id or {}

    # Apply approved operations in request order while collecting audit summaries.
    try:
        for op in operations:
            params = dict(op.parameters)
            if str(op.id) in overrides:
                params.update(overrides[str(op.id)])
            before_step = {"row_count": len(working), "column_count": len(working.columns)}
            working, summary = apply_safe_cleaning(working, op.operation, params)
            after_step = {"row_count": len(working), "column_count": len(working.columns)}
            total_affected += summary["affected_rows"]
            step_summaries.append({
                "operation_id": str(op.id),
                "operation": op.operation,
                "column": op.column_name,
                "before_summary": before_step,
                "after_summary": after_step,
                "affected_rows": summary["affected_rows"],
            })
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    max_number = (
        db.query(func.max(DatasetVersion.version_number))
        .filter(DatasetVersion.dataset_id == dataset.id)
        .scalar()
        or 0
    )
    content = working.to_csv(index=False).encode("utf-8")
    storage_key, checksum = LocalStorage().save_version(
        str(user.id), str(dataset.id), f"cleaned-v{max_number + 1}.csv", content
    )
    version = DatasetVersion(
        dataset_id=dataset.id,
        version_number=max_number + 1,
        kind="cleaned",
        storage_key=storage_key,
        checksum=checksum,
        row_count=len(working),
        column_count=len(working.columns),
        metadata_json={"batch_operation_ids": [str(op.id) for op in operations], "source_version_id": str(source.id)},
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

    dataset.row_count = len(working)
    dataset.column_count = len(working.columns)
    dataset.profile = profile_dataframe(working)
    db.commit()
    return {
        "status": "applied",
        "applied_count": len(operations),
        "dataset_version_id": str(version.id),
        "summary": {
            "before_rows": len(frame),
            "after_rows": len(working),
            "affected_rows": total_affected,
        },
    }


# Return the cleaning audit trail for the owned dataset.
@router.get("/{dataset_id}/clean/logs")
def cleaning_logs(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    operations = (
        db.query(CleaningOperation)
        .filter(CleaningOperation.dataset_id == dataset.id)
        .order_by(CleaningOperation.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(item.id),
            "operation": item.operation,
            "column": item.column_name,
            "parameters": item.parameters,
            "status": item.status.value,
            "affected_rows": item.affected_rows,
            "impact_preview": item.impact_preview,
            "before_summary": item.before_summary,
            "after_summary": item.after_summary,
            "source_version_id": str(item.source_version_id) if item.source_version_id else None,
            "result_version_id": str(item.result_version_id) if item.result_version_id else None,
            "created_at": item.created_at.isoformat(),
        }
        for item in operations
    ]


# Export a selected immutable version as CSV or XLSX after ownership validation.
@router.get("/{dataset_id}/download")
def download_dataset(dataset_id: str, version_id: str | None = None, format: str = "csv", db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if format not in {"csv", "xlsx"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Supported download formats are csv and xlsx")
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    download_path = LocalStorage().root / "tmp"
    download_path.mkdir(parents=True, exist_ok=True)
    basename = f"{dataset.name.rsplit('.', 1)[0]}-v{version.version_number}"
    if format == "xlsx":
        file_path = download_path / f"{dataset.id}-v{version.version_number}.xlsx"
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Data"
        sheet.append([str(column) for column in frame.columns])
        for record in frame.replace({np.nan: None}).itertuples(index=False, name=None):
            sheet.append([
                None if pd.isna(value) else (value.item() if hasattr(value, "item") else value)
                for value in record
            ])
        workbook.save(file_path)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename = f"{basename}.xlsx"
    else:
        file_path = download_path / f"{dataset.id}-v{version.version_number}.csv"
        frame.to_csv(file_path, index=False)
        media_type = "text/csv"
        filename = f"{basename}.csv"
    return FileResponse(file_path, media_type=media_type, filename=filename)


# Download the preserved original upload without applying cleaning changes.
@router.get("/{dataset_id}/download/original")
def download_original(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    path = LocalStorage().resolve(dataset.storage_key)
    media_type = "text/csv" if path.suffix.lower() == ".csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return FileResponse(path, media_type=media_type, filename=dataset.original_filename)


# Run EDA asynchronously when possible, with an inline fallback for local development.
@router.get("/{dataset_id}/eda")
def get_eda(dataset_id: str, version_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    job = AnalysisJob(
        dataset_id=dataset.id,
        job_type="eda",
        status=JobStatus.queued,
        progress=0,
        result_json={"dataset_version_id": str(version.id), "analysis_type": "eda"},
    )
    db.add(job)
    db.commit()
    try:
        from app.workers.tasks import eda_task
        queued = enqueue_task(
            eda_task,
            [str(dataset.id), str(version.id), str(job.id)],
            str(job.id),
        )
    except Exception:
        db.rollback()
        queued = False
    if queued:
        # The worker will persist the result and update this job later.
        return {
            "status": "queued",
            "job_id": str(job.id),
            "dataset_version_id": str(version.id),
        }

    # Redis/Celery is optional, so calculate and persist the same result inline.
    result = eda_summary(frame)
    db.add(AnalysisResult(
        dataset_id=dataset.id,
        dataset_version_id=version.id,
        analysis_type="eda",
        columns=[str(column) for column in frame.columns],
        result_json=result,
    ))
    job.status = JobStatus.completed
    job.progress = 100
    job.result_json = {
        "dataset_version_id": str(version.id),
        "analysis_type": "eda",
        "execution": "inline_fallback",
    }
    db.commit()
    return {"dataset_version_id": str(version.id), **result}


# Return persisted analysis results with their dataset-version lineage.
@router.get("/{dataset_id}/analysis/history")
def analysis_history(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    results = (
        db.query(AnalysisResult)
        .filter(AnalysisResult.dataset_id == dataset.id)
        .order_by(AnalysisResult.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(item.id),
            "dataset_version_id": str(item.dataset_version_id),
            "analysis_type": item.analysis_type,
            "columns": item.columns,
            "created_at": item.created_at.isoformat(),
            "result": item.result_json,
        }
        for item in results
    ]


# Calculate one verified scalar aggregation.
@router.post("/{dataset_id}/analysis/aggregation")
def aggregation(
    dataset_id: str,
    column: str,
    operation: str = "sum",
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {"dataset_version_id": str(version.id), **calculate_aggregation(frame, column, operation)}
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Aggregate a numeric metric by a category.
@router.post("/{dataset_id}/analysis/group")
def grouped_analysis(
    dataset_id: str,
    group_column: str,
    metric_column: str,
    operation: str = "sum",
    limit: int = 20,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {"dataset_version_id": str(version.id), **group_by_analysis(frame, group_column, metric_column, operation, limit)}
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Aggregate a metric over monthly periods.
@router.post("/{dataset_id}/analysis/trend")
def trend(
    dataset_id: str,
    date_column: str,
    metric_column: str,
    operation: str = "sum",
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {"dataset_version_id": str(version.id), **trend_analysis(frame, date_column, metric_column, operation)}
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Calculate a verified numeric correlation matrix.
@router.post("/{dataset_id}/analysis/correlation")
def correlation(
    dataset_id: str,
    columns: str | None = None,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    selected = [item.strip() for item in columns.split(",")] if columns else None
    try:
        return {"dataset_version_id": str(version.id), **correlation_analysis(frame, selected)}
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Return ranked records for a selected metric.
@router.post("/{dataset_id}/analysis/top")
def top(
    dataset_id: str,
    metric_column: str,
    limit: int = 10,
    ascending: bool = False,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **top_records(frame, metric_column, limit, ascending),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Run deterministic regression drivers and K-Means segmentation.
@router.post("/{dataset_id}/analysis/model")
def run_model_analysis(
    dataset_id: str,
    target_column: str | None = None,
    clusters: int = 3,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **model_dataset(frame, target_column=target_column, clusters=clusters),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Run cleaning, EDA, modeling, and insight generation end to end.
@router.post("/{dataset_id}/pipeline/run")
def run_full_dataset_pipeline(
    dataset_id: str,
    target_column: str | None = None,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return run_automated_pipeline(db, user, dataset, version, frame, target_column=target_column)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


class SqlQueryPayload(BaseModel):
    # Read-only query payload shared by the SQL analysis endpoint and tool layer.
    sql: str
    limit: int = 100


# Run distribution, group-comparison, correlation, or chi-square statistics.
@router.post("/{dataset_id}/analysis/statistics")
def run_statistics_endpoint(
    dataset_id: str,
    test_type: str = "summary",
    column: str | None = None,
    secondary_column: str | None = None,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **run_statistics_agent(
                frame,
                test_type=test_type,
                column=column,
                secondary_column=secondary_column,
            ),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Generate ranked verified findings and business recommendations.
@router.post("/{dataset_id}/analysis/insights")
def run_insights_endpoint(
    dataset_id: str,
    max_insights: int = 8,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **generate_dataset_insights(frame, max_insights=max_insights),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Execute a sandboxed read-only SQL query against the active dataframe.
@router.post("/{dataset_id}/analysis/sql")
def run_sql_endpoint(
    dataset_id: str,
    payload: SqlQueryPayload,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **run_sql_query(frame, sql=payload.sql, limit=payload.limit),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


class DashboardFilterPayload(BaseModel):
    # Optional slicer filters for Power BI-style interactive dashboard recalculations.
    focus: str | None = None
    filters: dict[str, list[str]] | None = None
    date_column: str | None = None
    start_date: str | None = None
    end_date: str | None = None


# Build a multi-KPI executive / Power BI dashboard from deterministic calculations.
@router.post("/{dataset_id}/analysis/dashboard")
def run_dashboard_endpoint(
    dataset_id: str,
    focus: str | None = None,
    version_id: str | None = None,
    payload: DashboardFilterPayload | None = Body(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    effective_focus = (payload.focus if payload and payload.focus else focus)
    try:
        return {
            "dataset_version_id": str(version.id),
            **build_executive_dashboard(
                frame,
                focus=effective_focus,
                filters=payload.filters if payload else None,
                date_column=payload.date_column if payload else None,
                start_date=payload.start_date if payload else None,
                end_date=payload.end_date if payload else None,
            ),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# Forecast a numeric metric over future periods.
@router.post("/{dataset_id}/analysis/forecast")
def run_forecast_endpoint(
    dataset_id: str,
    metric_column: str | None = None,
    date_column: str | None = None,
    periods: int = 3,
    version_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    dataset = owned_dataset(db, dataset_id, user)
    frame, version = frame_for_version(db, dataset, version_id)
    try:
        return {
            "dataset_version_id": str(version.id),
            **forecast_metric(
                frame,
                metric_column=metric_column,
                date_column=date_column,
                periods=periods,
            ),
        }
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


def dataset_response(dataset: Dataset) -> DatasetResponse:
    # Serialize ORM metadata without exposing internal storage keys or relationships.
    return DatasetResponse(
        id=str(dataset.id),
        name=dataset.name,
        original_filename=dataset.original_filename,
        size_bytes=dataset.size_bytes,
        status=dataset.status.value,
        row_count=dataset.row_count,
        column_count=dataset.column_count,
        created_at=dataset.created_at.isoformat(),
    )
