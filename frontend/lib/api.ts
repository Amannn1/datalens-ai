import { API_BASE_URL } from "./config";
import type {
  AiStatus,
  AnalysisHistoryItem,
  ChatResponse,
  CleaningLog,
  CleaningProposal,
  ConversationDetail,
  ConversationSummary,
  DashboardResponse,
  DataProfile,
  Dataset,
  DatasetPreview,
  DatasetVersion,
  ForecastResponse,
  InsightsResponse,
  JobItem,
  PipelineResponse,
  ReportItem,
  SqlResponse,
  StatisticsResponse,
  TokenResponse,
  User,
  WorkspaceHome,
} from "./types";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function formatErrorDetail(payload: unknown, status: number): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const raw = (payload as { detail: unknown }).detail;
    if (Array.isArray(raw)) {
      const parts = raw.map((item) => {
        if (item && typeof item === "object") {
          const rec = item as { msg?: unknown; loc?: unknown[] };
          const msg = String(rec.msg || "Invalid input").replace(/^Value error,\s*/i, "").trim();
          const loc = Array.isArray(rec.loc) ? rec.loc : [];
          const field = loc.length > 0 ? String(loc[loc.length - 1]) : "";
          return field && field !== "body" ? `${field}: ${msg}` : msg;
        }
        return String(item);
      });
      return parts.join("; ") || `Validation failed (${status})`;
    }
    if (typeof raw === "string" && raw.trim()) return raw;
    return JSON.stringify(raw);
  }
  if (typeof payload === "string" && payload.trim()) return payload.trim();
  return `Request failed with status ${status}`;
}

function buildUrl(path: string, params?: Record<string, string | number | boolean | null | undefined>): string {
  const rootBase = API_BASE_URL.replace(/\/api\/v1$/, "");
  const base = path === "/health" || path.startsWith("/api/v1") ? rootBase : API_BASE_URL;
  const url = new URL(`${base}${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

async function request<T>(
  method: string,
  path: string,
  options: {
    token?: string | null;
    body?: unknown;
    formData?: FormData;
    params?: Record<string, string | number | boolean | null | undefined>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.params), {
      method,
      headers,
      body: options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    });
  } catch (err) {
    throw new ApiError(0, `Cannot reach backend API at ${API_BASE_URL}: ${String(err)}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json().catch(() => null) : await response.text();

  if (!response.ok) {
    throw new ApiError(response.status, formatErrorDetail(payload, response.status));
  }

  return payload as T;
}

async function downloadBlob(
  path: string,
  token: string,
  fallbackFilename: string,
  params?: Record<string, string | number | boolean | null | undefined>
): Promise<void> {
  const response = await fetch(buildUrl(path, params), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const errPayload = await response.json().catch(() => null);
    throw new ApiError(response.status, formatErrorDetail(errPayload, response.status));
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export const api = {
  health: () =>
    request<{ status: string; database: string }>("GET", "/health"),

  // Auth & Workspace
  createGuest: () => request<TokenResponse>("POST", "/auth/guest"),
  upgradeGuest: (token: string, email: string, password: string, displayName: string) =>
    request<User>("POST", "/auth/upgrade-guest", {
      token,
      body: { email, password, display_name: displayName },
    }),
  register: (email: string, password: string, displayName: string) =>
    request<User>("POST", "/auth/register", {
      body: { email, password, display_name: displayName },
    }),
  login: (email: string, password: string) =>
    request<TokenResponse>("POST", "/auth/login", { body: { email, password } }),
  logout: (token: string) => request<{ status: string }>("POST", "/auth/logout", { token }),
  me: (token: string) => request<User>("GET", "/auth/me", { token }),
  getWorkspaceHome: (token?: string | null) => request<WorkspaceHome>("GET", "/workspace/home", { token }),
  getAiStatus: (token: string) => request<AiStatus>("GET", "/ai/status", { token }),

  // Datasets & Ingestion
  listDatasets: (token: string) => request<Dataset[]>("GET", "/datasets", { token }),
  getDataset: (token: string, datasetId: string) => request<Dataset>("GET", `/datasets/${datasetId}`, { token }),
  deleteDataset: (token: string, datasetId: string) =>
    request<void>("DELETE", `/datasets/${datasetId}`, { token }),
  loadSampleDataset: (token: string) => request<Dataset>("POST", "/datasets/sample", { token }),

  previewWorksheets: (token: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ worksheets: string[]; selected: string | null }>("POST", "/datasets/worksheet-options", {
      token,
      formData: fd,
    });
  },

  uploadDataset: (token: string, file: File, worksheet?: string | null) => {
    const fd = new FormData();
    fd.append("file", file);
    if (worksheet) fd.append("worksheet", worksheet);
    return request<Dataset>("POST", "/datasets/upload", { token, formData: fd });
  },

  getPreview: (token: string, datasetId: string, versionId?: string | null) =>
    request<DatasetPreview>("GET", `/datasets/${datasetId}/preview`, {
      token,
      params: { version_id: versionId },
    }),

  getProfile: (token: string, datasetId: string, versionId?: string | null) =>
    request<DataProfile>("GET", `/datasets/${datasetId}/profile`, {
      token,
      params: { version_id: versionId },
    }),

  inspectDataset: (token: string, datasetId: string) =>
    request<{ dataset_version_id: string; status: string; profile: DataProfile }>(
      "POST",
      `/datasets/${datasetId}/inspect`,
      { token }
    ),

  getVersions: (token: string, datasetId: string) =>
    request<DatasetVersion[]>("GET", `/datasets/${datasetId}/versions`, { token }),

  // Cleaning
  previewCleaning: (token: string, datasetId: string, versionId?: string | null) =>
    request<CleaningProposal[]>("POST", `/datasets/${datasetId}/clean/preview`, {
      token,
      params: { version_id: versionId },
    }),

  approveCleaning: (
    token: string,
    datasetId: string,
    operationId: string,
    decision: "approve" | "reject",
    parameters?: Record<string, unknown>
  ) =>
    request<{ operation_id: string; status: string; dataset_version_id?: string }>(
      "POST",
      `/datasets/${datasetId}/clean/approve`,
      { token, body: { operation_id: operationId, decision, parameters } }
    ),

  approveCleaningBatch: (
    token: string,
    datasetId: string,
    operationIds: string[],
    decision: "approve" | "reject",
    parametersById?: Record<string, Record<string, unknown>>
  ) =>
    request<{ status: string; applied_count?: number; dataset_version_id?: string }>(
      "POST",
      `/datasets/${datasetId}/clean/approve-batch`,
      { token, body: { operation_ids: operationIds, decision, parameters_by_id: parametersById } }
    ),

  getCleaningLogs: (token: string, datasetId: string) =>
    request<CleaningLog[]>("GET", `/datasets/${datasetId}/clean/logs`, { token }),

  // Analytics & BI
  triggerEda: (token: string, datasetId: string, versionId?: string | null) =>
    request<Record<string, unknown>>("GET", `/datasets/${datasetId}/eda`, {
      token,
      params: { version_id: versionId },
    }),

  getAnalysisHistory: (token: string, datasetId: string) =>
    request<AnalysisHistoryItem[]>("GET", `/datasets/${datasetId}/analysis/history`, { token }),

  runGroupBy: (
    token: string,
    datasetId: string,
    groupColumn: string,
    metricColumn: string,
    operation = "sum",
    limit = 20,
    versionId?: string | null
  ) =>
    request<{ rows: Array<{ category: string; value: number }> }>(
      "POST",
      `/datasets/${datasetId}/analysis/group`,
      {
        token,
        params: {
          group_column: groupColumn,
          metric_column: metricColumn,
          operation,
          limit,
          version_id: versionId,
        },
      }
    ),

  runTrend: (
    token: string,
    datasetId: string,
    dateColumn: string,
    metricColumn: string,
    operation = "sum",
    versionId?: string | null
  ) =>
    request<{ rows: Array<{ period: string; value: number }> }>(
      "POST",
      `/datasets/${datasetId}/analysis/trend`,
      {
        token,
        params: {
          date_column: dateColumn,
          metric_column: metricColumn,
          operation,
          version_id: versionId,
        },
      }
    ),

  runCorrelation: (token: string, datasetId: string, columns?: string[], versionId?: string | null) =>
    request<{ columns: string[]; matrix: Record<string, Record<string, number | null>> }>(
      "POST",
      `/datasets/${datasetId}/analysis/correlation`,
      {
        token,
        params: {
          columns: columns?.length ? columns.join(",") : undefined,
          version_id: versionId,
        },
      }
    ),

  runStatistics: (
    token: string,
    datasetId: string,
    testType: string,
    column?: string | null,
    secondaryColumn?: string | null,
    versionId?: string | null
  ) =>
    request<StatisticsResponse>("POST", `/datasets/${datasetId}/analysis/statistics`, {
      token,
      params: {
        test_type: testType,
        column: column || undefined,
        secondary_column: secondaryColumn || undefined,
        version_id: versionId,
      },
    }),

  runInsights: (token: string, datasetId: string, maxInsights = 8, versionId?: string | null) =>
    request<InsightsResponse>("POST", `/datasets/${datasetId}/analysis/insights`, {
      token,
      params: { max_insights: maxInsights, version_id: versionId },
    }),

  runSql: (token: string, datasetId: string, sql: string, limit = 150, versionId?: string | null) =>
    request<SqlResponse>("POST", `/datasets/${datasetId}/analysis/sql`, {
      token,
      body: { sql, limit },
      params: { version_id: versionId },
    }),

  runPipeline: (
    token: string,
    datasetId: string,
    targetColumn?: string | null,
    versionId?: string | null
  ) =>
    request<PipelineResponse>("POST", `/datasets/${datasetId}/pipeline/run`, {
      token,
      params: { target_column: targetColumn || undefined, version_id: versionId },
    }),

  runDashboard: (
    token: string,
    datasetId: string,
    options?: {
      focus?: string | null;
      versionId?: string | null;
      filters?: Record<string, string[]>;
      dateColumn?: string | null;
      startDate?: string | null;
      endDate?: string | null;
    }
  ) => {
    const hasFilters = Boolean(
      (options?.filters && Object.keys(options.filters).length > 0) ||
        options?.startDate ||
        options?.endDate ||
        options?.focus
    );
    return request<DashboardResponse>("POST", `/datasets/${datasetId}/analysis/dashboard`, {
      token,
      params: {
        focus: options?.focus || undefined,
        version_id: options?.versionId,
      },
      body: hasFilters
        ? {
            focus: options?.focus || null,
            filters: options?.filters || null,
            date_column: options?.dateColumn || null,
            start_date: options?.startDate || null,
            end_date: options?.endDate || null,
          }
        : undefined,
    });
  },

  runForecast: (
    token: string,
    datasetId: string,
    options?: {
      metricColumn?: string | null;
      dateColumn?: string | null;
      periods?: number;
      versionId?: string | null;
    }
  ) =>
    request<ForecastResponse>("POST", `/datasets/${datasetId}/analysis/forecast`, {
      token,
      params: {
        metric_column: options?.metricColumn || undefined,
        date_column: options?.dateColumn || undefined,
        periods: options?.periods ?? 3,
        version_id: options?.versionId,
      },
    }),

  // Chat
  sendChat: (
    token: string,
    datasetId: string,
    question: string,
    conversationId?: string | null,
    datasetVersionId?: string | null
  ) =>
    request<ChatResponse>("POST", `/chat/${datasetId}`, {
      token,
      body: {
        question,
        conversation_id: conversationId || null,
        dataset_version_id: datasetVersionId || null,
      },
    }),
  listConversations: (token: string, datasetId?: string | null) =>
    request<ConversationSummary[]>("GET", "/conversations", {
      token,
      params: { dataset_id: datasetId },
    }),
  getConversation: (token: string, conversationId: string) =>
    request<ConversationDetail>("GET", `/conversations/${conversationId}`, { token }),

  // Reports & Jobs
  queueReport: (
    token: string,
    datasetId: string,
    format: "pdf" | "xlsx" | "pbi_pack",
    versionId?: string | null
  ) =>
    request<{ id: string; job_id?: string; status: string; format: string; download_url?: string }>(
      "POST",
      `/datasets/${datasetId}/reports`,
      { token, params: { format, version_id: versionId } }
    ),
  listReports: (token: string, datasetId: string) =>
    request<ReportItem[]>("GET", `/datasets/${datasetId}/reports`, { token }),
  listDatasetJobs: (token: string, datasetId: string) =>
    request<JobItem[]>("GET", `/datasets/${datasetId}/jobs`, { token }),
  getJob: (token: string, jobId: string) => request<JobItem>("GET", `/jobs/${jobId}`, { token }),
  retryJob: (token: string, jobId: string) =>
    request<{ id: string; status: string }>("POST", `/jobs/${jobId}/retry`, { token }),

  // Downloads
  downloadDataset: (
    token: string,
    datasetId: string,
    format: "csv" | "xlsx",
    fallbackFilename: string,
    versionId?: string | null
  ) =>
    downloadBlob(`/datasets/${datasetId}/download`, token, fallbackFilename, {
      format,
      version_id: versionId,
    }),
  downloadOriginal: (token: string, datasetId: string, fallbackFilename: string) =>
    downloadBlob(`/datasets/${datasetId}/download/original`, token, fallbackFilename),
  downloadReport: (token: string, reportId: string, fallbackFilename: string) =>
    downloadBlob(`/reports/${reportId}/download`, token, fallbackFilename),
};
