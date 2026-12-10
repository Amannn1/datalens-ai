"use client";

import React, { useEffect, useState } from "react";
import { Bot, Check, MessageSquarePlus, Send, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { DataChart } from "@/components/DataChart";
import { DataTable } from "@/components/DataTable";
import { DatasetGate } from "@/components/DatasetGate";
import { formatDateTime, formatKpiValue, formatProviderLabel } from "@/lib/formatters";
import type {
  ChartPayload,
  ChatMessage,
  CleaningProposal,
  ConversationSummary,
  DashboardKpi,
} from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

const SUGGESTED_QUESTIONS = [
  "Summarize the main business drivers and top performing categories.",
  "Why might profit or margin fluctuate across regions or segments?",
  "Build an executive KPI dashboard with top 4 charts.",
  "Check data quality issues and propose recommended cleaning steps.",
  "Forecast the primary numeric metric for the next 3 periods.",
];

export default function AiAnalystPage() {
  const { token, activeDataset, activeVersionId, prefs, refreshVersions, notify } = useWorkspace();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedResult, setSelectedResult] = useState<Record<string, unknown> | null>(null);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [cleaningActionId, setCleaningActionId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      setActiveConvId(null);
      setMessages([]);
      setSelectedResult(null);
      if (!token || !activeDataset) {
        setConversations([]);
        return;
      }
      try {
        const list = await api.listConversations(token, activeDataset.id);
        if (!active) return;
        setConversations(list);
        if (list.length > 0) {
          const firstId = list[0].id;
          setActiveConvId(firstId);
          const detail = await api.getConversation(token, firstId);
          if (!active) return;
          setMessages(detail.messages);
          const lastWithRes = [...detail.messages].reverse().find((m) => m.result);
          setSelectedResult(lastWithRes?.result || null);
        }
      } catch {
        // Ignore conversation list fetch failure
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, activeDataset]);

  async function selectConversation(id: string) {
    if (!token) return;
    setActiveConvId(id);
    try {
      const detail = await api.getConversation(token, id);
      setMessages(detail.messages);
      const lastWithRes = [...detail.messages].reverse().find((m) => m.result);
      setSelectedResult(lastWithRes?.result || null);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not load conversation.");
    }
  }

  function startNewChat() {
    setActiveConvId(null);
    setMessages([]);
    setSelectedResult(null);
  }

  async function sendQuestion(questionText?: string) {
    const q = (questionText ?? input).trim();
    if (!q || !token || !activeDataset || sending) return;
    if (!questionText) setInput("");

    const nextTurnIdx = messages.length + 1;
    const optimisticUser: ChatMessage = {
      id: `local-${nextTurnIdx}`,
      role: "user",
      content: q,
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setSending(true);

    try {
      const res = await api.sendChat(token, activeDataset.id, q, activeConvId, activeVersionId);
      setActiveConvId(res.conversation_id);
      const assistantMsg: ChatMessage = {
        id: `asst-${nextTurnIdx + 1}`,
        role: "assistant",
        content: res.answer,
        result: res.result || { provider: res.provider },
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (res.result) {
        setSelectedResult(res.result);
        if (res.result.cleaning_applied && typeof res.result.dataset_version_id === "string") {
          await refreshVersions(activeDataset.id, res.result.dataset_version_id);
        }
      }
      const updatedList = await api.listConversations(token, activeDataset.id).catch(() => []);
      if (updatedList.length) setConversations(updatedList);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "AI Analyst request failed.");
    } finally {
      setSending(false);
    }
  }

  async function handleProposalDecision(opId: string, decision: "approve" | "reject") {
    if (!token || !activeDataset) return;
    setCleaningActionId(opId);
    try {
      const res = await api.approveCleaning(token, activeDataset.id, opId, decision);
      if (decision === "approve" && res.dataset_version_id) {
        await refreshVersions(activeDataset.id, res.dataset_version_id);
      }
      notify("success", `Cleaning step ${decision === "approve" ? "applied" : "rejected"}.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to update cleaning proposal.");
    } finally {
      setCleaningActionId(null);
    }
  }

  if (!activeDataset) {
    return (
      <DatasetGate
        title="DataLens AI Analyst"
        description="Select or upload a dataset to ask natural-language analytical questions backed by verified Python & DuckDB tools."
      />
    );
  }

  // Extract inspector visual artifacts from selectedResult
  const resObj = selectedResult || {};
  const singleChart =
    resObj.chart && typeof resObj.chart === "object" ? (resObj.chart as ChartPayload) : null;
  const multiCharts = Array.isArray(resObj.charts) ? (resObj.charts as ChartPayload[]) : [];
  const rows = Array.isArray(resObj.rows) ? (resObj.rows as Array<Record<string, unknown>>) : [];
  const kpis = Array.isArray(resObj.kpis) ? (resObj.kpis as DashboardKpi[]) : [];
  const proposals = Array.isArray(resObj.cleaning_proposals)
    ? (resObj.cleaning_proposals as CleaningProposal[])
    : [];
  const insights = Array.isArray(resObj.insights) ? (resObj.insights as string[]) : [];
  const sqlString = typeof resObj.sql === "string" ? resObj.sql : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase">
            <Bot className="h-3.5 w-3.5" />
            Tool-Calling AI Workbench
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">AI Data Analyst</h1>
        </div>
        <button
          type="button"
          onClick={startNewChat}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          New Chat Session
        </button>
      </div>

      {/* 3-Pane Split */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT PANE: Conversations & Suggested Prompts */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-3">
          <div>
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Suggested Prompts
            </h2>
            <div className="mt-2 space-y-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(q)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-[11px] leading-snug font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Chat History ({conversations.length})
            </h2>
            <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => void selectConversation(conv.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                    activeConvId === conv.id
                      ? "bg-blue-50 font-semibold text-blue-800"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <div className="truncate">{conv.title || "Untitled Analysis"}</div>
                  <div className="text-[10px] text-slate-400">{formatDateTime(conv.created_at)}</div>
                </button>
              ))}
              {conversations.length === 0 && (
                <p className="text-[11px] text-slate-400">No saved conversations yet.</p>
              )}
            </div>
          </div>
        </aside>

        {/* CENTER PANE: Message Thread & Composer */}
        <section className="flex h-[680px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700">
            Analyzing <span className="font-bold text-slate-900">{activeDataset.name}</span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <Sparkles className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-slate-900">Ask anything about your data</p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Every number is computed directly via Pandas, SciPy, scikit-learn, and DuckDB —
                  never guessed.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === "user";
                const provider =
                  msg.result && typeof msg.result.provider === "string"
                    ? msg.result.provider
                    : undefined;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      onClick={() => !isUser && msg.result && setSelectedResult(msg.result)}
                      className={`max-w-[90%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                        isUser
                          ? "bg-blue-600 text-white"
                          : "cursor-pointer border border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300"
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {!isUser && prefs.showProviderBadge && provider && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1 text-[10px] font-semibold text-slate-500">
                          <span>{formatProviderLabel(provider)}</span>
                          {msg.result && <span className="text-blue-600">Inspect Results →</span>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {sending && (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
                <div className="h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                Running verified tools &amp; drafting insight…
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion();
            }}
            className="flex items-center gap-2 border-t border-slate-100 p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. Which region had the highest margin growth?"
              disabled={sending}
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* RIGHT PANE: Verified Inspector */}
        <aside className="flex h-[680px] flex-col gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-4">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Verified Result Inspector
          </h2>

          {!selectedResult ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Charts, SQL queries, KPI cards, and cleaning proposals returned by tools appear here.
            </div>
          ) : (
            <div className="space-y-4">
              {kpis.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {kpis.slice(0, 4).map((k, i) => (
                    <div key={i} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                      <div className="text-[10px] font-semibold text-slate-500">{k.label}</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                        {formatKpiValue(k.value, k.format)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {singleChart && <DataChart chart={singleChart} height={240} />}
              {multiCharts.slice(0, 2).map((ch, idx) => (
                <DataChart key={idx} chart={ch} height={220} />
              ))}

              {proposals.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-900">Inline Cleaning Proposals</div>
                  {proposals.map((prop) => (
                    <div
                      key={prop.operation_id}
                      className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs"
                    >
                      <div className="font-bold text-slate-900">
                        {prop.operation} {prop.column ? `on ${prop.column}` : ""}
                      </div>
                      <p className="mt-0.5 text-slate-600">{prop.reason}</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          disabled={cleaningActionId === prop.operation_id}
                          onClick={() => void handleProposalDecision(prop.operation_id, "approve")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                        >
                          <Check className="h-3 w-3" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={cleaningActionId === prop.operation_id}
                          onClick={() => void handleProposalDecision(prop.operation_id, "reject")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <X className="h-3 w-3" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {sqlString && (
                <div className="rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                  {sqlString}
                </div>
              )}

              {rows.length > 0 && (
                <DataTable columns={Object.keys(rows[0])} rows={rows} maxRows={15} />
              )}

              {insights.length > 0 && (
                <ul className="space-y-1.5">
                  {insights.map((ins, i) => (
                    <li key={i} className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
                      {ins}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
