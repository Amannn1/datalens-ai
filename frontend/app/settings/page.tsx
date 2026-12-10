"use client";

import React from "react";
import Link from "next/link";
import { Cpu, Settings, SlidersHorizontal, UserCheck } from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";

export default function SettingsPage() {
  const { prefs, updatePrefs, datasets, aiStatus, user, notify } = useWorkspace();
  const isGuest = Boolean(user?.is_guest || user?.email?.endsWith("@guest.local"));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 uppercase">
          <Settings className="h-3.5 w-3.5" />
          Preferences &amp; Configuration
        </div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Workspace Settings
        </h1>
        <p className="text-xs text-slate-500">
          Customize table density, AI attribution badges, default datasets, and view engine status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* UI Preferences */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Interface Preferences</h2>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div>
              <div className="text-xs font-bold text-slate-900">Show AI Provider Badges</div>
              <div className="text-[11px] text-slate-500">
                Displays Gemini / Ollama Fallback readiness in the header and analyst replies.
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.showProviderBadge}
              onChange={(e) => {
                updatePrefs({ showProviderBadge: e.target.checked });
                notify("success", "Updated AI badge visibility.");
              }}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div>
              <div className="text-xs font-bold text-slate-900">Compact Data Tables</div>
              <div className="text-[11px] text-slate-500">
                Reduces row cell padding across SQL results, dataset previews, and profiling tables.
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.compactTables}
              onChange={(e) => {
                updatePrefs({ compactTables: e.target.checked });
                notify("success", "Updated table density preference.");
              }}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <label className="mb-1.5 block text-xs font-bold text-slate-900">
              Default Startup Dataset
            </label>
            <select
              value={prefs.defaultDatasetId}
              onChange={(e) => {
                updatePrefs({ defaultDatasetId: e.target.value });
                notify("success", "Saved default dataset preference.");
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">Most recently active / first available</option>
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* AI & Session Status */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">AI &amp; Engine Configuration</h2>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                <span className="text-slate-600">Primary Reasoning Provider</span>
                <span className="font-bold text-slate-900">
                  {aiStatus?.primary_provider || "gemini"} ({aiStatus?.gemini_model || "—"})
                </span>
              </div>
              <div className="flex justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                <span className="text-slate-600">Fallback Provider</span>
                <span className="font-bold text-slate-900">
                  {aiStatus?.fallback_provider || "ollama"} ({aiStatus?.ollama_model || "—"})
                </span>
              </div>
              <div className="flex justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                <span className="text-slate-600">Gemini API Key Status</span>
                <span
                  className={`font-bold ${
                    aiStatus?.gemini_configured ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {aiStatus?.gemini_configured ? "Configured on Server" : "Unconfigured"}
                </span>
              </div>
              <div className="flex justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                <span className="text-slate-600">Ollama Local Endpoint</span>
                <span className="font-bold text-slate-900">
                  {aiStatus?.ollama_configured ? "Configured on Server" : "Not configured"}
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Session &amp; Identity</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Current workspace:{" "}
              <strong className="text-slate-900">{user?.display_name || "Guest Workspace"}</strong> (
              {isGuest ? "Guest session" : user?.email}).
            </p>
            <div className="mt-4">
              <Link
                href="/account"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                {isGuest ? "Save Guest Workspace to Account" : "Manage Account"}
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
