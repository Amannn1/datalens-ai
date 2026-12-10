# Computes distribution diagnostics and statistical hypothesis tests.

import math
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_numeric_dtype

from app.analytics.engine import AnalyticsError, validate_column


def _normal_two_tailed_p(z: float) -> float:
    # Approximate a two-tailed normal p-value for large-sample statistics.
    return float(max(0.0, min(1.0, math.erfc(abs(z) / math.sqrt(2.0)))))


def _t_two_tailed_p(t_stat: float, df: float) -> float:
    # Approximate Student's t tail probability for Welch-style comparisons.
    if df <= 0 or not math.isfinite(t_stat):
        return 1.0
    if df >= 100:
        return _normal_two_tailed_p(t_stat)
    z = math.sqrt(max(0.0, df * math.log1p((t_stat * t_stat) / df)))
    if df >= 3:
        z *= 1.0 - 1.0 / (4.0 * df)
    return _normal_two_tailed_p(z)


def _chi2_upper_p(chi2: float, dof: int) -> float:
    # Approximate the upper-tail probability for a chi-square statistic.
    if dof <= 0 or chi2 <= 0 or not math.isfinite(chi2):
        return 1.0
    if dof == 1:
        return float(max(0.0, min(1.0, math.erfc(math.sqrt(chi2 / 2.0)))))
    if dof == 2:
        return float(max(0.0, min(1.0, math.exp(-chi2 / 2.0))))
    term = 2.0 / (9.0 * dof)
    z = ((chi2 / dof) ** (1.0 / 3.0) - (1.0 - term)) / math.sqrt(term)
    return float(max(0.0, min(1.0, 0.5 * math.erfc(z / math.sqrt(2.0)))))


def _f_upper_p(f_stat: float, df1: int, df2: int) -> float:
    # Approximate the upper-tail probability used by one-way ANOVA.
    if df1 <= 0 or df2 <= 0 or f_stat <= 0 or not math.isfinite(f_stat):
        return 1.0
    a = 2.0 / (9.0 * df1)
    b = 2.0 / (9.0 * df2)
    num = (1.0 - b) * (f_stat ** (1.0 / 3.0)) - (1.0 - a)
    den = math.sqrt(b * (f_stat ** (2.0 / 3.0)) + a)
    if den <= 1e-12:
        return 1.0
    return float(max(0.0, min(1.0, 0.5 * math.erfc((num / den) / math.sqrt(2.0)))))


def distribution_summary(frame: pd.DataFrame, column: str | None = None) -> dict[str, Any]:
    """Compute detailed distribution statistics (mean, median, IQR, percentiles, skew, kurtosis) for numeric columns."""
    if column is not None:
        validate_column(frame, column)
        target_cols = [column]
    else:
        target_cols = [str(c) for c in frame.columns if is_numeric_dtype(frame[c])]
    if not target_cols:
        raise AnalyticsError("No numeric columns found for statistical summary")

    summaries: list[dict[str, Any]] = []
    for col in target_cols[:12]:
        series = pd.to_numeric(frame[col], errors="coerce").dropna()
        if series.empty:
            continue
        q1 = float(series.quantile(0.25))
        q3 = float(series.quantile(0.75))
        iqr = q3 - q1
        mean_val = float(series.mean())
        std_val = float(series.std(ddof=1)) if len(series) > 1 else 0.0
        skew_val = float(series.skew()) if len(series) >= 3 else 0.0
        kurt_val = float(series.kurt()) if len(series) >= 4 else 0.0
        summaries.append({
            "column": col,
            "count": int(len(series)),
            "mean": round(mean_val, 4),
            "median": round(float(series.median()), 4),
            "std": round(std_val, 4),
            "cv_percent": round(abs(std_val / mean_val) * 100.0, 2) if abs(mean_val) > 1e-12 else None,
            "min": round(float(series.min()), 4),
            "q1": round(q1, 4),
            "q3": round(q3, 4),
            "iqr": round(iqr, 4),
            "p95": round(float(series.quantile(0.95)), 4),
            "max": round(float(series.max()), 4),
            "skewness": round(skew_val, 4) if math.isfinite(skew_val) else 0.0,
            "kurtosis": round(kurt_val, 4) if math.isfinite(kurt_val) else 0.0,
            "shape": "right-skewed" if skew_val > 0.75 else ("left-skewed" if skew_val < -0.75 else "approximately symmetric"),
        })

    if not summaries:
        raise AnalyticsError("Selected columns contain no usable numeric values")
    return {
        "test_type": "distribution_summary",
        "columns": summaries,
        "summary": f"Computed distribution diagnostics across {len(summaries)} numeric column(s).",
    }


def group_hypothesis_test(frame: pd.DataFrame, group_column: str, metric_column: str) -> dict[str, Any]:
    """Run Welch's t-test (2 groups) or one-way ANOVA F-test (3+ groups) to test mean differences."""
    validate_column(frame, group_column)
    validate_column(frame, metric_column)
    work = frame[[group_column, metric_column]].copy()
    work[metric_column] = pd.to_numeric(work[metric_column], errors="coerce")
    work = work.dropna(subset=[group_column, metric_column])
    work[group_column] = work[group_column].astype(str)

    top_groups = work[group_column].value_counts().head(10).index.tolist()
    arrays = [work.loc[work[group_column] == grp, metric_column].to_numpy(dtype=float) for grp in top_groups]
    valid = [(grp, arr) for grp, arr in zip(top_groups, arrays) if len(arr) >= 2]
    if len(valid) < 2:
        raise AnalyticsError("At least two groups with 2+ numeric values each are required for hypothesis testing")

    group_stats = [
        {
            "group": grp,
            "count": int(len(arr)),
            "mean": round(float(np.mean(arr)), 4),
            "std": round(float(np.std(arr, ddof=1)), 4),
        }
        for grp, arr in valid
    ]

    if len(valid) == 2:
        # Welch's test does not assume equal variance between the two groups.
        (_, a), (_, b) = valid[0], valid[1]
        va, vb = float(np.var(a, ddof=1)), float(np.var(b, ddof=1))
        se = math.sqrt(va / len(a) + vb / len(b))
        if se <= 1e-12:
            t_stat, df, p_val = 0.0, float(len(a) + len(b) - 2), 1.0
        else:
            t_stat = float((np.mean(a) - np.mean(b)) / se)
            num = (va / len(a) + vb / len(b)) ** 2
            den = ((va / len(a)) ** 2) / (len(a) - 1) + ((vb / len(b)) ** 2) / (len(b) - 1)
            df = num / den if den > 1e-12 else float(len(a) + len(b) - 2)
            p_val = _t_two_tailed_p(t_stat, df)
        significant = p_val < 0.05
        return {
            "test_type": "welch_t_test",
            "group_column": group_column,
            "metric_column": metric_column,
            "statistic": round(t_stat, 4),
            "degrees_of_freedom": round(df, 2),
            "p_value": round(p_val, 6),
            "statistically_significant": significant,
            "groups": group_stats,
            "summary": (
                f"Welch's t-test comparing '{metric_column}' between '{valid[0][0]}' and '{valid[1][0]}' "
                f"yielded t={t_stat:.3f}, p={p_val:.4f} ({'significant difference at alpha=0.05' if significant else 'no significant difference at alpha=0.05'})."
            ),
        }

    # For three or more groups, decompose variance into ANOVA between/within terms.
    all_vals = np.concatenate([arr for _, arr in valid])
    grand_mean = float(np.mean(all_vals))
    ss_between = sum(len(arr) * (float(np.mean(arr)) - grand_mean) ** 2 for _, arr in valid)
    ss_within = sum(float(np.sum((arr - np.mean(arr)) ** 2)) for _, arr in valid)
    df1 = len(valid) - 1
    df2 = len(all_vals) - len(valid)
    ms_between = ss_between / df1
    ms_within = ss_within / df2 if df2 > 0 else 0.0
    f_stat = ms_between / ms_within if ms_within > 1e-12 else 0.0
    p_val = _f_upper_p(f_stat, df1, df2) if f_stat > 0 else 1.0
    eta_sq = ss_between / (ss_between + ss_within) if (ss_between + ss_within) > 1e-12 else 0.0
    significant = p_val < 0.05
    return {
        "test_type": "one_way_anova",
        "group_column": group_column,
        "metric_column": metric_column,
        "statistic": round(f_stat, 4),
        "eta_squared": round(eta_sq, 4),
        "p_value": round(p_val, 6),
        "statistically_significant": significant,
        "groups": group_stats,
        "summary": (
            f"One-way ANOVA on '{metric_column}' across {len(valid)} '{group_column}' groups yielded "
            f"F={f_stat:.3f}, p={p_val:.4f}, eta²={eta_sq:.3f} "
            f"({'statistically significant group differences' if significant else 'no significant difference at alpha=0.05'})."
        ),
    }


def correlation_significance_test(frame: pd.DataFrame, column_a: str, column_b: str) -> dict[str, Any]:
    """Compute Pearson and Spearman correlation coefficients along with two-tailed p-value."""
    validate_column(frame, column_a)
    validate_column(frame, column_b)
    x = pd.to_numeric(frame[column_a], errors="coerce")
    y = pd.to_numeric(frame[column_b], errors="coerce")
    paired = pd.DataFrame({"x": x, "y": y}).dropna()
    if len(paired) < 4:
        raise AnalyticsError("At least 4 paired numeric observations are required")

    pearson_r = float(paired["x"].corr(paired["y"], method="pearson"))
    spearman_r = float(
        paired["x"].rank(method="average").corr(paired["y"].rank(method="average"), method="pearson")
    )
    n = len(paired)
    if abs(pearson_r) >= 1.0 - 1e-12:
        t_stat, p_val = float("inf"), 0.0
    else:
        t_stat = pearson_r * math.sqrt((n - 2) / (1.0 - pearson_r * pearson_r))
        p_val = _t_two_tailed_p(t_stat, n - 2)
    significant = p_val < 0.05
    return {
        "test_type": "correlation_significance",
        "column_a": column_a,
        "column_b": column_b,
        "sample_size": n,
        "pearson_r": round(pearson_r, 4),
        "spearman_rho": round(spearman_r, 4),
        "p_value": round(p_val, 6),
        "statistically_significant": significant,
        "summary": (
            f"Correlation between '{column_a}' and '{column_b}' (n={n}): Pearson r={pearson_r:.3f}, "
            f"Spearman rho={spearman_r:.3f}, p={p_val:.4f} "
            f"({'significant linear relationship' if significant else 'not significant at alpha=0.05'})."
        ),
    }


def chi_square_test(frame: pd.DataFrame, column_a: str, column_b: str) -> dict[str, Any]:
    """Compute Chi-square test of independence and Cramer's V between two categorical columns."""
    validate_column(frame, column_a)
    validate_column(frame, column_b)
    work = frame[[column_a, column_b]].dropna().astype(str)
    if len(work) < 5:
        raise AnalyticsError("At least 5 non-missing rows are required for a chi-square test")

    # Cap extreme cardinality to top categories to stay readable and numerically well-formed
    for col in (column_a, column_b):
        top = work[col].value_counts().head(10).index
        work = work[work[col].isin(top)]

    contingency = pd.crosstab(work[column_a], work[column_b])
    if contingency.shape[0] < 2 or contingency.shape[1] < 2:
        raise AnalyticsError("Both columns need at least 2 distinct categories for independence testing")

    obs = contingency.to_numpy(dtype=float)
    total = float(obs.sum())
    row_sums = obs.sum(axis=1, keepdims=True)
    col_sums = obs.sum(axis=0, keepdims=True)
    expected = (row_sums @ col_sums) / total
    valid_mask = expected > 0
    chi2 = float(np.sum(((obs[valid_mask] - expected[valid_mask]) ** 2) / expected[valid_mask]))
    dof = (obs.shape[0] - 1) * (obs.shape[1] - 1)
    p_val = _chi2_upper_p(chi2, dof)
    min_dim = min(obs.shape[0] - 1, obs.shape[1] - 1)
    cramers_v = math.sqrt(chi2 / (total * min_dim)) if total > 0 and min_dim > 0 else 0.0
    significant = p_val < 0.05
    return {
        "test_type": "chi_square_independence",
        "column_a": column_a,
        "column_b": column_b,
        "sample_size": int(total),
        "chi2_statistic": round(chi2, 4),
        "degrees_of_freedom": dof,
        "cramers_v": round(cramers_v, 4),
        "p_value": round(p_val, 6),
        "statistically_significant": significant,
        "summary": (
            f"Chi-square independence test between '{column_a}' and '{column_b}' yielded "
            f"chi2={chi2:.3f} (dof={dof}), p={p_val:.4f}, Cramer's V={cramers_v:.3f} "
            f"({'variables are significantly associated' if significant else 'no significant association at alpha=0.05'})."
        ),
    }


def run_statistics_agent(
    frame: pd.DataFrame,
    test_type: str = "summary",
    column: str | None = None,
    secondary_column: str | None = None,
) -> dict[str, Any]:
    """Unified entry point for the Statistics Agent."""
    # Route one validated request to the appropriate deterministic statistical test.
    if test_type == "summary":
        return distribution_summary(frame, column=column)
    if test_type == "group_comparison":
        if not column or not secondary_column:
            raise AnalyticsError("Both group column and numeric metric column are required for group_comparison")
        return group_hypothesis_test(frame, group_column=column, metric_column=secondary_column)
    if test_type == "correlation":
        if not column or not secondary_column:
            raise AnalyticsError("Two numeric columns are required for correlation significance testing")
        return correlation_significance_test(frame, column, secondary_column)
    if test_type == "chi_square":
        if not column or not secondary_column:
            raise AnalyticsError("Two categorical columns are required for chi_square independence testing")
        return chi_square_test(frame, column, secondary_column)
    raise AnalyticsError(f"Unsupported statistical test type: {test_type}")
    # Produce readable diagnostics for one selected column or the numeric subset.
    # Use the top ten groups and choose Welch's t-test or ANOVA based on group count.
    # Pair non-missing observations before comparing linear and rank relationships.
    # Build a capped contingency table so high-cardinality inputs remain interpretable.
