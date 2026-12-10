"use client";

import React, { useState } from "react";
import { LogIn, LogOut, ShieldCheck, UserCheck, UserCircle2, UserPlus } from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";

type AuthMode = "upgrade" | "signin" | "register";

export default function AccountPage() {
  const { user, datasets, upgradeGuest, signIn, registerAccount, signOutToGuest, notify } =
    useWorkspace();

  const isGuest = Boolean(user?.is_guest || user?.email?.endsWith("@guest.local"));
  const [mode, setMode] = useState<AuthMode>(isGuest ? "upgrade" : "signin");

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "upgrade") {
        await upgradeGuest(email.trim(), password, displayName.trim());
      } else if (mode === "signin") {
        await signIn(email.trim(), password);
      } else {
        await registerAccount(email.trim(), password, displayName.trim());
      }
      setPassword("");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOutToGuest();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not sign out cleanly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 uppercase">
          <UserCheck className="h-3.5 w-3.5" />
          Workspace Identity
        </div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Account &amp; Guest Workspace Sync
        </h1>
        <p className="text-xs text-slate-500">
          Start analyzing immediately as a Guest, and convert to a permanent account anytime without
          losing datasets, chats, or reports.
        </p>
      </div>

      {/* Current Session Card */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-4">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
              isGuest ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {isGuest ? <UserCircle2 className="h-6 w-6" /> : <UserCheck className="h-6 w-6" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900">
                {user?.display_name || "Guest Workspace"}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isGuest ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {isGuest ? "Guest Session" : "Registered Account"}
              </span>
            </div>
            <div className="text-xs text-slate-500">
              {user?.email} · {datasets.length} datasets active in this workspace
            </div>
          </div>
        </div>

        {!isGuest && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out to Fresh Guest Session
          </button>
        )}
      </section>

      {/* Account Action Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-100 pb-4">
          {isGuest && (
            <button
              type="button"
              onClick={() => setMode("upgrade")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                mode === "upgrade"
                  ? "bg-amber-500 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Save Guest Workspace
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode("signin")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === "signin"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === "register"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create New Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-w-md space-y-4">
          {(mode === "upgrade" || mode === "register") && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aman Patel"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="analyst@company.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 chars with upper, lower & number"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy
              ? "Submitting…"
              : mode === "upgrade"
                ? "Convert Guest Workspace & Preserve Data"
                : mode === "signin"
                  ? "Sign In"
                  : "Register & Sign In"}
          </button>
        </form>
      </section>
    </div>
  );
}
