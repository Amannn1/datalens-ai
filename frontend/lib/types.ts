export interface User {
  id: string;
  email: string;
  display_name: string;
  is_active: boolean;
  is_guest?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface AiStatus {
  primary_provider: string;
  fallback_provider: string;
  gemini_configured: boolean;
  ollama_configured: boolean;
  gemini_model: string;
  ollama_model: string;
}

export interface WorkspaceHome {
  app_name: string;
  sample_available: boolean;
  ai: AiStatus;
  modules: Array<{ id: string; title: string; description: string }>;
  workspace?: {
    user: User;
    dataset_count: number;
    total_rows: number;
    report_count: number;
    avg_quality_score: number | null;
  } | null;
}

export interface Dataset {
  id: string;
  name: string;
  original_filename: string;
  size_bytes: number;
  status: string;
  row_count: number | null;
  column_count: number | null;
  created_at: string;
}

export interface DatasetVersion {
  id: string;
  version_number: number;
  kind: string;
  checksum: string;
  row_count: number;
  column_count: number;
  created_at: string;
}

export interface DatasetPreview {
  columns: Array<{ name: string; dtype: string }>;
  rows: Array<Record<string, unknown>>;
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  missing_count: number;
  missing_percent: number;
  completeness_percent?: number;
  unique_count: number;
  cardinality?: string;
  potential_outlier_count?: number;
  type_validation?: { status: string; issue: string | null };
  frequent_values?: Array<{ value: string; count: number }>;
  statistics?: {
    count?: number;
    sum?: number;
    mean?: number;
    median?: number;
    mode?: number | null;
    min?: number;
    max?: number;
    std?: number;
    variance?: number;
    q1?: number;
    q3?: number;
    p95?: number;
    skewness?: number;
  };
}

export interface DataProfile {
  row_count: number;
  column_count: number;
  duplicate_row_count: number;
  duplicate_percentage: number;
  missing_percentage: number;
  completeness_percentage: number;
  type_issue_count?: number;
  data_quality_score: number;
  quality_grade: string;
  columns: ColumnProfile[];
  numeric_columns: string[];
  correlations: Record<string, Record<string, number | null>>;
}

export interface CleaningProposal {
  operation_id: string;
  operation: string;
  column: string | null;
  reason: string;
  risk: string;
  affected_rows: number;
  parameters: Record<string, unknown>;
  preview: Record<string, unknown>;
}

export interface CleaningLog {
  id: string;
  operation: string;
  column: string | null;
  parameters: Record<string, unknown>;
  status: string;
  affected_rows: number;
  before_summary?: { row_count?: number; column_count?: number } | null;
  after_summary?: { row_count?: number; column_count?: number } | null;
  source_version_id?: string | null;
  result_version_id?: string | null;
  created_at: string;
}

export interface ChartPayload {
  type: string;
  title?: string;
  x_axis?: string;
  y_axis?: string;
  color?: string;
  data: Array<Record<string, unknown>>;
}

export interface DashboardKpi {
  label: string;
  value: number | string | null;
  subtext?: string | null;
  format?: string;
}

export interface CategorySlicer {
  column: string;
  options: string[];
}

export interface DashboardResponse {
  dataset_version_id?: string;
  dashboard_generated: boolean;
  title: string;
  auto_typed_columns?: string[];
  data_quality_score?: number | null;
  filtered_row_count?: number;
  total_row_count?: number;
  available_slicers?: {
    category_slicers: CategorySlicer[];
    date_column: string | null;
    date_bounds: { min: string; max: string } | null;
    metric_columns: string[];
  };
  active_filters?: {
    filters?: Record<string, string[]>;
    date_range?: { date_column: string; start_date?: string | null; end_date?: string | null } | null;
  };
  kpis: DashboardKpi[];
  top_performers?: Array<{ dimension?: string; title: string; rows: Array<Record<string, unknown>> }>;
  charts: ChartPayload[];
  executive_summary?: string | null;
  insights?: string[];
  recommendations?: Array<{
    finding?: string;
    recommendation: string;
    expected_benefit?: string;
    priority?: string;
    estimated_impact?: string;
  }>;
  forecast_summary?: ForecastResponse | null;
}

export interface ForecastResponse {
  forecast_generated: boolean;
  method: string;
  metric_column: string;
  date_column?: string | null;
  trend_direction: string;
  growth_rate_percent: number;
  slope_per_period: number;
  r2: number;
  historical: Array<{ period: string; actual: number }>;
  forecast: Array<{ period: string; predicted: number; lower_bound: number; upper_bound: number }>;
  chart?: ChartPayload;
  summary: string;
}

export interface InsightsResponse {
  insight_count: number;
  insights: string[];
  executive_summary: string;
  dataset_overview?: string;
  key_findings?: string[];
  business_risks?: string[];
  opportunities?: string[];
  patterns?: string[];
  growth_areas?: string[];
  recommendations?: Array<{
    finding?: string;
    recommendation: string;
    expected_benefit?: string;
    priority?: string;
    estimated_impact?: string;
  }>;
  ai_enhanced?: boolean;
}

export interface StatisticsResponse {
  test_type: string;
  p_value?: number;
  statistically_significant?: boolean;
  statistic?: number;
  pearson_r?: number;
  spearman_rho?: number;
  chi2_statistic?: number;
  cramers_v?: number;
  summary: string;
  columns?: Array<Record<string, unknown>>;
  groups?: Array<Record<string, unknown>>;
}

export interface SqlResponse {
  table_name: string;
  sql: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  row_count: number;
  truncated: boolean;
}

export interface PipelineResponse {
  pipeline_completed: boolean;
  dataset_version_id: string;
  version_number: number;
  cleaning?: {
    cleaning_applied: boolean;
    total_affected_rows?: number;
    remaining_missing_total?: number;
  };
  modeling?: {
    target_column?: string;
    metrics?: {
      train_rows: number;
      test_rows: number;
      r2: number;
      rmse: number;
      mae: number;
    };
    top_drivers?: Array<Record<string, unknown>>;
    segments?: Array<Record<string, unknown>>;
    insights?: string[];
    error?: string;
  };
  insights?: string[];
  chart?: ChartPayload;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | string;
  content: string;
  result?: Record<string, unknown> | null;
  created_at?: string;
}

export interface ConversationSummary {
  id: string;
  dataset_id: string;
  title: string;
  created_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
}

export interface ChatResponse {
  conversation_id: string;
  answer: string;
  provider: string;
  result?: Record<string, unknown> | null;
}

export interface ReportItem {
  id: string;
  dataset_version_id?: string | null;
  format: string;
  status: string;
  error?: string | null;
  created_at: string;
  download_url?: string | null;
}

export interface JobItem {
  id: string;
  dataset_id?: string;
  job_type: string;
  status: string;
  progress: number;
  error?: string | null;
  created_at: string;
}

export interface AnalysisHistoryItem {
  id: string;
  dataset_version_id: string;
  analysis_type: string;
  columns?: string[];
  created_at: string;
  result: Record<string, unknown>;
}
