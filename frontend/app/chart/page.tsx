"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BarChart3, Download, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { ChartPaletteName, DataChart } from "@/components/DataChart";
import { DataTable } from "@/components/DataTable";
import { DatasetGate } from "@/components/DatasetGate";
import type { ChartPayload, DataProfile, DatasetPreview } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

type ChartMode = "grouped" | "trend" | "frequency" | "scatter" | "histogram";
type VisualKind = "bar" | "line" | "area" | "pie" | "donut" | "scatter" | "histogram";

export default function ChartStudioPage() {
  const { token, activeDataset, activeVersionId, notify } = useWorkspace();

  const [profile, setProfile] = useState<DataProfile | null>(null);
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [loadingSchema, setLoadingSchema] = useState(false);

  const [mode, setMode] = useState<ChartMode>("grouped");
  const [visualType, setVisualType] = useState<VisualKind>("bar");
  const [palette, setPalette] = useState<ChartPaletteName>("corporate");
  const [xColumn, setXColumn] = useState<string>("");
  const [yColumn, setYColumn] = useState<string>("");
  const [operation, setOperation] = useState<string>("sum");
  const [topN, setTopN] = useState<number>(15);
  const [bins, setBins] = useState<number>(10);
  const [customTitle, setCustomTitle] = useState<string>("");

  const [chartResult, setChartResult] = useState<ChartPayload | null>(null);
  const [tableRows, setTableRows] = useState<Array<Record<string, unknown>>>([]);
  const [building, setBuilding] = useState(false);

  useEffect(() => {
    let active = true;
    async function initSchemaAndChart() {
      await Promise.resolve();
      if (!active) return;
      if (!token || !activeDataset) {
        setProfile(null);
        setPreview(null);
        setChartResult(null);
        setTableRows([]);
        return;
      }

      setLoadingSchema(true);
      try {
        const [prof, prev] = await Promise.all([
          api.getProfile(token, activeDataset.id, activeVersionId),
          api.getPreview(token, activeDataset.id, activeVersionId),
        ]);
        if (!active) return;
        setProfile(prof);
        setPreview(prev);

        const allCols = prof.columns.map((c) => c.name);
        const numCols = prof.numeric_columns;
        const nonIdNumCols = numCols.filter((c) => !/(^|_)(id|code|zip|phone|sku)$/i.test(c));
        const catCols = prof.columns
          .filter((c) => !numCols.includes(c.name) && !/date|time/i.test(c.name))
          .map((c) => c.name);
        const dateCols = prof.columns
          .filter((c) => /date|time|month|year|day/i.test(c.name) || /datetime/i.test(c.dtype))
          .map((c) => c.name);

        const initialX = catCols[0] || dateCols[0] || allCols[0] || "";
        const initialY = nonIdNumCols[0] || numCols[0] || allCols[1] || allCols[0] || "";
        setXColumn(initialX);
        setYColumn(initialY);

        if (initialX && initialY) {
          const initialGroup = await api.runGroupBy(
            token,
            activeDataset.id,
            initialX,
            initialY,
            "sum",
            15,
            activeVersionId
          );
          if (!active) return;
          setTableRows(initialGroup.rows);
          setChartResult({
            type: "bar",
            title: `SUM of ${initialY} by ${initialX}`,
            x_axis: "category",
            y_axis: "value",
            data: initialGroup.rows,
          });
        } else {
          setChartResult(null);
          setTableRows([]);
        }
      } catch (err) {
        if (active) notify("error", err instanceof Error ? err.message : "Failed to load dataset schema.");
      } finally {
        if (active) setLoadingSchema(false);
      }
    }
    void initSchemaAndChart();

    return () => {
      active = false;
    };
  }, [token, activeDataset, activeVersionId, notify]);

  const allColumns = useMemo(() => profile?.columns.map((c) => c.name) || [], [profile]);
  const numericColumns = useMemo(() => profile?.numeric_columns || [], [profile]);

  function handleModeChange(nextMode: ChartMode) {
    setMode(nextMode);
    if (nextMode === "grouped") setVisualType("bar");
    if (nextMode === "trend") {
      setVisualType("line");
      const dateCol = allColumns.find((c) => /date|time|month|year/i.test(c));
      if (dateCol) setXColumn(dateCol);
    }
    if (nextMode === "frequency") setVisualType("donut");
    if (nextMode === "scatter") {
      setVisualType("scatter");
      if (numericColumns.length >= 2) {
        setXColumn(numericColumns[0]);
        setYColumn(numericColumns[1]);
      }
    }
    if (nextMode === "histogram") {
      setVisualType("histogram");
      if (numericColumns.length >= 1) setXColumn(numericColumns[0]);
    }
  }

  async function buildChart() {
    if (!token || !activeDataset) return;
    setBuilding(true);
    try {
      let generated: ChartPayload | null = null;
      let rows: Array<Record<string, unknown>> = [];

      if (mode === "grouped") {
        const res = await api.runGroupBy(
          token,
          activeDataset.id,
          xColumn,
          yColumn || xColumn,
          operation,
          topN,
          activeVersionId
        );
        rows = res.rows;
        generated = {
          type: visualType,
          title: customTitle.trim() || `${operation.toUpperCase()} of ${yColumn} by ${xColumn}`,
          x_axis: "category",
          y_axis: "value",
          data: rows,
        };
      } else if (mode === "trend") {
        const res = await api.runTrend(
          token,
          activeDataset.id,
          xColumn,
          yColumn,
          operation === "count" ? "count" : operation === "mean" ? "mean" : "sum",
          activeVersionId
        );
        rows = res.rows;
        generated = {
          type: visualType === "scatter" ? "line" : visualType,
          title: customTitle.trim() || `${yColumn} Trend over ${xColumn}`,
          x_axis: "period",
          y_axis: "value",
          data: rows,
        };
      } else if (mode === "frequency") {
        const res = await api.runGroupBy(
          token,
          activeDataset.id,
          xColumn,
          xColumn,
          "count",
          topN,
          activeVersionId
        );
        rows = res.rows;
        generated = {
          type: visualType,
          title: customTitle.trim() || `Frequency Distribution of ${xColumn}`,
          x_axis: "category",
          y_axis: "value",
          data: rows,
        };
      } else if (mode === "scatter") {
        const sourceRows = preview?.rows || [];
        rows = sourceRows
          .map((r) => ({
            [xColumn]: Number(r[xColumn]),
            [yColumn]: Number(r[yColumn]),
          }))
          .filter((r) => Number.isFinite(r[xColumn]) && Number.isFinite(r[yColumn]));
        generated = {
          type: "scatter",
          title: customTitle.trim() || `${yColumn} vs ${xColumn}`,
          x_axis: xColumn,
          y_axis: yColumn,
          data: rows,
        };
      } else if (mode === "histogram") {
        const values = (preview?.rows || [])
          .map((r) => Number(r[xColumn]))
          .filter((v) => Number.isFinite(v));
        if (values.length === 0) {
          throw new Error(`No numeric values found in sample preview for ${xColumn}.`);
        }
        const min = Math.min(...values);
        const max = Math.max(...values);
        const span = max - min || 1;
        const binWidth = span / bins;
        const counts = Array.from({ length: bins }, (_, idx) => ({
          bin: `${(min + idx * binWidth).toFixed(1)}–${(min + (idx + 1) * binWidth).toFixed(1)}`,
          count: 0,
        }));
        for (const val of values) {
          const idx = Math.min(Math.floor((val - min) / binWidth), bins - 1);
          counts[idx].count += 1;
        }
        rows = counts;
        generated = {
          type: "bar",
          title: customTitle.trim() || `Histogram of ${xColumn} (${bins} bins)`,
          x_axis: "bin",
          y_axis: "count",
          data: rows,
        };
      }

      setChartResult(generated);
      setTableRows(rows);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to generate chart.");
    } finally {
      setBuilding(false);
    }
  }

  function downloadCsv() {
    if (!tableRows.length) return;
    const cols = Object.keys(tableRows[0]);
    const header = cols.join(",");
    const lines = tableRows.map((row) =>
      cols.map((c) => `"${String(row[c] ?? "").replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chart_data.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function downloadJson() {
    if (!chartResult) return;
    const blob = new Blob([JSON.stringify(chartResult, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chart_spec.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="Open Chart Studio"
        description="Select or upload a dataset first to build verified Bar, Line, Area, Donut, Scatter, and Histogram visualizations."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase">
            <BarChart3 className="h-3.5 w-3.5" />
            Visual Builder
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">Chart Studio</h1>
          <p className="text-xs text-slate-500">
            Configure dimensions, metrics, aggregations, and export publication-ready charts for{" "}
            <span className="font-semibold text-slate-700">{activeDataset.name}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            disabled={!tableRows.length}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={downloadJson}
            disabled={!chartResult}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Configuration Panel */}
        <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
          <h2 className="text-sm font-bold text-slate-900">Chart Configuration</h2>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Analysis Mode</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["grouped", "Grouped Category"],
                  ["trend", "Time Trend"],
                  ["frequency", "Frequency Share"],
                  ["scatter", "Scatter Plot"],
                  ["histogram", "Histogram"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleModeChange(val)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                    mode === val
                      ? "border-blue-600 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Visual Style</label>
              <select
                value={visualType}
                onChange={(e) => setVisualType(e.target.value as VisualKind)}
                disabled={mode === "scatter" || mode === "histogram"}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="bar">Bar Chart</option>
                <option value="line">Line Chart</option>
                <option value="area">Area Chart</option>
                <option value="pie">Pie Chart</option>
                <option value="donut">Donut Chart</option>
                <option value="scatter">Scatter</option>
                <option value="histogram">Histogram</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Color Theme</label>
              <select
                value={palette}
                onChange={(e) => setPalette(e.target.value as ChartPaletteName)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="corporate">Corporate Blue</option>
                <option value="emerald">Emerald Teal</option>
                <option value="sunset">Warm Sunset</option>
                <option value="violet">Royal Violet</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {mode === "trend"
                ? "Date / Period Column"
                : mode === "histogram"
                  ? "Numeric Column"
                  : "X / Group Dimension"}
            </label>
            <select
              value={xColumn}
              onChange={(e) => setXColumn(e.target.value)}
              disabled={loadingSchema}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              {(mode === "histogram" || mode === "scatter" ? numericColumns : allColumns).map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>
          </div>

          {(mode === "grouped" || mode === "trend" || mode === "scatter") && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Y / Metric Column
              </label>
              <select
                value={yColumn}
                onChange={(e) => setYColumn(e.target.value)}
                disabled={loadingSchema}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {(numericColumns.length > 0 ? numericColumns : allColumns).map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(mode === "grouped" || mode === "trend") && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Aggregation</label>
              <select
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="sum">Sum</option>
                <option value="mean">Mean (Average)</option>
                <option value="median">Median</option>
                <option value="min">Minimum</option>
                <option value="max">Maximum</option>
                <option value="count">Count</option>
              </select>
            </div>
          )}

          {(mode === "grouped" || mode === "frequency") && (
            <div>
              <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
                <span>Top Categories Limit</span>
                <span className="tabular-nums text-blue-600">{topN}</span>
              </div>
              <input
                type="range"
                min={3}
                max={40}
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>
          )}

          {mode === "histogram" && (
            <div>
              <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
                <span>Histogram Bins</span>
                <span className="tabular-nums text-blue-600">{bins}</span>
              </div>
              <input
                type="range"
                min={5}
                max={25}
                value={bins}
                onChange={(e) => setBins(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Custom Chart Title (Optional)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. Q4 Revenue Performance by Region"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={buildChart}
            disabled={building || loadingSchema || !xColumn}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${building ? "animate-spin" : ""}`} />
            {building ? "Rendering Visual…" : "Render Chart"}
          </button>
        </aside>

        {/* Visual Canvas & Verified Table */}
        <div className="space-y-6 lg:col-span-8">
          {chartResult ? (
            <DataChart
              chart={chartResult}
              height={400}
              palette={palette}
              subtitle={`${activeDataset.name} · Powered by verified Python aggregation`}
            />
          ) : (
            <div className="flex h-[400px] items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white text-xs text-slate-500">
              {loadingSchema ? "Inspecting dataset schema…" : "Choose columns and click Render Chart."}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Verified Plotted Data Table</h3>
            <DataTable
              columns={tableRows.length ? Object.keys(tableRows[0]) : []}
              rows={tableRows}
              emptyMessage="Render a chart to inspect exact underlying data values."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
