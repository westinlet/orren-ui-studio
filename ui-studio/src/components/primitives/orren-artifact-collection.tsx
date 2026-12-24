"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";
import { OrrenArtifactPanel } from "./orren-artifact-panel";
import type { OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenArtifactSummary,
  OrrenArtifactType,
  OrrenArtifactWorkspace,
} from "../../types";
import {
  ArtifactCollectionBrowser,
  ArtifactCollectionSidebar,
  type ArtifactCollectionView,
} from "./parts/orren-artifact-collection-parts";

export interface OrrenArtifactCollectionProps {
  client: OrrenRestClient;
  initialArtifactId?: string | null;
  publicShareOrigin?: string;
  onOpenInChat?: (artifactId: string) => void;
  className?: string;
}

function useArtifactCollectionState(
  client: OrrenRestClient,
  initialArtifactId: string | null
) {
  const [workspace, setWorkspace] = useState<OrrenArtifactWorkspace | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ArtifactCollectionView>("mine");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | OrrenArtifactType>(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    OrrenArtifactSummary[] | null
  >(null);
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
      setError(
        err instanceof Error ? err.message : "Failed to load artifacts."
      );
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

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
  }, [
    searchResults,
    selectedFolderId,
    selectedTag,
    typeFilter,
    view,
    workspace,
  ]);

  return {
    workspace,
    loading,
    error,
    view,
    setView,
    selectedFolderId,
    setSelectedFolderId,
    selectedTag,
    setSelectedTag,
    typeFilter,
    setTypeFilter,
    searchQuery,
    setSearchQuery,
    selectedArtifactId,
    setSelectedArtifactId,
    creatingFolder,
    setCreatingFolder,
    newFolderName,
    setNewFolderName,
    creatingPage,
    displayedArtifacts,
    loadWorkspace,
    handleCreatePage,
    handleCreateFolder,
    handleRestore,
    handlePurge,
    handleEmptyTrash,
  };
}

export function OrrenArtifactCollection({
  client,
  initialArtifactId = null,
  publicShareOrigin,
  onOpenInChat,
  className,
}: OrrenArtifactCollectionProps) {
  const state = useArtifactCollectionState(client, initialArtifactId);

  if (state.loading && !state.workspace) {
    return (
      <div
        className={cn(
          "orren-artifact-collection orren-artifact-panel-loading",
          className
        )}
      >
        <Loader2 size={20} className="orren-spin" />
        <span>Loading Artifacts…</span>
      </div>
    );
  }

  return (
    <div className={cn("orren-artifact-collection", className)}>
      <ArtifactCollectionSidebar
        workspace={state.workspace}
        view={state.view}
        selectedFolderId={state.selectedFolderId}
        selectedTag={state.selectedTag}
        creatingPage={state.creatingPage}
        creatingFolder={state.creatingFolder}
        newFolderName={state.newFolderName}
        onCreatePage={() => void state.handleCreatePage()}
        onToggleCreatingFolder={() => state.setCreatingFolder((v) => !v)}
        onNewFolderNameChange={state.setNewFolderName}
        onCreateFolder={() => void state.handleCreateFolder()}
        onSelectView={(nextView) => {
          state.setView(nextView);
          state.setSelectedFolderId(null);
          state.setSelectedTag(null);
        }}
        onSelectFolder={(folderId) => {
          state.setView("mine");
          state.setSelectedFolderId(folderId);
          state.setSelectedTag(null);
        }}
        onToggleTag={(tag) =>
          state.setSelectedTag((curr) => (curr === tag ? null : tag))
        }
      />

      <div className="orren-collection-main">
        {state.selectedArtifactId ? (
          <OrrenArtifactPanel
            artifactId={state.selectedArtifactId}
            client={client}
            folders={state.workspace?.folders ?? []}
            publicShareOrigin={publicShareOrigin}
            onOpenInChat={onOpenInChat}
            onArtifactChanged={() => void state.loadWorkspace()}
            onClose={() => state.setSelectedArtifactId(null)}
          />
        ) : (
          <ArtifactCollectionBrowser
            view={state.view}
            searchQuery={state.searchQuery}
            typeFilter={state.typeFilter}
            error={state.error}
            trashedCount={state.workspace?.trashedArtifacts.length ?? 0}
            displayedArtifacts={state.displayedArtifacts}
            onSearchQueryChange={state.setSearchQuery}
            onTypeFilterChange={state.setTypeFilter}
            onEmptyTrash={() => void state.handleEmptyTrash()}
            onSelectArtifact={state.setSelectedArtifactId}
            onRestore={(id) => void state.handleRestore(id)}
            onPurge={(id) => void state.handlePurge(id)}
          />
        )}
      </div>
    </div>
  );
}
