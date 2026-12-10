"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, BookOpen, HelpCircle, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";

const MODULES_GUIDE = [
  {
    name: "Chart Studio",
    path: "/chart",
    summary:
      "Configure X/Y axes, aggregations (sum, mean, median, min, max, count), Top-N filtering, and download high-DPI PNG images or raw CSVs.",
  },
  {
    name: "Power BI Dashboard",
    path: "/powerbi",
    summary:
      "Interactive executive scorecards with multi-category slicers, date range slicing, 2×2 visual canvas, top performer tables, and 1-click Power BI .zip export.",
  },
  {
    name: "Analysis & EDA",
    path: "/analytics",
    summary:
      "Run AutoML Ridge + K-Means pipelines, inspect Pearson correlation heatmaps, run SciPy hypothesis tests, forecast trends, and query with DuckDB SQL.",
  },
  {
    name: "Reports & Export",
    path: "/reports",
    summary:
      "Generate branded Executive PDFs, Excel multi-sheet workbooks (.xlsx), Power BI export bundles (.zip), and inspect dataset version snapshots.",
  },
  {
    name: "Others Hub",
    path: "/others",
    summary:
      "Launch the 3-pane AI Data Analyst chat, hybrid Data Cleaning Studio, multi-sheet uploader, or upgrade your Guest session into a permanent account.",
  },
];

const FAQS = [
  {
    q: "Why does DataLens AI open straight into the Home screen without login?",
    a: "We automatically provision an isolated Guest Workspace token in your browser so you can upload files, build charts, and explore dashboards immediately. Visit Account anytime to save your workspace permanently with email and password.",
  },
  {
    q: "How does the Zero-Hallucination Engine prevent AI math errors?",
    a: "Large Language Models (Gemini primary and Ollama fallback) never perform arithmetic directly. Instead, they invoke strict backend Python (Pandas, SciPy, scikit-learn) and read-only DuckDB SQL tools and summarize only the verified tool outputs.",
  },
  {
    q: "Are original uploaded files modified during Data Cleaning?",
    a: "No. Version v1 (original) is stored immutably. Approving cleaning proposals creates a clean revision (v2, v3, etc.) while keeping v1 permanently downloadable.",
  },
  {
    q: "How do I use the downloaded Power BI Pack (.zip)?",
    a: "Unzip the archive and open Power BI Desktop -> Get Data -> Text/CSV and select dataset_clean.csv. Use README_PowerBI.txt and powerbi_schema_and_kpis.json for ready-made KPI definitions and DAX starter measures.",
  },
];

export default function HelpPage() {
  const { apiOnline, aiStatus } = useWorkspace();
  const [healthDetail, setHealthDetail] = useState<{ status: string; database: string } | null>(null);

  useEffect(() => {
    api
      .health()
      .then((res) => setHealthDetail(res))
      .catch(() => setHealthDetail(null));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase">
          <HelpCircle className="h-3.5 w-3.5" />
          Documentation &amp; Diagnostics
        </div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Help Center &amp; Quickstart Guide
        </h1>
        <p className="text-xs text-slate-500">
          Learn how every DataLens AI module works and inspect live backend health telemetry.
        </p>
      </div>

      {/* Quickstart Steps */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">4-Step Analytical Workflow</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["1. Load Data", "Load the Built-In Sales Sample on Home or upload CSV/XLSX in Datasets."],
            ["2. Inspect & Clean", "Scan missing values, duplicates, and type warnings in Data Cleaning Studio."],
            ["3. Slice & Visualize", "Explore Chart Studio and cross-filtered Power BI Dashboards."],
            ["4. Export & Share", "Generate Executive PDF, Excel (.xlsx), or Power BI Pack (.zip) in Reports."],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-900">{title}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Module Reference */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-sm font-bold text-slate-900">Platform Module Directory</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {MODULES_GUIDE.map((item) => (
            <Link
              key={item.path}
              href={item.path}
              className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-300 hover:bg-blue-50/40"
            >
              <div className="text-xs font-bold text-blue-700">{item.name} →</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.summary}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* FAQs + Diagnostics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-8">
          <h2 className="mb-4 text-sm font-bold text-slate-900">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {FAQS.map((item) => (
              <div key={item.q} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="text-xs font-bold text-slate-900">{item.q}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Live System Diagnostics</h2>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="text-slate-600">FastAPI Server</span>
              <span className={`font-bold ${apiOnline ? "text-emerald-700" : "text-rose-600"}`}>
                {apiOnline ? "Online" : "Unreachable"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="text-slate-600">Database Engine</span>
              <span className="font-bold text-slate-900">
                {healthDetail?.database || "Connected"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="text-slate-600">Primary LLM (Gemini)</span>
              <span className="font-bold text-slate-900">
                {aiStatus?.gemini_configured ? aiStatus.gemini_model : "Not configured"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="text-slate-600">Fallback (Ollama)</span>
              <span className="font-bold text-slate-900">
                {aiStatus?.ollama_configured ? aiStatus.ollama_model : "Standby"}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-800">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              All analytical endpoints execute locally inside your workspace without exposing secrets
              to the browser.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
