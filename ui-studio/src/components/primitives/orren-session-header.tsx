"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  EllipsisVertical,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Menu,
  Paperclip,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import type { OrrenRestClient } from "../../client/orren-client";
import type { OrrenArtifactSummary } from "../../types";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import { OrrenTokenBadge } from "./orren-token-badge";
import { OrrenSessionFiles } from "./orren-session-files";
import { OrrenToolPermissionsPopover } from "./orren-tool-permissions-popover";
import { OrrenSessionFeedbackPopover } from "./orren-session-feedback-popover";
import { OrrenMemoryButton } from "./orren-memory-drawer";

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

interface SessionArtifactsPopoverProps {
  client: OrrenRestClient;
  activeArtifactId: string | null;
  openArtifact: (id: string) => void;
  closeArtifact: () => void;
}

function SessionArtifactsPopover({
  client,
  activeArtifactId,
  openArtifact,
  closeArtifact,
}: SessionArtifactsPopoverProps) {
  const { authIdentityKey } = useOrren();
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [artifactsList, setArtifactsList] = useState<OrrenArtifactSummary[]>(
    []
  );
  const [sharedList, setSharedList] = useState<OrrenArtifactSummary[]>([]);
  const [loadingArtifacts, setLoadingArtifacts] = useState(false);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const loadSeqRef = useRef(0);

  useEffect(() => {
    loadSeqRef.current += 1;
    setArtifactsOpen(false);
    setArtifactsList([]);
    setSharedList([]);
    setLoadingArtifacts(false);
  }, [authIdentityKey]);

  const loadArtifactsPicker = async () => {
    const expectedIdentity = authIdentityKeyRef.current;
    const seq = ++loadSeqRef.current;
    setLoadingArtifacts(true);
    try {
      const ws = await client.listArtifactsWorkspace();
      if (
        authIdentityKeyRef.current !== expectedIdentity ||
        loadSeqRef.current !== seq
      ) {
        return;
      }
      setArtifactsList(ws.artifacts.slice(0, 20));
      setSharedList(ws.sharedWithMe.slice(0, 20));
    } catch {
      // ignore
    } finally {
      if (
        authIdentityKeyRef.current === expectedIdentity &&
        loadSeqRef.current === seq
      ) {
        setLoadingArtifacts(false);
      }
    }
  };

  return (
    <div className="orren-files-anchor">
      <button
        type="button"
        className={cn(
          "orren-subtle-btn",
          (artifactsOpen || activeArtifactId) && "is-active"
        )}
        onClick={() => {
          const next = !artifactsOpen;
          setArtifactsOpen(next);
          if (next) void loadArtifactsPicker();
        }}
        aria-expanded={artifactsOpen}
        title="Open Artifacts side panel"
      >
        <FolderOpen size={13} />
        <span>Artifacts</span>
      </button>
      {artifactsOpen && (
        <div className="orren-files-popover orren-artifacts-picker">
          <div className="orren-artifacts-picker-head">
            <strong>Artifacts</strong>
            <div className="orren-artifacts-picker-actions">
              <button
                type="button"
                className="orren-subtle-btn"
                onClick={async () => {
                  if (client.isAuthInvalidated?.()) return;
                  const expectedIdentity = authIdentityKeyRef.current;
                  try {
                    const created = await client.createArtifactPage({
                      title: "Untitled Page",
                      content: "# Untitled Page\n\n",
                    });
                    if (
                      authIdentityKeyRef.current !== expectedIdentity ||
                      client.isAuthInvalidated?.()
                    ) {
                      return;
                    }
                    setArtifactsOpen(false);
                    openArtifact(created.artifact._id);
                  } catch {
                    // Ignore failed page creation so rejected requests do not leak unhandled rejections.
                  }
                }}
              >
                <Plus size={12} /> New Page
              </button>
              {activeArtifactId && (
                <button
                  type="button"
                  className="orren-subtle-btn"
                  onClick={() => {
                    closeArtifact();
                    setArtifactsOpen(false);
                  }}
                >
                  Close panel
                </button>
              )}
            </div>
          </div>
          {loadingArtifacts ? (
            <div className="orren-artifact-empty">
              <Loader2 size={14} className="orren-spin" /> Loading…
            </div>
          ) : (
            <div className="orren-artifacts-picker-body">
              {artifactsList.length === 0 && sharedList.length === 0 ? (
                <div className="orren-artifact-empty">No artifacts yet.</div>
              ) : (
                <>
                  {artifactsList.map((a) => (
                    <button
                      key={a._id}
                      type="button"
                      className={cn(
                        "orren-artifacts-picker-row",
                        activeArtifactId === a._id && "is-active"
                      )}
                      onClick={() => {
                        openArtifact(a._id);
                        setArtifactsOpen(false);
                      }}
                    >
                      {a.type === "image" ? (
                        <ImageIcon size={13} />
                      ) : (
                        <FileText size={13} />
                      )}
                      <span className="orren-truncate">{a.title}</span>
                      <span className="orren-artifact-rev-badge">
                        v{a.revision}
                      </span>
                    </button>
                  ))}
                  {sharedList.length > 0 && (
                    <>
                      <div className="orren-artifacts-picker-divider">
                        <Users size={11} /> Shared with me
                      </div>
                      {sharedList.map((a) => (
                        <button
                          key={a._id}
                          type="button"
                          className={cn(
                            "orren-artifacts-picker-row",
                            activeArtifactId === a._id && "is-active"
                          )}
                          onClick={() => {
                            openArtifact(a._id);
                            setArtifactsOpen(false);
                          }}
                        >
                          {a.type === "image" ? (
                            <ImageIcon size={13} />
                          ) : (
                            <FileText size={13} />
                          )}
                          <span className="orren-truncate">{a.title}</span>
                          <span className="orren-share-role-pill">
                            {a.effectiveRole}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </>
              )}
            </div>
          )}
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

      {config.behavior.allowArtifacts !== false &&
        !isAnonymousUser &&
        client && (
          <SessionArtifactsPopover
            client={client}
            activeArtifactId={activeArtifactId}
            openArtifact={openArtifact}
            closeArtifact={closeArtifact}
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
