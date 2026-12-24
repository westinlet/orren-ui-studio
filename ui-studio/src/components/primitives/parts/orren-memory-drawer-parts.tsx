"use client";

import React from "react";
import {
  Bot,
  Check,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  User,
} from "lucide-react";
import { cn } from "../../../lib/utils";
import type {
  OrrenMemoryFileContent,
  OrrenMemoryFileList,
  OrrenMemoryOverview,
  OrrenMemoryScope,
} from "../../../types";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10} KB`;
  }
  return `${Math.round((bytes / (1024 * 1024)) * 100) / 100} MB`;
}

export type AgentMemorySummary = OrrenMemoryOverview["agentMemories"][number];

export interface MemoryScopeChipsProps {
  scope: OrrenMemoryScope;
  agentId: string | undefined;
  overview: OrrenMemoryOverview | null;
  displayedAgentMemories: AgentMemorySummary[];
  onSelectScope: (nextScope: OrrenMemoryScope, nextAgentId?: string) => void;
}

export function MemoryScopeChips({
  scope,
  agentId,
  overview,
  displayedAgentMemories,
  onSelectScope,
}: MemoryScopeChipsProps) {
  return (
    <div className="orren-memory-scopes">
      <button
        type="button"
        className={cn(
          "orren-memory-scope-chip",
          scope === "user" && "is-active"
        )}
        onClick={() => onSelectScope("user")}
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
          onClick={() => onSelectScope("agent", item.agentId)}
        >
          <Bot size={12} />
          <span>{item.agentName}</span>
          <span className="orren-memory-chip-count">{item.fileCount}</span>
        </button>
      ))}
    </div>
  );
}

export interface MemoryToolbarProps {
  fileList: OrrenMemoryFileList | null;
  saving: boolean;
  creating: boolean;
  newPath: string;
  onToggleCreating: () => void;
  onNewPathChange: (value: string) => void;
  onCreate: () => void;
  onClearScope: () => void;
}

export function MemoryToolbar({
  fileList,
  saving,
  creating,
  newPath,
  onToggleCreating,
  onNewPathChange,
  onCreate,
  onClearScope,
}: MemoryToolbarProps) {
  const usedBytes = fileList?.usedBytes ?? 0;
  const limitBytes = fileList?.limitBytes ?? 0;
  const pct =
    limitBytes > 0
      ? Math.min(100, Math.round((usedBytes / limitBytes) * 100))
      : 0;

  return (
    <>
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
            onClick={onToggleCreating}
          >
            <Plus size={12} />
            <span>New</span>
          </button>
          {(fileList?.fileCount ?? 0) > 0 && (
            <button
              type="button"
              className="orren-subtle-btn orren-memory-danger"
              disabled={saving}
              onClick={onClearScope}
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
            onChange={(e) => onNewPathChange(e.target.value)}
            placeholder="MEMORY.md or topic.md"
            className="orren-memory-input"
            aria-label="New memory file path"
          />
          <button
            type="button"
            className="orren-memory-primary-btn"
            disabled={saving || !newPath.trim()}
            onClick={onCreate}
          >
            Create
          </button>
        </div>
      )}
    </>
  );
}

export interface MemoryBodyProps {
  loading: boolean;
  fileList: OrrenMemoryFileList | null;
  selectedPath: string | null;
  activeFile: OrrenMemoryFileContent | null;
  draft: string;
  isDirty: boolean;
  saving: boolean;
  savedFlag: boolean;
  onSelectFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onDraftChange: (value: string) => void;
  onSave: () => void;
}

export function MemoryBody({
  loading,
  fileList,
  selectedPath,
  activeFile,
  draft,
  isDirty,
  saving,
  savedFlag,
  onSelectFile,
  onDeleteFile,
  onDraftChange,
  onSave,
}: MemoryBodyProps) {
  return (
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
                onClick={() => onSelectFile(f.path)}
              >
                <FileText size={12} />
                <span className="orren-truncate">{f.path}</span>
              </button>
              <button
                type="button"
                className="orren-icon-btn"
                disabled={saving}
                onClick={() => onDeleteFile(f.path)}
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
              <span className="orren-memory-file-label">{activeFile.path}</span>
              <button
                type="button"
                className="orren-memory-primary-btn"
                disabled={!isDirty || saving}
                onClick={onSave}
              >
                {savedFlag ? <Check size={12} /> : <Save size={12} />}
                <span>{savedFlag ? "Saved" : "Save"}</span>
              </button>
            </div>
            <textarea
              className="orren-memory-textarea"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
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
  );
}
