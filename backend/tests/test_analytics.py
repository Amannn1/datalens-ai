# Unit tests for deterministic aggregation, profiling, and trend calculations.

import pandas as pd

from app.analytics.engine import calculate_aggregation, group_by_analysis, trend_analysis
from app.analytics.profiling import profile_dataframe


def test_known_sales_aggregations():
    frame = pd.DataFrame({
        "region": ["North", "South", "North", "West"],
        "revenue": [2000, 1500, 2800, 1000],
        "order_date": ["2026-01-05", "2026-01-08", "2026-02-03", "2026-02-20"],
    })

    assert calculate_aggregation(frame, "revenue", "sum")["value"] == 7300
    assert calculate_aggregation(frame, "revenue", "mean")["value"] == 1825
    grouped = group_by_analysis(frame, "region", "revenue", "sum")
    north = next(row["value"] for row in grouped["rows"] if row["category"] == "North")
    assert north == 4800
    trend = trend_analysis(frame, "order_date", "revenue", "sum")
    assert sum(row["value"] for row in trend["rows"]) == 7300


def test_profile_has_expected_counts():
    frame = pd.DataFrame({"a": [1, 2, None], "b": ["x", "x", "y"]})
    profile = profile_dataframe(frame)
    assert profile["row_count"] == 3
    assert profile["column_count"] == 2
    assert profile["columns"][0]["missing_count"] == 1


def test_edge_cases_duplicate_columns_inf_and_crlf_sql():
    import json
    import numpy as np
    from app.analytics.profiling import clean_column_names
    from app.analytics.sql_agent import run_sql_query

    dup = clean_column_names(pd.DataFrame([[1, 2], [3, 4]], columns=["Sales Amount", "sales_amount"]))
    assert list(dup.columns) == ["sales_amount", "sales_amount_2"]

    inf_df = pd.DataFrame({"a": [1.0, np.inf, 3.0], "b": [2.0, 4.0, 6.0], "cat": ["x", "y", "x"]})
    inf_profile = profile_dataframe(inf_df)
    json.dumps(inf_profile, allow_nan=False)

    counted = group_by_analysis(inf_df, "cat", "cat", operation="count")
    assert sum(row["value"] for row in counted["rows"]) == 3.0

    sql_res = run_sql_query(pd.DataFrame({"x": [1, 2]}), "SELECT\r\n\tx FROM dataset")
    assert sql_res["row_count"] == 2
