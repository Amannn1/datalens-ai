"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw, SearchCheck, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { DataTable } from "@/components/DataTable";
import { DatasetGate } from "@/components/DatasetGate";
import { formatDateTime, formatNumber } from "@/lib/formatters";
import type { CleaningLog, CleaningProposal, DataProfile, DatasetPreview } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export default function CleaningStudioPage() {
  const { token, activeDataset, activeVersionId, versions, refreshVersions, notify } =
    useWorkspace();

  const [profile, setProfile] = useState<DataProfile | null>(null);
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [proposals, setProposals] = useState<CleaningProposal[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [logs, setLogs] = useState<CleaningLog[]>([]);

  const [scanning, setScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadData = useCallback(async () => {
    if (!token || !activeDataset) return;
    try {
      const [prof, prev, logList] = await Promise.all([
        api.getProfile(token, activeDataset.id, activeVersionId),
        api.getPreview(token, activeDataset.id, activeVersionId),
        api.getCleaningLogs(token, activeDataset.id),
      ]);
      setProfile(prof);
      setPreview(prev);
      setLogs(logList);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to load cleaning profile.");
    }
  }, [token, activeDataset, activeVersionId, notify]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      setProposals([]);
      setSelectedIds([]);
      setHasScanned(false);
      if (token && activeDataset) {
        await loadData();
      } else {
        setProfile(null);
        setPreview(null);
        setLogs([]);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, activeDataset, activeVersionId, loadData]);

  async function handleInspect() {
    if (!token || !activeDataset) return;
    setBusyAction(true);
    try {
      await api.inspectDataset(token, activeDataset.id);
      await loadData();
      notify("success", "Re-inspected active dataset quality metrics.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Inspection failed.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleScanProposals() {
    if (!token || !activeDataset) return;
    setScanning(true);
    try {
      const list = await api.previewCleaning(token, activeDataset.id, activeVersionId);
      setProposals(list);
      setSelectedIds(list.map((p) => p.operation_id));
      setHasScanned(true);
      if (list.length === 0) {
        notify("success", "Dataset looks clean — no automated cleaning proposals needed.");
      }
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Cleaning scan failed.");
    } finally {
      setScanning(false);
    }
  }

  async function handleSingleDecision(opId: string, decision: "approve" | "reject") {
    if (!token || !activeDataset) return;
    setBusyAction(true);
    try {
      const res = await api.approveCleaning(token, activeDataset.id, opId, decision);
      setProposals((prev) => prev.filter((p) => p.operation_id !== opId));
      setSelectedIds((prev) => prev.filter((id) => id !== opId));
      if (decision === "approve" && res.dataset_version_id) {
        await refreshVersions(activeDataset.id, res.dataset_version_id);
      }
      await loadData();
      notify("success", `Operation ${decision === "approve" ? "applied to new version" : "rejected"}.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to execute cleaning decision.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBatchDecision(decision: "approve" | "reject") {
    if (!token || !activeDataset || selectedIds.length === 0) return;
    setBusyAction(true);
    try {
      const res = await api.approveCleaningBatch(token, activeDataset.id, selectedIds, decision);
      const processedSet = new Set(selectedIds);
      setProposals((prev) => prev.filter((p) => !processedSet.has(p.operation_id)));
      setSelectedIds([]);
      if (decision === "approve" && res.dataset_version_id) {
        await refreshVersions(activeDataset.id, res.dataset_version_id);
      }
      await loadData();
      notify(
        "success",
        `${decision === "approve" ? "Approved" : "Rejected"} ${selectedIds.length} cleaning actions.`
      );
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Batch operation failed.");
    } finally {
      setBusyAction(false);
    }
  }

  function toggleSelection(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="Data Cleaning Studio"
        description="Select or upload a dataset to detect nulls, duplicates, messy strings, and outliers with safe immutable version rollback."
      />
    );
  }

  const activeVerObj = versions.find((v) => v.id === activeVersionId) || versions[versions.length - 1];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            Immutable Versioning Engine
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Data Cleaning Studio
          </h1>
          <p className="text-xs text-slate-500">
            Working on <span className="font-semibold text-slate-700">{activeDataset.name}</span>{" "}
            {activeVerObj ? `(v${activeVerObj.version_number} · ${activeVerObj.kind})` : ""} —{" "}
            v1 original stays permanently preserved.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleInspect()}
            disabled={busyAction}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-inspect Quality
          </button>
          <button
            type="button"
            onClick={() => void handleScanProposals()}
            disabled={scanning || busyAction}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <SearchCheck className="h-3.5 w-3.5" />
            {scanning ? "Scanning Dataset…" : "Scan & Recommend Fixes"}
          </button>
        </div>
      </div>

      {/* Health Score KPI Strip */}
      {profile && (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Quality Score</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {profile.data_quality_score}/100 ({profile.quality_grade})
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
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Type Warnings</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {formatNumber(profile.type_issue_count ?? 0)}
            </div>
          </div>
        </section>
      )}

      {/* Pending Cleaning Proposals */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Recommended Cleaning Actions ({proposals.length})
            </h2>
            <p className="text-xs text-slate-500">
              Review risk levels and affected row counts before applying changes.
            </p>
          </div>

          {proposals.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={selectedIds.length === 0 || busyAction}
                onClick={() => void handleBatchDecision("approve")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Approve Selected ({selectedIds.length})
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0 || busyAction}
                onClick={() => void handleBatchDecision("reject")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Reject Selected
              </button>
            </div>
          )}
        </div>

        {proposals.length === 0 ? (
          hasScanned ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-xs font-medium text-emerald-800">
              All quality checks passed — zero pending cleaning actions needed for this version.
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Click <strong>Scan &amp; Recommend Fixes</strong> above to check for cleaning proposals.
            </div>
          )
        ) : (
          <div className="space-y-3">
            {proposals.map((prop) => {
              const checked = selectedIds.includes(prop.operation_id);
              return (
                <div
                  key={prop.operation_id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                >
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelection(prop.operation_id)}
                      className="mt-1 h-4 w-4 rounded accent-emerald-600"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{prop.operation}</span>
                        {prop.column && (
                          <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-800">
                            {prop.column}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            prop.risk === "high"
                              ? "bg-rose-100 text-rose-700"
                              : prop.risk === "medium"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {prop.risk} risk
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                          ~{formatNumber(prop.affected_rows)} rows affected
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{prop.reason}</p>
                    </div>
                  </label>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleSingleDecision(prop.operation_id, "approve")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleSingleDecision(prop.operation_id, "reject")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Audit History & Live Table Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Cleaning Audit Log</h2>
          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              No cleaning operations logged yet.
            </div>
          ) : (
            <div className="max-h-[360px] space-y-2.5 overflow-y-auto">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {log.operation} {log.column ? `(${log.column})` : ""}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        log.status === "applied"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Affected {formatNumber(log.affected_rows)} rows · {formatDateTime(log.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2 lg:col-span-7">
          <h2 className="text-sm font-bold text-slate-900">Active Version Data Preview (Top 50 Rows)</h2>
          <DataTable
            columns={preview?.columns.map((c) => c.name) || []}
            rows={preview?.rows || []}
            maxRows={50}
          />
        </section>
      </div>
    </div>
  );
}
