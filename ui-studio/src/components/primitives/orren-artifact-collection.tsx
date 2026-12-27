"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";
import { useOptionalOrren } from "../../context/orren-provider";
import { OrrenArtifactPanel } from "./orren-artifact-panel";
import {
  isAbortError,
  isClientAuthInvalidated,
  isPreviewContext,
  recordArtifactClientAuthIdentity,
} from "./parts/artifact-panel-hooks";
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
  client?: OrrenRestClient | null;
  initialArtifactId?: string | null;
  publicShareOrigin?: string;
  authIdentityKey?: string;
  onOpenInChat?: (artifactId: string) => void;
  className?: string;
}

function filterDisplayedArtifacts(params: {
  searchResults: OrrenArtifactSummary[] | null;
  workspace: OrrenArtifactWorkspace | null;
  view: ArtifactCollectionView;
  selectedFolderId: string | null;
  typeFilter: "all" | OrrenArtifactType;
  selectedTag: string | null;
}): OrrenArtifactSummary[] {
  const { searchResults, workspace, view, selectedFolderId, typeFilter, selectedTag } = params;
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
}

function useArtifactCollectionActions(params: {
  client: OrrenRestClient | null | undefined;
  authIdentityKeyRef: React.MutableRefObject<string>;
  designPreviewRef: React.MutableRefObject<boolean>;
  mountedRef: React.MutableRefObject<boolean>;
  selectedFolderId: string | null;
  selectedArtifactId: string | null;
  newFolderName: string;
  loadWorkspace: () => Promise<void>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setCreatingPage: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
  setView: React.Dispatch<React.SetStateAction<ArtifactCollectionView>>;
  setNewFolderName: React.Dispatch<React.SetStateAction<string>>;
  setCreatingFolder: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const {
    client,
    authIdentityKeyRef,
    designPreviewRef,
    mountedRef,
    selectedFolderId,
    selectedArtifactId,
    newFolderName,
    loadWorkspace,
    setError,
    setCreatingPage,
    setSelectedArtifactId,
    setView,
    setNewFolderName,
    setCreatingFolder,
  } = params;

  const isBlocked = () =>
    !mountedRef.current ||
    !client ||
    designPreviewRef.current ||
    isClientAuthInvalidated(client);

  const isStale = (expectedIdentity: string) =>
    isBlocked() || authIdentityKeyRef.current !== expectedIdentity;

  const handleCreatePage = async () => {
    if (isBlocked() || !client) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setCreatingPage(true);
    setError(null);
    try {
      const res = await client.createArtifactPage({
        title: "Untitled Page",
        content: "# Untitled Page\n\n",
        folderId: selectedFolderId ?? undefined,
      });
      if (isStale(expectedIdentity)) return;
      await loadWorkspace();
      if (isStale(expectedIdentity)) return;
      setSelectedArtifactId(res.artifact._id);
      setView("mine");
    } catch (err) {
      if (isStale(expectedIdentity) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to create page.");
    } finally {
      if (mountedRef.current && authIdentityKeyRef.current === expectedIdentity) {
        setCreatingPage(false);
      }
    }
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name || isBlocked() || !client) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setError(null);
    try {
      await client.createArtifactFolder({
        name,
        parentFolderId: selectedFolderId ?? undefined,
      });
      if (isStale(expectedIdentity)) return;
      setNewFolderName("");
      setCreatingFolder(false);
      await loadWorkspace();
    } catch (err) {
      if (isStale(expectedIdentity) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to create folder.");
    }
  };

  const handleRestore = async (artifactId: string) => {
    if (isBlocked() || !client) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setError(null);
    try {
      await client.restoreArtifact(artifactId);
      if (isStale(expectedIdentity)) return;
      await loadWorkspace();
    } catch (err) {
      if (isStale(expectedIdentity) || isAbortError(err)) return;
      setError(
        err instanceof Error ? err.message : "Failed to restore artifact."
      );
    }
  };

  const handlePurge = async (artifactId: string) => {
    if (isBlocked() || !client) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setError(null);
    try {
      await client.trashArtifact(artifactId, true);
      if (isStale(expectedIdentity)) return;
      if (selectedArtifactId === artifactId) setSelectedArtifactId(null);
      await loadWorkspace();
    } catch (err) {
      if (isStale(expectedIdentity) || isAbortError(err)) return;
      setError(
        err instanceof Error ? err.message : "Failed to delete artifact."
      );
    }
  };

  const handleEmptyTrash = async () => {
    if (isBlocked() || !client) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setError(null);
    try {
      await client.emptyArtifactTrash();
      if (isStale(expectedIdentity)) return;
      await loadWorkspace();
    } catch (err) {
      if (isStale(expectedIdentity) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to empty trash.");
    }
  };

  return {
    handleCreatePage,
    handleCreateFolder,
    handleRestore,
    handlePurge,
    handleEmptyTrash,
  };
}

function useArtifactCollectionSearch(params: {
  client: OrrenRestClient | null | undefined;
  designPreview: boolean;
  designPreviewRef: React.MutableRefObject<boolean>;
  mountedRef: React.MutableRefObject<boolean>;
  authIdentityKey: string;
  authIdentityKeyRef: React.MutableRefObject<string>;
  searchQuery: string;
  typeFilter: "all" | OrrenArtifactType;
  selectedTag: string | null;
  searchReqSeqRef: React.MutableRefObject<number>;
  setSearchResults: React.Dispatch<
    React.SetStateAction<OrrenArtifactSummary[] | null>
  >;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const {
    client,
    designPreview,
    designPreviewRef,
    mountedRef,
    authIdentityKey,
    authIdentityKeyRef,
    searchQuery,
    typeFilter,
    selectedTag,
    searchReqSeqRef,
    setSearchResults,
    setError,
  } = params;

  useEffect(() => {
    const seq = ++searchReqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    if (!client || designPreview || isClientAuthInvalidated(client)) {
      return;
    }
    const isStale = () =>
      !mountedRef.current ||
      designPreviewRef.current ||
      isClientAuthInvalidated(client) ||
      searchReqSeqRef.current !== seq ||
      expectedIdentity !== authIdentityKeyRef.current;
    const timer = setTimeout(() => {
      if (isStale()) return;
      void client
        .searchArtifacts({
          query: q,
          type: typeFilter === "all" ? undefined : typeFilter,
          tag: selectedTag ?? undefined,
          includeShared: true,
        })
        .then((res) => {
          if (isStale()) return;
          setSearchResults(res.results);
        })
        .catch((err) => {
          if (isStale() || isAbortError(err)) return;
          setError(
            err instanceof Error ? err.message : "Failed to search artifacts."
          );
        });
    }, 220);
    return () => {
      clearTimeout(timer);
      searchReqSeqRef.current += 1;
    };
  }, [
    authIdentityKey,
    authIdentityKeyRef,
    client,
    designPreview,
    designPreviewRef,
    mountedRef,
    searchQuery,
    searchReqSeqRef,
    selectedTag,
    setError,
    setSearchResults,
    typeFilter,
  ]);
}

function useArtifactWorkspaceLoader(params: {
  client: OrrenRestClient | null | undefined;
  authIdentityKey: string;
  designPreview: boolean;
  mountedRef: React.MutableRefObject<boolean>;
  workspaceReqSeqRef: React.MutableRefObject<number>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  designPreviewRef: React.MutableRefObject<boolean>;
}) {
  const {
    client,
    authIdentityKey,
    designPreview,
    mountedRef,
    workspaceReqSeqRef,
    authIdentityKeyRef,
    designPreviewRef,
  } = params;
  const [workspace, setWorkspace] = useState<OrrenArtifactWorkspace | null>(
    null
  );
  const [loading, setLoading] = useState(
    () => Boolean(client) && !designPreview && !isClientAuthInvalidated(client)
  );
  const [error, setError] = useState<string | null>(null);

  const resetWorkspace = useCallback((nextLoading: boolean) => {
    setWorkspace(null);
    setLoading(nextLoading);
    setError(null);
  }, []);

  const loadWorkspace = useCallback(async () => {
    const seq = ++workspaceReqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    if (
      !mountedRef.current ||
      !client ||
      designPreview ||
      designPreviewRef.current ||
      isClientAuthInvalidated(client)
    ) {
      if (mountedRef.current) setLoading(false);
      return;
    }
    const isStale = () =>
      !mountedRef.current ||
      designPreviewRef.current ||
      isClientAuthInvalidated(client) ||
      workspaceReqSeqRef.current !== seq ||
      expectedIdentity !== authIdentityKeyRef.current;
    setError(null);
    try {
      const ws = await client.listArtifactsWorkspace();
      if (isStale()) return;
      setWorkspace(ws);
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      setError(
        err instanceof Error ? err.message : "Failed to load artifacts."
      );
    } finally {
      if (
        mountedRef.current &&
        workspaceReqSeqRef.current === seq &&
        expectedIdentity === authIdentityKeyRef.current
      ) {
        setLoading(false);
      }
    }
  }, [
    authIdentityKeyRef,
    client,
    designPreview,
    designPreviewRef,
    mountedRef,
    workspaceReqSeqRef,
  ]);

  useEffect(() => {
    void loadWorkspace();
    return () => {
      workspaceReqSeqRef.current += 1;
    };
  }, [authIdentityKey, loadWorkspace, workspaceReqSeqRef]);

  return { workspace, loading, error, setError, resetWorkspace, loadWorkspace };
}

function useArtifactCollectionState(
  client: OrrenRestClient | null | undefined,
  initialArtifactId: string | null,
  authIdentityKey: string,
  designPreview: boolean
) {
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
  const [selectedArtifactState, setSelectedArtifactState] = useState<{
    authIdentityKey: string;
    id: string | null;
  }>(() => ({ authIdentityKey, id: initialArtifactId }));
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingPage, setCreatingPage] = useState(false);
  const mountedRef = useRef(true);
  const workspaceReqSeqRef = useRef(0);
  const searchReqSeqRef = useRef(0);
  const prevIdentityRef = useRef(authIdentityKey);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      workspaceReqSeqRef.current += 1;
      searchReqSeqRef.current += 1;
    };
  }, []);

  const selectedArtifactId =
    selectedArtifactState.authIdentityKey === authIdentityKey
      ? selectedArtifactState.id
      : null;

  const setSelectedArtifactId = useCallback<
    React.Dispatch<React.SetStateAction<string | null>>
  >((next) => {
    setSelectedArtifactState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentId =
        prev.authIdentityKey === currentIdentity ? prev.id : null;
      const resolved =
        typeof next === "function" ? next(currentId) : next;
      return { authIdentityKey: currentIdentity, id: resolved };
    });
  }, []);

  const { workspace, loading, error, setError, resetWorkspace, loadWorkspace } =
    useArtifactWorkspaceLoader({
      client,
      authIdentityKey,
      designPreview,
      mountedRef,
      workspaceReqSeqRef,
      authIdentityKeyRef,
      designPreviewRef,
    });

  useEffect(() => {
    if (prevIdentityRef.current === authIdentityKey) return;
    prevIdentityRef.current = authIdentityKey;
    workspaceReqSeqRef.current += 1;
    searchReqSeqRef.current += 1;
    resetWorkspace(
      Boolean(client) && !designPreview && !isClientAuthInvalidated(client)
    );
    setView("mine");
    setSelectedFolderId(null);
    setSelectedTag(null);
    setTypeFilter("all");
    setSearchQuery("");
    setSearchResults(null);
    setSelectedArtifactId(null);
    setCreatingFolder(false);
    setNewFolderName("");
    setCreatingPage(false);
  }, [
    authIdentityKey,
    client,
    designPreview,
    resetWorkspace,
    setSelectedArtifactId,
  ]);

  useArtifactCollectionSearch({
    client,
    designPreview,
    designPreviewRef,
    mountedRef,
    authIdentityKey,
    authIdentityKeyRef,
    searchQuery,
    typeFilter,
    selectedTag,
    searchReqSeqRef,
    setSearchResults,
    setError,
  });

  const actions = useArtifactCollectionActions({
    client,
    authIdentityKeyRef,
    designPreviewRef,
    mountedRef,
    selectedFolderId,
    selectedArtifactId,
    newFolderName,
    loadWorkspace,
    setError,
    setCreatingPage,
    setSelectedArtifactId,
    setView,
    setNewFolderName,
    setCreatingFolder,
  });

  const displayedArtifacts = useMemo(
    () =>
      filterDisplayedArtifacts({
        searchResults,
        workspace,
        view,
        selectedFolderId,
        typeFilter,
        selectedTag,
      }),
    [
      searchResults,
      selectedFolderId,
      selectedTag,
      typeFilter,
      view,
      workspace,
    ]
  );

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
    ...actions,
  };
}

export function OrrenArtifactCollection({
  client,
  initialArtifactId = null,
  publicShareOrigin,
  authIdentityKey: propAuthIdentityKey,
  onOpenInChat,
  className,
}: OrrenArtifactCollectionProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);
  recordArtifactClientAuthIdentity(client, authIdentityKey);
  const state = useArtifactCollectionState(
    client,
    initialArtifactId,
    authIdentityKey,
    designPreview
  );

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
            key={`${authIdentityKey}:${state.selectedArtifactId}`}
            artifactId={state.selectedArtifactId}
            authIdentityKey={authIdentityKey}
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
