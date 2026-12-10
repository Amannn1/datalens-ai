"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import { DataTable } from "@/components/DataTable";
import { MAX_UPLOAD_MB } from "@/lib/config";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/formatters";
import type { DataProfile, DatasetPreview } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

type InspectorTab = "preview" | "profile" | "health" | "versions";

export default function DatasetsPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
    token,
    apiOnline,
    datasets,
    activeDataset,
    versions,
    activeVersionId,
    selectDataset,
    selectVersion,
    refreshDatasets,
    loadSampleData,
    notify,
  } = useWorkspace();

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [worksheets, setWorksheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("preview");
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [profile, setProfile] = useState<DataProfile | null>(null);
  const [loadingInspector, setLoadingInspector] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchInspector = useCallback(async () => {
    if (!token || !activeDataset) return;
    setLoadingInspector(true);
    try {
      const [prev, prof] = await Promise.all([
        api.getPreview(token, activeDataset.id, activeVersionId),
        api.getProfile(token, activeDataset.id, activeVersionId),
      ]);
      setPreview(prev);
      setProfile(prof);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to inspect dataset.");
    } finally {
      setLoadingInspector(false);
    }
  }, [token, activeDataset, activeVersionId, notify]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      if (token && activeDataset) {
        await fetchInspector();
      } else {
        setPreview(null);
        setProfile(null);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, activeDataset, activeVersionId, fetchInspector]);

  async function handleFileSelected(file: File) {
    if (!token) return;
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      notify("error", `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`);
      return;
    }
    setPendingFile(file);
    setWorksheets([]);
    setSelectedSheet("");

    if (/\.xlsx?$/i.test(file.name)) {
      try {
        const res = await api.previewWorksheets(token, file);
        setWorksheets(res.worksheets);
        setSelectedSheet(res.selected || res.worksheets[0] || "");
      } catch {
        // Proceed with single default worksheet
      }
    }
  }

  async function handleUploadSubmit() {
    if (!token || !pendingFile) return;
    setUploading(true);
    try {
      const created = await api.uploadDataset(token, pendingFile, selectedSheet || null);
      setPendingFile(null);
      setWorksheets([]);
      setSelectedSheet("");
      await refreshDatasets(created.id);
      notify("success", `Uploaded ${created.name} (${formatNumber(created.row_count)} rows).`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Dataset upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSample() {
    setSampleBusy(true);
    try {
      await loadSampleData();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to load sample dataset.");
    } finally {
      setSampleBusy(false);
    }
  }

  async function handleDeleteDataset(datasetId: string) {
    if (!token) return;
    try {
      await api.deleteDataset(token, datasetId);
      setConfirmDeleteId(null);
      await refreshDatasets();
      notify("info", "Dataset removed from workspace.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to delete dataset.");
    }
  }

  async function handleInspectRefresh() {
    if (!token || !activeDataset) return;
    try {
      await api.inspectDataset(token, activeDataset.id);
      await fetchInspector();
      notify("success", "Quality profile recalculated.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Re-inspection failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase">
            <Database className="h-3.5 w-3.5" />
            Data Ingestion &amp; Catalog
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Datasets &amp; Upload Manager
          </h1>
          <p className="text-xs text-slate-500">
            Upload CSV or Excel spreadsheets up to {MAX_UPLOAD_MB} MB with automatic worksheet
            discovery and immutable versioning.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSample()}
          disabled={sampleBusy || !apiOnline}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {sampleBusy ? "Loading Sample…" : "Load Built-In Sales Sample"}
        </button>
      </div>

      {/* Upload Dropzone & Directory */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">Upload New Spreadsheet</h2>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleFileSelected(file);
            }}
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFileSelected(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <Upload className="h-8 w-8 text-blue-600" />
            <p className="mt-3 text-xs font-bold text-slate-800">
              {pendingFile ? pendingFile.name : "Click or drag CSV / Excel file here"}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {pendingFile
                ? `${formatBytes(pendingFile.size)} selected`
                : `Supports .csv, .xlsx, .xls up to ${MAX_UPLOAD_MB} MB`}
            </p>
          </div>

          {worksheets.length > 1 && (
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Select Excel Worksheet ({worksheets.length} found)
              </label>
              <select
                value={selectedSheet}
                onChange={(e) => setSelectedSheet(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800"
              >
                {worksheets.map((ws) => (
                  <option key={ws} value={ws}>
                    {ws}
                  </option>
                ))}
              </select>
            </div>
          )}

          {pendingFile && (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => void handleUploadSubmit()}
                disabled={uploading}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {uploading ? "Ingesting File…" : "Upload & Profile Dataset"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingFile(null);
                  setWorksheets([]);
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          )}
        </section>

        {/* Dataset Directory */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Workspace Datasets ({datasets.length})
          </h2>
          {datasets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
              No datasets uploaded yet. Drop a spreadsheet on the left or load the sample data.
            </div>
          ) : (
            <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
              {datasets.map((ds) => {
                const isActive = activeDataset?.id === ds.id;
                return (
                  <div
                    key={ds.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                      isActive
                        ? "border-blue-500 bg-blue-50/50"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectDataset(ds.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">{ds.name}</span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            <CheckCircle2 className="h-3 w-3" />
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {formatNumber(ds.row_count)} rows · {formatNumber(ds.column_count)} cols ·{" "}
                        {formatBytes(ds.size_bytes)} · {formatDateTime(ds.created_at)}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {confirmDeleteId === ds.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDataset(ds.id)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ds.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete dataset"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Active Dataset Deep Inspector */}
      {activeDataset && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["preview", "50-Row Preview"],
                  ["profile", "Column Profile"],
                  ["health", "Quality Health"],
                  ["versions", `Versions (${versions.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectorTab(id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    inspectorTab === id
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleInspectRefresh()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingInspector ? "animate-spin" : ""}`} />
              Re-inspect
            </button>
          </div>

          {inspectorTab === "preview" && (
            <DataTable
              columns={preview?.columns.map((c) => c.name) || []}
              rows={preview?.rows || []}
              maxRows={50}
            />
          )}

          {inspectorTab === "profile" && profile && (
            <DataTable
              columns={["Column", "Type", "Missing %", "Unique", "Mean", "Std", "Outliers"]}
              rows={profile.columns.map((c) => ({
                Column: c.name,
                Type: c.dtype,
                "Missing %": `${c.missing_percent.toFixed(1)}%`,
                Unique: c.unique_count,
                Mean: c.statistics?.mean !== undefined ? Number(c.statistics.mean.toFixed(2)) : "—",
                Std: c.statistics?.std !== undefined ? Number(c.statistics.std.toFixed(2)) : "—",
                Outliers: c.potential_outlier_count ?? 0,
              }))}
            />
          )}

          {inspectorTab === "health" && profile && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs text-slate-500">Quality Grade</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {profile.data_quality_score}/100 ({profile.quality_grade})
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs text-slate-500">Completeness</div>
                <div className="mt-1 text-xl font-bold text-emerald-700">
                  {profile.completeness_percentage.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs text-slate-500">Duplicate Rows</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {formatNumber(profile.duplicate_row_count)} ({profile.duplicate_percentage.toFixed(1)}%)
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs text-slate-500">Numeric Columns</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {profile.numeric_columns.length}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === "versions" && token && (
            <div className="space-y-2.5">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 text-xs ${
                    ver.id === activeVersionId
                      ? "border-blue-400 bg-blue-50/50"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      v{ver.version_number} · {ver.kind}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {formatNumber(ver.row_count)} rows × {ver.column_count} cols ·{" "}
                      {formatDateTime(ver.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => selectVersion(ver.id)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {ver.id === activeVersionId ? "Selected" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void api.downloadDataset(
                          token,
                          activeDataset.id,
                          "csv",
                          `${activeDataset.name}_v${ver.version_number}.csv`,
                          ver.id
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-slate-700"
                    >
                      <Download className="h-3 w-3" />
                      CSV
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
