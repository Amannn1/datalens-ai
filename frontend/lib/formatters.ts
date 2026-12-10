import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return idx === 0 ? `${Math.round(val)} B` : `${val.toFixed(1)} ${units[idx]}`;
}

export function formatNumber(val: unknown): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  if (Number.isInteger(val)) return val.toLocaleString("en-US");
  if (Math.abs(val) >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return val.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function formatKpiValue(val: unknown, fmt?: string): string {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return val !== null && val !== undefined ? String(val) : "—";
  }
  if (fmt === "percent") return `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`;
  if (fmt === "score") return `${val}/100`;
  return formatNumber(val);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatProviderLabel(provider?: string | null): string {
  if (provider === "gemini") return "Gemini";
  if (provider === "ollama") return "Ollama (Fallback)";
  return "Verified Engine";
}
