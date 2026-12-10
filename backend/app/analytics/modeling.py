# Runs deterministic regression and segmentation models for dataset analysis.

import re
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_numeric_dtype

from app.analytics.engine import AnalyticsError
from app.services.cleaning import normalize_dataframe_types


_PRIORITY_TARGET_RE = re.compile(
    r"(revenue|amount|sales|profit|closing_balance|balance|total|price|value|fee|qty|quantity|score)",
    re.IGNORECASE,
)
_ID_COL_RE = re.compile(r"(^|_)(id|code|zip|phone|sku)$", re.IGNORECASE)


def _select_target_column(frame: pd.DataFrame, requested: str | None) -> str:
    # Select the requested target or the first suitable business metric.
    numeric_cols = [str(c) for c in frame.columns if is_numeric_dtype(frame[c]) and frame[c].notna().sum() >= 5]
    if requested:
        if requested not in frame.columns:
            raise AnalyticsError(f"Unknown target column: {requested}")
        if requested not in numeric_cols:
            coerced = pd.to_numeric(frame[requested], errors="coerce")
            if coerced.notna().sum() < 5:
                raise AnalyticsError(f"Target column '{requested}' does not have enough numeric values")
        return requested

    non_id_numeric = [c for c in numeric_cols if not _ID_COL_RE.search(c) and frame[c].nunique(dropna=True) > 1]
    prioritized = [c for c in non_id_numeric if _PRIORITY_TARGET_RE.search(c)]
    if prioritized:
        return prioritized[0]
    if non_id_numeric:
        return non_id_numeric[0]
    if numeric_cols:
        return numeric_cols[0]
    raise AnalyticsError("Dataset has no usable numeric columns for modeling")


def _kmeans_segments(features: pd.DataFrame, target_series: pd.Series, k: int = 3) -> list[dict[str, Any]]:
    # Cluster numeric feature rows with deterministic initialization and summarize target tiers.
    if features.empty or len(features) < 6:
        return []
    k = max(2, min(k, 5, len(features) // 2))
    matrix = features.to_numpy(dtype=float)
    means = matrix.mean(axis=0)
    stds = matrix.std(axis=0)
    stds[stds == 0] = 1.0
    normed = (matrix - means) / stds

    rng = np.random.default_rng(42)
    init_idx = rng.choice(len(normed), size=k, replace=False)
    centroids = normed[init_idx].copy()
    labels = np.zeros(len(normed), dtype=int)

    for _ in range(25):
        dists = np.linalg.norm(normed[:, None, :] - centroids[None, :, :], axis=2)
        new_labels = np.argmin(dists, axis=1)
        if np.array_equal(new_labels, labels):
            break
        labels = new_labels
        for idx in range(k):
            mask = labels == idx
            if np.any(mask):
                centroids[idx] = normed[mask].mean(axis=0)

    segments: list[dict[str, Any]] = []
    total_rows = len(normed)
    for idx in range(k):
        mask = labels == idx
        count = int(mask.sum())
        if count == 0:
            continue
        target_slice = target_series.to_numpy(dtype=float)[mask]
        segments.append({
            "segment": f"Segment {idx + 1}",
            "count": count,
            "share_percent": round(count / total_rows * 100, 2),
            "target_mean": round(float(np.mean(target_slice)), 4),
            "target_sum": round(float(np.sum(target_slice)), 4),
            "feature_means": {
                col: round(float(features.iloc[mask, c_idx].mean()), 4)
                for c_idx, col in enumerate(features.columns[:4])
            },
        })

    segments.sort(key=lambda item: item["target_mean"], reverse=True)
    for rank, seg in enumerate(segments, start=1):
        seg["segment"] = f"Tier {rank} ({'High' if rank == 1 else 'Low' if rank == len(segments) else 'Mid'})"
    return segments


def model_dataset(
    frame: pd.DataFrame,
    target_column: str | None = None,
    feature_columns: list[str] | None = None,
    clusters: int = 3,
) -> dict[str, Any]:
    """Run deterministic regression driver modeling and K-Means segmentation."""
    # Normalize features, evaluate Ridge on a seeded 80/20 split, then segment rows.
    if len(frame) < 8:
        raise AnalyticsError("At least 8 rows are required to model the dataset")

    typed, converted_cols, _ = normalize_dataframe_types(frame)
    target = _select_target_column(typed, target_column)
    work = typed.copy()
    work[target] = pd.to_numeric(work[target], errors="coerce")
    work = work.dropna(subset=[target])
    if len(work) < 8:
        raise AnalyticsError(f"Not enough valid rows for target '{target}'")

    candidate_cols = (
        [c for c in feature_columns if c in work.columns and c != target]
        if feature_columns
        else [str(c) for c in work.columns if str(c) != target and not _ID_COL_RE.search(str(c))]
    )

    numeric_features = [
        c for c in candidate_cols
        if is_numeric_dtype(work[c]) and work[c].notna().sum() >= 5 and work[c].nunique(dropna=True) > 1
    ]
    categorical_features = [
        c for c in candidate_cols
        if not is_numeric_dtype(work[c]) and 2 <= work[c].nunique(dropna=True) <= 25
    ][:4]

    design_parts: list[pd.DataFrame] = []
    numeric_df = pd.DataFrame(index=work.index)
    for col in numeric_features:
        series = pd.to_numeric(work[col], errors="coerce")
        med = float(series.median()) if series.notna().any() else 0.0
        numeric_df[col] = series.fillna(med)
    if not numeric_df.empty:
        design_parts.append(numeric_df)

    for col in categorical_features:
        top_cats = work[col].dropna().astype(str).value_counts().head(5).index.tolist()
        for cat in top_cats:
            col_label = f"{col}={cat}"
            numeric_series = (work[col].astype(str) == cat).astype(float)
            if numeric_series.std() > 0:
                design_parts.append(pd.DataFrame({col_label: numeric_series}, index=work.index))

    if not design_parts:
        raise AnalyticsError("No usable numeric or categorical predictor columns were found")

    X_df = pd.concat(design_parts, axis=1)
    y = work[target].to_numpy(dtype=float)

    # Standardize features so Ridge coefficients measure relative effect size.
    X_raw = X_df.to_numpy(dtype=float)
    X_mean = X_raw.mean(axis=0)
    X_std = X_raw.std(axis=0)
    keep_mask = X_std > 1e-12
    if not np.any(keep_mask):
        raise AnalyticsError("Predictor columns have zero variance")

    X_df = X_df.loc[:, keep_mask]
    X_raw = X_raw[:, keep_mask]
    X_mean = X_mean[keep_mask]
    X_std = X_std[keep_mask]
    X_scaled = (X_raw - X_mean) / X_std

    n_rows = len(y)
    rng = np.random.default_rng(42)
    perm = rng.permutation(n_rows)
    split = max(4, min(n_rows - 2, int(n_rows * 0.8)))
    train_idx, test_idx = perm[:split], perm[split:]

    X_train = np.column_stack([np.ones(len(train_idx)), X_scaled[train_idx]])
    y_train = y[train_idx]
    X_test = np.column_stack([np.ones(len(test_idx)), X_scaled[test_idx]])
    y_test = y[test_idx]

    # Ridge regularization (do not penalize intercept) keeps correlated predictors stable.
    reg = np.eye(X_train.shape[1]) * 1.0
    reg[0, 0] = 0.0
    weights = np.linalg.solve(X_train.T @ X_train + reg, X_train.T @ y_train)
    preds = X_test @ weights
    residuals = y_test - preds

    rmse = float(np.sqrt(np.mean(residuals ** 2)))
    mae = float(np.mean(np.abs(residuals)))
    ss_res = float(np.sum(residuals ** 2))
    ss_tot = float(np.sum((y_test - np.mean(y_test)) ** 2))
    r2 = round(1.0 - ss_res / ss_tot, 4) if ss_tot > 1e-12 else 0.0

    # Feature importance is ranked by absolute standardized weight for explainability.
    coef_weights = weights[1:]
    drivers: list[dict[str, Any]] = []
    for col, w in zip(X_df.columns, coef_weights):
        corr_val = float(np.corrcoef(X_df[col].to_numpy(dtype=float), y)[0, 1])
        drivers.append({
            "feature": str(col),
            "standardized_effect": round(float(w), 4),
            "importance": round(abs(float(w)), 4),
            "direction": "positive" if w >= 0 else "negative",
            "correlation": round(corr_val, 4) if np.isfinite(corr_val) else None,
        })
    drivers.sort(key=lambda item: item["importance"], reverse=True)
    top_drivers = drivers[:10]

    seg_input = numeric_df if not numeric_df.empty else X_df.iloc[:, :4]
    segments = _kmeans_segments(seg_input, work[target], k=clusters)

    insights: list[str] = [
        f"Target '{target}' averages {float(np.mean(y)):,.2f} (median {float(np.median(y)):,.2f}) across {n_rows:,} records.",
        f"Regression evaluation on {len(test_idx):,} holdout rows achieved R² = {r2:.3f}, RMSE = {rmse:,.2f}, MAE = {mae:,.2f}.",
    ]
    if top_drivers:
        top = top_drivers[0]
        insights.append(
            f"Strongest modeled driver of '{target}' is '{top['feature']}' ({top['direction']} standardized effect {top['standardized_effect']:+,.2f})."
        )
    if len(segments) >= 2:
        insights.append(
            f"Segmentation identified {len(segments)} clusters: '{segments[0]['segment']}' averages {segments[0]['target_mean']:,.2f} ({segments[0]['count']} rows) vs '{segments[-1]['segment']}' at {segments[-1]['target_mean']:,.2f}."
        )
    if r2 < 0.25:
        insights.append(
            "Low R² indicates substantial variance comes from unmodeled factors, noisy categories, or non-linear interactions."
        )

    chart = {
        "type": "bar",
        "title": f"Top modeled drivers for {target}",
        "data": [
            {"category": d["feature"][:28], "value": d["importance"]}
            for d in top_drivers[:8]
        ],
        "x_axis": "category",
        "y_axis": "value",
    }

    return {
        "model_type": "ridge_linear_regression_and_kmeans",
        "target_column": target,
        "auto_typed_columns": converted_cols,
        "metrics": {
            "train_rows": len(train_idx),
            "test_rows": len(test_idx),
            "r2": r2,
            "rmse": round(rmse, 4),
            "mae": round(mae, 4),
            "target_mean": round(float(np.mean(y)), 4),
            "target_median": round(float(np.median(y)), 4),
        },
        "top_drivers": top_drivers,
        "segments": segments,
        "insights": insights,
        "chart": chart,
    }
