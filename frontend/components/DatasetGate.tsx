"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Database, Sparkles, Upload } from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";

interface DatasetGateProps {
  title: string;
  description: string;
}

export function DatasetGate({ title, description }: DatasetGateProps) {
  const { apiOnline, loadSampleData, notify } = useWorkspace();
  const [loadingSample, setLoadingSample] = useState(false);

  async function handleSample() {
    setLoadingSample(true);
    try {
      await loadSampleData();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not load sample dataset.");
    } finally {
      setLoadingSample(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 text-blue-600">
        <Database className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">{description}</p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleSample}
          disabled={loadingSample || !apiOnline}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {loadingSample ? "Loading Sample Dataset…" : "Load Built-In Sales Sample"}
        </button>

        <Link
          href="/datasets"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-slate-50"
        >
          <Upload className="h-4 w-4 text-blue-600" />
          Upload CSV / Excel
        </Link>
      </div>
    </div>
  );
}
