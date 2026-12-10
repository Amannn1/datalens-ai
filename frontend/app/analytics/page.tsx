"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  FlaskConical,
  LineChart,
  Play,
  Sparkles,
  Terminal,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { CorrelationHeatmap } from "@/components/CorrelationHeatmap";
import { DataChart } from "@/components/DataChart";
import { DataTable } from "@/components/DataTable";
import { DatasetGate } from "@/components/DatasetGate";
import { formatNumber } from "@/lib/formatters";
import type {
  ChartPayload,
  DataProfile,
  ForecastResponse,
  InsightsResponse,
  PipelineResponse,
  SqlResponse,
  StatisticsResponse,
} from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

type AnalysisTab = "summary" | "correlations" | "forecast" | "insights" | "sql";

export default function AnalysisEdaPage() {
  const { token, activeDataset, activeVersionId, refreshVersions, notify } = useWorkspace();

  const [tab, setTab] = useState<AnalysisTab>("summary");
  const [profile, setProfile] = useState<DataProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Auto-Pipeline
  const [targetCol, setTargetCol] = useState("");
  const [pipelineRes, setPipelineRes] = useState<PipelineResponse | null>(null);
  const [runningPipeline, setRunningPipeline] = useState(false);

  // Correlations & Hypothesis
  const [corrData, setCorrData] = useState<{
    columns: string[];
    matrix: Record<string, Record<string, number | null>>;
  } | null>(null);
  const [statTest, setStatTest] = useState("normality");
  const [statCol1, setStatCol1] = useState("");
  const [statCol2, setStatCol2] = useState("");
  const [statRes, setStatRes] = useState<StatisticsResponse | null>(null);
  const [runningStat, setRunningStat] = useState(false);

  // Forecast
  const [forecastMetric, setForecastMetric] = useState("");
  const [forecastDateCol, setForecastDateCol] = useState("");
  const [forecastPeriods, setForecastPeriods] = useState(4);
  const [forecastRes, setForecastRes] = useState<ForecastResponse | null>(null);
  const [runningForecast, setRunningForecast] = useState(false);

  // Executive Insights
  const [insightsRes, setInsightsRes] = useState<InsightsResponse | null>(null);
  const [runningInsights, setRunningInsights] = useState(false);

  // SQL Console
  const [sqlText, setSqlText] = useState("SELECT * FROM dataset LIMIT 25");
  const [sqlRes, setSqlRes] = useState<SqlResponse | null>(null);
  const [runningSql, setRunningSql] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      await Promise.resolve();
      if (!active) return;
      setPipelineRes(null);
      setStatRes(null);
      setForecastRes(null);
      setInsightsRes(null);
      setSqlRes(null);

      if (!token || !activeDataset) {
        setProfile(null);
        setCorrData(null);
        return;
      }

      setLoadingProfile(true);
      Promise.all([
        api.getProfile(token, activeDataset.id, activeVersionId),
        api.runCorrelation(token, activeDataset.id, undefined, activeVersionId).catch(() => null),
      ])
        .then(([prof, corr]) => {
          if (!active) return;
          setProfile(prof);
          setCorrData(corr);
          const num = prof.numeric_columns;
          const nonIdNum = num.filter((c) => !/(^|_)(id|code|zip|phone|sku)$/i.test(c));
          const preferredMetric = nonIdNum[0] || num[0] || "";
          const all = prof.columns.map((c) => c.name);
          const dateGuess = all.find((c) => /date|time|month|year/i.test(c)) || "";
          setTargetCol(preferredMetric);
          setStatCol1(preferredMetric || all[0] || "");
          setStatCol2(nonIdNum[1] || num[1] || all[1] || all[0] || "");
          setForecastMetric(preferredMetric);
          setForecastDateCol(dateGuess);
        })
        .catch((err) => {
          if (active) notify("error", err instanceof Error ? err.message : "Failed to load EDA profile.");
        })
        .finally(() => {
          if (active) setLoadingProfile(false);
        });
    }
    void load();

    return () => {
      active = false;
    };
  }, [token, activeDataset, activeVersionId, notify]);

  async function handleRunPipeline() {
    if (!token || !activeDataset) return;
    setRunningPipeline(true);
    try {
      const res = await api.runPipeline(token, activeDataset.id, targetCol || null, activeVersionId);
      setPipelineRes(res);
      if (res.dataset_version_id && res.dataset_version_id !== activeVersionId) {
        await refreshVersions(activeDataset.id, res.dataset_version_id);
      }
      notify("success", `Automated pipeline completed (version v${res.version_number}).`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Auto-pipeline failed.");
    } finally {
      setRunningPipeline(false);
    }
  }

  async function handleRunStats() {
    if (!token || !activeDataset) return;
    setRunningStat(true);
    try {
      const needsSecond = ["ttest", "anova", "correlation_pair", "chi_square"].includes(statTest);
      const res = await api.runStatistics(
        token,
        activeDataset.id,
        statTest,
        statCol1 || undefined,
        needsSecond ? statCol2 || undefined : undefined,
        activeVersionId
      );
      setStatRes(res);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Statistical test failed.");
    } finally {
      setRunningStat(false);
    }
  }

  async function handleRunForecast() {
    if (!token || !activeDataset) return;
    setRunningForecast(true);
    try {
      const res = await api.runForecast(token, activeDataset.id, {
        metricColumn: forecastMetric || null,
        dateColumn: forecastDateCol || null,
        periods: forecastPeriods,
        versionId: activeVersionId,
      });
      setForecastRes(res);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Forecast failed.");
    } finally {
      setRunningForecast(false);
    }
  }

  async function handleRunInsights() {
    if (!token || !activeDataset) return;
    setRunningInsights(true);
    try {
      const res = await api.runInsights(token, activeDataset.id, 8, activeVersionId);
      setInsightsRes(res);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Insights generation failed.");
    } finally {
      setRunningInsights(false);
    }
  }

  async function handleRunSql() {
    if (!token || !activeDataset || !sqlText.trim()) return;
    setRunningSql(true);
    try {
      const res = await api.runSql(token, activeDataset.id, sqlText, 150, activeVersionId);
      setSqlRes(res);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "SQL query rejected.");
    } finally {
      setRunningSql(false);
    }
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="Analysis & EDA Workbench"
        description="Select or upload a dataset to compute column distributions, ML predictive drivers, Pearson correlations, hypothesis tests, time-series forecasts, and DuckDB SQL queries."
      />
    );
  }

  const forecastCombinedChart: ChartPayload | null = forecastRes
    ? {
        type: "line",
        title: `${forecastRes.metric_column} Forecast (${forecastRes.method})`,
        x_axis: "period",
        y_axis: "predicted",
        data: [
          ...(forecastRes.historical || []).map((h, idx, arr) =>
            idx === arr.length - 1
              ? { period: h.period, actual: h.actual, predicted: h.actual }
              : { period: h.period, actual: h.actual }
          ),
          ...(forecastRes.forecast || []).map((f) => ({
            period: f.period,
            predicted: f.predicted,
            lower_bound: f.lower_bound,
            upper_bound: f.upper_bound,
          })),
        ],
      }
    : null;

  const summaryTableRows = (profile?.columns || []).map((col) => ({
    Column: col.name,
    Type: col.dtype,
    Missing: `${col.missing_count} (${col.missing_percent.toFixed(1)}%)`,
    Unique: col.unique_count,
    Mean: col.statistics?.mean !== undefined ? Number(col.statistics.mean.toFixed(2)) : "—",
    Median: col.statistics?.median !== undefined ? Number(col.statistics.median.toFixed(2)) : "—",
    Min: col.statistics?.min !== undefined ? col.statistics.min : "—",
    Max: col.statistics?.max !== undefined ? col.statistics.max : "—",
    Outliers: col.potential_outlier_count ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-violet-600 uppercase">
          <LineChart className="h-3.5 w-3.5" />
          Statistical &amp; Predictive Workbench
        </div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Analysis &amp; Exploratory Data Analysis
        </h1>
        <p className="text-xs text-slate-500">
          Deterministic statistical profiling, machine learning drivers, forecasting, and read-only
          SQL for <span className="font-semibold text-slate-700">{activeDataset.name}</span>.
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        {(
          [
            ["summary", "Summary & Auto-Pipeline", Activity],
            ["correlations", "Correlations & Tests", FlaskConical],
            ["forecast", "Time-Series Forecast", TrendingUp],
            ["insights", "Executive Insights", Sparkles],
            ["sql", "DuckDB SQL Console", Terminal],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === id
                ? "bg-violet-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Summary & Auto-Pipeline */}
      {tab === "summary" && (
        <div className="space-y-6">
          {loadingProfile ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Loading statistical profile…
            </div>
          ) : profile ? (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Quality Score</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                    {profile.data_quality_score}/100 ({profile.quality_grade})
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Rows</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                    {formatNumber(profile.row_count)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Columns</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                    {formatNumber(profile.column_count)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Completeness</div>
                  <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                    {profile.completeness_percentage.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Duplicate Rows</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                    {formatNumber(profile.duplicate_row_count)}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-sm font-bold text-slate-900">Column Statistical Matrix</h2>
                <DataTable
                  columns={["Column", "Type", "Missing", "Unique", "Mean", "Median", "Min", "Max", "Outliers"]}
                  rows={summaryTableRows}
                />
              </div>

              {/* Automated ML & Cleaning Pipeline Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-violet-600 uppercase">
                      <Cpu className="h-3.5 w-3.5" />
                      End-to-End AutoML Pipeline
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-900">
                      Run Auto-Clean + Ridge Predictive Drivers + K-Means Clustering
                    </h2>
                    <p className="text-xs text-slate-500">
                      Creates a cleaned snapshot, fits an automatic Ridge regression model on your
                      target metric, and discovers data segments.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={targetCol}
                      onChange={(e) => setTargetCol(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                    >
                      <option value="">Auto-select target column</option>
                      {profile.numeric_columns.map((c) => (
                        <option key={c} value={c}>
                          Target: {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleRunPipeline}
                      disabled={runningPipeline}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {runningPipeline ? "Running Pipeline…" : "Run Auto-Pipeline"}
                    </button>
                  </div>
                </div>

                {pipelineRes && (
                  <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
                    {pipelineRes.modeling?.metrics && (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-[11px] text-slate-500">Target</div>
                          <div className="text-sm font-bold text-slate-900">
                            {pipelineRes.modeling.target_column}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-[11px] text-slate-500">Model R²</div>
                          <div className="text-sm font-bold text-emerald-700 tabular-nums">
                            {pipelineRes.modeling.metrics.r2.toFixed(3)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-[11px] text-slate-500">RMSE</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatNumber(pipelineRes.modeling.metrics.rmse)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-[11px] text-slate-500">MAE</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatNumber(pipelineRes.modeling.metrics.mae)}
                          </div>
                        </div>
                      </div>
                    )}
                    {pipelineRes.chart && <DataChart chart={pipelineRes.chart} height={290} />}
                    {pipelineRes.insights && pipelineRes.insights.length > 0 && (
                      <ul className="space-y-1.5">
                        {pipelineRes.insights.map((ins, idx) => (
                          <li key={idx} className="rounded-lg bg-violet-50/70 px-3 py-2 text-xs text-slate-800">
                            {ins}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* TAB 2: Correlations & Hypothesis Tests */}
      {tab === "correlations" && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Pearson Correlation Matrix Heatmap</h2>
            <CorrelationHeatmap
              columns={corrData?.columns || []}
              matrix={corrData?.matrix || {}}
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Statistical Hypothesis Lab</h2>
            <p className="mt-1 text-xs text-slate-500">
              Run scipy-backed normality checks, Student&apos;s t-tests, one-way ANOVA, correlation
              pairs, or chi-square independence tests.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={statTest}
                onChange={(e) => setStatTest(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="normality">Normality Test (Shapiro/D&apos;Agostino)</option>
                <option value="ttest">Two-Sample T-Test</option>
                <option value="anova">One-Way ANOVA</option>
                <option value="correlation_pair">Pearson + Spearman Pair</option>
                <option value="chi_square">Chi-Square Independence</option>
              </select>

              <select
                value={statCol1}
                onChange={(e) => setStatCol1(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {(profile?.columns || []).map((c) => (
                  <option key={c.name} value={c.name}>
                    Column A: {c.name}
                  </option>
                ))}
              </select>

              <select
                value={statCol2}
                onChange={(e) => setStatCol2(e.target.value)}
                disabled={statTest === "normality"}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
              >
                {(profile?.columns || []).map((c) => (
                  <option key={c.name} value={c.name}>
                    Column B: {c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleRunStats}
                disabled={runningStat}
                className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {runningStat ? "Computing…" : "Run Statistical Test"}
              </button>
            </div>

            {statRes && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 uppercase">
                    Result: {statRes.test_type}
                  </span>
                  {statRes.p_value !== undefined && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        statRes.statistically_significant
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      p = {statRes.p_value.toExponential(3)} ·{" "}
                      {statRes.statistically_significant ? "Statistically Significant" : "Not Significant"}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-slate-700">{statRes.summary}</p>
                {statRes.groups && statRes.groups.length > 0 && (
                  <DataTable
                    columns={Object.keys(statRes.groups[0])}
                    rows={statRes.groups}
                    maxRows={20}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Time-Series Forecast */}
      {tab === "forecast" && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Predictive Trend Forecast</h2>
            <p className="mt-1 text-xs text-slate-500">
              Extrapolate future periods with 95% confidence bounds computed via weighted regression.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={forecastMetric}
                onChange={(e) => setForecastMetric(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {(profile?.numeric_columns || []).map((c) => (
                  <option key={c} value={c}>
                    Metric: {c}
                  </option>
                ))}
              </select>

              <select
                value={forecastDateCol}
                onChange={(e) => setForecastDateCol(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="">Row sequence order</option>
                {(profile?.columns || []).map((c) => (
                  <option key={c.name} value={c.name}>
                    Date Column: {c.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <span className="text-xs text-slate-600">Horizon:</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={forecastPeriods}
                  onChange={(e) => setForecastPeriods(Math.max(1, Math.min(12, Number(e.target.value))))}
                  className="w-16 text-xs font-bold text-slate-900 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleRunForecast}
                disabled={runningForecast || !forecastMetric}
                className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {runningForecast ? "Forecasting…" : "Generate Forecast"}
              </button>
            </div>
          </div>

          {forecastRes && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Trend Direction</div>
                  <div className="mt-1 text-lg font-bold capitalize text-slate-900">
                    {forecastRes.trend_direction}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Projected Growth</div>
                  <div className="mt-1 text-lg font-bold text-blue-700 tabular-nums">
                    {forecastRes.growth_rate_percent >= 0 ? "+" : ""}
                    {forecastRes.growth_rate_percent.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Slope / Period</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatNumber(forecastRes.slope_per_period)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Fit Score (R²)</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {forecastRes.r2.toFixed(3)}
                  </div>
                </div>
              </div>

              {forecastCombinedChart && (
                <DataChart
                  chart={forecastCombinedChart}
                  height={340}
                  subtitle={forecastRes.summary}
                />
              )}

              <DataTable
                columns={["period", "predicted", "lower_bound", "upper_bound"]}
                rows={forecastRes.forecast}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Executive Insights */}
      {tab === "insights" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Automated Executive Findings</h2>
              <p className="text-xs text-slate-500">
                Synthesizes verified key drivers, concentrations, business risks, and action items.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunInsights}
              disabled={runningInsights}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {runningInsights ? "Synthesizing Insights…" : "Generate Executive Brief"}
            </button>
          </div>

          {insightsRes && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Executive Summary</h3>
                <p className="text-xs leading-relaxed text-slate-700">{insightsRes.executive_summary}</p>
                {insightsRes.insights.length > 0 && (
                  <ul className="space-y-2">
                    {insightsRes.insights.map((ins, i) => (
                      <li key={i} className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                        {ins}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-4">
                {insightsRes.business_risks && insightsRes.business_risks.length > 0 && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
                    <h3 className="text-xs font-bold text-rose-900 uppercase">Identified Risks</h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-rose-800">
                      {insightsRes.business_risks.map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {insightsRes.opportunities && insightsRes.opportunities.length > 0 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
                    <h3 className="text-xs font-bold text-emerald-900 uppercase">Growth Opportunities</h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-emerald-800">
                      {insightsRes.opportunities.map((o, i) => (
                        <li key={i}>• {o}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: DuckDB SQL Console */}
      {tab === "sql" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Read-Only DuckDB SQL Console</h2>
                <p className="text-xs text-slate-500">
                  Query table <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">dataset</code>{" "}
                  with safe read-only <code className="font-mono">SELECT</code> / <code className="font-mono">WITH</code> statements.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSqlText("SELECT * FROM dataset LIMIT 25")}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Preview 25 Rows
                </button>
                <button
                  type="button"
                  onClick={() => setSqlText("SELECT COUNT(*) AS total_rows FROM dataset")}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Row Count
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300 focus:border-violet-500 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleRunSql}
                disabled={runningSql}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {runningSql ? "Executing…" : "Execute SQL"}
              </button>
            </div>
          </div>

          {sqlRes && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Returned {formatNumber(sqlRes.row_count)} rows
                {sqlRes.truncated ? " (truncated at limit)" : ""}.
              </div>
              <DataTable columns={sqlRes.columns} rows={sqlRes.rows} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
