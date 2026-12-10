import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, formatErrorDetail } from "../api";
import { API_BASE_URL, MAX_UPLOAD_MB } from "../config";
import {
  formatBytes,
  formatKpiValue,
  formatNumber,
  formatProviderLabel,
} from "../formatters";

test("formatBytes formats byte sizes cleanly", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(2 * 1024 * 1024), "2.0 MB");
});

test("formatNumber and formatKpiValue handle null and numbers safely", () => {
  assert.equal(formatNumber(null), "—");
  assert.equal(formatNumber(12500), "12,500");
  assert.equal(formatKpiValue(14.25, "percent"), "+14.3%");
  assert.equal(formatKpiValue(-3.5, "percent"), "-3.5%");
  assert.equal(formatKpiValue(92, "score"), "92/100");
  assert.equal(formatKpiValue("Healthy"), "Healthy");
});

test("formatProviderLabel maps provider codes", () => {
  assert.equal(formatProviderLabel("gemini"), "Gemini");
  assert.equal(formatProviderLabel("ollama"), "Ollama (Fallback)");
  assert.equal(formatProviderLabel(undefined), "Verified Engine");
});

test("formatErrorDetail normalizes FastAPI validation arrays and strings", () => {
  const arrPayload = {
    detail: [{ loc: ["body", "password"], msg: "Value error, Password needs digits" }],
  };
  assert.equal(formatErrorDetail(arrPayload, 422), "password: Password needs digits");
  assert.equal(formatErrorDetail({ detail: "Unauthorized" }, 401), "Unauthorized");
  assert.equal(formatErrorDetail(null, 500), "Request failed with status 500");

  const err = new ApiError(403, "Forbidden");
  assert.equal(err.status, 403);
  assert.equal(err.message, "Forbidden");
});

test("config exposes sensible defaults", () => {
  assert.ok(API_BASE_URL.endsWith("/api/v1"));
  assert.equal(MAX_UPLOAD_MB, 100);
});
