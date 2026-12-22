"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { cn } from "../../lib/utils";
import { OrrenArtifactPanel } from "./orren-artifact-panel";
import type { OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenArtifactSummary,
  OrrenArtifactType,
  OrrenArtifactWorkspace,
} from "../../types";

export interface OrrenArtifactCollectionProps {
  client: OrrenRestClient;
  initialArtifactId?: string | null;
  publicShareOrigin?: string;
  onOpenInChat?: (artifactId: string) => void;
  className?: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function OrrenArtifactCollection({
  client,
  initialArtifactId = null,
  publicShareOrigin,
  onOpenInChat,
  className,
}: OrrenArtifactCollectionProps) {
  const [workspace, setWorkspace] = useState<OrrenArtifactWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<"mine" | "shared" | "trash">("mine");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | OrrenArtifactType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<OrrenArtifactSummary[] | null>(
    null
  );

  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(
    initialArtifactId
  );
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingPage, setCreatingPage] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setError(null);
    try {
      const ws = await client.listArtifactsWorkspace();
      setWorkspace(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load artifacts.");
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Debounced full-text search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      void client
        .searchArtifacts({
          query: q,
          type: typeFilter === "all" ? undefined : typeFilter,
          tag: selectedTag ?? undefined,
          includeShared: true,
        })
        .then((res) => setSearchResults(res.results))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [client, searchQuery, selectedTag, typeFilter]);

  const handleCreatePage = async () => {
    setCreatingPage(true);
    try {
      const res = await client.createArtifactPage({
        title: "Untitled Page",
        content: "# Untitled Page\n\n",
        folderId: selectedFolderId ?? undefined,
      });
      await loadWorkspace();
      setSelectedArtifactId(res.artifact._id);
      setView("mine");
    } finally {
      setCreatingPage(false);
    }
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    await client.createArtifactFolder({
      name,
      parentFolderId: selectedFolderId ?? undefined,
    });
    setNewFolderName("");
    setCreatingFolder(false);
    await loadWorkspace();
  };

  const handleRestore = async (artifactId: string) => {
    await client.restoreArtifact(artifactId);
    await loadWorkspace();
  };

  const handlePurge = async (artifactId: string) => {
    await client.trashArtifact(artifactId, true);
    if (selectedArtifactId === artifactId) setSelectedArtifactId(null);
    await loadWorkspace();
  };

  const handleEmptyTrash = async () => {
    await client.emptyArtifactTrash();
    await loadWorkspace();
  };

  const displayedArtifacts = useMemo(() => {
    if (searchResults !== null) return searchResults;
    if (!workspace) return [];
    let list: OrrenArtifactSummary[] =
      view === "shared"
        ? workspace.sharedWithMe
        : view === "trash"
          ? workspace.trashedArtifacts
          : workspace.artifacts;

    if (view === "mine" && selectedFolderId) {
      list = list.filter((a) => a.folderId === selectedFolderId);
    }
    if (typeFilter !== "all") {
      list = list.filter((a) => a.type === typeFilter);
    }
    if (selectedTag) {
      list = list.filter((a) => a.tags.includes(selectedTag));
    }
    return list;
  }, [searchResults, selectedFolderId, selectedTag, typeFilter, view, workspace]);

  if (loading && !workspace) {
    return (
      <div className={cn("orren-artifact-collection orren-artifact-panel-loading", className)}>
        <Loader2 size={20} className="orren-spin" />
        <span>Loading Artifacts…</span>
      </div>
    );
  }

  return (
    <div className={cn("orren-artifact-collection", className)}>
      {/* Left VFS Sidebar */}
      <aside className="orren-collection-sidebar">
        <div className="orren-collection-sidebar-actions">
          <button
            type="button"
            className="orren-primary-btn"
            disabled={creatingPage}
            onClick={() => void handleCreatePage()}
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
            onClick={() => setCreatingFolder((v) => !v)}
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
              void handleCreateFolder();
            }}
          >
            <input
              type="text"
              placeholder="Folder name…"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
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
              view === "mine" && !selectedFolderId && !selectedTag && "is-active"
            )}
            onClick={() => {
              setView("mine");
              setSelectedFolderId(null);
              setSelectedTag(null);
            }}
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
            onClick={() => {
              setView("shared");
              setSelectedFolderId(null);
              setSelectedTag(null);
            }}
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
            onClick={() => {
              setView("trash");
              setSelectedFolderId(null);
              setSelectedTag(null);
            }}
          >
            <Trash2 size={14} />
            <span>Trash</span>
            <span className="orren-collection-count">
              {workspace?.trashedArtifacts.length ?? 0}
            </span>
          </button>
        </nav>

        {/* VFS Folders */}
        {(workspace?.folders.length ?? 0) > 0 && (
          <div className="orren-collection-section">
            <div className="orren-collection-section-label">Folders</div>
            {workspace!.folders.map((folder) => (
              <button
                key={folder._id}
                type="button"
                className={cn(
                  "orren-collection-nav-item",
                  view === "mine" && selectedFolderId === folder._id && "is-active"
                )}
                onClick={() => {
                  setView("mine");
                  setSelectedFolderId(folder._id);
                  setSelectedTag(null);
                }}
              >
                <Folder size={13} />
                <span className="orren-truncate" title={folder.path}>
                  {folder.path}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Tags */}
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
                  onClick={() =>
                    setSelectedTag((curr) => (curr === t.tag ? null : t.tag))
                  }
                >
                  <Tag size={10} />
                  <span>{t.tag}</span>
                  <span>({t.count})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Storage Quota */}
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
      </aside>

      {/* Main Content: Either Collection List or Open Artifact Editor */}
      <div className="orren-collection-main">
        {selectedArtifactId ? (
          <OrrenArtifactPanel
            artifactId={selectedArtifactId}
            client={client}
            folders={workspace?.folders ?? []}
            publicShareOrigin={publicShareOrigin}
            onOpenInChat={onOpenInChat}
            onArtifactChanged={() => void loadWorkspace()}
            onClose={() => setSelectedArtifactId(null)}
          />
        ) : (
          <div className="orren-collection-browser">
            <div className="orren-collection-topbar">
              <div className="orren-collection-search">
                <Search size={14} />
                <input
                  type="text"
                  placeholder="Search pages, images, paths, and tags…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="orren-icon-btn"
                    onClick={() => setSearchQuery("")}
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
                    onClick={() => setTypeFilter(t)}
                  >
                    {t === "all" ? "All" : t === "page" ? "Pages" : "Images"}
                  </button>
                ))}
                {view === "trash" &&
                  (workspace?.trashedArtifacts.length ?? 0) > 0 && (
                    <button
                      type="button"
                      className="orren-subtle-btn orren-danger-text"
                      onClick={() => void handleEmptyTrash()}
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
                  <div
                    key={item._id}
                    className="orren-collection-card"
                    onClick={() => {
                      if (view !== "trash") setSelectedArtifactId(item._id);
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
                      <div className="orren-collection-card-title">
                        {item.title}
                      </div>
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
                      {view === "trash" && (
                        <div
                          className="orren-collection-trash-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="orren-subtle-btn"
                            onClick={() => void handleRestore(item._id)}
                          >
                            <RotateCcw size={12} /> Restore
                          </button>
                          <button
                            type="button"
                            className="orren-subtle-btn orren-danger-text"
                            onClick={() => void handlePurge(item._id)}
                          >
                            Delete forever
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
