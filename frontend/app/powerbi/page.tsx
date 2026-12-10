"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarRange,
  Download,
  Filter,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { api } from "@/lib/api";
import { DataChart } from "@/components/DataChart";
import { DataTable } from "@/components/DataTable";
import { DatasetGate } from "@/components/DatasetGate";
import { formatKpiValue, formatNumber } from "@/lib/formatters";
import type { DashboardResponse } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export default function PowerBiDashboardPage() {
  const { token, activeDataset, activeVersionId, notify } = useWorkspace();

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingPack, setExportingPack] = useState(false);

  const [focus, setFocus] = useState("");
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({});
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchDashboard = useCallback(
    async (opts?: {
      focus?: string;
      filters?: Record<string, string[]>;
      startDate?: string;
      endDate?: string;
      dateColumn?: string | null;
    }) => {
      if (!token || !activeDataset) return;
      setLoading(true);
      try {
        const cleanFilters: Record<string, string[]> = {};
        if (opts?.filters) {
          for (const [col, vals] of Object.entries(opts.filters)) {
            if (vals.length > 0) cleanFilters[col] = vals;
          }
        }
        const res = await api.runDashboard(token, activeDataset.id, {
          focus: opts?.focus || null,
          versionId: activeVersionId,
          filters: cleanFilters,
          dateColumn: opts?.dateColumn || null,
          startDate: opts?.startDate || null,
          endDate: opts?.endDate || null,
        });
        setDashboard(res);
      } catch (err) {
        notify("error", err instanceof Error ? err.message : "Failed to build Power BI dashboard.");
      } finally {
        setLoading(false);
      }
    },
    [token, activeDataset, activeVersionId, notify]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      setSelectedFilters({});
      setFocus("");
      setStartDate("");
      setEndDate("");
      if (token && activeDataset) {
        await fetchDashboard();
      } else {
        setDashboard(null);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, activeDataset, activeVersionId, fetchDashboard]);

  function toggleCategoryValue(column: string, option: string) {
    setSelectedFilters((prev) => {
      const current = prev[column] || [];
      const exists = current.includes(option);
      const updated = exists ? current.filter((v) => v !== option) : [...current, option];
      return { ...prev, [column]: updated };
    });
  }

  function handleApplySlicers() {
    void fetchDashboard({
      focus,
      filters: selectedFilters,
      startDate,
      endDate,
      dateColumn: dashboard?.available_slicers?.date_column,
    });
  }

  function handleResetSlicers() {
    setFocus("");
    setSelectedFilters({});
    setStartDate("");
    setEndDate("");
    void fetchDashboard();
  }

  async function handleExportPowerBiPack() {
    if (!token || !activeDataset) return;
    setExportingPack(true);
    try {
      const queued = await api.queueReport(token, activeDataset.id, "pbi_pack", activeVersionId);
      const reportId = queued.id;
      for (let i = 0; i < 6; i++) {
        const list = await api.listReports(token, activeDataset.id);
        const match = list.find((r) => r.id === reportId);
        if (match?.status === "completed") break;
        await new Promise((r) => setTimeout(r, 600));
      }
      await api.downloadReport(token, reportId, `${activeDataset.name}_powerbi_pack.zip`);
      notify("success", "Power BI Pack (.zip) generated and downloaded!");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not export Power BI Pack.");
    } finally {
      setExportingPack(false);
    }
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="Launch Power BI Executive Dashboard"
        description="Activate any dataset to unlock interactive cross-filtering category & date slicers, KPI scorecards, 2×2 BI visuals, and 1-click Power BI pack exports."
      />
    );
  }

  const slicers = dashboard?.available_slicers;
  const activeFilterCount =
    Object.values(selectedFilters).reduce((acc, arr) => acc + arr.length, 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 uppercase">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Interactive BI Canvas
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {dashboard?.title || "Power BI Executive Dashboard"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              Showing{" "}
              <strong className="text-slate-800 tabular-nums">
                {formatNumber(dashboard?.filtered_row_count ?? activeDataset.row_count)}
              </strong>{" "}
              of{" "}
              <strong className="text-slate-800 tabular-nums">
                {formatNumber(dashboard?.total_row_count ?? activeDataset.row_count)}
              </strong>{" "}
              rows
            </span>
            {dashboard?.data_quality_score !== null && dashboard?.data_quality_score !== undefined && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                Quality {dashboard.data_quality_score}/100
              </span>
            )}
            {dashboard?.auto_typed_columns && dashboard.auto_typed_columns.length > 0 && (
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-medium text-blue-700">
                Auto-typed: {dashboard.auto_typed_columns.join(", ")}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPowerBiPack}
            disabled={exportingPack || loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-amber-400 hover:to-orange-400 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingPack ? "Building Power BI Pack…" : "Export Power BI Pack (.zip)"}
          </button>
          <button
            type="button"
            onClick={handleApplySlicers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Power BI Cross-Filter Slicers Bar */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Dashboard Slicers</h2>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                {activeFilterCount} active
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetSlicers}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleApplySlicers}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              Apply Slicers
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Focus Input */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Focus / Objective</label>
            <input
              type="text"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              placeholder="e.g. Regional Margin & Sales"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Date Range Slicer */}
          {slicers?.date_column && (
            <div className="lg:col-span-1">
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
                <CalendarRange className="h-3.5 w-3.5 text-indigo-500" />
                {slicers.date_column} Range
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  min={slicers.date_bounds?.min}
                  max={slicers.date_bounds?.max}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="date"
                  value={endDate}
                  min={slicers.date_bounds?.min}
                  max={slicers.date_bounds?.max}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Category Slicers */}
          {(slicers?.category_slicers || []).slice(0, 4).map((cat) => {
            const chosen = selectedFilters[cat.column] || [];
            return (
              <div key={cat.column} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="truncate">{cat.column}</span>
                  {chosen.length > 0 && (
                    <span className="text-[10px] font-bold text-indigo-600">{chosen.length} selected</span>
                  )}
                </div>
                <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
                  {cat.options.map((opt) => {
                    const active = chosen.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleCategoryValue(cat.column, opt)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                          active
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {loading && !dashboard ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">
          Compiling Power BI scorecard &amp; visuals…
        </div>
      ) : dashboard ? (
        <>
          {/* KPI Scorecards */}
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {dashboard.kpis.map((kpi, idx) => (
              <div
                key={`${kpi.label}-${idx}`}
                className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 to-indigo-500" />
                <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
                <div className="mt-2 truncate text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatKpiValue(kpi.value, kpi.format)}
                </div>
                {kpi.subtext && (
                  <div className="mt-1 truncate text-[11px] text-slate-500">{kpi.subtext}</div>
                )}
              </div>
            ))}
          </section>

          {/* 2x2 BI Visual Canvas */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {dashboard.charts.map((chart, idx) => (
              <DataChart
                key={`${chart.title || "bi"}-${idx}`}
                chart={chart}
                height={320}
                palette={idx % 2 === 0 ? "corporate" : "emerald"}
                subtitle={`Filtered slice (${formatNumber(dashboard.filtered_row_count)} rows)`}
              />
            ))}
          </section>

          {/* Top Performers Matrices */}
          {dashboard.top_performers && dashboard.top_performers.length > 0 && (
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {dashboard.top_performers.map((panel, idx) => (
                <div key={idx} className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900">{panel.title}</h3>
                  <DataTable
                    columns={panel.rows.length ? Object.keys(panel.rows[0]) : []}
                    rows={panel.rows}
                    maxRows={10}
                  />
                </div>
              ))}
            </section>
          )}

          {/* Executive Brief & Recommendations */}
          {(dashboard.executive_summary ||
            (dashboard.insights && dashboard.insights.length > 0) ||
            (dashboard.recommendations && dashboard.recommendations.length > 0)) && (
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">Executive Summary &amp; Insights</h3>
                </div>
                {dashboard.executive_summary && (
                  <p className="mb-3 text-xs leading-relaxed text-slate-700">
                    {dashboard.executive_summary}
                  </p>
                )}
                <ul className="space-y-2">
                  {(dashboard.insights || []).map((insight, i) => (
                    <li
                      key={i}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700"
                    >
                      {insight}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="mb-3 text-sm font-bold text-slate-900">Action Recommendations</h3>
                {dashboard.recommendations && dashboard.recommendations.length > 0 ? (
                  <div className="space-y-3">
                    {dashboard.recommendations.map((rec, i) => (
                      <div key={i} className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {rec.recommendation}
                          </span>
                          {rec.priority && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                              {rec.priority}
                            </span>
                          )}
                        </div>
                        {(rec.finding || rec.expected_benefit) && (
                          <p className="mt-1 text-xs text-slate-600">
                            {rec.finding} {rec.expected_benefit}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No targeted recommendations for this slice.</p>
                )}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
