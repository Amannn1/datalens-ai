"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Database,
  FileSpreadsheet,
  Grid2x2,
  HelpCircle,
  LayoutDashboard,
  LineChart,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn, formatBytes, formatDateTime, formatNumber } from "@/lib/formatters";
import type { WorkspaceHome } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

interface ModuleCardConfig {
  id: string;
  href: string;
  title: string;
  description: string;
  badge: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MODULE_CARDS: ModuleCardConfig[] = [
  {
    id: "chart",
    href: "/chart",
    title: "Chart Studio",
    description:
      "Build interactive Bar, Line, Area, Donut, Scatter & Histogram visuals with live aggregations and 2× PNG/CSV exports.",
    badge: "Visual Builder",
    accent: "from-blue-600 to-cyan-500",
    icon: BarChart3,
  },
  {
    id: "powerbi",
    href: "/powerbi",
    title: "Power BI Dashboard",
    description:
      "Executive KPI scorecards, dynamic category & date range slicers, 2×2 BI grid, top performers & 1-click Power BI .zip export.",
    badge: "Interactive BI",
    accent: "from-indigo-600 to-blue-500",
    icon: LayoutDashboard,
  },
  {
    id: "analytics",
    href: "/analytics",
    title: "Analysis & EDA",
    description:
      "Automated Ridge & K-Means pipeline, Pearson correlation heatmap, hypothesis tests, forecasting & DuckDB SQL console.",
    badge: "Statistical Lab",
    accent: "from-violet-600 to-indigo-500",
    icon: LineChart,
  },
  {
    id: "reports",
    href: "/reports",
    title: "Reports & Export",
    description:
      "Generate branded Executive PDFs, multi-sheet Excel workbooks (.xlsx), Power BI packs, versioned CSVs & monitor jobs.",
    badge: "Deliverables",
    accent: "from-emerald-600 to-teal-500",
    icon: FileSpreadsheet,
  },
  {
    id: "others",
    href: "/others",
    title: "Others Hub",
    description:
      "Launch Conversational AI Data Analyst, Hybrid Data Cleaning Studio, Multi-Sheet Uploader & Guest Account Sync.",
    badge: "AI & Data Suite",
    accent: "from-amber-500 to-orange-500",
    icon: Grid2x2,
  },
];

export default function HomePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
    apiOnline,
    token,
    user,
    datasets,
    activeDataset,
    selectDataset,
    refreshDatasets,
    loadSampleData,
    notify,
  } = useWorkspace();

  const [homeSummary, setHomeSummary] = useState<WorkspaceHome | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!apiOnline) return;
    api
      .getWorkspaceHome(token)
      .then((res) => {
        if (active) setHomeSummary(res);
      })
      .catch(() => {
        // Silent fallback to local context metrics
      });
    return () => {
      active = false;
    };
  }, [apiOnline, token, datasets.length]);

  async function handleLoadSample() {
    setSampleBusy(true);
    try {
      await loadSampleData();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not load sample data.");
    } finally {
      setSampleBusy(false);
    }
  }

  async function handleQuickUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !token) return;
    setUploadBusy(true);
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        const sheets = await api.previewWorksheets(token, file);
        if (sheets.worksheets.length > 1) {
          notify(
            "info",
            `${file.name} has ${sheets.worksheets.length} worksheets. Opening Dataset Uploader to choose a sheet.`
          );
          router.push("/datasets");
          return;
        }
      }
      const created = await api.uploadDataset(token, file);
      await refreshDatasets(created.id);
      notify("success", `Uploaded ${created.name} (${formatNumber(created.row_count)} rows) cleanly!`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to upload file.");
    } finally {
      setUploadBusy(false);
    }
  }

  const stats = homeSummary?.workspace;
  const datasetCount = stats?.dataset_count ?? datasets.length;
  const totalRows =
    stats?.total_rows ?? datasets.reduce((acc, item) => acc + (item.row_count ?? 0), 0);
  const reportCount = stats?.report_count ?? 0;
  const qualityScore = stats?.avg_quality_score;

  return (
    <div className="space-y-8">
      {/* Hidden quick CSV/XLSX input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        className="hidden"
        onChange={handleQuickUpload}
      />

      {/* Executive Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xl sm:p-8 lg:p-10">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-cyan-200 backdrop-blur-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Zero-Hallucination Engine · Every KPI Verified in Python &amp; DuckDB</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
              Welcome to DataLens AI{user?.display_name ? `, ${user.display_name}` : ""}
            </h1>

            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Turn raw CSV and Excel spreadsheets into board-ready charts, sliced Power BI
              dashboards, predictive forecasts, and verified executive reports — starting directly in
              your workspace with zero login friction.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={sampleBusy || !apiOnline}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition hover:from-blue-400 hover:to-cyan-400 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {sampleBusy ? "Loading Sample Dataset…" : "Load Built-In Sales Sample"}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadBusy || !apiOnline}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/15 disabled:opacity-50"
              >
                <Upload className="h-4 w-4 text-cyan-300" />
                {uploadBusy ? "Uploading…" : "Quick Upload CSV / XLSX"}
              </button>

              <Link
                href="/analyst"
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-indigo-500/20 px-4 py-2.5 text-sm font-semibold text-indigo-100 transition hover:bg-indigo-500/30"
              >
                <Bot className="h-4 w-4 text-indigo-300" />
                Ask AI Analyst
              </Link>
            </div>
          </div>

          {/* Right Quick Context Panel */}
          <div className="w-full shrink-0 rounded-2xl border border-white/15 bg-white/5 p-5 backdrop-blur-md lg:w-[320px]">
            <div className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Active Workspace Context
            </div>
            {activeDataset ? (
              <div className="mt-3 space-y-3">
                <div>
                  <div className="truncate text-base font-bold text-white">{activeDataset.name}</div>
                  <div className="text-xs text-slate-300">
                    {formatNumber(activeDataset.row_count)} rows ·{" "}
                    {formatNumber(activeDataset.column_count)} columns ·{" "}
                    {formatBytes(activeDataset.size_bytes)}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    href="/powerbi"
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
                  >
                    Open Dashboard
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </Link>
                  <Link
                    href="/cleaning"
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    Clean Data
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs text-slate-300">
                <p>No active dataset selected yet.</p>
                <p className="text-slate-400">
                  Click <strong className="text-white">Load Built-In Sales Sample</strong> to explore
                  every BI module in 1 click, or upload your own spreadsheet.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Workspace KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Workspace Datasets</div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(datasetCount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Immutable v1 + cleaned revisions</div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Total Indexed Rows</div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(totalRows)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Ready for DuckDB &amp; Python analytics</div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Average Quality Score</div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {qualityScore !== null && qualityScore !== undefined ? `${qualityScore}/100` : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">Completeness, duplicates &amp; schema check</div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Generated Reports</div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(reportCount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">PDF, Excel &amp; Power BI packs</div>
        </div>
      </section>

      {/* Primary Home Launcher Grid (5 Required Home Options) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              Analytics &amp; BI Workspace Modules
            </h2>
            <p className="text-xs text-slate-500">
              Select a workspace below, or open{" "}
              <Link href="/help" className="font-semibold text-blue-600 hover:underline">
                Help
              </Link>{" "}
              &amp;{" "}
              <Link href="/settings" className="font-semibold text-blue-600 hover:underline">
                Settings
              </Link>{" "}
              at the top-left anytime.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {MODULE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.id}
                href={card.href}
                className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-900/5"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={cn(
                        "flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm",
                        card.accent
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      {card.badge}
                    </span>
                  </div>

                  <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-blue-700">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {card.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <span>Open {card.title}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}

          {/* Quick Utility Card Linking Top-Left Help & Settings + Account */}
          <div className="flex flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-100/70 p-6">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs">
                Quick Preferences &amp; Docs
              </span>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                Help, Settings &amp; Workspace Sync
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Inspect Gemini/Ollama fallback status, customize table density, read the platform
                guide, or upgrade your Guest Workspace into a permanent account.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/help"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
              >
                <HelpCircle className="h-3.5 w-3.5 text-blue-600" />
                Help Guide
              </Link>
              <Link
                href="/settings"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
              >
                <Settings className="h-3.5 w-3.5 text-indigo-600" />
                Settings
              </Link>
              <Link
                href="/account"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Account
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Recent Datasets Directory Strip */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Your Workspace Datasets</h2>
            <p className="text-xs text-slate-500">
              Click any dataset to activate it across Chart Studio, Power BI Dashboard, and Analysis.
            </p>
          </div>
          <Link
            href="/datasets"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
          >
            <Database className="h-3.5 w-3.5" />
            Manage All Datasets
          </Link>
        </div>

        {datasets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-8 text-center">
            <p className="text-sm font-medium text-slate-700">No datasets in this workspace yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Load the built-in retail sample or upload a CSV / Excel file from the hero banner above.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {datasets.slice(0, 6).map((ds) => {
              const selected = activeDataset?.id === ds.id;
              return (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => selectDataset(ds.id)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border p-4 text-left transition-all",
                    selected
                      ? "border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/15"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">{ds.name}</span>
                    {selected && (
                      <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-600 tabular-nums">
                    {formatNumber(ds.row_count)} rows · {formatNumber(ds.column_count)} cols ·{" "}
                    {formatBytes(ds.size_bytes)}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-400">
                    Added {formatDateTime(ds.created_at)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
