# Builds Excel and PDF reports from verified dataset analysis results.

import json
from io import BytesIO
from textwrap import wrap
from typing import Any
from zipfile import ZIP_DEFLATED, ZipFile

import pandas as pd
from openpyxl import Workbook
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.analytics.dashboard_agent import build_executive_dashboard
from app.analytics.engine import eda_summary
from app.analytics.forecasting import forecast_metric
from app.analytics.insights import generate_dataset_insights
from app.models.models import Dataset, DatasetVersion


def _build_report_bundle(
    profile: dict[str, Any],
    frame: pd.DataFrame | None = None,
) -> dict[str, Any]:
    # Assemble reusable EDA, insights, forecast, and dashboard data for both formats.
    if frame is None or frame.empty:
        return {
            "eda": {"dataset": profile, "numerical_analysis": [], "categorical_analysis": []},
            "insights": {
                "executive_summary": f"Dataset overview across {profile.get('row_count', 0):,} rows and {profile.get('column_count', 0)} columns.",
                "dataset_overview": f"Rows: {profile.get('row_count', 0):,}, Columns: {profile.get('column_count', 0)}, Data Quality Score: {profile.get('data_quality_score', 'N/A')}/100",
                "key_findings": [],
                "business_risks": [],
                "opportunities": [],
                "patterns": [],
                "growth_areas": [],
                "recommendations": [],
            },
            "forecast": None,
            "dashboard": None,
        }

    eda = eda_summary(frame)
    insights = generate_dataset_insights(frame, max_insights=8, include_ai=False)
    try:
        forecast = forecast_metric(frame, periods=3)
    except Exception:
        forecast = None
    try:
        dashboard = build_executive_dashboard(frame)
    except Exception:
        dashboard = None

    return {
        "eda": eda,
        "insights": insights,
        "forecast": forecast,
        "dashboard": dashboard,
    }


def generate_excel_report(
    dataset: Dataset,
    version: DatasetVersion,
    profile: dict[str, Any],
    frame: pd.DataFrame | None = None,
) -> bytes:
    """Generate a multi-sheet executive Excel workbook covering Overview, Data Quality, EDA, Recommendations, and Forecast."""
    # Keep the workbook focused on verified profile and analysis outputs.
    bundle = _build_report_bundle(profile, frame=frame)
    workbook = Workbook()

    overview = workbook.active
    overview.title = "Overview"
    overview.append(["Dataset", dataset.name])
    overview.append(["Dataset version", f"v{version.version_number} ({version.kind})"])
    overview.append(["Version ID", str(version.id)])
    overview.append(["Rows", version.row_count])
    overview.append(["Columns", version.column_count])
    overview.append(["Data Quality Score (0-100)", profile.get("data_quality_score", "N/A")])
    overview.append(["Quality Grade", profile.get("quality_grade", "N/A")])
    overview.append(["Missing %", profile.get("missing_percentage", 0)])
    overview.append(["Duplicate %", profile.get("duplicate_percentage", 0)])
    overview.append(["Executive Summary", bundle["insights"].get("executive_summary", "")])
    overview.append(["Generated", dataset.updated_at.isoformat() if dataset.updated_at else ""])

    quality = workbook.create_sheet("Data Quality")
    quality.append([
        "Column",
        "Type",
        "Cardinality",
        "Missing",
        "Missing %",
        "Completeness %",
        "Unique",
        "Potential Outliers",
        "Validation Issue",
    ])
    for column in profile.get("columns", []):
        quality.append([
            column["name"],
            column["dtype"],
            column.get("cardinality", ""),
            column["missing_count"],
            column["missing_percent"],
            column.get("completeness_percent", ""),
            column["unique_count"],
            column.get("potential_outlier_count", ""),
            (column.get("type_validation") or {}).get("issue") or "Valid",
        ])

    num_stats = bundle["eda"].get("numerical_analysis") or []
    if num_stats:
        eda_sheet = workbook.create_sheet("EDA Statistics")
        eda_sheet.append(["Column", "Mean", "Median", "Mode", "Std Dev", "Variance", "P25", "P75", "P95"])
        for row in num_stats:
            pct = row.get("percentiles") or {}
            eda_sheet.append([
                row["column"],
                row["mean"],
                row["median"],
                row.get("mode", ""),
                row["std"],
                row["variance"],
                pct.get("p25", ""),
                pct.get("p75", ""),
                pct.get("p95", ""),
            ])

    rec_sheet = workbook.create_sheet("Insights & Recommendations")
    rec_sheet.append(["Category", "Finding / Insight", "Recommendation", "Priority", "Expected Impact"])
    for ins in bundle["insights"].get("key_findings", []):
        rec_sheet.append(["Key Finding", ins, "", "", ""])
    for rec in bundle["insights"].get("recommendations", []):
        rec_sheet.append([
            "Recommendation",
            rec.get("finding", ""),
            rec.get("recommendation", ""),
            rec.get("priority", ""),
            rec.get("estimated_impact", ""),
        ])

    forecast = bundle.get("forecast")
    if forecast:
        fc_sheet = workbook.create_sheet("Forecast")
        fc_sheet.append(["Metric", forecast["metric_column"], "Trend", forecast["trend_direction"], "Growth %", forecast["growth_rate_percent"]])
        fc_sheet.append(["Period", "Predicted Value", "Lower Bound", "Upper Bound"])
        for row in forecast.get("forecast", []):
            fc_sheet.append([row["period"], row["predicted"], row["lower_bound"], row["upper_bound"]])

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


class _PdfBuilder:
    """Helper to write wrapped multi-page executive PDF reports with section headers and simple bar charts."""

    @staticmethod
    def _pdf_safe(text: str) -> str:
        # Helvetica uses WinAnsi/Latin-1; normalize common Unicode glyphs so PDFs avoid fallback boxes.
        replacements = {
            "\u2014": "--",
            "\u2013": "-",
            "\u2026": "...",
            "\u2192": "->",
            "\u2018": "'",
            "\u2019": "'",
            "\u201c": '"',
            "\u201d": '"',
        }
        cleaned = str(text)
        for src, dst in replacements.items():
            cleaned = cleaned.replace(src, dst)
        return cleaned.encode("latin-1", errors="replace").decode("latin-1")

    def __init__(self, output: BytesIO, title: str):
        self.pdf = canvas.Canvas(output, pagesize=letter)
        self.pdf.setTitle(self._pdf_safe(title))
        self.width, self.height = letter
        self.margin = 54
        self.y = self.height - 54

    def _ensure_space(self, needed: float = 24.0) -> None:
        # Start a new page before drawing content below the printable margin.
        if self.y - needed < 54:
            self.pdf.showPage()
            self.y = self.height - 54

    def section(self, heading: str) -> None:
        # Draw a consistent section heading and separator line.
        self._ensure_space(36)
        self.y -= 8
        self.pdf.setFillColor(colors.HexColor("#1e1b4b"))
        self.pdf.setFont("Helvetica-Bold", 12)
        self.pdf.drawString(self.margin, self.y, self._pdf_safe(heading))
        self.y -= 4
        self.pdf.setStrokeColor(colors.HexColor("#c7d2fe"))
        self.pdf.line(self.margin, self.y, self.width - self.margin, self.y)
        self.y -= 14
        self.pdf.setFillColor(colors.HexColor("#1e293b"))

    def paragraph(self, text: str, bullet: bool = False) -> None:
        # Wrap long business text so it fits within the PDF page width.
        if not text:
            return
        self.pdf.setFont("Helvetica", 9.5)
        lines = wrap(self._pdf_safe(text), width=92) or [""]
        for idx, line in enumerate(lines):
            self._ensure_space(14)
            prefix = "• " if bullet and idx == 0 else ("  " if bullet else "")
            self.pdf.drawString(self.margin, self.y, f"{prefix}{line}")
            self.y -= 13

    def bar_chart(self, title: str, rows: list[dict[str, Any]]) -> None:
        # Render a compact top-six horizontal bar chart when dashboard data supports it.
        if not rows:
            return
        chart_rows = rows[:6]
        self._ensure_space(40 + len(chart_rows) * 18)
        self.pdf.setFont("Helvetica-Bold", 9.5)
        self.pdf.drawString(self.margin, self.y, self._pdf_safe(title))
        self.y -= 14
        max_val = max((abs(float(r.get("value") or 0)) for r in chart_rows), default=1.0) or 1.0
        bar_max_w = 240.0
        for row in chart_rows:
            self._ensure_space(18)
            label = self._pdf_safe(str(row.get("category", "")))[:24]
            val = float(row.get("value") or 0)
            bar_w = max(4.0, (abs(val) / max_val) * bar_max_w)
            self.pdf.setFont("Helvetica", 8.5)
            self.pdf.setFillColor(colors.HexColor("#334155"))
            self.pdf.drawString(self.margin, self.y, label)
            self.pdf.setFillColor(colors.HexColor("#4f46e5"))
            self.pdf.rect(self.margin + 135, self.y - 2, bar_w, 10, stroke=0, fill=1)
            self.pdf.setFillColor(colors.HexColor("#0f172a"))
            self.pdf.drawString(self.margin + 142 + bar_w, self.y, f"{val:,.2f}")
            self.y -= 16
        self.y -= 4

    def save(self) -> None:
        self.pdf.save()


def generate_pdf_report(
    dataset: Dataset,
    version: DatasetVersion,
    profile: dict[str, Any],
    frame: pd.DataFrame | None = None,
) -> bytes:
    """Generate a structured 9-section Executive PDF Report covering quality, EDA, statistics, charts, insights, recommendations & forecast."""
    # Reuse the same verified bundle as Excel while laying it out for print.
    bundle = _build_report_bundle(profile, frame=frame)
    ins = bundle["insights"]
    eda = bundle["eda"]
    forecast = bundle.get("forecast")
    dashboard = bundle.get("dashboard")

    output = BytesIO()
    doc = _PdfBuilder(output, f"{dataset.name} executive analysis report")

    # Header
    doc.pdf.setFont("Helvetica-Bold", 16)
    doc.pdf.setFillColor(colors.HexColor("#1e1b4b"))
    doc.pdf.drawString(doc.margin, doc.y, doc._pdf_safe(f"AI Data Analyst Report: {dataset.name}"))
    doc.y -= 18
    doc.pdf.setFont("Helvetica", 9)
    doc.pdf.setFillColor(colors.HexColor("#475569"))
    doc.pdf.drawString(
        doc.margin,
        doc.y,
        f"Version: v{version.version_number} ({version.kind})   |   Rows: {version.row_count:,}   |   Columns: {version.column_count}   |   Quality Score: {profile.get('data_quality_score', 'N/A')}/100",
    )
    doc.y -= 18

    # 1. Executive Summary
    doc.section("1. Executive Summary")
    doc.paragraph(ins.get("executive_summary", ""))

    # 2. Dataset Overview
    doc.section("2. Dataset Overview")
    doc.paragraph(ins.get("dataset_overview", f"{version.row_count:,} rows × {version.column_count} columns."))
    doc.paragraph(
        f"Numeric columns ({len(profile.get('numeric_columns', []))}): "
        + (", ".join(profile.get("numeric_columns", [])[:12]) or "None")
    )

    # 3. Data Quality Assessment
    doc.section("3. Data Quality Assessment")
    doc.paragraph(
        f"Overall Data Quality Score: {profile.get('data_quality_score', 'N/A')}/100 ({profile.get('quality_grade', 'N/A')}). "
        f"Completeness: {profile.get('completeness_percentage', 100)}%, "
        f"Missing Cells: {profile.get('missing_percentage', 0)}%, "
        f"Duplicate Rows: {profile.get('duplicate_row_count', 0):,} ({profile.get('duplicate_percentage', 0)}%)."
    )
    for col in profile.get("columns", [])[:16]:
        issue = (col.get("type_validation") or {}).get("issue")
        issue_note = f" | {issue}" if issue else ""
        doc.paragraph(
            f"{col['name']} ({col['dtype']}, {col.get('cardinality', '')}): "
            f"{col['missing_count']:,} missing ({col['missing_percent']}%), {col['unique_count']:,} unique{issue_note}",
            bullet=True,
        )

    # 4. EDA Results
    doc.section("4. Exploratory Data Analysis (EDA)")
    for row in (eda.get("numerical_analysis") or [])[:8]:
        pct = row.get("percentiles") or {}
        doc.paragraph(
            f"{row['column']}: mean={row['mean']:,.2f}, median={row['median']:,.2f}, "
            f"std={row['std']:,.2f}, p25={pct.get('p25', 0):,.2f}, p75={pct.get('p75', 0):,.2f}, p95={pct.get('p95', 0):,.2f}",
            bullet=True,
        )
    for ts in (eda.get("time_series_analysis") or [])[:3]:
        doc.paragraph(
            f"Time Series ({ts['metric_column']} via {ts['date_column']}): {ts['trend_direction']} trend, "
            f"growth={ts['overall_growth_percent']:+.1f}%, peak={ts['peak_period']}, seasonality={ts['seasonality_indicator']}.",
            bullet=True,
        )

    # 5. Statistical Findings
    doc.section("5. Statistical Findings")
    rels = (eda.get("relationship_analysis") or {}).get("strong_correlations") or []
    if rels:
        for rel in rels[:5]:
            doc.paragraph(
                f"Correlation ({rel['column_a']} vs {rel['column_b']}): r={rel['correlation']:.3f} ({rel['strength']}).",
                bullet=True,
            )
    else:
        doc.paragraph("No strong bivariate numeric correlations (|r| >= 0.25) detected.")

    # 6. Visualizations
    doc.section("6. Visualizations")
    charts = (dashboard or {}).get("charts") or []
    bar_chart = next((c for c in charts if c.get("type") == "bar" and c.get("data")), None)
    if bar_chart:
        doc.bar_chart(bar_chart["title"], bar_chart["data"])
    else:
        doc.paragraph("Interactive charts available in the Workspace Canvas.")

    # 7. Business Insights
    doc.section("7. Business Insights")
    for label, key in (
        ("Key Finding", "key_findings"),
        ("Business Risk", "business_risks"),
        ("Opportunity", "opportunities"),
        ("Growth Area", "growth_areas"),
    ):
        for item in (ins.get(key) or [])[:3]:
            doc.paragraph(f"[{label}] {item}", bullet=True)

    # 8. Recommendations
    doc.section("8. Actionable Recommendations")
    recs = ins.get("recommendations") or []
    if recs:
        for rec in recs[:6]:
            doc.paragraph(
                f"[{rec.get('priority', 'Medium')} Priority] {rec.get('recommendation', '')} "
                f"(Benefit: {rec.get('expected_benefit', '')} Impact: {rec.get('estimated_impact', '')})",
                bullet=True,
            )
    else:
        doc.paragraph("Dataset metrics are well-balanced with no urgent remediation items flagged.")

    # 9. Forecasts
    doc.section("9. Forecast Summary")
    if forecast:
        doc.paragraph(forecast.get("summary", ""))
        for row in forecast.get("forecast", []):
            doc.paragraph(
                f"{row['period']}: projected {row['predicted']:,.2f} (range {row['lower_bound']:,.2f} to {row['upper_bound']:,.2f})",
                bullet=True,
            )
    else:
        doc.paragraph("Insufficient historical numeric points for linear trend forecasting.")

    doc.save()
    return output.getvalue()


def generate_powerbi_pack(
    dataset: Dataset,
    version: DatasetVersion,
    profile: dict[str, Any],
    frame: pd.DataFrame | None = None,
) -> bytes:
    """Bundle clean CSV data, verified KPI/schema JSON, and import instructions for Power BI Desktop."""
    bundle = _build_report_bundle(profile, frame=frame)
    dashboard = bundle.get("dashboard") or {}
    metadata = {
        "dataset": {
            "id": str(dataset.id),
            "name": dataset.name,
            "version_number": version.version_number,
            "kind": version.kind,
            "row_count": version.row_count,
            "column_count": version.column_count,
            "data_quality_score": profile.get("data_quality_score"),
        },
        "kpis": dashboard.get("kpis") or [],
        "available_slicers": dashboard.get("available_slicers") or {},
        "top_performers": dashboard.get("top_performers") or [],
        "forecast": bundle.get("forecast"),
        "schema_columns": [
            {"name": c["name"], "dtype": c["dtype"], "cardinality": c.get("cardinality")}
            for c in profile.get("columns", [])
        ],
    }
    readme_txt = (
        f"DataLens AI — Power BI Import Pack ({dataset.name} v{version.version_number})\n"
        "=====================================================================\n\n"
        "1. Open Microsoft Power BI Desktop.\n"
        "2. Click 'Get Data' -> 'Text/CSV' and select 'dataset_clean.csv' from this package.\n"
        "3. Open 'powerbi_schema_and_kpis.json' for verified KPI definitions, recommended slicers, and forecast benchmarks.\n"
    )
    csv_bytes = frame.to_csv(index=False).encode("utf-8") if frame is not None else b""

    output = BytesIO()
    with ZipFile(output, mode="w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("dataset_clean.csv", csv_bytes)
        archive.writestr("powerbi_schema_and_kpis.json", json.dumps(metadata, indent=2, default=str))
        archive.writestr("README_PowerBI.txt", readme_txt)
    return output.getvalue()
