"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { Download } from "lucide-react";
import type { ChartPayload } from "@/lib/types";
import { formatNumber } from "@/lib/formatters";
import { cn } from "@/lib/formatters";

export type ChartPaletteName = "corporate" | "emerald" | "sunset" | "violet";

const PALETTES: Record<ChartPaletteName, string[]> = {
  corporate: ["#2563eb", "#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#64748b"],
  emerald: ["#059669", "#0d9488", "#2563eb", "#65a30d", "#0284c7", "#475569"],
  sunset: ["#ea580c", "#e11d48", "#d97706", "#7c3aed", "#2563eb", "#64748b"],
  violet: ["#6d28d9", "#4f46e5", "#ec4899", "#0ea5e9", "#10b981", "#64748b"],
};

interface DataChartProps {
  chart: ChartPayload;
  height?: number;
  palette?: ChartPaletteName;
  subtitle?: string;
  className?: string;
  allowPngExport?: boolean;
}

function resolveAxes(chart: ChartPayload) {
  const rows = chart.data || [];
  if (rows.length === 0) {
    return { xKey: chart.x_axis || "category", yKeys: [chart.y_axis || "value"] };
  }
  // Collect schema keys across all rows so mixed historical/forecast series include every numeric field.
  const orderedKeys: string[] = [];
  const keyTypes: Record<string, "string" | "number"> = {};
  for (const row of rows) {
    for (const [k, val] of Object.entries(row)) {
      if (!orderedKeys.includes(k)) orderedKeys.push(k);
      if (typeof val === "number" && Number.isFinite(val)) {
        keyTypes[k] = "number";
      } else if (!(k in keyTypes) && typeof val === "string") {
        keyTypes[k] = "string";
      }
    }
  }

  const preferredX =
    (chart.x_axis && orderedKeys.includes(chart.x_axis) && chart.x_axis) ||
    orderedKeys.find((k) => ["category", "period", "date", "segment", "name", "bin", "label"].includes(k)) ||
    orderedKeys.find((k) => keyTypes[k] === "string") ||
    orderedKeys[0];

  let yKeys: string[] = [];
  if (orderedKeys.includes("actual") && orderedKeys.includes("predicted")) {
    yKeys = ["actual", "predicted"];
  } else if (chart.y_axis && orderedKeys.includes(chart.y_axis) && keyTypes[chart.y_axis] === "number") {
    yKeys = [chart.y_axis];
  } else {
    yKeys = orderedKeys.filter((k) => k !== preferredX && keyTypes[k] === "number");
  }

  if (yKeys.length === 0) {
    const fallback = orderedKeys.find((k) => k !== preferredX) || preferredX;
    yKeys = [fallback];
  }

  return { xKey: preferredX, yKeys };
}

function tooltipFormatter(value: unknown, name: unknown): [string, string] {
  const num = typeof value === "number" ? value : Number(value);
  const formatted = Number.isFinite(num) ? formatNumber(num) : String(value ?? "—");
  return [formatted, String(name ?? "Value")];
}

export function DataChart({
  chart,
  height = 310,
  palette = "corporate",
  subtitle,
  className,
  allowPngExport = true,
}: DataChartProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState(false);

  const colors = PALETTES[palette] || PALETTES.corporate;
  const rows = useMemo(() => chart.data || [], [chart.data]);
  const chartType = (chart.type || "bar").toLowerCase();
  const { xKey, yKeys } = useMemo(() => resolveAxes(chart), [chart]);

  async function handleExportPng() {
    if (!wrapperRef.current) return;
    const svgEl = wrapperRef.current.querySelector("svg.recharts-surface") || wrapperRef.current.querySelector("svg");
    if (!svgEl) return;
    setExporting(true);
    try {
      const rect = svgEl.getBoundingClientRect();
      const width = Math.max(Math.round(rect.width), 640);
      const svgHeight = Math.max(Math.round(rect.height), 320);
      const scale = 2;
      const headerHeight = 52;

      const clone = svgEl.cloneNode(true) as SVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(width));
      clone.setAttribute("height", String(svgHeight));

      const serialized = new XMLSerializer().serializeToString(clone);
      const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not render chart SVG"));
        img.src = url;
      });

      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = (svgHeight + headerHeight) * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, svgHeight + headerHeight);
        ctx.fillStyle = "#0f172a";
        ctx.font = "600 15px 'Plus Jakarta Sans', system-ui, sans-serif";
        ctx.fillText(chart.title || "Chart Export", 20, 28);
        if (subtitle) {
          ctx.fillStyle = "#64748b";
          ctx.font = "400 11px 'Plus Jakarta Sans', system-ui, sans-serif";
          ctx.fillText(subtitle, 20, 44);
        }
        ctx.drawImage(img, 0, headerHeight, width, svgHeight);
      }

      URL.revokeObjectURL(url);
      const pngUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      const slug = (chart.title || "datalens_chart").toLowerCase().replace(/[^a-z0-9]+/g, "_");
      link.download = `${slug}.png`;
      link.href = pngUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm",
        className
      )}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">
            {chart.title || "Analytics Visualization"}
          </h3>
          {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
        {allowPngExport && rows.length > 0 && (
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exporting}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
            title="Download high-DPI PNG image"
          >
            <Download className="h-3 w-3" />
            {exporting ? "Saving…" : "PNG"}
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <div
          className="flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500"
          style={{ height }}
        >
          No data points matched the current selection.
        </div>
      ) : (
        <div ref={wrapperRef} style={{ width: "100%", height }}>
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "pie" || chartType === "donut" ? (
              <PieChart>
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    borderRadius: "12px",
                    borderColor: "#e2e8f0",
                    boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.1)",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Pie
                  data={rows}
                  dataKey={yKeys[0]}
                  nameKey={xKey}
                  cx="50%"
                  cy="48%"
                  innerRadius={chartType === "donut" ? "48%" : "36%"}
                  outerRadius="78%"
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {rows.map((_, idx) => (
                    <Cell key={`cell-${idx}`} fill={colors[idx % colors.length]} />
                  ))}
                </Pie>
              </PieChart>
            ) : chartType === "line" ? (
              <LineChart data={rows} margin={{ top: 10, right: 20, left: 6, bottom: 10 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey={xKey}
                  padding={{ left: 16, right: 16 }}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    borderRadius: "12px",
                    borderColor: "#e2e8f0",
                    boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.1)",
                    fontSize: "12px",
                  }}
                />
                {yKeys.length > 1 && <Legend wrapperStyle={{ fontSize: "11px" }} />}
                {yKeys.map((key, idx) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={colors[idx % colors.length]}
                    strokeWidth={2.5}
                    strokeDasharray={key === "predicted" ? "6 4" : undefined}
                    dot={{ r: 3.5, strokeWidth: 1.5, fill: "#ffffff" }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            ) : chartType === "area" ? (
              <AreaChart data={rows} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                <defs>
                  {yKeys.map((key, idx) => (
                    <linearGradient key={key} id={`grad-${palette}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors[idx % colors.length]} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={colors[idx % colors.length]} stopOpacity={0.02} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey={xKey} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
                <YAxis
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    borderRadius: "12px",
                    borderColor: "#e2e8f0",
                    boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.1)",
                    fontSize: "12px",
                  }}
                />
                {yKeys.map((key, idx) => (
                  <Area
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={colors[idx % colors.length]}
                    strokeWidth={2.2}
                    fill={`url(#grad-${palette}-${idx})`}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            ) : chartType === "scatter" ? (
              <ScatterChart margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey={xKey}
                  name={xKey}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <YAxis
                  type="number"
                  dataKey={yKeys[0]}
                  name={yKeys[0]}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  width={56}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <ZAxis range={[55, 55]} />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  formatter={tooltipFormatter}
                  contentStyle={{
                    borderRadius: "12px",
                    borderColor: "#e2e8f0",
                    boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.1)",
                    fontSize: "12px",
                  }}
                />
                <Scatter
                  name={chart.title || "Observations"}
                  data={rows}
                  fill={colors[0]}
                  fillOpacity={0.78}
                  isAnimationActive={false}
                />
              </ScatterChart>
            ) : (
              <BarChart data={rows} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey={xKey}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                  interval={0}
                  angle={rows.length > 7 ? -20 : 0}
                  textAnchor={rows.length > 7 ? "end" : "middle"}
                  height={rows.length > 7 ? 52 : 28}
                />
                <YAxis
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    borderRadius: "12px",
                    borderColor: "#e2e8f0",
                    boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.1)",
                    fontSize: "12px",
                  }}
                />
                {yKeys.length > 1 && <Legend wrapperStyle={{ fontSize: "11px" }} />}
                {yKeys.map((key, idx) => (
                  <Bar
                    key={key}
                    dataKey={key}
                    fill={colors[idx % colors.length]}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={48}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
