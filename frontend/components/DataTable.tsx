"use client";

import React from "react";
import { useWorkspace } from "@/lib/workspace-context";
import { cn, formatNumber } from "@/lib/formatters";

interface DataTableProps {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  maxRows?: number;
  emptyMessage?: string;
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function DataTable({
  columns,
  rows,
  maxRows = 100,
  emptyMessage = "No rows available.",
}: DataTableProps) {
  const { prefs } = useWorkspace();
  const visibleRows = rows.slice(0, maxRows);

  if (columns.length === 0 || visibleRows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="max-h-[420px] overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs">
            <tr>
              {columns.map((col) => (
                <th
                  key={col}
                  className={cn(
                    "whitespace-nowrap font-semibold text-slate-700",
                    prefs.compactTables ? "px-3 py-2" : "px-4 py-3"
                  )}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleRows.map((row, idx) => (
              <tr key={idx} className="transition-colors hover:bg-slate-50/80">
                {columns.map((col) => {
                  const val = row[col];
                  const isNumeric = typeof val === "number";
                  return (
                    <td
                      key={`${idx}-${col}`}
                      className={cn(
                        "max-w-[260px] truncate text-slate-700",
                        isNumeric && "font-medium tabular-nums text-slate-900",
                        prefs.compactTables ? "px-3 py-1.5" : "px-4 py-2.5"
                      )}
                      title={formatCell(val)}
                    >
                      {formatCell(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > maxRows && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          Showing {maxRows} of {formatNumber(rows.length)} rows.
        </div>
      )}
    </div>
  );
}
