# Derives ranked, explainable business insights from profiling and analytics.

import json
from typing import Any

import pandas as pd

from app.analytics.engine import eda_summary
from app.analytics.forecasting import forecast_metric
from app.analytics.profiling import profile_dataframe
from app.analytics.statistics import distribution_summary


def _try_ai_business_narrative(facts: dict[str, Any]) -> dict[str, Any] | None:
    """Optionally use Gemini (or configured Ollama) to translate verified analytical facts into plain business prose."""
    # AI may rewrite verified facts, but failure leaves the deterministic narrative intact.
    try:
        from app.ai.gemini_service import generate_plain_json, is_ai_configured

        if not is_ai_configured():
            return None
        prompt = (
            "You are a Senior Business Data Analyst writing for non-technical executives. "
            "Given ONLY these verified dataset metrics and findings (never invent numbers), return a compact JSON object "
            "with exact keys: `executive_summary` (string, 2-3 clear sentences), `business_risks` (array of 2-3 short strings), "
            "`opportunities` (array of 2-3 short strings), `growth_areas` (array of 1-3 short strings). "
            "Use everyday business language.\nFacts:\n"
            f"{json.dumps(facts, ensure_ascii=True)}"
        )
        parsed = generate_plain_json(prompt, timeout_seconds=12)
        if isinstance(parsed, dict) and isinstance(parsed.get("executive_summary"), str):
            return parsed
    except Exception:
        return None
    return None


def generate_dataset_insights(
    frame: pd.DataFrame,
    max_insights: int = 8,
    include_ai: bool = True,
) -> dict[str, Any]:
    """Discover verified insights, business categories (risks/opportunities/patterns/growth), and actionable recommendations."""
    # Start from the quality profile, then add ranked findings without inventing values.
    profile = profile_dataframe(frame)
    row_count = profile["row_count"]
    col_count = profile["column_count"]
    duplicates = profile["duplicate_row_count"]
    quality_score = profile.get("data_quality_score", 100.0)
    quality_grade = profile.get("quality_grade", "Good")

    findings: list[dict[str, Any]] = []
    recommendations: list[dict[str, Any]] = []
    business_risks: list[str] = []
    opportunities: list[str] = []
    patterns: list[str] = []
    growth_areas: list[str] = []

    if row_count == 0:
        return {
            "insight_count": 1,
            "structured_insights": [
                {
                    "title": "Empty Dataset",
                    "category": "quality",
                    "severity": "high",
                    "detail": "The active dataset version contains 0 rows.",
                }
            ],
            "insights": ["The active dataset version contains 0 rows."],
            "recommendations": [],
            "executive_summary": "The active dataset is currently empty; upload a non-empty CSV or Excel file to begin analysis.",
            "dataset_overview": "0 rows × 0 columns.",
            "key_findings": ["Dataset has 0 records."],
            "business_risks": ["No operational data available for decision making."],
            "opportunities": [],
            "patterns": [],
            "growth_areas": [],
            "ai_enhanced": False,
        }

    # 1. Missing values and overall data quality.
    missing_cols = sorted(
        [c for c in profile["columns"] if c["missing_count"] > 0],
        key=lambda item: item["missing_count"],
        reverse=True,
    )
    if missing_cols:
        worst = missing_cols[0]
        detail = (
            f"{len(missing_cols)} of {col_count} columns have missing values (Data Quality Score: {quality_score}/100 - {quality_grade}); "
            f"'{worst['name']}' is highest with {worst['missing_count']:,} gaps ({worst['missing_percent']:.1f}%)."
        )
        findings.append({
            "title": "Missing Value Concentration",
            "category": "quality",
            "severity": "high" if worst["missing_percent"] >= 10 else "medium",
            "detail": detail,
        })
        business_risks.append(detail)
        recommendations.append({
            "finding": f"Missing values across {len(missing_cols)} column(s), led by '{worst['name']}'.",
            "recommendation": "Run automated data cleaning (mode/median imputation and type normalization) before reporting totals or training models.",
            "expected_benefit": "Prevents distorted averages, dropped records, and inaccurate executive KPIs.",
            "priority": "High" if worst["missing_percent"] >= 10 else "Medium",
            "estimated_impact": f"Restores 100% completeness across {row_count:,} records.",
        })
    else:
        detail = f"All {col_count} columns across {row_count:,} rows have 0 missing values (Data Quality Score: {quality_score}/100)."
        findings.append({
            "title": "High Data Completeness",
            "category": "quality",
            "severity": "info",
            "detail": detail,
        })

    # 2. Duplicate exposure.
    if duplicates > 0:
        dup_pct = duplicates / row_count * 100.0
        detail = f"{duplicates:,} duplicate rows ({dup_pct:.2f}% of records) inflate totals and bias counts."
        findings.append({
            "title": "Duplicate Rows Detected",
            "category": "quality",
            "severity": "medium",
            "detail": detail,
        })
        business_risks.append(detail)
        recommendations.append({
            "finding": f"{duplicates:,} duplicate rows detected ({dup_pct:.2f}%).",
            "recommendation": "Deduplicate exact repeat records and verify upstream export keys.",
            "expected_benefit": "Eliminates double-counting in revenue, volume, and customer totals.",
            "priority": "High" if dup_pct >= 2.0 else "Medium",
            "estimated_impact": f"Corrects baseline metrics across {dup_pct:.1f}% of rows.",
        })

    # 3. Numeric outliers and distribution skew.
    outlier_cols = sorted(
        [c for c in profile["columns"] if (c.get("potential_outlier_count") or 0) > 0],
        key=lambda item: item.get("potential_outlier_count", 0),
        reverse=True,
    )
    if outlier_cols:
        top_out = outlier_cols[0]
        out_cnt = int(top_out["potential_outlier_count"])
        out_pct = out_cnt / row_count * 100.0
        detail = (
            f"'{top_out['name']}' contains {out_cnt:,} statistical outlier records ({out_pct:.1f}% of rows); "
            f"typical median is {top_out['statistics'].get('median', 0):,.2f} vs mean {top_out['statistics'].get('mean', 0):,.2f}."
        )
        findings.append({
            "title": "High-Value Outliers Present",
            "category": "anomaly",
            "severity": "medium" if out_pct > 5 else "info",
            "detail": detail,
        })
        patterns.append(detail)
        recommendations.append({
            "finding": f"{out_cnt:,} outliers in '{top_out['name']}' skew average figures above the median.",
            "recommendation": f"Use median benchmarks alongside averages for '{top_out['name']}' and audit top extreme transactions separately.",
            "expected_benefit": "Avoids setting unrealistic targets skewed by rare extreme events.",
            "priority": "Medium",
            "estimated_impact": "Improves forecasting stability and segment budgeting.",
        })

    try:
        dist = distribution_summary(frame)
        skewed = [c for c in dist["columns"] if abs(c["skewness"]) >= 1.0]
        if skewed:
            top_skew = max(skewed, key=lambda c: abs(c["skewness"]))
            detail = (
                f"'{top_skew['column']}' is {top_skew['shape']} (skewness={top_skew['skewness']:.2f}), "
                f"with 95th percentile reaching {top_skew['p95']:,.2f}."
            )
            findings.append({
                "title": "Asymmetric Value Distribution",
                "category": "statistics",
                "severity": "info",
                "detail": detail,
            })
            patterns.append(detail)
    except ValueError:
        pass

    # 4. Relationship and correlation discovery.
    best_pair: tuple[str, str, float] | None = None
    corr_map = profile.get("correlations") or {}
    for col_a, nested in corr_map.items():
        for col_b, val in nested.items():
            if col_a >= col_b:
                continue
            if best_pair is None or abs(val) > abs(best_pair[2]):
                best_pair = (col_a, col_b, float(val))
    if best_pair and abs(best_pair[2]) >= 0.3:
        direction = "positive" if best_pair[2] >= 0 else "negative"
        detail = (
            f"'{best_pair[0]}' and '{best_pair[1]}' move together with a strong {direction} relationship (r={best_pair[2]:.3f})."
        )
        findings.append({
            "title": "Key Metric Driver Relationship",
            "category": "relationship",
            "severity": "info",
            "detail": detail,
        })
        patterns.append(detail)
        opportunities.append(
            f"Leverage '{best_pair[0]}' as a leading indicator when planning or optimizing '{best_pair[1]}'."
        )

    # 5. Category concentration and growth recommendations.
    cat_cols = [
        c for c in profile["columns"]
        if c["name"] not in profile["numeric_columns"] and 2 <= c["unique_count"] <= 30 and c.get("frequent_values")
    ]
    if cat_cols:
        best_cat = None
        best_share = 0.0
        for col in cat_cols[:6]:
            top_entry = col["frequent_values"][0]
            share = top_entry["count"] / row_count * 100.0
            if share > best_share:
                best_share = share
                best_cat = (col["name"], top_entry["value"], top_entry["count"], col["unique_count"])
        if best_cat and best_share >= 25.0:
            detail = (
                f"In '{best_cat[0]}', '{best_cat[1]}' drives {best_share:.1f}% of volume "
                f"({best_cat[2]:,} of {row_count:,} records across {best_cat[3]} segments)."
            )
            findings.append({
                "title": "Segment Concentration",
                "category": "distribution",
                "severity": "medium" if best_share >= 45.0 else "info",
                "detail": detail,
            })
            if best_share >= 45.0:
                business_risks.append(f"High dependence on '{best_cat[1]}' in '{best_cat[0]}' ({best_share:.1f}% share).")
                recommendations.append({
                    "finding": f"Heavy concentration in '{best_cat[0]}={best_cat[1]}' ({best_share:.1f}% share).",
                    "recommendation": f"Diversify growth initiatives across under-represented '{best_cat[0]}' segments while defending '{best_cat[1]}'.",
                    "expected_benefit": "Reduces single-segment dependency risk and unlocks balanced revenue expansion.",
                    "priority": "High",
                    "estimated_impact": "Lower revenue volatility across segments.",
                })
            else:
                opportunities.append(
                    f"Expand top-performing '{best_cat[0]}' segment '{best_cat[1]}' ({best_share:.1f}% share) to secondary segments."
                )

    # 6. Time-series and trend growth detection.
    try:
        fc = forecast_metric(frame, periods=3)
        growth = fc["growth_rate_percent"]
        trend_dir = fc["trend_direction"]
        metric_name = fc["metric_column"]
        trend_detail = (
            f"'{metric_name}' shows a {trend_dir} trend ({growth:+.1f}% overall change), "
            f"projecting {fc['forecast'][0]['predicted']:,.2f} in {fc['forecast'][0]['period']}."
        )
        findings.append({
            "title": "Performance Trajectory & Forecast",
            "category": "forecast",
            "severity": "medium" if trend_dir == "downward" else "info",
            "detail": trend_detail,
        })
        if trend_dir == "downward":
            business_risks.append(trend_detail)
            recommendations.append({
                "finding": f"'{metric_name}' is trending downward ({growth:+.1f}%).",
                "recommendation": f"Investigate segment drops and cost/fee drivers impacting '{metric_name}' over recent periods.",
                "expected_benefit": "Arrests negative trajectory before next quarter targets are missed.",
                "priority": "High",
                "estimated_impact": "Stabilizes recurring KPI performance.",
            })
        else:
            growth_areas.append(trend_detail)
    except Exception:
        pass

    if not growth_areas:
        eda_info = eda_summary(frame)
        if eda_info.get("categorical_analysis"):
            first_cat = eda_info["categorical_analysis"][0]
            if len(first_cat["top_categories"]) >= 2:
                second = first_cat["top_categories"][1]
                growth_areas.append(
                    f"Mid-tier segment '{second['value']}' in '{first_cat['column']}' ({second['share_percent']}% share) offers room for expansion."
                )

    if not opportunities and profile["numeric_columns"]:
        opportunities.append(
            f"Track {profile['numeric_columns'][0]} across clean segment splits to pinpoint high-margin cohorts."
        )

    dataset_overview = (
        f"{row_count:,} records across {col_count} columns "
        f"({len(profile['numeric_columns'])} numeric), Data Quality Score {quality_score}/100 ({quality_grade})."
    )
    default_exec_summary = (
        f"This dataset covers {row_count:,} rows and {col_count} columns with a Data Quality Score of "
        f"{quality_score}/100 ({quality_grade}). "
        + (findings[0]["detail"] if findings else "")
    )

    # Gemini/Ollama can improve wording only after deterministic facts are assembled.
    ai_enhanced = False
    executive_summary = default_exec_summary
    if include_ai:
        ai_payload = _try_ai_business_narrative({
            "overview": dataset_overview,
            "quality_score": quality_score,
            "findings": [f["detail"] for f in findings[:6]],
            "risks": business_risks[:3],
            "growth": growth_areas[:3],
        })
        if ai_payload:
            ai_enhanced = True
            executive_summary = ai_payload.get("executive_summary", default_exec_summary)
            if isinstance(ai_payload.get("business_risks"), list) and ai_payload["business_risks"]:
                business_risks = [str(x) for x in ai_payload["business_risks"][:4]]
            if isinstance(ai_payload.get("opportunities"), list) and ai_payload["opportunities"]:
                opportunities = [str(x) for x in ai_payload["opportunities"][:4]]
            if isinstance(ai_payload.get("growth_areas"), list) and ai_payload["growth_areas"]:
                growth_areas = [str(x) for x in ai_payload["growth_areas"][:4]]

    capped_findings = findings[: max(1, max_insights)]
    return {
        "insight_count": len(capped_findings),
        "structured_insights": capped_findings,
        "insights": [item["detail"] for item in capped_findings],
        "executive_summary": executive_summary,
        "dataset_overview": dataset_overview,
        "key_findings": [item["detail"] for item in capped_findings],
        "business_risks": business_risks,
        "opportunities": opportunities,
        "patterns": patterns,
        "growth_areas": growth_areas,
        "recommendations": recommendations,
        "ai_enhanced": ai_enhanced,
        "dataset_summary": {
            "row_count": row_count,
            "column_count": col_count,
            "duplicate_row_count": duplicates,
            "columns_with_missing": len(missing_cols),
            "data_quality_score": quality_score,
            "quality_grade": quality_grade,
        },
    }
