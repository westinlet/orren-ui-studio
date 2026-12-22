"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Brain,
  Check,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import type {
  OrrenMemoryFileContent,
  OrrenMemoryFileList,
  OrrenMemoryOverview,
  OrrenMemoryScope,
} from "../../types";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10} KB`;
  }
  return `${Math.round((bytes / (1024 * 1024)) * 100) / 100} MB`;
}

export interface OrrenMemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  className?: string;
}

export function OrrenMemoryDrawer({
  open,
  onClose,
  className,
}: OrrenMemoryDrawerProps) {
  const {
    activeSession,
    selectedAgentId,
    resolvedAgent,
    themeCssVars,
    getMemoryOverview,
    listMemoryFiles,
    readMemoryFile,
    writeMemoryFile,
    deleteMemoryFile,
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
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState("MEMORY.md");
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ov = await getMemoryOverview();
      setOverview(ov);
      return ov;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load memory.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [getMemoryOverview]);

  const loadFiles = useCallback(
    async (nextScope: OrrenMemoryScope, nextAgentId?: string) => {
      setError(null);
      try {
        const list = await listMemoryFiles(nextScope, nextAgentId);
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
          setActiveFile(contentRes.file);
          setDraft(contentRes.file.content);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load files.");
      }
    },
    [listMemoryFiles, readMemoryFile, selectedPath]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const ov = await loadOverview();
      if (cancelled || !ov) return;
      const currentAgentId = activeSession?.agentId ?? selectedAgentId ?? undefined;
      const hasCurrentAgent =
        currentAgentId &&
        ov.agentMemories.some((a) => a.agentId === currentAgentId);
      const initialScope: OrrenMemoryScope = hasCurrentAgent ? "agent" : "user";
      const initialAgentId = hasCurrentAgent ? currentAgentId : undefined;
      setScope(initialScope);
      setAgentId(initialAgentId);
      const list = await listMemoryFiles(initialScope, initialAgentId);
      if (cancelled) return;
      setFileList(list);
      if (list.files.length > 0) {
        const first = list.files[0].path;
        setSelectedPath(first);
        const contentRes = await readMemoryFile(
          initialScope,
          first,
          initialAgentId
        );
        if (!cancelled) {
          setActiveFile(contentRes.file);
          setDraft(contentRes.file.content);
        }
      } else {
        setSelectedPath(null);
        setActiveFile(null);
        setDraft("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    activeSession?.agentId,
    selectedAgentId,
    loadOverview,
    listMemoryFiles,
    readMemoryFile,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const activeAgentId = activeSession?.agentId ?? selectedAgentId ?? undefined;
  const displayedAgentMemories = React.useMemo(() => {
    const list = overview?.agentMemories ?? [];
    if (activeAgentId && !list.some((a) => a.agentId === activeAgentId)) {
      return [
        {
          agentId: activeAgentId,
          agentName: resolvedAgent.name,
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
  }, [activeAgentId, overview?.agentMemories, resolvedAgent.name]);

  if (!open) return null;

  const isDirty = Boolean(activeFile && draft !== activeFile.content);
  const usedBytes = fileList?.usedBytes ?? 0;
  const limitBytes = fileList?.limitBytes ?? 0;
  const pct = limitBytes > 0 ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 0;

  const selectScope = async (
    nextScope: OrrenMemoryScope,
    nextAgentId?: string
  ) => {
    setScope(nextScope);
    setAgentId(nextAgentId);
    setSelectedPath(null);
    setActiveFile(null);
    setDraft("");
    setCreating(false);
    await loadFiles(nextScope, nextAgentId);
  };

  const selectFile = async (path: string) => {
    setSelectedPath(path);
    setError(null);
    try {
      const res = await readMemoryFile(scope, path, agentId);
      setActiveFile(res.file);
      setDraft(res.file.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file.");
    }
  };

  const handleSave = async () => {
    if (!selectedPath) return;
    setSaving(true);
    setError(null);
    try {
      await writeMemoryFile({
        scope,
        ...(scope === "agent" && agentId ? { agentId } : {}),
        path: selectedPath,
        content: draft,
      });
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1500);
      await loadOverview();
      await loadFiles(scope, agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save memory.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    const trimmed = newPath.trim();
    if (!trimmed) return;
    setSaving(true);
    setError(null);
    try {
      const res = await writeMemoryFile({
        scope,
        ...(scope === "agent" && agentId ? { agentId } : {}),
        path: trimmed,
        content: `# ${trimmed.replace(/\.md$/i, "")}\n\n`,
      });
      setCreating(false);
      setNewPath("notes.md");
      await loadOverview();
      const list = await listMemoryFiles(scope, agentId);
      setFileList(list);
      setSelectedPath(res.path);
      const readRes = await readMemoryFile(scope, res.path, agentId);
      setActiveFile(readRes.file);
      setDraft(readRes.file.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (path: string) => {
    setSaving(true);
    setError(null);
    try {
      await deleteMemoryFile(scope, { path, agentId });
      await loadOverview();
      await loadFiles(scope, agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearScope = async () => {
    setSaving(true);
    setError(null);
    try {
      await deleteMemoryFile(scope, { agentId, clearAll: true });
      await loadOverview();
      await loadFiles(scope, agentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear memory.");
    } finally {
      setSaving(false);
    }
  };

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

        {error && <div className="orren-memory-error">{error}</div>}

        <div className="orren-memory-scopes">
          <button
            type="button"
            className={cn(
              "orren-memory-scope-chip",
              scope === "user" && "is-active"
            )}
            onClick={() => void selectScope("user")}
          >
            <User size={12} />
            <span>User Memory</span>
            {overview && (
              <span className="orren-memory-chip-count">
                {overview.userMemory.fileCount}
              </span>
            )}
          </button>
          {displayedAgentMemories.map((item) => (
            <button
              key={item.agentId}
              type="button"
              className={cn(
                "orren-memory-scope-chip",
                scope === "agent" && agentId === item.agentId && "is-active"
              )}
              onClick={() => void selectScope("agent", item.agentId)}
            >
              <Bot size={12} />
              <span>{item.agentName}</span>
              <span className="orren-memory-chip-count">{item.fileCount}</span>
            </button>
          ))}
        </div>

        <div className="orren-memory-toolbar">
          <div className="orren-memory-quota">
            <span>
              {formatBytes(usedBytes)} / {formatBytes(limitBytes)} ·{" "}
              {fileList?.fileCount ?? 0}/{fileList?.maxFiles ?? 50} files
            </span>
            <div className="orren-memory-quota-bar">
              <div
                className="orren-memory-quota-fill"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <div className="orren-memory-toolbar-actions">
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={() => {
                setNewPath(
                  (fileList?.files ?? []).some((f) => f.path === "MEMORY.md")
                    ? "notes.md"
                    : "MEMORY.md"
                );
                setCreating((v) => !v);
              }}
            >
              <Plus size={12} />
              <span>New</span>
            </button>
            {(fileList?.fileCount ?? 0) > 0 && (
              <button
                type="button"
                className="orren-subtle-btn orren-memory-danger"
                disabled={saving}
                onClick={() => void handleClearScope()}
              >
                <Trash2 size={12} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {creating && (
          <div className="orren-memory-new-row">
            <input
              type="text"
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="MEMORY.md or topic.md"
              className="orren-memory-input"
              aria-label="New memory file path"
            />
            <button
              type="button"
              className="orren-memory-primary-btn"
              disabled={saving || !newPath.trim()}
              onClick={() => void handleCreate()}
            >
              Create
            </button>
          </div>
        )}

        <div className="orren-memory-body">
          <div className="orren-memory-files">
            {loading && !fileList ? (
              <div className="orren-memory-empty">
                <Loader2 size={14} className="orren-spin" />
              </div>
            ) : (fileList?.files ?? []).length === 0 ? (
              <div className="orren-memory-empty">No files stored yet.</div>
            ) : (
              (fileList?.files ?? []).map((f) => (
                <div
                  key={f.path}
                  className={cn(
                    "orren-memory-file-row",
                    selectedPath === f.path && "is-active"
                  )}
                >
                  <button
                    type="button"
                    className="orren-memory-file-btn"
                    onClick={() => void selectFile(f.path)}
                  >
                    <FileText size={12} />
                    <span className="orren-truncate">{f.path}</span>
                  </button>
                  <button
                    type="button"
                    className="orren-icon-btn"
                    disabled={saving}
                    onClick={() => void handleDelete(f.path)}
                    aria-label={`Delete ${f.path}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="orren-memory-editor">
            {activeFile ? (
              <>
                <div className="orren-memory-editor-bar">
                  <span className="orren-memory-file-label">
                    {activeFile.path}
                  </span>
                  <button
                    type="button"
                    className="orren-memory-primary-btn"
                    disabled={!isDirty || saving}
                    onClick={() => void handleSave()}
                  >
                    {savedFlag ? <Check size={12} /> : <Save size={12} />}
                    <span>{savedFlag ? "Saved" : "Save"}</span>
                  </button>
                </div>
                <textarea
                  className="orren-memory-textarea"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label={`Edit ${activeFile.path}`}
                />
              </>
            ) : (
              <div className="orren-memory-empty">
                Select a memory file or create one.
              </div>
            )}
          </div>
        </div>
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
  const { config, readOnly, isAnonymousUser } = useOrren();
  const [open, setOpen] = useState(false);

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
