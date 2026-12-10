# API-level tests for allowlisted analytical tools and their persistence effects.

import pytest
from fastapi import HTTPException

from app.ai.tool_service import execute_analytical_tool
from app.models.models import User


def test_chart_tool_builds_data_from_dataset_not_llm_payload(client, auth_headers, db):
    with open("sample_data/sales.csv", "rb") as sample:
        upload = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    dataset_id = upload.json()["id"]
    user = db.query(User).filter(User.email == "analyst@example.com").first()

    chart = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "generate_chart_config",
        {
            "chart_type": "bar",
            "group_column": "region",
            "metric_column": "revenue",
            "operation": "sum",
        },
    )
    north = next(row["value"] for row in chart["chart"]["data"] if row["category"] == "North")
    assert north == 4800

    with pytest.raises(HTTPException) as error:
        execute_analytical_tool(
            db,
            user,
            dataset_id,
            "generate_chart_config",
            {"chart_type": "bar", "data": [{"category": "Fake", "value": 999999}]},
        )
    assert error.value.status_code == 400


def test_propose_cleaning_actions_tool_persists_proposals(client, auth_headers, db):
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={"file": ("dirty.csv", "region,revenue\nNorth,100\n,200\n", "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]
    user = db.query(User).filter(User.email == "analyst@example.com").first()

    res = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "propose_cleaning_actions",
        {"operation": "fill_missing"},
    )
    assert len(res["cleaning_proposals"]) == 1
    proposal = res["cleaning_proposals"][0]
    assert proposal["operation"] == "fill_missing"
    assert proposal["column"] == "region"
    assert proposal["operation_id"]


def test_autonomous_cleaning_modeling_and_full_pipeline_tools(client, auth_headers, db):
    csv_body = (
        "tx_date,region,amount,cost,notes\n"
        "2025-01-01, North ,\"$1,000.00\",400,ok\n"
        "01/02/2025,South,\"$2,000.00\",800,\n"
        "2025-01-03,East,\"$3,000.00\",1200,ok\n"
        "2025-01-04,,\"$4,000.00\",1600,ok\n"
        "2025-01-05,North,\"$5,000.00\",2000,ok\n"
        "2025-01-06,South,,2400,ok\n"
        "2025-01-07,East,\"$7,000.00\",2800,ok\n"
        "2025-01-08,North,\"$8,000.00\",3200,ok\n"
        "2025-01-08,North,\"$8,000.00\",3200,ok\n"
        "2025-01-09,South,\"$9,000.00\",3600,ok\n"
    )
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={"file": ("raw_messy.csv", csv_body, "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]
    user = db.query(User).filter(User.email == "analyst@example.com").first()

    v1_profile = execute_analytical_tool(db, user, dataset_id, "get_dataset_profile", {})
    v1_id = v1_profile["dataset_version_id"]

    cleaned = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "execute_cleaning_actions",
        {"operations": ["all"]},
    )
    assert cleaned["cleaning_applied"] is True
    assert cleaned["version_number"] >= 2
    assert cleaned["remaining_missing_total"] == 0
    v2_id = cleaned["dataset_version_id"]

    modeled = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "model_dataset",
        {"target_column": "amount", "clusters": 3, "dataset_version_id": v2_id},
    )
    assert modeled["target_column"] == "amount"
    assert modeled["metrics"]["test_rows"] >= 1
    assert len(modeled["top_drivers"]) >= 1
    assert len(modeled["segments"]) >= 2
    assert len(modeled["insights"]) >= 1

    # Already-clean v2 skips redundant cleaning while still executing EDA, modeling, and insights
    pipeline_clean = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "run_full_pipeline",
        {},
    )
    assert pipeline_clean["pipeline_completed"] is True
    assert pipeline_clean["cleaning"]["cleaning_applied"] is False
    assert pipeline_clean["cleaning"]["remaining_missing_total"] == 0
    assert len(pipeline_clean["insights"]) >= 1

    # Running full pipeline from raw v1 cleans, models, and generates insights into v3
    pipeline_raw = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "run_full_pipeline",
        {"dataset_version_id": v1_id},
    )
    assert pipeline_raw["pipeline_completed"] is True
    assert pipeline_raw["cleaning"]["cleaning_applied"] is True
    assert pipeline_raw["cleaning"]["remaining_missing_total"] == 0
    assert len(pipeline_raw["insights"]) >= 2


def test_statistics_insights_sql_and_dashboard_agents(client, auth_headers, db):
    csv_body = (
        "tx_date,region,category,amount,cost\n"
        "2025-01-01,North,Software,1000,300\n"
        "2025-01-02,South,Services,2200,700\n"
        "2025-01-03,North,Software,1400,450\n"
        "2025-02-01,East,Services,3000,900\n"
        "2025-02-02,South,Hardware,2600,850\n"
        "2025-02-03,North,Services,1200,380\n"
        "2025-03-01,East,Software,3500,1100\n"
        "2025-03-02,South,Hardware,2800,920\n"
    )
    upload = client.post(
        "/api/v1/datasets/upload",
        headers=auth_headers,
        files={"file": ("agents_suite.csv", csv_body, "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["id"]
    user = db.query(User).filter(User.email == "analyst@example.com").first()

    # Statistics Agent: summary + ANOVA + correlation significance + chi-square
    stat_sum = execute_analytical_tool(
        db, user, dataset_id, "run_statistical_test", {"test_type": "summary", "column": "amount"}
    )
    assert stat_sum["columns"][0]["column"] == "amount"
    assert stat_sum["columns"][0]["p95"] > stat_sum["columns"][0]["median"]

    anova = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "run_statistical_test",
        {"test_type": "group_comparison", "column": "region", "secondary_column": "amount"},
    )
    assert anova["test_type"] == "one_way_anova"
    assert 0.0 <= anova["p_value"] <= 1.0

    corr_sig = execute_analytical_tool(
        db,
        user,
        dataset_id,
        "run_statistical_test",
        {"test_type": "correlation", "column": "amount", "secondary_column": "cost"},
    )
    assert corr_sig["pearson_r"] > 0.9

    chi2 = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/statistics",
        headers=auth_headers,
        params={"test_type": "chi_square", "column": "region", "secondary_column": "category"},
    )
    assert chi2.status_code == 200
    assert "chi2_statistic" in chi2.json()

    # Insight Agent
    insights = client.post(f"/api/v1/datasets/{dataset_id}/analysis/insights", headers=auth_headers)
    assert insights.status_code == 200
    assert insights.json()["insight_count"] >= 2

    # SQL Query Agent: valid SELECT succeeds; destructive SQL is rejected cleanly
    sql_ok = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/sql",
        headers=auth_headers,
        json={"sql": "SELECT region, ROUND(SUM(amount), 2) AS total_amt FROM dataset GROUP BY region ORDER BY total_amt DESC"},
    )
    assert sql_ok.status_code == 200
    assert len(sql_ok.json()["rows"]) == 3

    sql_bad = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/sql",
        headers=auth_headers,
        json={"sql": "DROP TABLE dataset"},
    )
    assert sql_bad.status_code == 400

    sql_read_file = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/sql",
        headers=auth_headers,
        json={"sql": "SELECT * FROM read_csv('/etc/passwd')"},
    )
    assert sql_read_file.status_code == 400

    # Dashboard Agent
    dash = client.post(f"/api/v1/datasets/{dataset_id}/analysis/dashboard", headers=auth_headers)
    assert dash.status_code == 200, dash.text
    dash_body = dash.json()
    assert dash_body["dashboard_generated"] is True
    assert len(dash_body["kpis"]) >= 3
    assert len(dash_body["charts"]) >= 2
    assert isinstance(dash_body.get("data_quality_score"), float)
    assert len(dash_body.get("top_performers", [])) >= 1
    assert dash_body.get("forecast_summary") is not None

    # Profiling Quality Score + Upgraded EDA + Forecasting + Insights Recommendations + Report Bundle
    prof = client.get(f"/api/v1/datasets/{dataset_id}/profile", headers=auth_headers)
    assert prof.status_code == 200
    prof_body = prof.json()
    assert 0.0 <= prof_body["data_quality_score"] <= 100.0
    assert prof_body["completeness_percentage"] == 100.0
    assert prof_body["columns"][0]["cardinality"] in {"low", "medium", "high", "unique_identifier", "constant"}

    eda = client.get(f"/api/v1/datasets/{dataset_id}/eda", headers=auth_headers)
    assert eda.status_code == 200
    eda_body = eda.json()
    assert len(eda_body["numerical_analysis"]) >= 1
    assert "percentiles" in eda_body["numerical_analysis"][0]
    assert len(eda_body["time_series_analysis"]) >= 1

    fc = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/forecast",
        headers=auth_headers,
        params={"metric_column": "amount", "periods": 3},
    )
    assert fc.status_code == 200
    assert fc.json()["forecast_generated"] is True
    assert len(fc.json()["forecast"]) == 3

    fc_tool = execute_analytical_tool(
        db, user, dataset_id, "forecast_metric", {"metric_column": "amount", "periods": 2}
    )
    assert len(fc_tool["forecast"]) == 2

    ins_body = insights.json()
    assert "executive_summary" in ins_body
    assert isinstance(ins_body.get("recommendations"), list)

    pdf_rep = client.post(f"/api/v1/datasets/{dataset_id}/reports?format=pdf", headers=auth_headers)
    assert pdf_rep.status_code == 200
    pdf_dl = client.get(pdf_rep.json()["download_url"], headers=auth_headers)
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF")

    xlsx_rep = client.post(f"/api/v1/datasets/{dataset_id}/reports?format=xlsx", headers=auth_headers)
    assert xlsx_rep.status_code == 200
    xlsx_dl = client.get(xlsx_rep.json()["download_url"], headers=auth_headers)
    assert xlsx_dl.status_code == 200
    assert xlsx_dl.content.startswith(b"PK")

    # Filtered Power BI Dashboard slicers + Power BI Pack ZIP export
    filtered_dash = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/dashboard",
        headers=auth_headers,
        json={
            "filters": {"region": ["North", "South"]},
            "date_column": "tx_date",
            "start_date": "2025-01-01",
            "end_date": "2025-02-28",
        },
    )
    assert filtered_dash.status_code == 200
    f_body = filtered_dash.json()
    assert f_body["filtered_row_count"] < f_body["total_row_count"]
    assert len(f_body["available_slicers"]["category_slicers"]) >= 1

    empty_dash = client.post(
        f"/api/v1/datasets/{dataset_id}/analysis/dashboard",
        headers=auth_headers,
        json={"filters": {"region": ["NonExistentRegion"]}},
    )
    assert empty_dash.status_code == 200
    assert empty_dash.json()["filtered_row_count"] == 0

    pbi_rep = client.post(f"/api/v1/datasets/{dataset_id}/reports?format=pbi_pack", headers=auth_headers)
    assert pbi_rep.status_code == 200
    pbi_dl = client.get(pbi_rep.json()["download_url"], headers=auth_headers)
    assert pbi_dl.status_code == 200
    assert pbi_dl.content.startswith(b"PK")
