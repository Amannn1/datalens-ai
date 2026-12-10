"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bot,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Grid2x2,
  HelpCircle,
  Home,
  LayoutDashboard,
  LineChart,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  Sparkles,
  Upload,
  UserCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";
import { cn, formatNumber } from "@/lib/formatters";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const CORE_NAV: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/chart", label: "Chart Studio", icon: BarChart3 },
  { href: "/powerbi", label: "Power BI Dashboard", icon: LayoutDashboard },
  { href: "/analytics", label: "Analysis & EDA", icon: LineChart },
  { href: "/reports", label: "Reports & Export", icon: FileSpreadsheet },
  { href: "/others", label: "Others", icon: Grid2x2 },
];

const SUITE_NAV: NavItem[] = [
  { href: "/analyst", label: "AI Data Analyst", icon: Bot },
  { href: "/cleaning", label: "Data Cleaning", icon: Sparkles },
  { href: "/datasets", label: "Datasets & Upload", icon: Database },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    ready,
    apiOnline,
    user,
    aiStatus,
    datasets,
    activeDatasetId,
    activeDataset,
    versions,
    activeVersionId,
    prefs,
    banner,
    clearBanner,
    selectDataset,
    selectVersion,
    loadSampleData,
    notify,
  } = useWorkspace();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    if (!banner || banner.kind === "error") return;
    const timer = window.setTimeout(() => clearBanner(), 5500);
    return () => window.clearTimeout(timer);
  }, [banner, clearBanner]);

  async function handleQuickSample() {
    setSampleLoading(true);
    try {
      await loadSampleData();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to load sample dataset");
    } finally {
      setSampleLoading(false);
    }
  }

  const isGuest = Boolean(user?.is_guest || user?.email?.endsWith("@guest.local"));
  const aiReady = Boolean(aiStatus?.gemini_configured || aiStatus?.ollama_configured);
  const aiLabel = aiStatus?.gemini_configured
    ? `Gemini (${aiStatus.gemini_model})`
    : aiStatus?.ollama_configured
      ? `Ollama (${aiStatus.ollama_model})`
      : "Rule-Based Fallback";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100 select-none">
      {/* Top-Left Pin: Brand + Mandatory Top-Left Help & Settings */}
      <div className="border-b border-slate-800/90 px-3.5 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 text-white shadow-lg shadow-blue-500/25 transition-transform group-hover:scale-105">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-white">{APP_NAME}</div>
              <div className="truncate text-[11px] font-medium text-slate-400">Executive Analytics</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dedicated Top-Left Utility Rail for Help & Settings */}
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          <Link
            href="/help"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
              pathname === "/help"
                ? "border-blue-400/60 bg-blue-500/20 text-blue-200 shadow-sm"
                : "border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white"
            )}
          >
            <HelpCircle className="h-3.5 w-3.5 text-cyan-400" />
            Help
          </Link>
          <Link
            href="/settings"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
              pathname === "/settings"
                ? "border-blue-400/60 bg-blue-500/20 text-blue-200 shadow-sm"
                : "border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white"
            )}
          >
            <Settings className="h-3.5 w-3.5 text-indigo-400" />
            Settings
          </Link>
        </div>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 space-y-3.5 overflow-y-auto px-3 py-3">
        <div>
          <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Core Modules
          </div>
          <div className="space-y-0.5">
            {CORE_NAV.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all",
                    active
                      ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-900/30"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  )}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-white" : "text-slate-400")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Data &amp; AI Suite
          </div>
          <div className="space-y-0.5">
            {SUITE_NAV.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all",
                    active
                      ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-900/30"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  )}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-white" : "text-slate-400")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Active Dataset Context */}
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Active Dataset
            </span>
            <Link
              href="/datasets"
              className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
            >
              Manage
            </Link>
          </div>

          {datasets.length > 0 ? (
            <div className="space-y-2">
              <select
                value={activeDatasetId}
                onChange={(e) => selectDataset(e.target.value)}
                aria-label="Select active dataset"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({formatNumber(ds.row_count)} rows)
                  </option>
                ))}
              </select>

              {versions.length > 0 && (
                <select
                  value={activeVersionId}
                  onChange={(e) => selectVersion(e.target.value)}
                  aria-label="Select dataset version"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-300 focus:border-blue-500 focus:outline-none"
                >
                  {versions.map((ver) => (
                    <option key={ver.id} value={ver.id}>
                      v{ver.version_number} · {ver.kind} ({formatNumber(ver.row_count)} rows)
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] leading-relaxed text-slate-400">
                No dataset selected yet. Load sample retail sales or upload CSV/XLSX.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleQuickSample}
                  disabled={sampleLoading || !apiOnline}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {sampleLoading ? "Loading…" : "Sample"}
                </button>
                <Link
                  href="/datasets"
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Upload className="h-3 w-3" />
                  Upload
                </Link>
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* Bottom Workspace Session Card */}
      <div className="border-t border-slate-800/90 p-3">
        <Link
          href="/account"
          className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 transition-colors hover:border-slate-700 hover:bg-slate-900"
        >
          <div
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              isGuest ? "bg-amber-500/15 text-amber-400" : "bg-emerald-500/15 text-emerald-400"
            )}
          >
            {isGuest ? <UserCircle2 className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">
              {user?.display_name || "Guest Workspace"}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {isGuest ? "Guest Mode · Save Account" : user?.email}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      {!sidebarCollapsed && (
        <aside className="hidden w-[264px] shrink-0 border-r border-slate-800 lg:block lg:sticky lg:top-0 lg:h-screen">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-[272px] shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header Bar with Explicit Top-Left Help & Settings */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            {/* TOP-LEFT CORNER: Sidebar toggle + Pinned Help & Settings */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="hidden items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 lg:inline-flex"
                title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>

              <Link
                href="/help"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                  pathname === "/help"
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                )}
              >
                <HelpCircle className="h-3.5 w-3.5 text-blue-600" />
                <span>Help</span>
              </Link>

              <Link
                href="/settings"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                  pathname === "/settings"
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                )}
              >
                <Settings className="h-3.5 w-3.5 text-indigo-600" />
                <span>Settings</span>
              </Link>

              <span className="hidden text-xs text-slate-400 xl:inline">· {APP_TAGLINE}</span>
            </div>

            {/* TOP-RIGHT STATUS & ACCOUNT */}
            <div className="flex flex-wrap items-center gap-2">
              {activeDataset ? (
                <Link
                  href="/datasets"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60"
                >
                  <Database className="h-3.5 w-3.5 text-blue-600" />
                  <span className="max-w-[160px] truncate font-semibold">{activeDataset.name}</span>
                  <span className="text-slate-400 tabular-nums">
                    {formatNumber(activeDataset.row_count)} rows
                  </span>
                </Link>
              ) : (
                <Link
                  href="/datasets"
                  className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload CSV / XLSX</span>
                </Link>
              )}

              {prefs.showProviderBadge && (
                <span
                  className={cn(
                    "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex",
                    aiReady
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-slate-100 text-slate-600"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      apiOnline ? (aiReady ? "bg-emerald-500" : "bg-amber-500") : "bg-rose-500"
                    )}
                  />
                  {apiOnline ? aiLabel : "API Offline"}
                </span>
              )}

              <Link
                href="/account"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                  isGuest
                    ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                )}
              >
                {isGuest ? <UserCircle2 className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                <span>{isGuest ? "Guest Workspace" : user?.display_name || "Account"}</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Global Banner */}
        {banner && (
          <div className="px-4 pt-4 sm:px-6">
            <div
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xs",
                banner.kind === "success" && "border-emerald-200 bg-emerald-50 text-emerald-900",
                banner.kind === "info" && "border-blue-200 bg-blue-50 text-blue-900",
                banner.kind === "error" && "border-rose-200 bg-rose-50 text-rose-900"
              )}
            >
              <div className="flex items-center gap-2">
                {banner.kind === "error" ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <span>{banner.text}</span>
              </div>
              <button
                type="button"
                onClick={clearBanner}
                className="rounded-md p-1 opacity-70 hover:bg-black/5 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* API Offline Alert */}
        {ready && !apiOnline && (
          <div className="px-4 pt-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <div className="flex items-center gap-2 font-medium">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                <span>
                  Backend API could not be reached. Ensure FastAPI is running on port 8000 and refresh.
                </span>
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500"
              >
                Retry Connection
              </button>
            </div>
          </div>
        )}

        {/* Page Container */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {!ready ? (
            <div className="flex min-h-[340px] items-center justify-center">
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-medium text-slate-600 shadow-xs">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                Initializing DataLens AI workspace…
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
