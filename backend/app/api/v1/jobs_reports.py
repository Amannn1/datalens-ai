# Background job status and report generation/download endpoints.

import uuid
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.v1.datasets import owned_dataset
from app.database.session import get_db
from app.models.models import AnalysisJob, Dataset, DatasetVersion, GeneratedReport, JobStatus, ReportStatus, User
from app.analytics.profiling import profile_dataframe, read_csv, read_excel
from app.services.reporting import generate_excel_report, generate_pdf_report, generate_powerbi_pack
from app.storage.local_storage import LocalStorage
from app.services.job_queue import enqueue_task, redis_available


router = APIRouter(tags=["jobs", "reports"])
logger = logging.getLogger(__name__)


# Return one job only when its dataset belongs to the requesting user.
@router.get("/jobs/{job_id}")
def get_job(job_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    try:
        job = db.get(AnalysisJob, uuid.UUID(job_id))
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found") from exc
    dataset = db.get(Dataset, job.dataset_id) if job else None
    if job is None or dataset is None or dataset.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    return {
        "id": str(job.id),
        "dataset_id": str(job.dataset_id),
        "job_type": job.job_type,
        "status": job.status.value,
        "progress": job.progress,
        "error": job.error_message,
        "result": job.result_json,
        "created_at": job.created_at.isoformat(),
        "updated_at": job.updated_at.isoformat(),
    }


# Queue a report for an immutable version, with synchronous fallback when Redis is absent.
@router.post("/datasets/{dataset_id}/reports")
def queue_report(dataset_id: str, format: str = "pdf", version_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    if format not in {"pdf", "xlsx", "pbi_pack"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Supported report formats are pdf, xlsx, and pbi_pack")
    if version_id:
        try:
            version = db.get(DatasetVersion, uuid.UUID(version_id))
        except ValueError as exc:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset version not found") from exc
    else:
        version = (
            db.query(DatasetVersion)
            .filter(DatasetVersion.dataset_id == dataset.id)
            .order_by(DatasetVersion.version_number.desc())
            .first()
        )
    if version is None or version.dataset_id != dataset.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset version not found")

    report = GeneratedReport(dataset_id=dataset.id, owner_id=user.id, dataset_version_id=version.id, format=format)
    db.add(report)
    db.flush()
    job = AnalysisJob(
        dataset_id=dataset.id,
        job_type="report_generation",
        status=JobStatus.queued,
        progress=10,
        result_json={"report_id": str(report.id), "format": format},
    )
    db.add(job)
    db.commit()
    db.refresh(report)
    try:
        from app.workers.tasks import report_generation_task
        queued = enqueue_task(report_generation_task, [str(report.id)], str(job.id))
    except Exception as exc:
        logger.warning("Report queue failed; using synchronous fallback: %s", type(exc).__name__)
        queued = False
    if queued:
        # The worker owns generation and will update the job/report records asynchronously.
        return {
            "id": str(report.id),
            "job_id": str(job.id),
            "status": "queued",
            "format": format,
            "download_url": f"/api/v1/reports/{report.id}/download",
        }

    # Local development can still produce the report inline without a worker service.
    job.status = JobStatus.processing
    job.progress = 50
    db.commit()
    try:
        path = LocalStorage().resolve(version.storage_key)
        frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())
        profile = profile_dataframe(frame)
        if format == "pdf":
            content = generate_pdf_report(dataset, version, profile, frame=frame)
            ext = "pdf"
        elif format == "xlsx":
            content = generate_excel_report(dataset, version, profile, frame=frame)
            ext = "xlsx"
        else:
            content = generate_powerbi_pack(dataset, version, profile, frame=frame)
            ext = "zip"
        filename = f"analysis-report-v{version.version_number}.{ext}"
        storage_key = LocalStorage().save_report(str(user.id), str(dataset.id), filename, content)
        report.storage_key = storage_key
        report.status = ReportStatus.completed
        job.status = JobStatus.completed
        job.progress = 100
        job.result_json = {"report_id": str(report.id), "storage_key": storage_key}
        db.commit()
        return {"id": str(report.id), "job_id": str(job.id), "status": "completed", "format": format, "download_url": f"/api/v1/reports/{report.id}/download"}
    except Exception as exc:
        report.status = ReportStatus.failed
        report.error_message = type(exc).__name__
        job.status = JobStatus.failed
        job.error_message = type(exc).__name__
        db.commit()
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Report generation failed") from exc


# Download a completed report after owner and storage checks.
@router.get("/reports/{report_id}/download")
def download_report(report_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    try:
        report = db.get(GeneratedReport, uuid.UUID(report_id))
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found") from exc
    if report is None or report.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    if report.status != ReportStatus.completed or not report.storage_key:
        raise HTTPException(status.HTTP_409_CONFLICT, "Report is not available")
    path = LocalStorage().resolve(report.storage_key)
    media = (
        "application/pdf"
        if report.format == "pdf"
        else ("application/zip" if report.format == "pbi_pack" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    )
    return FileResponse(path, media_type=media, filename=path.name)


# List background jobs associated with one owned dataset.
@router.get("/datasets/{dataset_id}/jobs")
def list_dataset_jobs(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    jobs = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.dataset_id == dataset.id)
        .order_by(AnalysisJob.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(job.id),
            "job_type": job.job_type,
            "status": job.status.value,
            "progress": job.progress,
            "error": job.error_message,
            "created_at": job.created_at.isoformat(),
        }
        for job in jobs
    ]


# Retry an eligible failed job only when the asynchronous queue is available.
@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    try:
        job = db.get(AnalysisJob, uuid.UUID(job_id))
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found") from exc
    dataset = db.get(Dataset, job.dataset_id) if job else None
    if job is None or dataset is None or dataset.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    if job.status != JobStatus.failed:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only failed jobs can be retried")
    if job.job_type not in {"inspection", "eda", "report_generation"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This job type is not eligible for retry")
    if not redis_available():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Redis is required to retry this background job")

    version = None
    report_id = None
    if job.job_type == "eda":
        version_id = (job.result_json or {}).get("dataset_version_id")
        version = db.get(DatasetVersion, uuid.UUID(version_id)) if version_id else None
        if version is None or version.dataset_id != dataset.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "The dataset version for this job is unavailable")
    if job.job_type == "report_generation":
        report_id = (job.result_json or {}).get("report_id")
        if not report_id or db.get(GeneratedReport, uuid.UUID(report_id)) is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "The report for this job is unavailable")

    # Reset the failure state before publishing the task again.
    job.status = JobStatus.queued
    job.progress = 0
    job.error_message = None
    db.commit()

    try:
        if job.job_type == "inspection":
            from app.workers.tasks import inspect_dataset_task
            queued = enqueue_task(inspect_dataset_task, [str(dataset.id), str(user.id), str(job.id)], str(job.id))
        elif job.job_type == "eda":
            from app.workers.tasks import eda_task
            queued = enqueue_task(eda_task, [str(dataset.id), str(version.id), str(job.id)], str(job.id))
        else:
            from app.workers.tasks import report_generation_task
            queued = enqueue_task(report_generation_task, [report_id], str(job.id))
    except Exception as exc:
        job.status = JobStatus.failed
        job.error_message = type(exc).__name__
        db.commit()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Background job could not be queued") from exc
    if not queued:
        job.status = JobStatus.failed
        job.error_message = "Redis unavailable"
        db.commit()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Background job could not be queued")
    return {"id": str(job.id), "status": "queued"}


# List report history and expose download links only for completed files.
@router.get("/datasets/{dataset_id}/reports")
def list_reports(dataset_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    dataset = owned_dataset(db, dataset_id, user)
    reports = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.dataset_id == dataset.id)
        .order_by(GeneratedReport.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(report.id),
            "dataset_version_id": str(report.dataset_version_id) if report.dataset_version_id else None,
            "format": report.format,
            "status": report.status.value,
            "error": report.error_message,
            "created_at": report.created_at.isoformat(),
            "download_url": f"/api/v1/reports/{report.id}/download" if report.status == ReportStatus.completed else None,
        }
        for report in reports
    ]
