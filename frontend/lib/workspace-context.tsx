"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, api } from "./api";
import type { AiStatus, Dataset, DatasetVersion, User } from "./types";

const TOKEN_STORAGE_KEY = "datalens_auth_token";
const PREFS_STORAGE_KEY = "datalens_prefs";

export interface WorkspacePrefs {
  showProviderBadge: boolean;
  compactTables: boolean;
  defaultDatasetId: string;
}

const DEFAULT_PREFS: WorkspacePrefs = {
  showProviderBadge: true,
  compactTables: false,
  defaultDatasetId: "",
};

interface WorkspaceContextValue {
  ready: boolean;
  apiOnline: boolean;
  token: string | null;
  user: User | null;
  aiStatus: AiStatus | null;
  datasets: Dataset[];
  activeDatasetId: string;
  activeDataset: Dataset | null;
  versions: DatasetVersion[];
  activeVersionId: string;
  prefs: WorkspacePrefs;
  banner: { kind: "success" | "info" | "error"; text: string } | null;
  clearBanner: () => void;
  notify: (kind: "success" | "info" | "error", text: string) => void;
  selectDataset: (datasetId: string) => void;
  selectVersion: (versionId: string) => void;
  refreshDatasets: (preferredDatasetId?: string) => Promise<Dataset[]>;
  refreshVersions: (datasetId: string, preferredVersionId?: string) => Promise<DatasetVersion[]>;
  loadSampleData: () => Promise<Dataset | null>;
  upgradeGuest: (email: string, password: string, displayName: string) => Promise<User>;
  signIn: (email: string, password: string) => Promise<User>;
  registerAccount: (email: string, password: string, displayName: string) => Promise<User>;
  signOutToGuest: () => Promise<void>;
  updatePrefs: (next: Partial<WorkspacePrefs>) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [apiOnline, setApiOnline] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>("");
  const [versions, setVersions] = useState<DatasetVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string>("");
  const [prefs, setPrefs] = useState<WorkspacePrefs>(DEFAULT_PREFS);
  const [banner, setBanner] = useState<{ kind: "success" | "info" | "error"; text: string } | null>(null);

  const notify = useCallback((kind: "success" | "info" | "error", text: string) => {
    setBanner({ kind, text });
  }, []);

  const clearBanner = useCallback(() => setBanner(null), []);

  const loadWorkspaceData = useCallback(
    async (tok: string, preferredDatasetId?: string) => {
      const [list, ai] = await Promise.all([
        api.listDatasets(tok),
        api.getAiStatus(tok).catch(() => null),
      ]);
      setDatasets(list);
      if (ai) setAiStatus(ai);

      const targetId =
        (preferredDatasetId && list.some((d) => d.id === preferredDatasetId) && preferredDatasetId) ||
        (activeDatasetId && list.some((d) => d.id === activeDatasetId) && activeDatasetId) ||
        (prefs.defaultDatasetId && list.some((d) => d.id === prefs.defaultDatasetId) && prefs.defaultDatasetId) ||
        list[0]?.id ||
        "";

      setActiveDatasetId(targetId);
      if (targetId) {
        const vers = await api.getVersions(tok, targetId).catch(() => []);
        setVersions(vers);
        setActiveVersionId(vers.length > 0 ? vers[vers.length - 1].id : "");
      } else {
        setVersions([]);
        setActiveVersionId("");
      }
      return list;
    },
    [activeDatasetId, prefs.defaultDatasetId]
  );

  // Auto-bootstrap guest workspace on initial load without gating Home behind auth.
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const savedPrefs = localStorage.getItem(PREFS_STORAGE_KEY);
        if (savedPrefs) {
          setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(savedPrefs) });
        }
      } catch {
        // Ignore invalid local prefs
      }

      let storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      let resolvedUser: User | null = null;

      if (storedToken) {
        try {
          resolvedUser = await api.me(storedToken);
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            storedToken = null;
            localStorage.removeItem(TOKEN_STORAGE_KEY);
          }
        }
      }

      if (!storedToken) {
        try {
          const guestTok = await api.createGuest();
          storedToken = guestTok.access_token;
          localStorage.setItem(TOKEN_STORAGE_KEY, storedToken);
          resolvedUser = await api.me(storedToken);
        } catch {
          if (active) {
            setApiOnline(false);
            setReady(true);
          }
          return;
        }
      }

      if (!active || !storedToken) return;
      setApiOnline(true);
      setToken(storedToken);
      setUser(resolvedUser);
      try {
        await loadWorkspaceData(storedToken);
      } catch {
        // Non-fatal on boot
      } finally {
        if (active) setReady(true);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshVersions = useCallback(
    async (datasetId: string, preferredVersionId?: string) => {
      if (!token || !datasetId) return [];
      const vers = await api.getVersions(token, datasetId);
      setVersions(vers);
      const nextVer =
        (preferredVersionId && vers.some((v) => v.id === preferredVersionId) && preferredVersionId) ||
        (vers.length > 0 ? vers[vers.length - 1].id : "");
      setActiveVersionId(nextVer);
      return vers;
    },
    [token]
  );

  const refreshDatasets = useCallback(
    async (preferredDatasetId?: string) => {
      if (!token) return [];
      return loadWorkspaceData(token, preferredDatasetId);
    },
    [loadWorkspaceData, token]
  );

  const selectDataset = useCallback(
    (datasetId: string) => {
      setActiveDatasetId(datasetId);
      setActiveVersionId("");
      void refreshVersions(datasetId);
    },
    [refreshVersions]
  );

  const selectVersion = useCallback((versionId: string) => {
    setActiveVersionId(versionId);
  }, []);

  const loadSampleData = useCallback(async () => {
    if (!token) {
      notify("error", "Backend API is currently unavailable.");
      return null;
    }
    const created = await api.loadSampleDataset(token);
    await loadWorkspaceData(token, created.id);
    notify("success", `Loaded sample dataset ${created.name} (${created.row_count ?? 8} rows).`);
    return created;
  }, [loadWorkspaceData, notify, token]);

  const upgradeGuest = useCallback(
    async (email: string, password: string, displayName: string) => {
      if (!token) throw new ApiError(401, "No active session.");
      const updated = await api.upgradeGuest(token, email, password, displayName);
      setUser(updated);
      notify("success", `Workspace saved to ${updated.display_name}!`);
      return updated;
    },
    [notify, token]
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const tok = await api.login(email, password);
      localStorage.setItem(TOKEN_STORAGE_KEY, tok.access_token);
      const freshUser = await api.me(tok.access_token);
      setToken(tok.access_token);
      setUser(freshUser);
      await loadWorkspaceData(tok.access_token);
      notify("success", `Signed in as ${freshUser.display_name}.`);
      return freshUser;
    },
    [loadWorkspaceData, notify]
  );

  const registerAccount = useCallback(
    async (email: string, password: string, displayName: string) => {
      await api.register(email, password, displayName);
      return signIn(email, password);
    },
    [signIn]
  );

  const signOutToGuest = useCallback(async () => {
    if (token) {
      try {
        await api.logout(token);
      } catch {
        // Ignore logout failure
      }
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    const guestTok = await api.createGuest();
    localStorage.setItem(TOKEN_STORAGE_KEY, guestTok.access_token);
    const guestUser = await api.me(guestTok.access_token);
    setToken(guestTok.access_token);
    setUser(guestUser);
    setDatasets([]);
    setVersions([]);
    setActiveDatasetId("");
    setActiveVersionId("");
    notify("info", "Signed out into a fresh Guest Workspace.");
  }, [notify, token]);

  const updatePrefs = useCallback((next: Partial<WorkspacePrefs>) => {
    setPrefs((prev) => {
      const merged = { ...prev, ...next };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(merged));
      return merged;
    });
  }, []);

  const activeDataset = datasets.find((d) => d.id === activeDatasetId) || null;

  return (
    <WorkspaceContext.Provider
      value={{
        ready,
        apiOnline,
        token,
        user,
        aiStatus,
        datasets,
        activeDatasetId,
        activeDataset,
        versions,
        activeVersionId,
        prefs,
        banner,
        clearBanner,
        notify,
        selectDataset,
        selectVersion,
        refreshDatasets,
        refreshVersions,
        loadSampleData,
        upgradeGuest,
        signIn,
        registerAccount,
        signOutToGuest,
        updatePrefs,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
