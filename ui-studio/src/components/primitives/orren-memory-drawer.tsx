"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Brain, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import type {
  OrrenMemoryFileContent,
  OrrenMemoryFileList,
  OrrenMemoryOverview,
  OrrenMemoryScope,
} from "../../types";
import {
  MemoryBody,
  MemoryScopeChips,
  MemoryToolbar,
} from "./parts/orren-memory-drawer-parts";

export interface OrrenMemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  className?: string;
}

function buildDisplayedAgentMemories(
  overview: OrrenMemoryOverview | null,
  activeAgentId: string | undefined,
  agentName: string
) {
  const list = overview?.agentMemories ?? [];
  if (activeAgentId && !list.some((a) => a.agentId === activeAgentId)) {
    return [
      {
        agentId: activeAgentId,
        agentName,
        usedBytes: 0,
        limitBytes: 256 * 1024,
        fileCount: 0,
        maxFiles: 50,
        updatedAt: null,
      },
      ...list,
    ];
  }
  return list;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "AbortError") ||
    (typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name?: unknown }).name === "AbortError")
  );
}

export async function loadInitialMemoryDrawerContent(params: {
  isStale: () => boolean;
  currentAgentId: string | undefined;
  loadOverview: () => Promise<OrrenMemoryOverview | null>;
  listMemoryFiles: (
    scope: OrrenMemoryScope,
    agentId?: string
  ) => Promise<OrrenMemoryFileList>;
  readMemoryFile: (
    scope: OrrenMemoryScope,
    path: string,
    agentId?: string
  ) => Promise<{ file: OrrenMemoryFileContent }>;
  setScope: (scope: OrrenMemoryScope) => void;
  setAgentId: (agentId: string | undefined) => void;
  setFileList: (list: OrrenMemoryFileList | null) => void;
  setSelectedPath: (path: string | null) => void;
  setActiveFile: (file: OrrenMemoryFileContent | null) => void;
  setDraft: (content: string) => void;
  setError: (err: string | null) => void;
  setLoading: (loading: boolean) => void;
}) {
  const ov = await params.loadOverview();
  if (params.isStale() || !ov) return;
  const hasCurrentAgent =
    params.currentAgentId &&
    ov.agentMemories.some((a) => a.agentId === params.currentAgentId);
  const initialScope: OrrenMemoryScope = hasCurrentAgent ? "agent" : "user";
  const initialAgentId = hasCurrentAgent ? params.currentAgentId : undefined;
  params.setScope(initialScope);
  params.setAgentId(initialAgentId);
  params.setLoading(true);
  params.setError(null);
  try {
    const list = await params.listMemoryFiles(initialScope, initialAgentId);
    if (params.isStale()) return;
    params.setFileList(list);
    if (list.files.length > 0) {
      const first = list.files[0].path;
      params.setSelectedPath(first);
      const contentRes = await params.readMemoryFile(
        initialScope,
        first,
        initialAgentId
      );
      if (!params.isStale()) {
        params.setActiveFile(contentRes.file);
        params.setDraft(contentRes.file.content);
      }
    } else {
      params.setSelectedPath(null);
      params.setActiveFile(null);
      params.setDraft("");
    }
  } catch (err) {
    if (params.isStale() || isAbortError(err)) return;
    params.setError(
      err instanceof Error ? err.message : "Failed to load memory."
    );
  } finally {
    if (!params.isStale()) {
      params.setLoading(false);
    }
  }
}

function useMemoryDrawerData(open: boolean) {
  const {
    authIdentityKey,
    activeSession,
    selectedAgentId,
    resolvedAgent,
    getMemoryOverview,
    listMemoryFiles,
    readMemoryFile,
  } = useOrren();

  const [overview, setOverview] = useState<OrrenMemoryOverview | null>(null);
  const [scope, setScope] = useState<OrrenMemoryScope>("user");
  const [agentId, setAgentId] = useState<string | undefined>(undefined);
  const [fileList, setFileList] = useState<OrrenMemoryFileList | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<OrrenMemoryFileContent | null>(
    null
  );
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const overviewSeqRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  const resetDrawerState = useCallback(() => {
    loadEpochRef.current += 1;
    overviewSeqRef.current += 1;
    setOverview(null);
    setFileList(null);
    setSelectedPath(null);
    setActiveFile(null);
    setDraft("");
    setError(null);
    setLoading(false);
  }, []);

  const loadOverview = useCallback(async () => {
    const seq = ++overviewSeqRef.current;
    const capturedAuthKey = authIdentityKeyRef.current;
    const isCurrent = () =>
      overviewSeqRef.current === seq &&
      openRef.current &&
      authIdentityKeyRef.current === capturedAuthKey;
    setLoading(true);
    setError(null);
    try {
      const ov = await getMemoryOverview();
      if (!isCurrent()) return null;
      setOverview(ov);
      return ov;
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return null;
      setError(err instanceof Error ? err.message : "Failed to load memory.");
      return null;
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [getMemoryOverview]);

  const loadFiles = useCallback(
    async (nextScope: OrrenMemoryScope, nextAgentId?: string) => {
      const epoch = ++loadEpochRef.current;
      const capturedAuthKey = authIdentityKeyRef.current;
      setError(null);
      try {
        const list = await listMemoryFiles(nextScope, nextAgentId);
        if (
          loadEpochRef.current !== epoch ||
          authIdentityKeyRef.current !== capturedAuthKey
        ) {
          return;
        }
        setFileList(list);
        if (list.files.length === 0) {
          setSelectedPath(null);
          setActiveFile(null);
          setDraft("");
        } else {
          const keep =
            selectedPath && list.files.some((f) => f.path === selectedPath)
              ? selectedPath
              : list.files[0].path;
          setSelectedPath(keep);
          const contentRes = await readMemoryFile(nextScope, keep, nextAgentId);
          if (
            loadEpochRef.current !== epoch ||
            authIdentityKeyRef.current !== capturedAuthKey
          ) {
            return;
          }
          setActiveFile(contentRes.file);
          setDraft(contentRes.file.content);
        }
      } catch (err) {
        if (
          loadEpochRef.current !== epoch ||
          authIdentityKeyRef.current !== capturedAuthKey ||
          isAbortError(err)
        ) {
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load files.");
      }
    },
    [listMemoryFiles, readMemoryFile, selectedPath]
  );

  useEffect(() => {
    if (!open) {
      resetDrawerState();
      return;
    }
    resetDrawerState();
    let cancelled = false;
    const epoch = ++loadEpochRef.current;
    const capturedAuthKey = authIdentityKeyRef.current;
    const isStale = () =>
      cancelled ||
      loadEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedAuthKey;
    void loadInitialMemoryDrawerContent({
      isStale,
      currentAgentId: activeSession?.agentId ?? selectedAgentId ?? undefined,
      loadOverview,
      listMemoryFiles,
      readMemoryFile,
      setScope,
      setAgentId,
      setFileList,
      setSelectedPath,
      setActiveFile,
      setDraft,
      setError,
      setLoading,
    });
    return () => {
      cancelled = true;
      loadEpochRef.current += 1;
      overviewSeqRef.current += 1;
    };
  }, [
    open,
    authIdentityKey,
    activeSession?.agentId,
    selectedAgentId,
    resetDrawerState,
    loadOverview,
    listMemoryFiles,
    readMemoryFile,
  ]);

  const activeAgentId = activeSession?.agentId ?? selectedAgentId ?? undefined;
  const displayedAgentMemories = React.useMemo(
    () => buildDisplayedAgentMemories(overview, activeAgentId, resolvedAgent.name),
    [activeAgentId, overview, resolvedAgent.name]
  );

  return {
    overview,
    scope,
    setScope,
    agentId,
    setAgentId,
    fileList,
    setFileList,
    selectedPath,
    setSelectedPath,
    activeFile,
    setActiveFile,
    draft,
    setDraft,
    loading,
    error,
    setError,
    loadOverview,
    loadFiles,
    displayedAgentMemories,
    loadEpochRef,
    authIdentityKeyRef,
  };
}

interface MemoryDrawerActionsParams {
  open: boolean;
  scope: OrrenMemoryScope;
  agentId: string | undefined;
  selectedPath: string | null;
  draft: string;
  newPath: string;
  loadEpochRef: React.MutableRefObject<number>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  setScope: (scope: OrrenMemoryScope) => void;
  setAgentId: (agentId: string | undefined) => void;
  setFileList: (list: OrrenMemoryFileList | null) => void;
  setSelectedPath: (path: string | null) => void;
  setActiveFile: (file: OrrenMemoryFileContent | null) => void;
  setDraft: (content: string) => void;
  setError: (err: string | null) => void;
  setCreating: (creating: boolean) => void;
  setNewPath: (path: string) => void;
  loadOverview: () => Promise<OrrenMemoryOverview | null>;
  loadFiles: (
    nextScope: OrrenMemoryScope,
    nextAgentId?: string
  ) => Promise<void>;
}

function buildMemoryWriteRequest(
  scope: OrrenMemoryScope,
  agentId: string | undefined,
  path: string,
  content: string
) {
  return {
    scope,
    ...(scope === "agent" && agentId ? { agentId } : {}),
    path,
    content,
  };
}

async function selectMemoryFileWithEpoch(
  params: MemoryDrawerActionsParams,
  readMemoryFile: (
    scope: OrrenMemoryScope,
    path: string,
    agentId?: string
  ) => Promise<{ file: OrrenMemoryFileContent }>,
  path: string
) {
  const epoch = ++params.loadEpochRef.current;
  const capturedAuthKey = params.authIdentityKeyRef.current;
  const isStale = () =>
    params.loadEpochRef.current !== epoch ||
    params.authIdentityKeyRef.current !== capturedAuthKey;
  params.setSelectedPath(path);
  params.setError(null);
  try {
    const res = await readMemoryFile(params.scope, path, params.agentId);
    if (isStale()) return;
    params.setActiveFile(res.file);
    params.setDraft(res.file.content);
  } catch (err) {
    if (isStale()) return;
    params.setError(err instanceof Error ? err.message : "Failed to read file.");
  }
}

function useMemoryDrawerActions(params: MemoryDrawerActionsParams) {
  const {
    authIdentityKey,
    listMemoryFiles,
    readMemoryFile,
    writeMemoryFile,
    deleteMemoryFile,
  } = useOrren();
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(params.open);
  openRef.current = params.open;
  const mutationSeqRef = useRef(0);

  const clearSavedTimer = useCallback(() => {
    if (savedTimerRef.current !== null) {
      clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      mutationSeqRef.current += 1;
      clearSavedTimer();
    };
  }, [clearSavedTimer]);

  useEffect(() => {
    mutationSeqRef.current += 1;
    clearSavedTimer();
    setSaving(false);
    setSavedFlag(false);
  }, [params.open, authIdentityKey, clearSavedTimer]);

  const runGuardedMutation = async (
    work: (
      isStale: () => boolean,
      seq: number,
      capturedAuthKey: string
    ) => Promise<void>,
    fallbackMessage: string
  ) => {
    const seq = ++mutationSeqRef.current;
    const capturedEpoch = params.loadEpochRef.current;
    const capturedAuthKey = params.authIdentityKeyRef.current;
    const isStale = () =>
      !openRef.current ||
      params.loadEpochRef.current !== capturedEpoch ||
      mutationSeqRef.current !== seq ||
      params.authIdentityKeyRef.current !== capturedAuthKey;
    setSaving(true);
    params.setError(null);
    try {
      await work(isStale, seq, capturedAuthKey);
    } catch (err) {
      if (isStale()) return;
      params.setError(err instanceof Error ? err.message : fallbackMessage);
    } finally {
      if (
        mutationSeqRef.current === seq &&
        params.authIdentityKeyRef.current === capturedAuthKey
      ) {
        setSaving(false);
      }
    }
  };

  const selectScope = async (
    nextScope: OrrenMemoryScope,
    nextAgentId?: string
  ) => {
    mutationSeqRef.current += 1;
    clearSavedTimer();
    setSaving(false);
    setSavedFlag(false);
    params.setScope(nextScope);
    params.setAgentId(nextAgentId);
    params.setSelectedPath(null);
    params.setActiveFile(null);
    params.setDraft("");
    params.setCreating(false);
    await params.loadFiles(nextScope, nextAgentId);
  };

  const selectFile = (path: string) =>
    selectMemoryFileWithEpoch(params, readMemoryFile, path);

  const handleSave = async () => {
    const selectedPath = params.selectedPath;
    if (!selectedPath) return;
    await runGuardedMutation(async (isStale, seq, capturedAuthKey) => {
      await writeMemoryFile(
        buildMemoryWriteRequest(
          params.scope,
          params.agentId,
          selectedPath,
          params.draft
        )
      );
      if (isStale()) return;
      clearSavedTimer();
      setSavedFlag(true);
      savedTimerRef.current = setTimeout(() => {
        savedTimerRef.current = null;
        if (
          openRef.current &&
          mutationSeqRef.current === seq &&
          params.authIdentityKeyRef.current === capturedAuthKey
        ) {
          setSavedFlag(false);
        }
      }, 1500);
      await params.loadOverview();
      if (isStale()) return;
      await params.loadFiles(params.scope, params.agentId);
    }, "Failed to save memory.");
  };

  const handleCreate = async () => {
    const trimmed = params.newPath.trim();
    if (!trimmed) return;
    await runGuardedMutation(async (isStale) => {
      const res = await writeMemoryFile(
        buildMemoryWriteRequest(
          params.scope,
          params.agentId,
          trimmed,
          `# ${trimmed.replace(/\.md$/i, "")}\n\n`
        )
      );
      if (isStale()) return;
      params.setCreating(false);
      params.setNewPath("notes.md");
      await params.loadOverview();
      if (isStale()) return;
      const list = await listMemoryFiles(params.scope, params.agentId);
      if (isStale()) return;
      params.setFileList(list);
      params.setSelectedPath(res.path);
      const readRes = await readMemoryFile(
        params.scope,
        res.path,
        params.agentId
      );
      if (isStale()) return;
      params.setActiveFile(readRes.file);
      params.setDraft(readRes.file.content);
    }, "Failed to create file.");
  };

  const runDeleteOperation = async (
    options: { path?: string; agentId?: string; clearAll?: boolean },
    fallbackMessage: string
  ) => {
    await runGuardedMutation(async (isStale) => {
      await deleteMemoryFile(params.scope, options);
      if (isStale()) return;
      await params.loadOverview();
      if (isStale()) return;
      await params.loadFiles(params.scope, params.agentId);
    }, fallbackMessage);
  };

  const handleDelete = (path: string) =>
    runDeleteOperation({ path, agentId: params.agentId }, "Failed to delete file.");

  const handleClearScope = () =>
    runDeleteOperation(
      { agentId: params.agentId, clearAll: true },
      "Failed to clear memory."
    );

  return {
    saving,
    savedFlag,
    selectScope,
    selectFile,
    handleSave,
    handleCreate,
    handleDelete,
    handleClearScope,
  };
}

export function OrrenMemoryDrawer({
  open,
  onClose,
  className,
}: OrrenMemoryDrawerProps) {
  const { themeCssVars, authIdentityKey } = useOrren();
  const data = useMemoryDrawerData(open);
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState("MEMORY.md");

  useEffect(() => {
    setCreating(false);
  }, [open, authIdentityKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const actions = useMemoryDrawerActions({
    open,
    scope: data.scope,
    agentId: data.agentId,
    selectedPath: data.selectedPath,
    draft: data.draft,
    newPath,
    loadEpochRef: data.loadEpochRef,
    authIdentityKeyRef: data.authIdentityKeyRef,
    setScope: data.setScope,
    setAgentId: data.setAgentId,
    setFileList: data.setFileList,
    setSelectedPath: data.setSelectedPath,
    setActiveFile: data.setActiveFile,
    setDraft: data.setDraft,
    setError: data.setError,
    setCreating,
    setNewPath,
    loadOverview: data.loadOverview,
    loadFiles: data.loadFiles,
  });

  if (!open) return null;

  const isDirty = Boolean(
    data.activeFile && data.draft !== data.activeFile.content
  );

  const modalContent = (
    <div className="orren-ui" style={themeCssVars}>
      <div
        className={cn("orren-memory-backdrop", className)}
        role="dialog"
        aria-modal="true"
        aria-label="Memory"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="orren-memory-modal">
          <div className="orren-memory-header">
            <div className="orren-memory-title">
              <Brain size={16} />
              <span>Memory</span>
            </div>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={onClose}
              aria-label="Close memory"
            >
              <X size={16} />
            </button>
          </div>

          {data.error && <div className="orren-memory-error">{data.error}</div>}

          <MemoryScopeChips
            scope={data.scope}
            agentId={data.agentId}
            overview={data.overview}
            displayedAgentMemories={data.displayedAgentMemories}
            onSelectScope={(nextScope, nextAgentId) =>
              void actions.selectScope(nextScope, nextAgentId)
            }
          />

          <MemoryToolbar
            fileList={data.fileList}
            saving={actions.saving}
            creating={creating}
            newPath={newPath}
            onToggleCreating={() => {
              setNewPath(
                (data.fileList?.files ?? []).some((f) => f.path === "MEMORY.md")
                  ? "notes.md"
                  : "MEMORY.md"
              );
              setCreating((v) => !v);
            }}
            onNewPathChange={setNewPath}
            onCreate={() => void actions.handleCreate()}
            onClearScope={() => void actions.handleClearScope()}
          />

          <MemoryBody
            loading={data.loading}
            fileList={data.fileList}
            selectedPath={data.selectedPath}
            activeFile={data.activeFile}
            draft={data.draft}
            isDirty={isDirty}
            saving={actions.saving}
            savedFlag={actions.savedFlag}
            onSelectFile={(path) => void actions.selectFile(path)}
            onDeleteFile={(path) => void actions.handleDelete(path)}
            onDraftChange={data.setDraft}
            onSave={() => void actions.handleSave()}
          />
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

export interface OrrenMemoryButtonProps {
  className?: string;
  showLabel?: boolean;
}

export function OrrenMemoryButton({
  className,
  showLabel = false,
}: OrrenMemoryButtonProps) {
  const { authIdentityKey, config, readOnly, isAnonymousUser } = useOrren();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [authIdentityKey]);

  if (
    readOnly ||
    isAnonymousUser ||
    config.behavior.allowMemoryManagement === false
  ) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        className={cn("orren-subtle-btn", className)}
        data-dismiss-session-menu=""
        onClick={() => setOpen(true)}
        title="View and edit stored memory"
      >
        <Brain size={13} />
        {showLabel && <span>Memory</span>}
      </button>
      <OrrenMemoryDrawer open={open} onClose={() => setOpen(false)} />
    </>
  );
}
