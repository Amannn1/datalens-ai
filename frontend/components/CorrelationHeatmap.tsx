"use client";

import React from "react";
import { cn } from "@/lib/formatters";

interface CorrelationHeatmapProps {
  columns: string[];
  matrix: Record<string, Record<string, number | null>>;
}

function getCellStyle(val: number | null | undefined): { bg: string; text: string } {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { bg: "bg-slate-100", text: "text-slate-400" };
  }
  const abs = Math.abs(val);
  if (val >= 0.75) return { bg: "bg-blue-600", text: "text-white" };
  if (val >= 0.45) return { bg: "bg-blue-400/80", text: "text-white" };
  if (val >= 0.2) return { bg: "bg-blue-100", text: "text-blue-900" };
  if (abs < 0.2) return { bg: "bg-slate-50", text: "text-slate-600" };
  if (val <= -0.75) return { bg: "bg-rose-600", text: "text-white" };
  if (val <= -0.45) return { bg: "bg-rose-400/80", text: "text-white" };
  return { bg: "bg-rose-100", text: "text-rose-900" };
}

export function CorrelationHeatmap({ columns, matrix }: CorrelationHeatmapProps) {
  if (!columns.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
        At least two numeric columns are required to compute a Pearson correlation heatmap.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/90">
            <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 text-left font-semibold text-slate-700">
              Column
            </th>
            {columns.map((col) => (
              <th
                key={col}
                className="min-w-[84px] px-2.5 py-2.5 text-center font-semibold text-slate-700"
              >
                <span className="block truncate">{col}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {columns.map((rowCol) => (
            <tr key={rowCol}>
              <th className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 text-left font-semibold text-slate-800">
                {rowCol}
              </th>
              {columns.map((col) => {
                const raw = matrix[rowCol]?.[col];
                const { bg, text } = getCellStyle(raw);
                const formatted =
                  typeof raw === "number" && Number.isFinite(raw) ? raw.toFixed(2) : "—";
                return (
                  <td
                    key={`${rowCol}-${col}`}
                    title={`${rowCol} vs ${col}: ${formatted}`}
                    className={cn("px-2.5 py-2 text-center font-semibold tabular-nums transition-opacity", bg, text)}
                  >
                    {formatted}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
