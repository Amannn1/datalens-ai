"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Package,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { api } from "@/lib/api";
import { DatasetGate } from "@/components/DatasetGate";
import { formatDateTime, formatNumber } from "@/lib/formatters";
import type { JobItem, ReportItem } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export default function ReportsExportPage() {
  const { token, activeDataset, activeVersionId, versions, notify } = useWorkspace();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [queueingFormat, setQueueingFormat] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadArchive = useCallback(async () => {
    if (!token || !activeDataset) return;
    setLoading(true);
    try {
      const [repList, jobList] = await Promise.all([
        api.listReports(token, activeDataset.id),
        api.listDatasetJobs(token, activeDataset.id),
      ]);
      setReports(repList);
      setJobs(jobList);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to load reports & jobs.");
    } finally {
      setLoading(false);
    }
  }, [token, activeDataset, notify]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      if (token && activeDataset) {
        await loadArchive();
      } else {
        setReports([]);
        setJobs([]);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, activeDataset, loadArchive]);

  async function handleGenerate(format: "pdf" | "xlsx" | "pbi_pack") {
    if (!token || !activeDataset) return;
    setQueueingFormat(format);
    try {
      await api.queueReport(token, activeDataset.id, format, activeVersionId);
      notify("success", `Generated ${format.toUpperCase()} deliverable.`);
      await loadArchive();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : `Failed to generate ${format} report.`);
    } finally {
      setQueueingFormat(null);
    }
  }

  async function handleDownloadReport(rep: ReportItem) {
    if (!token || !activeDataset) return;
    setDownloadingId(rep.id);
    const ext = rep.format === "pbi_pack" ? "zip" : rep.format;
    try {
      await api.downloadReport(token, rep.id, `${activeDataset.name}_report.${ext}`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDownloadData(format: "csv" | "xlsx", versionId?: string | null) {
    if (!token || !activeDataset) return;
    try {
      await api.downloadDataset(
        token,
        activeDataset.id,
        format,
        `${activeDataset.name}.${format}`,
        versionId ?? activeVersionId
      );
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Dataset export failed.");
    }
  }

  async function handleDownloadOriginal() {
    if (!token || !activeDataset) return;
    try {
      await api.downloadOriginal(token, activeDataset.id, activeDataset.original_filename);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Original download failed.");
    }
  }

  async function handleRetryJob(jobId: string) {
    if (!token) return;
    try {
      await api.retryJob(token, jobId);
      notify("info", "Job re-queued.");
      await loadArchive();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not retry job.");
    }
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="Reports & Export Center"
        description="Select or upload a dataset to generate branded Executive PDFs, Excel workbooks (.xlsx), Power BI export bundles (.zip), and cleaned CSV downloads."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 uppercase">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Deliverables &amp; Versions
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Reports &amp; Export Studio
          </h1>
          <p className="text-xs text-slate-500">
            Export verified deliverables and versioned datasets for{" "}
            <span className="font-semibold text-slate-700">{activeDataset.name}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadArchive()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Archive
        </button>
      </div>

      {/* Deliverable Generator Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-bold text-slate-900">Executive PDF Report</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Formatted summary tables, column statistics, quality scorecards, and AI insights ready
              to present.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate("pdf")}
            disabled={queueingFormat !== null}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {queueingFormat === "pdf" ? "Generating PDF…" : "Generate PDF Report"}
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-bold text-slate-900">Multi-Sheet Excel (.xlsx)</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Styled workbook containing cleaned rows, profiling metrics, and summary tabs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate("xlsx")}
            disabled={queueingFormat !== null}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {queueingFormat === "xlsx" ? "Generating Excel…" : "Generate Excel Workbook"}
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Package className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-bold text-slate-900">Power BI Pack (.zip)</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Includes <code className="font-mono">dataset_clean.csv</code>, KPI schema JSON, and
              Power BI Desktop import guide.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate("pbi_pack")}
            disabled={queueingFormat !== null}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-400 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {queueingFormat === "pbi_pack" ? "Packaging Zip…" : "Generate Power BI Pack"}
          </button>
        </div>
      </section>

      {/* Instant Dataset Exports */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Instant Active Dataset Export</h2>
          <p className="text-xs text-slate-500">
            Download the active dataset version directly in CSV, Excel, or untouched original upload.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadData("csv")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadData("xlsx")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            Download XLSX
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadOriginal()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Original Raw Upload
          </button>
        </div>
      </section>

      {/* Generated Reports Archive */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-3 text-sm font-bold text-slate-900">Generated Report Archive</h2>
        {reports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            No generated reports yet. Click one of the report cards above to build your first deliverable.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Format</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 pr-4 font-semibold">Created</th>
                  <th className="py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={rep.id}>
                    <td className="py-3 pr-4 font-bold text-slate-900 uppercase">
                      {rep.format === "pbi_pack" ? "Power BI Pack (.zip)" : rep.format}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          rep.status === "completed"
                            ? "bg-emerald-50 text-emerald-700"
                            : rep.status === "failed"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {rep.status === "completed" && <CheckCircle2 className="h-3 w-3" />}
                        {rep.status}
                      </span>
                      {rep.error && <div className="mt-1 text-[11px] text-rose-600">{rep.error}</div>}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{formatDateTime(rep.created_at)}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        disabled={rep.status !== "completed" || downloadingId === rep.id}
                        onClick={() => void handleDownloadReport(rep)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                      >
                        <Download className="h-3 w-3" />
                        {downloadingId === rep.id ? "Downloading…" : "Download"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Version Lineage & Jobs Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Dataset Version Snapshots</h2>
          <div className="space-y-2.5">
            {versions.map((ver) => (
              <div
                key={ver.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">
                    v{ver.version_number} · {ver.kind}
                  </span>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {formatNumber(ver.row_count)} rows × {ver.column_count} cols ·{" "}
                    {formatDateTime(ver.created_at)}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadData("csv", ver.id)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadData("xlsx", ver.id)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    XLSX
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Background Jobs Monitor</h2>
          {jobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              No background processing jobs recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {jobs.slice(0, 8).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {job.job_type} · <span className="uppercase">{job.status}</span> ({job.progress}%)
                    </div>
                    {job.error && <div className="truncate text-[11px] text-rose-600">{job.error}</div>}
                    <div className="text-[11px] text-slate-400">{formatDateTime(job.created_at)}</div>
                  </div>
                  {job.status === "failed" && (
                    <button
                      type="button"
                      onClick={() => void handleRetryJob(job.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
