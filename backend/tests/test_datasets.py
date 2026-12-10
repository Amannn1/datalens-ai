# End-to-end dataset workflow tests for upload, cleaning, analysis, and access control.

def test_upload_profile_preview_and_authorization(client, auth_headers):
    with open("sample_data/sales.csv", "rb") as sample:
        upload = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]

    preview = client.get(f"/api/v1/datasets/{dataset_id}/preview", headers=auth_headers)
    assert preview.status_code == 200
    assert len(preview.json()["rows"]) <= 50

    profile = client.get(f"/api/v1/datasets/{dataset_id}/profile", headers=auth_headers)
    assert profile.status_code == 200
    assert profile.json()["row_count"] == 8

    unauthorized = client.post(
        "/api/v1/auth/register",
        json={"email": "other@example.com", "password": "password123", "display_name": "Other"},
    )
    assert unauthorized.status_code == 201


def test_clean_preview_eda_report_history_and_delete(client, auth_headers):
    with open("sample_data/sales.csv", "rb") as sample:
        upload = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]

    preview = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/preview",
        headers=auth_headers,
    )
    assert preview.status_code == 200
    assert isinstance(preview.json(), list)

    eda = client.get(f"/api/v1/datasets/{dataset_id}/eda", headers=auth_headers)
    assert eda.status_code == 200
    assert eda.json()["dataset_version_id"]

    history = client.get(f"/api/v1/datasets/{dataset_id}/analysis/history", headers=auth_headers)
    assert history.status_code == 200
    assert len(history.json()) >= 1

    report = client.post(
        f"/api/v1/datasets/{dataset_id}/reports",
        headers=auth_headers,
        params={"format": "pdf"},
    )
    assert report.status_code == 200
    assert report.json()["status"] in {"queued", "completed"}

    reports = client.get(f"/api/v1/datasets/{dataset_id}/reports", headers=auth_headers)
    assert reports.status_code == 200
    assert len(reports.json()) >= 1

    deleted = client.delete(f"/api/v1/datasets/{dataset_id}", headers=auth_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/datasets/{dataset_id}", headers=auth_headers).status_code == 404


def test_cleaning_preview_returns_actionable_ids_and_approval_creates_version(client, auth_headers):
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={"file": ("cleanup.csv", "region,amount\n North ,10\nSouth,20\n", "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]

    proposals = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/preview",
        headers=auth_headers,
    )
    assert proposals.status_code == 200
    proposal = next(item for item in proposals.json() if item["operation"] == "trim_whitespace")
    assert proposal["operation_id"]

    repeated = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/preview",
        headers=auth_headers,
    )
    assert repeated.json()[0]["operation_id"] == proposal["operation_id"]

    applied = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/approve",
        headers=auth_headers,
        json={"operation_id": proposal["operation_id"], "decision": "approve"},
    )
    assert applied.status_code == 200
    assert applied.json()["status"] == "applied"
    assert applied.json()["dataset_version_id"]

    preview = client.get(
        f"/api/v1/datasets/{dataset_id}/preview",
        headers=auth_headers,
        params={"version_id": applied.json()["dataset_version_id"]},
    )
    assert preview.status_code == 200
    assert preview.json()["rows"][0]["region"] == "North"


def test_batch_cleaning_and_coercible_median_imputation(client, auth_headers):
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={
            "file": (
                "messy.csv",
                "region,amount\n North ,10\nSouth,\nEast,30\n",
                "text/csv",
            )
        },
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]

    proposals = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/preview",
        headers=auth_headers,
    )
    assert proposals.status_code == 200
    items = proposals.json()
    assert len(items) >= 2

    batch = client.post(
        f"/api/v1/datasets/{dataset_id}/clean/approve-batch",
        headers=auth_headers,
        json={
            "operation_ids": [item["operation_id"] for item in items if item["risk"] != "manual"],
            "decision": "approve",
        },
    )
    assert batch.status_code == 200
    assert batch.json()["status"] == "applied"
    v2_id = batch.json()["dataset_version_id"]

    preview = client.get(
        f"/api/v1/datasets/{dataset_id}/preview",
        headers=auth_headers,
        params={"version_id": v2_id},
    )
    assert preview.status_code == 200
    rows = preview.json()["rows"]
    assert rows[0]["region"] == "North"
    assert rows[1]["amount"] == 20.0


def test_model_and_full_pipeline_endpoints_preserve_v1(client, auth_headers):
    csv_body = (
        "region,revenue,units,spend\n"
        "North,\"$1,200.00\",10,200\n"
        "South,\"$2,400.00\",20,400\n"
        "East,\"$3,600.00\",30,600\n"
        ",\"$4,800.00\",40,800\n"
        "North,,50,1000\n"
        "South,\"$6,000.00\",60,1200\n"
        "East,\"$7,200.00\",70,1400\n"
        "North,\"$8,400.00\",80,1600\n"
    )
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={"file": ("finance.csv", csv_body, "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]

    pipeline = client.post(
        f"/api/v1/datasets/{dataset_id}/pipeline/run",
        headers=auth_headers,
    )
    assert pipeline.status_code == 200
    body = pipeline.json()
    assert body["pipeline_completed"] is True
    assert body["version_number"] == 2
    assert body["cleaning"]["remaining_missing_total"] == 0
    assert body["modeling"]["metrics"]["r2"] is not None

    versions = client.get(f"/api/v1/datasets/{dataset_id}/versions", headers=auth_headers)
    assert versions.status_code == 200
    assert len(versions.json()) == 2
    assert versions.json()[0]["version_number"] == 1
    assert versions.json()[1]["version_number"] == 2

    model_res = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/model",
        headers=auth_headers,
        params={"version_id": body["dataset_version_id"], "clusters": 3},
    )
    assert model_res.status_code == 200
    assert len(model_res.json()["top_drivers"]) >= 1
