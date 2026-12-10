"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Cpu,
  Database,
  Grid2x2,
  HelpCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";

const SUITE_ITEMS = [
  {
    href: "/analyst",
    title: "AI Data Analyst",
    badge: "Conversational BI",
    description:
      "Ask natural-language questions over your dataset. Executes verified Python & DuckDB tools with Gemini primary + Ollama fallback synthesis.",
    icon: Bot,
    gradient: "from-blue-600 to-indigo-600",
  },
  {
    href: "/cleaning",
    title: "Data Cleaning Studio",
    badge: "Versioned Hybrid Rules",
    description:
      "Scan missing values, duplicates, casing/whitespace issues, and outliers. Approve fixes individually or in batch while keeping v1 original intact.",
    icon: Sparkles,
    gradient: "from-emerald-600 to-teal-500",
  },
  {
    href: "/datasets",
    title: "Datasets & Multi-Sheet Upload",
    badge: "CSV / XLSX Ingestion",
    description:
      "Drag-and-drop files up to 100 MB, choose Excel worksheets, inspect 50-row previews, column distributions, quality grades, and versions.",
    icon: Database,
    gradient: "from-violet-600 to-purple-600",
  },
  {
    href: "/account",
    title: "Account & Guest Sync",
    badge: "Zero-Friction Persistence",
    description:
      "Promote your Guest Workspace into a permanent account with all datasets, chats, and reports intact — or sign into another profile.",
    icon: UserCheck,
    gradient: "from-amber-500 to-orange-500",
  },
];

export default function OthersHubPage() {
  const { aiStatus, user, activeDataset } = useWorkspace();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 uppercase">
          <Grid2x2 className="h-3.5 w-3.5" />
          Extended Workspace Suite
        </div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">Others Hub</h1>
        <p className="text-xs text-slate-500">
          Access the conversational AI Analyst, versioned Data Cleaning, dataset ingestion tools,
          and account synchronization.
        </p>
      </div>

      {/* Launch Grid */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SUITE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${item.gradient}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                    {item.badge}
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900 group-hover:text-blue-700">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.description}</p>
              </div>
              <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                <span>Launch {item.title}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* AI Provider & System Telemetry */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">AI &amp; Fallback Readiness</h2>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="text-slate-500">Primary LLM</div>
              <div className="mt-1 font-bold text-slate-900">
                {aiStatus?.gemini_model || "Gemini"}
              </div>
              <div
                className={`mt-1 font-semibold ${
                  aiStatus?.gemini_configured ? "text-emerald-700" : "text-amber-700"
                }`}
              >
                {aiStatus?.gemini_configured ? "Configured" : "Not configured"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="text-slate-500">Fallback LLM</div>
              <div className="mt-1 font-bold text-slate-900">
                {aiStatus?.ollama_model || "Ollama"}
              </div>
              <div
                className={`mt-1 font-semibold ${
                  aiStatus?.ollama_configured ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {aiStatus?.ollama_configured ? "Ready" : "Unavailable / Disabled"}
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            All math, aggregations, and SQL filters always execute deterministically in Python and
            DuckDB regardless of external LLM connectivity.
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Workspace Summary &amp; Quick Utilities</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Signed in as <strong className="text-slate-900">{user?.display_name || "Guest"}</strong>
              {activeDataset ? (
                <>
                  {" "}
                  with active dataset <strong className="text-slate-900">{activeDataset.name}</strong>.
                </>
              ) : (
                "."
              )}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/help"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <HelpCircle className="h-3.5 w-3.5 text-blue-600" />
              Open Help Guide
            </Link>
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Settings className="h-3.5 w-3.5 text-indigo-600" />
              Workspace Settings
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
