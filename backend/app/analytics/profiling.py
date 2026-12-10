# Reads and profiles uploaded tabular data without mutating source files.

from io import BytesIO
import re
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_numeric_dtype


_CURRENCY_NUM_RE = re.compile(r"[,$€£¥₹\s]")


def read_csv(content: bytes, delimiter: str | None = None) -> pd.DataFrame:
    # Try common encodings so uploads from spreadsheet tools remain readable.
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin1"):
        try:
            if delimiter:
                return pd.read_csv(BytesIO(content), encoding=encoding, sep=delimiter)
            return pd.read_csv(BytesIO(content), encoding=encoding)
        except UnicodeDecodeError:
            continue
        except pd.errors.EmptyDataError:
            raise ValueError("CSV file is empty")
    raise ValueError("Unable to decode CSV content")


def read_excel(content: bytes, worksheet: str | None = None) -> pd.DataFrame:
    # Select the requested worksheet or the first sheet when none was supplied.
    try:
        with pd.ExcelFile(BytesIO(content), engine="openpyxl") as excel:
            sheet = worksheet if worksheet in excel.sheet_names else (excel.sheet_names[0] if not worksheet else None)
            if sheet is None:
                raise ValueError("Requested worksheet does not exist")
            return pd.read_excel(excel, sheet_name=sheet)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Invalid or unsupported XLSX content") from exc


def clean_column_names(frame: pd.DataFrame) -> pd.DataFrame:
    # Normalize and deduplicate labels once at ingestion so frame[col] always resolves to a Series.
    frame = frame.copy()
    normalized: list[str] = []
    seen: dict[str, int] = {}
    for idx, column in enumerate(frame.columns, start=1):
        base = str(column).strip().lower().replace(" ", "_").replace("-", "_") or f"column_{idx}"
        count = seen.get(base, 0) + 1
        seen[base] = count
        normalized.append(base if count == 1 else f"{base}_{count}")
    frame.columns = normalized
    return frame


def dataframe_preview(frame: pd.DataFrame, limit: int = 50) -> dict[str, Any]:
    # Convert missing values to JSON-safe nulls for the preview response.
    preview = frame.head(limit).replace({np.nan: None, pd.NA: None})
    return {
        "columns": [{"name": str(name), "dtype": str(frame[name].dtype)} for name in frame.columns],
        "rows": preview.to_dict(orient="records"),
    }


def _cardinality_tier(unique_count: int, row_count: int) -> str:
    # Categorize columns for UI guidance without exposing every unique value.
    if row_count <= 0:
        return "empty"
    ratio = unique_count / row_count
    if unique_count <= 1:
        return "constant"
    if ratio >= 0.95 and row_count >= 10:
        return "unique_identifier"
    if unique_count <= 15:
        return "low"
    if ratio <= 0.35:
        return "medium"
    return "high"


def _validate_object_type(series: pd.Series) -> dict[str, Any]:
    # Identify numeric or date values that are currently stored as text.
    non_null = series.dropna()
    if non_null.empty:
        return {"status": "empty", "issue": None}
    stripped = non_null.astype(str).str.strip().str.replace(_CURRENCY_NUM_RE, "", regex=True)
    numeric_parsed = pd.to_numeric(stripped, errors="coerce")
    num_ratio = float(numeric_parsed.notna().sum()) / float(len(non_null))
    if 0.65 <= num_ratio < 1.0:
        return {
            "status": "mixed_numeric_text",
            "issue": f"Numeric values formatted as text ({int(num_ratio * 100)}% parseable)",
        }
    if num_ratio == 1.0:
        return {"status": "numeric_stored_as_text", "issue": "Numeric column stored as text/currency"}
    if any(tok in str(series.name).lower() for tok in ("date", "time", "created", "updated")):
        parsed_dates = pd.to_datetime(non_null, errors="coerce", format="mixed")
        date_ratio = float(parsed_dates.notna().sum()) / float(len(non_null))
        if date_ratio >= 0.65:
            return {"status": "date_stored_as_text", "issue": "Date strings require normalization"}
    return {"status": "valid", "issue": None}


def profile_dataframe(frame: pd.DataFrame) -> dict[str, Any]:
    """Compute comprehensive dataset quality profile, 0-100 health score, cardinality, and distribution metrics."""
    # Build per-column quality facts used by cleaning, EDA, reports, and AI tools.
    row_count = len(frame)
    col_count = len(frame.columns)
    duplicate_count = int(frame.duplicated().sum()) if row_count else 0
    duplicate_percentage = round((duplicate_count / row_count * 100.0) if row_count else 0.0, 2)

    columns: list[dict[str, Any]] = []
    total_missing_cells = 0
    type_issue_count = 0
    total_outliers = 0

    for name in frame.columns:
        # Numeric columns receive statistics/outlier facts; text columns receive type and frequency checks.
        series = frame[name]
        missing_count = int(series.isna().sum())
        total_missing_cells += missing_count
        missing_percent = round((missing_count / row_count * 100.0) if row_count else 0.0, 2)
        completeness = round(100.0 - missing_percent, 2)
        unique_count = int(series.nunique(dropna=True))

        entry: dict[str, Any] = {
            "name": str(name),
            "dtype": str(series.dtype),
            "missing_count": missing_count,
            "missing_percent": missing_percent,
            "completeness_percent": completeness,
            "unique_count": unique_count,
            "unique_ratio": round((unique_count / row_count) if row_count else 0.0, 4),
            "cardinality": _cardinality_tier(unique_count, row_count),
        }

        if is_numeric_dtype(series):
            entry["type_validation"] = {"status": "valid", "issue": None}
            numeric = pd.to_numeric(series, errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
            if not numeric.empty:
                q1 = float(numeric.quantile(0.25))
                q3 = float(numeric.quantile(0.75))
                iqr = q3 - q1
                outlier_mask = (numeric < q1 - 1.5 * iqr) | (numeric > q3 + 1.5 * iqr)
                outlier_cnt = int(outlier_mask.sum())
                total_outliers += outlier_cnt
                mode_series = numeric.mode(dropna=True)
                skew_val = float(numeric.skew()) if len(numeric) >= 3 else 0.0
                entry["statistics"] = {
                    "count": int(numeric.count()),
                    "sum": float(numeric.sum()),
                    "mean": float(numeric.mean()),
                    "median": float(numeric.median()),
                    "mode": float(mode_series.iloc[0]) if not mode_series.empty else None,
                    "min": float(numeric.min()),
                    "max": float(numeric.max()),
                    "std": float(numeric.std()) if len(numeric) > 1 else 0.0,
                    "variance": float(numeric.var()) if len(numeric) > 1 else 0.0,
                    "q1": q1,
                    "q3": q3,
                    "p95": float(numeric.quantile(0.95)),
                    "skewness": round(skew_val, 3) if np.isfinite(skew_val) else 0.0,
                }
                entry["potential_outlier_count"] = outlier_cnt
            else:
                entry["statistics"] = {}
                entry["potential_outlier_count"] = 0
        else:
            validation = _validate_object_type(series)
            entry["type_validation"] = validation
            if validation["issue"]:
                type_issue_count += 1
            frequencies = series.dropna().astype(str).value_counts().head(20)
            entry["frequent_values"] = [
                {"value": value, "count": int(count)} for value, count in frequencies.items()
            ]
        columns.append(entry)

    # Combine missingness, duplicates, type issues, and outliers into a bounded score.
    total_cells = max(1, row_count * max(1, col_count))
    missing_percentage = round((total_missing_cells / total_cells * 100.0) if row_count else 0.0, 2)
    completeness_score = round(100.0 - missing_percentage, 2)
    outlier_rate = (total_outliers / total_cells * 100.0) if row_count else 0.0
    type_penalty = min(15.0, (type_issue_count / max(1, col_count)) * 25.0)
    raw_score = (
        100.0
        - min(50.0, missing_percentage * 1.4)
        - min(20.0, duplicate_percentage * 1.2)
        - type_penalty
        - min(15.0, outlier_rate * 1.5)
    )
    data_quality_score = round(max(0.0, min(100.0, raw_score)), 1) if row_count else 0.0
    quality_grade = (
        "Excellent" if data_quality_score >= 90
        else "Good" if data_quality_score >= 75
        else "Fair" if data_quality_score >= 55
        else "Needs Cleaning"
    )

    # Correlations are calculated only when at least two numeric columns are available.
    numeric_columns = [str(name) for name in frame.columns if is_numeric_dtype(frame[name])]
    correlations: dict[str, Any] = {}
    if len(numeric_columns) >= 2:
        corr_matrix = frame[numeric_columns].replace([np.inf, -np.inf], np.nan).corr()
        correlations = {
            str(left): {
                str(right): round(float(value), 6)
                for right, value in corr_matrix.loc[left].items()
                if pd.notna(value) and np.isfinite(float(value))
            }
            for left in numeric_columns
        }

    return {
        "row_count": row_count,
        "column_count": col_count,
        "duplicate_row_count": duplicate_count,
        "duplicate_percentage": duplicate_percentage,
        "missing_percentage": missing_percentage,
        "completeness_percentage": completeness_score,
        "type_issue_count": type_issue_count,
        "data_quality_score": data_quality_score,
        "quality_grade": quality_grade,
        "columns": columns,
        "numeric_columns": numeric_columns,
        "correlations": correlations,
    }
