"use client";

import React from "react";
import {
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { cn } from "../../../lib/utils";
import type {
  OrrenArtifactSummary,
  OrrenArtifactType,
  OrrenArtifactWorkspace,
} from "../../../types";

export type ArtifactCollectionView = "mine" | "shared" | "trash";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface ArtifactSidebarMetaProps {
  workspace: OrrenArtifactWorkspace | null;
  view: ArtifactCollectionView;
  selectedFolderId: string | null;
  selectedTag: string | null;
  onSelectFolder: (folderId: string) => void;
  onToggleTag: (tag: string) => void;
}

function ArtifactSidebarMeta({
  workspace,
  view,
  selectedFolderId,
  selectedTag,
  onSelectFolder,
  onToggleTag,
}: ArtifactSidebarMetaProps) {
  return (
    <>
      {(workspace?.folders.length ?? 0) > 0 && (
        <div className="orren-collection-section">
          <div className="orren-collection-section-label">Folders</div>
          {workspace!.folders.map((folder) => (
            <button
              key={folder._id}
              type="button"
              className={cn(
                "orren-collection-nav-item",
                view === "mine" &&
                  selectedFolderId === folder._id &&
                  "is-active"
              )}
              onClick={() => onSelectFolder(folder._id)}
            >
              <Folder size={13} />
              <span className="orren-truncate" title={folder.path}>
                {folder.path}
              </span>
            </button>
          ))}
        </div>
      )}

      {(workspace?.tags.length ?? 0) > 0 && (
        <div className="orren-collection-section">
          <div className="orren-collection-section-label">Tags</div>
          <div className="orren-collection-tags">
            {workspace!.tags.map((t) => (
              <button
                key={t.tag}
                type="button"
                className={cn(
                  "orren-artifact-tag",
                  selectedTag === t.tag && "is-active"
                )}
                onClick={() => onToggleTag(t.tag)}
              >
                <Tag size={10} />
                <span>{t.tag}</span>
                <span>({t.count})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {workspace?.usage && (
        <div className="orren-collection-quota">
          <div className="orren-collection-quota-row">
            <span>Storage</span>
            <span>
              {formatBytes(workspace.usage.usedBytes)} /{" "}
              {formatBytes(workspace.usage.limitBytes)}
            </span>
          </div>
          <div className="orren-collection-quota-bar">
            <div
              style={{
                width: `${Math.min(
                  100,
                  (workspace.usage.usedBytes /
                    Math.max(1, workspace.usage.limitBytes)) *
                    100
                )}%`,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

export interface ArtifactCollectionSidebarProps {
  workspace: OrrenArtifactWorkspace | null;
  view: ArtifactCollectionView;
  selectedFolderId: string | null;
  selectedTag: string | null;
  creatingPage: boolean;
  creatingFolder: boolean;
  newFolderName: string;
  onCreatePage: () => void;
  onToggleCreatingFolder: () => void;
  onNewFolderNameChange: (name: string) => void;
  onCreateFolder: () => void;
  onSelectView: (nextView: ArtifactCollectionView) => void;
  onSelectFolder: (folderId: string) => void;
  onToggleTag: (tag: string) => void;
}

export function ArtifactCollectionSidebar({
  workspace,
  view,
  selectedFolderId,
  selectedTag,
  creatingPage,
  creatingFolder,
  newFolderName,
  onCreatePage,
  onToggleCreatingFolder,
  onNewFolderNameChange,
  onCreateFolder,
  onSelectView,
  onSelectFolder,
  onToggleTag,
}: ArtifactCollectionSidebarProps) {
  return (
    <aside className="orren-collection-sidebar">
      <div className="orren-collection-sidebar-actions">
        <button
          type="button"
          className="orren-primary-btn"
          disabled={creatingPage}
          onClick={onCreatePage}
        >
          {creatingPage ? (
            <Loader2 size={13} className="orren-spin" />
          ) : (
            <Plus size={14} />
          )}
          <span>New Page</span>
        </button>
        <button
          type="button"
          className="orren-icon-btn"
          onClick={onToggleCreatingFolder}
          title="New folder"
        >
          <FolderPlus size={15} />
        </button>
      </div>

      {creatingFolder && (
        <form
          className="orren-collection-mkdir-form"
          onSubmit={(e) => {
            e.preventDefault();
            onCreateFolder();
          }}
        >
          <input
            type="text"
            placeholder="Folder name…"
            value={newFolderName}
            onChange={(e) => onNewFolderNameChange(e.target.value)}
            autoFocus
          />
          <button type="submit" className="orren-subtle-btn">
            Add
          </button>
        </form>
      )}

      <nav className="orren-collection-nav">
        <button
          type="button"
          className={cn(
            "orren-collection-nav-item",
            view === "mine" &&
              !selectedFolderId &&
              !selectedTag &&
              "is-active"
          )}
          onClick={() => onSelectView("mine")}
        >
          <FileText size={14} />
          <span>My Artifacts</span>
          <span className="orren-collection-count">
            {workspace?.artifacts.length ?? 0}
          </span>
        </button>

        <button
          type="button"
          className={cn(
            "orren-collection-nav-item",
            view === "shared" && "is-active"
          )}
          onClick={() => onSelectView("shared")}
        >
          <Users size={14} />
          <span>Shared with me</span>
          <span className="orren-collection-count">
            {workspace?.sharedWithMe.length ?? 0}
          </span>
        </button>

        <button
          type="button"
          className={cn(
            "orren-collection-nav-item",
            view === "trash" && "is-active"
          )}
          onClick={() => onSelectView("trash")}
        >
          <Trash2 size={14} />
          <span>Trash</span>
          <span className="orren-collection-count">
            {workspace?.trashedArtifacts.length ?? 0}
          </span>
        </button>
      </nav>

      <ArtifactSidebarMeta
        workspace={workspace}
        view={view}
        selectedFolderId={selectedFolderId}
        selectedTag={selectedTag}
        onSelectFolder={onSelectFolder}
        onToggleTag={onToggleTag}
      />
    </aside>
  );
}

interface ArtifactCollectionCardProps {
  item: OrrenArtifactSummary;
  isTrash: boolean;
  onSelect: (id: string) => void;
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
}

function ArtifactCollectionCard({
  item,
  isTrash,
  onSelect,
  onRestore,
  onPurge,
}: ArtifactCollectionCardProps) {
  return (
    <div
      className="orren-collection-card"
      onClick={() => {
        if (!isTrash) onSelect(item._id);
      }}
    >
      <div className="orren-collection-card-preview">
        {item.type === "image" && item.previewUrl ? (
          <img src={item.previewUrl} alt={item.title} />
        ) : item.type === "image" ? (
          <ImageIcon size={24} />
        ) : (
          <FileText size={24} />
        )}
      </div>
      <div className="orren-collection-card-body">
        <div className="orren-collection-card-title">{item.title}</div>
        <div className="orren-collection-card-meta">
          <span>{item.path}</span>
          <span>· v{item.revision}</span>
        </div>
        {item.tags.length > 0 && (
          <div className="orren-collection-card-tags">
            {item.tags.slice(0, 3).map((t) => (
              <span key={t} className="orren-artifact-tag">
                #{t}
              </span>
            ))}
          </div>
        )}
        {isTrash && (
          <div
            className="orren-collection-trash-actions"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={() => onRestore(item._id)}
            >
              <RotateCcw size={12} /> Restore
            </button>
            <button
              type="button"
              className="orren-subtle-btn orren-danger-text"
              onClick={() => onPurge(item._id)}
            >
              Delete forever
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export interface ArtifactCollectionBrowserProps {
  view: ArtifactCollectionView;
  searchQuery: string;
  typeFilter: "all" | OrrenArtifactType;
  error: string | null;
  trashedCount: number;
  displayedArtifacts: OrrenArtifactSummary[];
  onSearchQueryChange: (query: string) => void;
  onTypeFilterChange: (filter: "all" | OrrenArtifactType) => void;
  onEmptyTrash: () => void;
  onSelectArtifact: (id: string) => void;
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
}

export function ArtifactCollectionBrowser({
  view,
  searchQuery,
  typeFilter,
  error,
  trashedCount,
  displayedArtifacts,
  onSearchQueryChange,
  onTypeFilterChange,
  onEmptyTrash,
  onSelectArtifact,
  onRestore,
  onPurge,
}: ArtifactCollectionBrowserProps) {
  return (
    <div className="orren-collection-browser">
      <div className="orren-collection-topbar">
        <div className="orren-collection-search">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search pages, images, paths, and tags…"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => onSearchQueryChange("")}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="orren-collection-filters">
          {(["all", "page", "image"] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={cn(
                "orren-subtle-btn",
                typeFilter === t && "is-active"
              )}
              onClick={() => onTypeFilterChange(t)}
            >
              {t === "all" ? "All" : t === "page" ? "Pages" : "Images"}
            </button>
          ))}
          {view === "trash" && trashedCount > 0 && (
            <button
              type="button"
              className="orren-subtle-btn orren-danger-text"
              onClick={onEmptyTrash}
            >
              Empty Trash
            </button>
          )}
        </div>
      </div>

      {error && <div className="orren-artifact-inline-err">{error}</div>}

      {displayedArtifacts.length === 0 ? (
        <div className="orren-collection-empty">
          <Sparkles size={22} />
          <p>
            {view === "trash"
              ? "Trash is empty."
              : view === "shared"
                ? "No artifacts have been shared with you yet."
                : "No artifacts yet. Create a Page or ask an agent to draft one."}
          </p>
        </div>
      ) : (
        <div className="orren-collection-grid">
          {displayedArtifacts.map((item) => (
            <ArtifactCollectionCard
              key={item._id}
              item={item}
              isTrash={view === "trash"}
              onSelect={onSelectArtifact}
              onRestore={onRestore}
              onPurge={onPurge}
            />
          ))}
        </div>
      )}
    </div>
  );
}
