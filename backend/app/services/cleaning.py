# Pure dataframe cleaning and cleaning-proposal operations.

import re
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_numeric_dtype


_CURRENCY_RE = re.compile(r"[,$€£¥₹\s]")
_ID_COL_RE = re.compile(r"(^|_)(id|code|zip|phone|sku)$", re.IGNORECASE)
_DATE_COL_RE = re.compile(r"date|time|created|updated|timestamp", re.IGNORECASE)


def _coerce_currency_numeric(series: pd.Series) -> pd.Series:
    # Remove common currency symbols and normalize common missing-value spellings.
    cleaned = series.astype("string").str.strip()
    cleaned = cleaned.str.replace(_CURRENCY_RE, "", regex=True)
    cleaned = cleaned.replace({"": pd.NA, "-": pd.NA, "N/A": pd.NA, "n/a": pd.NA, "null": pd.NA, "None": pd.NA})
    return pd.to_numeric(cleaned, errors="coerce")


def normalize_dataframe_types(frame: pd.DataFrame) -> tuple[pd.DataFrame, list[str], int]:
    """Convert numeric-like currency/text columns and messy date strings into clean typed columns."""
    # Work on a copy and skip identifier-like columns to avoid changing IDs into numbers.
    result = frame.copy()
    converted_columns: list[str] = []
    affected_rows = 0

    for name in result.columns:
        col_name = str(name)
        series = result[name]
        if is_numeric_dtype(series):
            continue

        non_null = series.dropna()
        if non_null.empty:
            continue

        if not _ID_COL_RE.search(col_name):
            numeric_candidate = _coerce_currency_numeric(series)
            valid_ratio = float(numeric_candidate.notna().sum()) / float(len(non_null))
            if valid_ratio >= 0.70 and int(numeric_candidate.notna().sum()) >= min(3, len(non_null)):
                changed = int((series.notna() & numeric_candidate.isna()).sum()) + int(numeric_candidate.notna().sum())
                result[name] = numeric_candidate.astype("float64")
                converted_columns.append(col_name)
                affected_rows += changed
                continue

        if _DATE_COL_RE.search(col_name):
            parsed_dates = pd.to_datetime(series, errors="coerce", format="mixed")
            valid_ratio = float(parsed_dates.notna().sum()) / float(len(non_null))
            if valid_ratio >= 0.70 and int(parsed_dates.notna().sum()) >= min(3, len(non_null)):
                formatted = parsed_dates.dt.strftime("%Y-%m-%d")
                formatted = formatted.where(parsed_dates.notna(), other=None)
                if not formatted.equals(series):
                    result[name] = formatted
                    converted_columns.append(col_name)
                    affected_rows += int(parsed_dates.notna().sum())

    return result, converted_columns, affected_rows


def propose_cleaning(frame: pd.DataFrame) -> list[dict]:
    # Detect reversible or approval-gated operations without mutating the input frame.
    proposals: list[dict] = []
    text_columns = [str(name) for name in frame.select_dtypes(include=["object", "string"]).columns]
    if text_columns:
        affected = sum(
            int(frame[name].astype("string").str.strip().ne(frame[name].astype("string")).fillna(False).sum())
            for name in text_columns
        )
        if affected:
            proposals.append({
                "operation": "trim_whitespace",
                "column": None,
                "reason": "Leading or trailing whitespace is detectable and reversible.",
                "risk": "safe",
                "affected_rows": affected,
                "parameters": {"columns": text_columns},
                "preview": {"columns": text_columns, "affected_rows": affected},
            })

    _, convertible_cols, norm_affected = normalize_dataframe_types(frame)
    if convertible_cols:
        proposals.append({
            "operation": "normalize_types",
            "column": None,
            "reason": "Numeric/currency strings or mixed date formats can be standardized into typed columns.",
            "risk": "safe",
            "affected_rows": norm_affected,
            "parameters": {"columns": convertible_cols},
            "preview": {"convertible_columns": convertible_cols, "affected_rows": norm_affected},
        })

    duplicate_count = int(frame.duplicated().sum())
    if duplicate_count:
        proposals.append({
            "operation": "remove_duplicates",
            "column": None,
            "reason": "Exact duplicate records were detected.",
            "risk": "approved",
            "affected_rows": duplicate_count,
            "parameters": {"keep": "first"},
            "preview": {"duplicate_rows": duplicate_count},
        })

    for name in frame.columns:
        missing_count = int(frame[name].isna().sum())
        if missing_count:
            proposals.append({
                "operation": "fill_missing",
                "column": str(name),
                "reason": "Missing values can be reviewed and replaced.",
                "risk": "approved",
                "affected_rows": missing_count,
                "parameters": {"method": "median" if is_numeric_dtype(frame[name]) else "mode"},
                "preview": {"missing_before": missing_count},
            })

    for name in frame.columns:
        if is_numeric_dtype(frame[name]):
            numeric = pd.to_numeric(frame[name], errors="coerce").dropna()
            if numeric.empty:
                continue
            q1, q3 = numeric.quantile(0.25), numeric.quantile(0.75)
            iqr = q3 - q1
            outliers = ((numeric < q1 - 1.5 * iqr) | (numeric > q3 + 1.5 * iqr)).sum()
            if int(outliers):
                proposals.append({
                    "operation": "review_outliers",
                    "column": str(name),
                    "reason": "IQR candidates may be legitimate business anomalies.",
                    "risk": "manual",
                    "affected_rows": int(outliers),
                    "parameters": {"method": "iqr", "multiplier": 1.5},
                    "preview": {"potential_outliers": int(outliers)},
                })
    return proposals


def apply_safe_cleaning(frame: pd.DataFrame, operation: str, parameters: dict[str, Any]) -> tuple[pd.DataFrame, dict]:
    # Apply one explicitly selected operation and return a compact before/after summary.
    result = frame.copy()
    before_rows = len(result)
    affected_rows = 0
    if operation == "trim_whitespace":
        # Whitespace trimming is reversible and applies only to selected text columns.
        columns = parameters.get("columns") or [str(name) for name in result.columns]
        for name in columns:
            if name in result.columns:
                original = result[name].astype("string")
                trimmed = original.str.strip()
                affected_rows += int(original.ne(trimmed).fillna(False).sum())
                result[name] = trimmed.where(trimmed.notna(), other=np.nan)
    elif operation == "normalize_types":
        # Type normalization delegates to the same conversion rules used for proposals.
        result, _, affected_rows = normalize_dataframe_types(result)
    elif operation == "remove_duplicates":
        # Keep the configured first/last row while removing exact duplicate records.
        keep = parameters.get("keep", "first")
        affected_rows = int(result.duplicated().sum())
        result = result.drop_duplicates(keep=keep)
    elif operation == "fill_missing":
        # Impute one approved column using its mode or a numeric median.
        name = parameters.get("column")
        if name not in result.columns:
            raise ValueError("Cleaning column does not exist")
        missing = int(result[name].isna().sum())
        method = parameters.get("method", "mode")
        if method == "median":
            if is_numeric_dtype(result[name]):
                fill_val = result[name].median()
                if pd.notna(fill_val):
                    result[name] = result[name].fillna(fill_val)
                    affected_rows = missing
            else:
                numeric = _coerce_currency_numeric(result[name])
                if not numeric.notna().any():
                    raise ValueError(f"Column '{name}' has no numeric values for median imputation")
                fill_val = float(numeric.median())
                result[name] = result[name].fillna(fill_val)
                affected_rows = missing
        elif method == "mode":
            mode = result[name].mode(dropna=True)
            if not mode.empty:
                result[name] = result[name].fillna(mode.iloc[0])
                affected_rows = missing
        else:
            raise ValueError("Unsupported missing-value imputation method")
    elif operation == "review_outliers":
        raise ValueError("Outlier review operations require explicit approved configuration")
    else:
        raise ValueError("Unsupported cleaning operation")

    after_rows = len(result)
    return result, {
        "before_rows": before_rows,
        "after_rows": after_rows,
        "affected_rows": affected_rows,
    }
