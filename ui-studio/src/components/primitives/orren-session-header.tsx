"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  EllipsisVertical,
  FolderOpen,
  Loader2,
  Menu,
  Paperclip,
  Plus,
  Sparkles,
  Table2,
} from "lucide-react";
import type { OrrenRestClient } from "../../client/orren-client";
import type { OrrenArtifactSummary, OrrenDatabaseSummary } from "../../types";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import {
  collectSessionReferencedArtifactIds,
  collectSessionReferencedDatabaseTables,
  partitionArtifactsForPicker,
  type ArtifactPickerScope,
} from "../../lib/artifacts-picker";
import { OrrenTokenBadge } from "./orren-token-badge";
import { OrrenSessionFiles } from "./orren-session-files";
import { OrrenToolPermissionsPopover } from "./orren-tool-permissions-popover";
import { OrrenSessionFeedbackPopover } from "./orren-session-feedback-popover";
import { OrrenMemoryButton } from "./orren-memory-drawer";
import { OrrenSessionArtifactsShelf } from "./parts/orren-session-artifacts-shelf";
import {
  isAbortError,
  isClientAuthInvalidated,
} from "./parts/artifact-panel-hooks";

export interface OrrenSessionHeaderProps {
  className?: string;
  /** Compact puts the session title beside the agent and moves controls into a popover. */
  variant?: "bar" | "embedded" | "compact";
  /** Render even if config.layout.showHeader is false (useful when mounting in an external host topbar). */
  ignoreLayoutHide?: boolean;
  onToggleSidebar?: () => void;
  showNewChatButton?: boolean;
  showFilesButton?: boolean;
  showArchiveButton?: boolean;
  badgesSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

function CompactHeader({
  agent,
  title,
  children,
  className,
}: {
  agent: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);

  // The native popover escapes clipping and handles Escape and outside clicks.
  function positionMenu() {
    if (!trigger.current || !menu.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    const left = Math.max(
      12,
      Math.min(rect.right - width, window.innerWidth - width - 12)
    );
    menu.current.style.left = left + "px";
    menu.current.style.top = rect.bottom + 8 + "px";
    menu.current.style.maxHeight =
      Math.max(0, window.innerHeight - rect.bottom - 20) + "px";
  }

  React.useEffect(() => {
    window.addEventListener("resize", positionMenu);
    return () => window.removeEventListener("resize", positionMenu);
  }, []);

  return (
    <header className={cn("orren-compact-header", className)}>
      <div className="orren-compact-heading">
        <strong className="orren-truncate" title={agent}>
          {agent}
        </strong>
        <span aria-hidden="true">/</span>
        <span className="orren-truncate" title={title}>
          {title}
        </span>
      </div>
      <button
        ref={trigger}
        type="button"
        className="orren-icon-btn"
        aria-label="More session options"
        aria-haspopup="dialog"
        popoverTarget={id}
        onClick={positionMenu}
      >
        <EllipsisVertical size={19} />
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        role="dialog"
        aria-label="Session options"
        className="orren-session-menu"
        onClick={(event) => {
          if ((event.target as Element).closest("[data-dismiss-session-menu]")) {
            menu.current?.hidePopover();
          }
        }}
      >
        {children}
      </div>
    </header>
  );
}

function useArtifactPopoverViewport(
  open: boolean,
  anchorRef: React.RefObject<HTMLDivElement | null>,
  popoverRef: React.RefObject<HTMLDivElement | null>,
  onClose: () => void
): number {
  const [shiftX, setShiftX] = useState(0);

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      setShiftX(0);
      return;
    }
    const clampPopover = () => {
      const el = popoverRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const overflowLeft = 12 - rect.left;
      const overflowRight = rect.right - (window.innerWidth - 12);
      if (overflowLeft > 0) {
        setShiftX(Math.ceil(overflowLeft));
      } else if (overflowRight > 0) {
        setShiftX(-Math.ceil(overflowRight));
      } else {
        setShiftX(0);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        anchorRef.current &&
        event.target instanceof Node &&
        !anchorRef.current.contains(event.target)
      ) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    clampPopover();
    window.addEventListener("resize", clampPopover);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", clampPopover);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorRef, onClose, open, popoverRef]);

  return shiftX;
}

interface SessionArtifactsPopoverProps {
  client: OrrenRestClient | null | undefined;
  allowArtifacts: boolean;
  allowDatabases: boolean;
  activeArtifactId: string | null;
  openArtifact: (id: string) => void;
  closeArtifact: () => void;
  activeDatabaseId: string | null;
  activeTableId: string | null;
  openDatabase: (databaseId: string, tableId?: string | null) => void;
  closeDatabase: () => void;
}

async function fetchDatabasesWithTables(
  client: OrrenRestClient
): Promise<OrrenDatabaseSummary[]> {
  const res = await client.listDatabases({ includeTables: true });
  const list = Array.isArray(res.databases) ? res.databases : [];
  const needsFallback = list.filter(
    (db) => db.tables === undefined && db.tableCount > 0
  );
  if (needsFallback.length === 0) return list;

  const hydrated = new Map<string, OrrenDatabaseSummary>();
  await Promise.all(
    needsFallback.slice(0, 12).map(async (db) => {
      try {
        const detail = await client.getDatabase(db._id);
        hydrated.set(db._id, {
          ...db,
          tables: (detail.tables ?? []).map((t) => ({
            _id: t._id,
            databaseId: t.databaseId,
            name: t.name,
            slug: t.slug,
            description: t.description,
            schemaVersion: t.schemaVersion,
            rowCountEstimate: t.rowCountEstimate,
            storageBytes: t.storageBytes,
            permissions: t.permissions,
          })),
        });
      } catch {
        // Keep base database metadata if single DB detail fails.
      }
    })
  );
  return list.map((db) => hydrated.get(db._id) ?? db);
}

async function runLoadPickerResources(params: {
  client: OrrenRestClient;
  allowArtifacts: boolean;
  allowDatabases: boolean;
  isCurrent: () => boolean;
  setArtifactsList: (items: OrrenArtifactSummary[]) => void;
  setSharedList: (items: OrrenArtifactSummary[]) => void;
  setDatabasesList: (items: OrrenDatabaseSummary[]) => void;
  setLoadingArtifacts: (loading: boolean) => void;
}): Promise<void> {
  const {
    client,
    allowArtifacts,
    allowDatabases,
    isCurrent,
    setArtifactsList,
    setSharedList,
    setDatabasesList,
    setLoadingArtifacts,
  } = params;
  setLoadingArtifacts(true);
  try {
    const [wsRes, dbRes] = await Promise.allSettled([
      allowArtifacts ? client.listArtifactsWorkspace() : Promise.resolve(null),
      allowDatabases ? fetchDatabasesWithTables(client) : Promise.resolve(null),
    ]);
    if (!isCurrent()) return;
    if (wsRes.status === "fulfilled" && wsRes.value) {
      setArtifactsList(
        Array.isArray(wsRes.value.artifacts) ? wsRes.value.artifacts : []
      );
      setSharedList(
        Array.isArray(wsRes.value.sharedWithMe) ? wsRes.value.sharedWithMe : []
      );
    }
    if (dbRes.status === "fulfilled" && Array.isArray(dbRes.value)) {
      setDatabasesList(dbRes.value);
    }
  } catch (err) {
    if (!isCurrent() || isAbortError(err)) return;
  } finally {
    if (isCurrent()) setLoadingArtifacts(false);
  }
}

async function runCreateArtifactPage(params: {
  client: OrrenRestClient;
  activeSessionId: string | null;
  isStillValid: () => boolean;
  setArtifactsOpen: (open: boolean) => void;
  closeDatabase?: () => void;
  openArtifact: (id: string) => void;
}): Promise<void> {
  try {
    const created = await params.client.createArtifactPage({
      title: "Untitled Page",
      content: "# Untitled Page\n\n",
      ...(params.activeSessionId ? { sessionId: params.activeSessionId } : {}),
    });
    if (!params.isStillValid()) return;
    params.setArtifactsOpen(false);
    params.closeDatabase?.();
    params.openArtifact(created.artifact._id);
  } catch (err) {
    if (isAbortError(err)) return;
  }
}

function SessionArtifactsTriggerButton({
  allowArtifacts,
  open,
  hasOpenPanel,
  sessionBadgeCount,
  onClick,
}: {
  allowArtifacts: boolean;
  open: boolean;
  hasOpenPanel: boolean;
  sessionBadgeCount: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cn("orren-subtle-btn", (open || hasOpenPanel) && "is-active")}
      onClick={onClick}
      aria-expanded={open}
      aria-haspopup="dialog"
      title={allowArtifacts ? "Open Artifacts side panel" : "Open Tables side panel"}
      data-testid="session-artifacts-trigger"
    >
      {allowArtifacts ? <FolderOpen size={13} /> : <Table2 size={13} />}
      <span>{allowArtifacts ? "Artifacts" : "Tables"}</span>
      {sessionBadgeCount > 0 && (
        <span className="orren-artifacts-count-badge" data-testid="session-artifacts-count">
          {sessionBadgeCount}
        </span>
      )}
    </button>
  );
}

function SessionArtifactsPopover({
  client,
  allowArtifacts,
  allowDatabases,
  activeArtifactId,
  openArtifact,
  closeArtifact,
  activeDatabaseId,
  activeTableId,
  openDatabase,
  closeDatabase,
}: SessionArtifactsPopoverProps) {
  const { authIdentityKey, mode, activeSession, steps, liveTools } = useOrren();
  const activeSessionId = activeSession?._id ?? null;
  const designPreview = mode === "preview";
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [artifactsList, setArtifactsList] = useState<OrrenArtifactSummary[]>([]);
  const [sharedList, setSharedList] = useState<OrrenArtifactSummary[]>([]);
  const [databasesList, setDatabasesList] = useState<OrrenDatabaseSummary[]>([]);
  const [loadingArtifacts, setLoadingArtifacts] = useState(false);
  const defaultScope: ArtifactPickerScope = activeSessionId ? "session" : "all";
  const [scope, setScope] = useState<ArtifactPickerScope>(defaultScope);
  const [searchQuery, setSearchQuery] = useState("");
  const anchorRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    loadSeqRef.current += 1;
    setArtifactsOpen(false);
    setArtifactsList([]);
    setSharedList([]);
    setDatabasesList([]);
    setLoadingArtifacts(false);
    setScope(defaultScope);
    setSearchQuery("");
  }, [authIdentityKey, defaultScope]);

  useEffect(() => {
    setScope(defaultScope);
    setSearchQuery("");
  }, [activeSessionId, defaultScope]);

  const closeMenu = useMemo(() => () => setArtifactsOpen(false), []);
  const shiftX = useArtifactPopoverViewport(artifactsOpen, anchorRef, popoverRef, closeMenu);

  const loadArtifactsPicker = async () => {
    if (!client || designPreview || isClientAuthInvalidated(client)) {
      setLoadingArtifacts(false);
      return;
    }
    const capturedClient = client;
    const expectedIdentity = authIdentityKeyRef.current;
    const seq = ++loadSeqRef.current;
    const isCurrent = () =>
      mountedRef.current &&
      !designPreviewRef.current &&
      loadSeqRef.current === seq &&
      authIdentityKeyRef.current === expectedIdentity &&
      !isClientAuthInvalidated(capturedClient);
    await runLoadPickerResources({
      client: capturedClient,
      allowArtifacts,
      allowDatabases,
      isCurrent,
      setArtifactsList,
      setSharedList,
      setDatabasesList,
      setLoadingArtifacts,
    });
  };

  const handleCreatePage = async () => {
    if (!allowArtifacts || !client || designPreview || isClientAuthInvalidated(client)) return;
    const capturedClient = client;
    const expectedIdentity = authIdentityKeyRef.current;
    await runCreateArtifactPage({
      client: capturedClient,
      activeSessionId,
      isStillValid: () =>
        mountedRef.current &&
        !designPreviewRef.current &&
        authIdentityKeyRef.current === expectedIdentity &&
        !isClientAuthInvalidated(capturedClient),
      setArtifactsOpen,
      closeDatabase,
      openArtifact,
    });
  };

  const referencedIds = useMemo(
    () => (allowArtifacts ? collectSessionReferencedArtifactIds({ steps, liveTools, activeArtifactId }) : new Set<string>()),
    [activeArtifactId, allowArtifacts, liveTools, steps]
  );
  const sessionTables = useMemo(
    () => (allowDatabases ? collectSessionReferencedDatabaseTables({ steps, liveTools, activeDatabaseId, activeTableId }) : []),
    [activeDatabaseId, activeTableId, allowDatabases, liveTools, steps]
  );
  const partition = useMemo(
    () =>
      partitionArtifactsForPicker({
        artifacts: artifactsList,
        shared: sharedList,
        databases: databasesList,
        sessionTables,
        allowArtifacts,
        allowDatabases,
        scope,
        query: searchQuery,
        activeSessionId,
        referencedIds,
      }),
    [activeSessionId, allowArtifacts, allowDatabases, artifactsList, databasesList, referencedIds, scope, searchQuery, sessionTables, sharedList]
  );
  const sessionBadgeCount = Math.max(partition.sessionTotalCount, referencedIds.size + sessionTables.length);
  const hasOpenPanel = Boolean(activeArtifactId || activeDatabaseId);

  return (
    <div ref={anchorRef} className="orren-files-anchor">
      <SessionArtifactsTriggerButton
        allowArtifacts={allowArtifacts}
        open={artifactsOpen}
        hasOpenPanel={hasOpenPanel}
        sessionBadgeCount={sessionBadgeCount}
        onClick={() => {
          const next = !artifactsOpen;
          setArtifactsOpen(next);
          if (next) {
            setScope(defaultScope);
            setSearchQuery("");
            void loadArtifactsPicker();
          }
        }}
      />
      {artifactsOpen && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={allowArtifacts ? "Artifacts" : "Tables"}
          className="orren-files-popover orren-artifacts-picker"
          data-testid="session-artifacts-popover"
          style={shiftX ? { transform: `translateX(${shiftX}px)` } : undefined}
        >
          <OrrenSessionArtifactsShelf
            loading={loadingArtifacts}
            partition={partition}
            scope={scope}
            query={searchQuery}
            allowArtifacts={allowArtifacts}
            allowDatabases={allowDatabases}
            activeSessionId={activeSessionId}
            activeArtifactId={activeArtifactId}
            activeDatabaseId={activeDatabaseId}
            activeTableId={activeTableId}
            referencedIds={referencedIds}
            onScopeChange={setScope}
            onQueryChange={setSearchQuery}
            onSelect={(id) => {
              closeDatabase?.();
              openArtifact(id);
              setArtifactsOpen(false);
            }}
            onSelectDatabaseTable={(databaseId, tableId) => {
              closeArtifact?.();
              openDatabase?.(databaseId, tableId);
              setArtifactsOpen(false);
            }}
            onCreatePage={handleCreatePage}
            onClosePanel={() => {
              closeArtifact?.();
              closeDatabase?.();
              setArtifactsOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

interface SessionHeaderActionsProps {
  compact: boolean;
  showNewChatButton: boolean;
  showFilesButton: boolean;
  archiveEnabled: boolean;
  isArchived: boolean;
  isArchivingThis: boolean;
  isRunning: boolean;
  isWaitingApproval: boolean;
  isWaitingInput: boolean;
  rightSlot?: React.ReactNode;
}

function SessionHeaderActions({
  compact,
  showNewChatButton,
  showFilesButton,
  archiveEnabled,
  isArchived,
  isArchivingThis,
  isRunning,
  isWaitingApproval,
  isWaitingInput,
  rightSlot,
}: SessionHeaderActionsProps) {
  const {
    authIdentityKey,
    config,
    readOnly,
    persistentMode,
    activeSession,
    sessionFiles,
    createNewSession,
    archiveSession,
    unarchiveSession,
    isAnonymousUser,
    client,
    activeArtifactId,
    openArtifact,
    closeArtifact,
    activeDatabaseId,
    activeTableId,
    openDatabase,
    closeDatabase,
  } = useOrren();

  const [filesOpenState, setFilesOpenState] = useState<{
    authIdentityKey: string;
    open: boolean;
  }>(() => ({ authIdentityKey, open: false }));
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const filesOpen =
    filesOpenState.authIdentityKey === authIdentityKey && filesOpenState.open;
  const setFilesOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setFilesOpenState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentVal = prev.authIdentityKey === currentIdentity && prev.open;
      const resolved = typeof next === "function" ? next(currentVal) : next;
      return { authIdentityKey: currentIdentity, open: resolved };
    });
  };

  return (
    <>
      {!persistentMode && activeSession && (
        <OrrenTokenBadge
          mode={config.behavior.tokenUsageDisplay}
          inputTokens={activeSession.totalInputTokens}
          cachedInputTokens={activeSession.totalCachedInputTokens}
          outputTokens={activeSession.totalOutputTokens}
          totalTokens={activeSession.totalTokens}
          totalCostUsd={activeSession.totalCostUsd}
          uncachedInputCostUsd={activeSession.totalUncachedInputCostUsd}
          cachedInputCostUsd={activeSession.totalCachedInputCostUsd}
          cacheWriteCostUsd={activeSession.totalCacheWriteCostUsd}
          outputCostUsd={activeSession.totalOutputCostUsd}
        />
      )}

      {showFilesButton &&
        activeSession &&
        config.behavior.allowFileUploads &&
        sessionFiles.length > 0 && (
          <div className="orren-files-anchor">
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={() => setFilesOpen((v) => !v)}
              aria-expanded={filesOpen}
              title="View session files"
            >
              <Paperclip size={13} />
              {compact && <span>Session files</span>}
              <span>{sessionFiles.length}</span>
            </button>
            {filesOpen && (
              <div className="orren-files-popover">
                <OrrenSessionFiles onClose={() => setFilesOpen(false)} />
              </div>
            )}
          </div>
        )}

      <OrrenSessionFeedbackPopover />

      <OrrenMemoryButton showLabel={compact} />

      {(config.behavior.allowArtifacts !== false ||
        config.behavior.allowDatabases !== false) &&
        !isAnonymousUser &&
        client && (
          <SessionArtifactsPopover
            client={client}
            allowArtifacts={config.behavior.allowArtifacts !== false}
            allowDatabases={config.behavior.allowDatabases !== false}
            activeArtifactId={activeArtifactId}
            openArtifact={openArtifact}
            closeArtifact={closeArtifact}
            activeDatabaseId={activeDatabaseId}
            activeTableId={activeTableId}
            openDatabase={openDatabase}
            closeDatabase={closeDatabase}
          />
        )}

      <OrrenToolPermissionsPopover showLabel={compact} />

      {rightSlot}

      {archiveEnabled && activeSession && !readOnly && (
        <button
          type="button"
          className="orren-subtle-btn"
          data-dismiss-session-menu=""
          disabled={
            isArchivingThis ||
            (!isArchived && (isRunning || isWaitingApproval || isWaitingInput))
          }
          onClick={() => {
            if (isArchived) {
              void unarchiveSession(activeSession._id);
            } else {
              void archiveSession(activeSession._id);
            }
          }}
          title={
            isArchived
              ? "Unarchive session"
              : isRunning
                ? "Stop or wait for the active run before archiving"
                : "Archive session"
          }
        >
          {isArchivingThis ? (
            <Loader2 size={13} className="orren-spin" />
          ) : isArchived ? (
            <ArchiveRestore size={13} />
          ) : (
            <Archive size={13} />
          )}
          <span>{isArchived ? "Unarchive" : "Archive"}</span>
        </button>
      )}

      {showNewChatButton && !readOnly && (
        <button
          type="button"
          className="orren-subtle-btn"
          data-dismiss-session-menu=""
          onClick={() => void createNewSession()}
          title="Start new conversation"
        >
          <Plus size={14} />
          <span>New</span>
        </button>
      )}
    </>
  );
}

export function OrrenSessionHeader({
  className,
  variant = "bar",
  ignoreLayoutHide = false,
  onToggleSidebar,
  showNewChatButton = true,
  showFilesButton = true,
  showArchiveButton,
  badgesSlot,
  rightSlot,
}: OrrenSessionHeaderProps) {
  const {
    config,
    persistentMode,
    resolvedAgent,
    activeSession,
    isRunning,
    pendingApprovals,
    pendingQuestions,
    archivingSessionId,
  } = useOrren();

  if (!ignoreLayoutHide && !config.layout.showHeader) return null;

  const isArchived = Boolean(activeSession?.archivedAt);
  const isWaitingApproval =
    pendingApprovals.length > 0 ||
    activeSession?.status === "waiting_for_approval";
  const isWaitingInput =
    pendingQuestions.length > 0 ||
    activeSession?.status === "waiting_for_input";
  const archiveEnabled =
    showArchiveButton ?? config.behavior.allowSessionArchive ?? true;
  const isArchivingThis =
    Boolean(activeSession) && archivingSessionId === activeSession?._id;

  const compact = variant === "compact";
  const actions = (
    <SessionHeaderActions
      compact={compact}
      showNewChatButton={showNewChatButton}
      showFilesButton={showFilesButton}
      archiveEnabled={archiveEnabled}
      isArchived={isArchived}
      isArchivingThis={isArchivingThis}
      isRunning={isRunning}
      isWaitingApproval={isWaitingApproval}
      isWaitingInput={isWaitingInput}
      rightSlot={rightSlot}
    />
  );

  const status = isWaitingApproval
    ? "Waiting for approval"
    : isWaitingInput
      ? "Waiting for your answer"
      : isRunning
        ? "Working…"
        : isArchived
          ? "Archived"
          : null;

  if (compact) {
    return (
      <CompactHeader
        className={className}
        agent={resolvedAgent.name}
        title={activeSession?.title?.trim() || "Untitled conversation"}
      >
        {status && (
          <div className="orren-header-status" role="status">
            {status}
          </div>
        )}
        {badgesSlot}
        {actions}
      </CompactHeader>
    );
  }

  return (
    <header
      className={cn(
        "orren-header",
        variant === "embedded" && "orren-header-embedded",
        className
      )}
    >
      <div className="orren-header-left">
        {onToggleSidebar && (
          <button
            type="button"
            className="orren-icon-btn orren-mobile-only"
            onClick={onToggleSidebar}
            aria-label="Toggle sessions"
          >
            <Menu size={16} />
          </button>
        )}
        <div className="orren-avatar orren-avatar-agent orren-avatar-sm">
          {resolvedAgent.avatarUrl ? (
            <img
              src={resolvedAgent.avatarUrl}
              alt={resolvedAgent.name}
              className="orren-avatar-img"
            />
          ) : (
            <Sparkles size={13} />
          )}
        </div>
        <div className="orren-header-titles">
          <div className="orren-header-name-row">
            <span className="orren-header-name">{resolvedAgent.name}</span>
            {badgesSlot}
          </div>
          {(!persistentMode ||
            isWaitingApproval ||
            isWaitingInput ||
            isRunning) && (
            <div className="orren-header-status">
              <span
                className={cn(
                  "orren-status-dot",
                  isWaitingApproval || isWaitingInput
                    ? "orren-status-dot-waiting"
                    : isRunning
                      ? "orren-status-dot-running"
                      : isArchived
                        ? "orren-status-dot-archived"
                        : undefined
                )}
              />
              <span>{status ?? "Online"}</span>
            </div>
          )}
        </div>
      </div>

      <div className="orren-header-right">{actions}</div>
    </header>
  );
}
