# Celery tasks for inspection, cleaning previews, EDA, and report generation.

import uuid

from app.database.session import SessionLocal
from app.models.models import (
    AnalysisJob,
    AnalysisResult,
    CleaningOperation,
    CleaningStatus,
    Dataset,
    DatasetStatus,
    DatasetVersion,
    GeneratedReport,
    JobStatus,
    ReportStatus,
)
from app.analytics.engine import eda_summary
from app.analytics.profiling import profile_dataframe, read_csv, read_excel
from app.services.cleaning import propose_cleaning
from app.services.reporting import generate_excel_report, generate_pdf_report, generate_powerbi_pack
from app.storage.local_storage import LocalStorage
from app.workers.celery_app import celery_app


@celery_app.task(bind=True, max_retries=2)
def inspect_dataset_task(self, dataset_id: str, owner_id: str, job_id: str | None = None):
    # Inspect the original version, persist its profile, and update job progress safely.
    db = SessionLocal()
    try:
        dataset = db.get(Dataset, uuid.UUID(dataset_id))
        if dataset is None or str(dataset.owner_id) != owner_id:
            return {"status": "failed", "error": "Dataset not found"}
        job = db.get(AnalysisJob, uuid.UUID(job_id)) if job_id else None
        if job:
            job.status = JobStatus.processing
            job.progress = 20
            db.commit()
        dataset.status = DatasetStatus.processing
        version = (
            db.query(DatasetVersion)
            .filter(DatasetVersion.dataset_id == dataset.id)
            .order_by(DatasetVersion.version_number.asc())
            .first()
        )
        if version is None:
            dataset.status = DatasetStatus.failed
            db.commit()
            return {"status": "failed", "error": "Original dataset version not found"}
        path = LocalStorage().resolve(version.storage_key)
        frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())
        profile = profile_dataframe(frame)
        dataset.profile = profile
        dataset.row_count = len(frame)
        dataset.column_count = len(frame.columns)
        dataset.status = DatasetStatus.completed
        if job:
            job.status = JobStatus.completed
            job.progress = 100
            job.result_json = {"dataset_version_id": str(version.id), "profile_persisted": True}
        db.commit()
        return {"status": "completed", "dataset_id": dataset_id, "profile": profile}
    except Exception as exc:
        db.rollback()
        dataset = db.get(Dataset, uuid.UUID(dataset_id))
        if dataset:
            dataset.status = DatasetStatus.failed
        job = db.get(AnalysisJob, uuid.UUID(job_id)) if job_id else None
        if job:
            job.error_message = type(exc).__name__
            if self.request.retries >= self.max_retries:
                job.status = JobStatus.failed
            else:
                job.status = JobStatus.queued
                job.progress = 0
        db.commit()
        if self.request.retries >= self.max_retries:
            return {"status": "failed", "error": type(exc).__name__}
        raise self.retry(exc=exc)
    finally:
        db.close()


@celery_app.task(bind=True, max_retries=2)
def cleaning_preview_task(self, dataset_id: str, version_id: str):
    # Persist reviewable cleaning proposals without applying any data changes.
    db = SessionLocal()
    try:
        dataset = db.get(Dataset, uuid.UUID(dataset_id))
        version = db.get(DatasetVersion, uuid.UUID(version_id))
        if dataset is None or version is None or version.dataset_id != dataset.id:
            return {"status": "failed", "error": "Dataset version not found"}
        path = LocalStorage().resolve(version.storage_key)
        frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())
        count = 0
        for proposal in propose_cleaning(frame):
            parameters = dict(proposal["parameters"])
            if proposal["operation"] == "fill_missing":
                parameters["column"] = proposal["column"]
            db.add(CleaningOperation(
                dataset_id=dataset.id,
                source_version_id=version.id,
                operation=proposal["operation"],
                column_name=proposal["column"],
                parameters=parameters,
                status=CleaningStatus.proposed,
                impact_preview={
                    **proposal["preview"],
                    "reason": proposal["reason"],
                    "risk": proposal["risk"],
                },
                affected_rows=proposal["affected_rows"],
            ))
            count += 1
        dataset.status = DatasetStatus.awaiting_approval if count else DatasetStatus.completed
        db.commit()
        return {"status": "completed", "proposal_count": count}
    except Exception as exc:
        raise self.retry(exc=exc)
    finally:
        db.close()


@celery_app.task(bind=True, max_retries=2)
def eda_task(self, dataset_id: str, version_id: str, job_id: str | None = None):
    # Run deterministic EDA for one immutable version and persist the result payload.
    db = SessionLocal()
    try:
        job = db.get(AnalysisJob, uuid.UUID(job_id)) if job_id else None
        if job:
            job.status = JobStatus.processing
            job.progress = 20
            db.commit()
        dataset = db.get(Dataset, uuid.UUID(dataset_id))
        version = db.get(DatasetVersion, uuid.UUID(version_id))
        if dataset is None or version is None or version.dataset_id != dataset.id:
            return {"status": "failed", "error": "Dataset version not found"}
        path = LocalStorage().resolve(version.storage_key)
        frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())
        result = eda_summary(frame)
        db.add(AnalysisResult(
            dataset_id=dataset.id,
            dataset_version_id=version.id,
            analysis_type="eda",
            columns=[str(column) for column in frame.columns],
            result_json=result,
        ))
        if job:
            job.status = JobStatus.completed
            job.progress = 100
            job.result_json = {"dataset_version_id": version_id, "analysis_type": "eda"}
        db.commit()
        return {"status": "completed", "dataset_version_id": version_id}
    except Exception as exc:
        db.rollback()
        job = db.get(AnalysisJob, uuid.UUID(job_id)) if job_id else None
        if job:
            job.error_message = type(exc).__name__
            if self.request.retries >= self.max_retries:
                job.status = JobStatus.failed
            else:
                job.status = JobStatus.queued
        db.commit()
        if self.request.retries >= self.max_retries:
            return {"status": "failed", "error": type(exc).__name__}
        raise self.retry(exc=exc)
    finally:
        db.close()


@celery_app.task(bind=True, max_retries=2)
def report_generation_task(self, report_id: str):
    # Generate a protected PDF/XLSX report and complete its associated job record.
    db = SessionLocal()
    try:
        report = db.get(GeneratedReport, uuid.UUID(report_id))
        if report is None:
            return {"status": "failed", "error": "Report not found"}
        report.status = ReportStatus.queued
        job = None
        try:
            job = db.get(AnalysisJob, uuid.UUID(self.request.id))
        except (ValueError, TypeError):
            job = None
        if job:
            job.status = JobStatus.processing
            job.progress = 20
        db.commit()
        dataset = db.get(Dataset, report.dataset_id)
        version = db.get(DatasetVersion, report.dataset_version_id)
        if dataset is None or version is None:
            report.status = ReportStatus.failed
            report.error_message = "Dataset or version not found"
            db.commit()
            return {"status": "failed", "error": report.error_message}
        path = LocalStorage().resolve(version.storage_key)
        frame = read_csv(path.read_bytes()) if path.suffix.lower() == ".csv" else read_excel(path.read_bytes())
        profile = profile_dataframe(frame)
        if report.format == "pdf":
            content = generate_pdf_report(dataset, version, profile, frame=frame)
            ext = "pdf"
        elif report.format == "xlsx":
            content = generate_excel_report(dataset, version, profile, frame=frame)
            ext = "xlsx"
        else:
            content = generate_powerbi_pack(dataset, version, profile, frame=frame)
            ext = "zip"
        filename = f"analysis-report-v{version.version_number}.{ext}"
        storage_key = LocalStorage().save_report(str(dataset.owner_id), str(dataset.id), filename, content)
        report.storage_key = storage_key
        report.status = ReportStatus.completed
        if job:
            job.status = JobStatus.completed
            job.progress = 100
            job.result_json = {"report_id": str(report.id), "storage_key": storage_key}
        db.commit()
        return {"status": "completed", "report_id": report_id}
    except Exception as exc:
        db.rollback()
        report = db.get(GeneratedReport, uuid.UUID(report_id))
        if report:
            report.status = ReportStatus.failed
            report.error_message = type(exc).__name__
        job = None
        try:
            job = db.get(AnalysisJob, uuid.UUID(self.request.id))
        except (ValueError, TypeError):
            job = None
        if job:
            job.error_message = type(exc).__name__
            if self.request.retries >= self.max_retries:
                job.status = JobStatus.failed
            else:
                job.status = JobStatus.queued
        if report and self.request.retries >= self.max_retries:
            report.status = ReportStatus.failed
        db.commit()
        if self.request.retries >= self.max_retries:
            return {"status": "failed", "error": type(exc).__name__}
        raise self.retry(exc=exc)
    finally:
        db.close()
