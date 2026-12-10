export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1"
).replace(/\/+$/, "");

export const APP_NAME = (
  process.env.NEXT_PUBLIC_APP_NAME || "DataLens AI"
).trim();

export const APP_TAGLINE = "AI Data Analyst & Interactive BI Studio";

export const MAX_UPLOAD_MB = Math.max(
  1,
  Number.parseInt(process.env.NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB || "100", 10) || 100
);
