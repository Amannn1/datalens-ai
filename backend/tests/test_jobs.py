# Tests for inspection jobs, queue behavior, and safe retry handling.

import uuid

import app.api.v1.datasets as datasets_module
import app.api.v1.jobs_reports as jobs_reports_module
from app.models.models import AnalysisJob, Dataset, DatasetStatus, JobStatus
from app.workers.tasks import inspect_dataset_task


def test_inspection_worker_persists_job_completion(client, auth_headers, db):
    with open("sample_data/sales.csv", "rb") as sample:
        uploaded = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    dataset_id = uuid.UUID(uploaded.json()["id"])
    dataset = db.get(Dataset, dataset_id)
    job = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.dataset_id == dataset_id, AnalysisJob.job_type == "inspection")
        .first()
    )
    dataset.status = DatasetStatus.processing
    job.status = JobStatus.queued
    job.progress = 0
    db.commit()

    result = inspect_dataset_task.apply(
        args=[str(dataset_id), str(dataset.owner_id), str(job.id)],
        throw=True,
    )
    assert result.result["status"] == "completed"
    db.expire_all()
    assert db.get(AnalysisJob, job.id).status == JobStatus.completed
    assert db.get(AnalysisJob, job.id).progress == 100


def test_upload_reports_queued_state_when_worker_queue_accepts_task(
    client, auth_headers, monkeypatch
):
    monkeypatch.setattr(datasets_module, "enqueue_task", lambda *args, **kwargs: True)
    with open("sample_data/sales.csv", "rb") as sample:
        uploaded = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    assert uploaded.status_code == 201
    assert uploaded.json()["status"] == "processing"
    jobs = client.get(
        f"/api/v1/datasets/{uploaded.json()['id']}/jobs",
        headers=auth_headers,
    )
    assert jobs.status_code == 200
    assert jobs.json()[0]["status"] == "queued"


def test_retry_requires_redis_without_mutating_failed_job(
    client, auth_headers, db, monkeypatch
):
    with open("sample_data/sales.csv", "rb") as sample:
        uploaded = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    dataset_id = uuid.UUID(uploaded.json()["id"])
    job = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.dataset_id == dataset_id, AnalysisJob.job_type == "inspection")
        .first()
    )
    job.status = JobStatus.failed
    db.commit()
    monkeypatch.setattr(jobs_reports_module, "redis_available", lambda: False)

    retry = client.post(f"/api/v1/jobs/{job.id}/retry", headers=auth_headers)
    assert retry.status_code == 503
    db.refresh(job)
    assert job.status == JobStatus.failed
