"use client";

import React, { useMemo } from "react";
import {
  Archive,
  ArchiveRestore,
  Bot,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquare,
  Plus,
  Search,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenAgentInfo, OrrenSession } from "../../types";
import { cn, formatRelativeTime, getInitials } from "../../lib/utils";

type SessionDateBucket = "Today" | "Yesterday" | "Older";

function groupSessionsByDate(
  items: OrrenSession[]
): Array<{ label: SessionDateBucket; sessions: OrrenSession[] }> {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const today: OrrenSession[] = [];
  const yesterday: OrrenSession[] = [];
  const older: OrrenSession[] = [];

  for (const session of items) {
    const ts = session.updatedAt ?? session.createdAt ?? 0;
    if (ts >= startOfToday) {
      today.push(session);
    } else if (ts >= startOfYesterday) {
      yesterday.push(session);
    } else {
      older.push(session);
    }
  }

  const groups: Array<{ label: SessionDateBucket; sessions: OrrenSession[] }> = [];
  if (today.length > 0) groups.push({ label: "Today", sessions: today });
  if (yesterday.length > 0) groups.push({ label: "Yesterday", sessions: yesterday });
  if (older.length > 0) groups.push({ label: "Older", sessions: older });
  return groups;
}

export interface OrrenSessionListProps {
  className?: string;
  onSelectSession?: (sessionId: string) => void;
  onCreateSession?: () => void;
  hideNewButton?: boolean;
  /** Whether to display each session's agent avatar in front of the row (defaults to config.layout.showSessionAgentAvatar ?? true). */
  showAgentAvatar?: boolean;
  /** Override layout.showSessionDate for this list. Day groups remain visible. */
  showDate?: boolean;
  /** Whether to show archived sessions controls and per-row archive/unarchive buttons (defaults to config.behavior.allowSessionArchive ?? true). */
  showArchiveControls?: boolean;
  headerSlot?: React.ReactNode;
  renderSessionMeta?: (session: OrrenSession) => React.ReactNode;
  title?: string;
}

interface SessionRowProps {
  session: OrrenSession;
  active: boolean;
  isBusy: boolean;
  avatarUrl?: string;
  agentLabel: string;
  shouldShowAgentAvatar: boolean;
  shouldShowDate: boolean;
  archiveEnabled: boolean;
  readOnly: boolean;
  renderSessionMeta?: (session: OrrenSession) => React.ReactNode;
  onSelect: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
}

function SessionRow({
  session,
  active,
  isBusy,
  avatarUrl,
  agentLabel,
  shouldShowAgentAvatar,
  shouldShowDate,
  archiveEnabled,
  readOnly,
  renderSessionMeta,
  onSelect,
  onArchive,
  onUnarchive,
}: SessionRowProps) {
  const isArchived = Boolean(session.archivedAt);
  const isRunningSession = session.status === "running";

  return (
    <div
      className={cn(
        "orren-session-item-wrap",
        active && "orren-session-item-active"
      )}
    >
      <button
        type="button"
        className="orren-session-item-main"
        onClick={() => onSelect(session._id)}
      >
        <div className="orren-session-item-row">
          {shouldShowAgentAvatar && (
            <div
              className="orren-session-avatar"
              title={agentLabel}
              aria-hidden="true"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={agentLabel}
                  className="orren-avatar-img"
                />
              ) : agentLabel ? (
                <span>{getInitials(agentLabel, "AI")}</span>
              ) : (
                <Bot size={13} />
              )}
            </div>
          )}

          <div className="orren-session-item-content">
            <div className="orren-session-item-title">
              {session.title || "Untitled conversation"}
            </div>
            {renderSessionMeta ? (
              <div className="orren-session-custom-meta">
                {renderSessionMeta(session)}
              </div>
            ) : null}
            {(shouldShowDate || isRunningSession || isArchived) && (
              <div className="orren-session-item-meta">
                {shouldShowDate && <span>{formatRelativeTime(session.updatedAt)}</span>}
                {isRunningSession && (
                  <span className="orren-running-tag">Running</span>
                )}
                {isArchived && (
                  <span className="orren-archived-tag">Archived</span>
                )}
              </div>
            )}
          </div>
        </div>
      </button>

      {archiveEnabled && !readOnly && (
        <button
          type="button"
          className="orren-session-archive-btn"
          disabled={isBusy || (!isArchived && isRunningSession)}
          title={
            isArchived
              ? "Unarchive session"
              : isRunningSession
                ? "Stop or wait for the active run before archiving"
                : "Archive session"
          }
          aria-label={isArchived ? "Unarchive session" : "Archive session"}
          onClick={(e) => {
            e.stopPropagation();
            if (isArchived) {
              onUnarchive(session._id);
            } else {
              onArchive(session._id);
            }
          }}
        >
          {isBusy ? (
            <Loader2 size={13} className="orren-spin" />
          ) : isArchived ? (
            <ArchiveRestore size={13} />
          ) : (
            <Archive size={13} />
          )}
        </button>
      )}
    </div>
  );
}

interface ArchivedSessionsSectionProps {
  archivedSessions: OrrenSession[];
  archivedSessionsLoading: boolean;
  archivedSessionsHasMore: boolean;
  archivedSessionsLoadingMore: boolean;
  onLoadMore: () => void;
  renderRow: (session: OrrenSession) => React.ReactNode;
}

function ArchivedSessionsSection({
  archivedSessions,
  archivedSessionsLoading,
  archivedSessionsHasMore,
  archivedSessionsLoadingMore,
  onLoadMore,
  renderRow,
}: ArchivedSessionsSectionProps) {
  return (
    <div
      className="orren-session-archived-section"
      data-testid="sessions-archived-section"
    >
      <div className="orren-session-group-label orren-session-archived-label">
        <Archive size={11} />
        <span>Archived</span>
      </div>

      {archivedSessionsLoading && archivedSessions.length === 0 ? (
        <div className="orren-center-state orren-center-sm">
          <Loader2 size={15} className="orren-spin" />
          <span>Loading archived…</span>
        </div>
      ) : archivedSessions.length === 0 ? (
        <div className="orren-empty-sessions orren-empty-sessions-compact">
          <span>No archived sessions</span>
        </div>
      ) : (
        <>
          {archivedSessions.map(renderRow)}
          {archivedSessionsHasMore && (
            <div className="orren-session-list-actions">
              <button
                type="button"
                className="orren-session-list-action-btn"
                disabled={archivedSessionsLoadingMore}
                onClick={onLoadMore}
                data-testid="sessions-archived-load-more-btn"
              >
                {archivedSessionsLoadingMore ? (
                  <Loader2 size={13} className="orren-spin" />
                ) : (
                  <ChevronDown size={13} />
                )}
                <span>
                  {archivedSessionsLoadingMore ? "Loading…" : "Load more"}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface SessionListActionsProps {
  sessionsHasMore: boolean;
  sessionsLoadingMore: boolean;
  archiveEnabled: boolean;
  archivedSessionsLoading: boolean;
  archivedSessionsExpanded: boolean;
  onLoadMore: () => void;
  onToggleArchived: () => void;
}

function SessionListActions({
  sessionsHasMore,
  sessionsLoadingMore,
  archiveEnabled,
  archivedSessionsLoading,
  archivedSessionsExpanded,
  onLoadMore,
  onToggleArchived,
}: SessionListActionsProps) {
  return (
    <div className="orren-session-list-actions">
      {sessionsHasMore && (
        <button
          type="button"
          className="orren-session-list-action-btn"
          disabled={sessionsLoadingMore}
          onClick={onLoadMore}
          data-testid="sessions-load-more-btn"
        >
          {sessionsLoadingMore ? (
            <Loader2 size={13} className="orren-spin" />
          ) : (
            <ChevronDown size={13} />
          )}
          <span>{sessionsLoadingMore ? "Loading…" : "Load more"}</span>
        </button>
      )}

      {archiveEnabled && (
        <button
          type="button"
          className="orren-session-list-action-btn"
          disabled={archivedSessionsLoading}
          onClick={onToggleArchived}
          data-testid="sessions-toggle-archived-btn"
        >
          {archivedSessionsLoading ? (
            <Loader2 size={13} className="orren-spin" />
          ) : archivedSessionsExpanded ? (
            <ChevronUp size={13} />
          ) : (
            <Archive size={13} />
          )}
          <span>
            {archivedSessionsExpanded ? "Hide archived" : "Show archived"}
          </span>
        </button>
      )}
    </div>
  );
}

export function OrrenSessionList({
  className,
  onSelectSession,
  onCreateSession,
  hideNewButton = false,
  showAgentAvatar,
  showDate,
  showArchiveControls,
  headerSlot,
  renderSessionMeta,
  title = "Sessions",
}: OrrenSessionListProps) {
  const {
    config,
    readOnly,
    agents,
    sessions,
    sessionsLoading,
    sessionsHasMore,
    sessionsLoadingMore,
    loadMoreSessions,
    archivedSessions,
    archivedSessionsExpanded,
    archivedSessionsLoading,
    archivedSessionsLoadingMore,
    archivedSessionsHasMore,
    showArchivedSessions,
    hideArchivedSessions,
    loadMoreArchivedSessions,
    sessionSearch,
    setSessionSearch,
    archivingSessionId,
    activeSessionId,
    selectSession,
    createNewSession,
    archiveSession,
    unarchiveSession,
  } = useOrren();

  const shouldShowAgentAvatar =
    showAgentAvatar ?? config.layout.showSessionAgentAvatar ?? true;
  const shouldShowDate = showDate ?? config.layout.showSessionDate ?? true;
  const archiveEnabled =
    showArchiveControls ?? config.behavior.allowSessionArchive ?? true;

  const agentById = useMemo(() => {
    const map = new Map<string, OrrenAgentInfo>();
    for (const a of agents) {
      map.set(String(a._id), a);
    }
    return map;
  }, [agents]);

  const groupedActiveSessions = useMemo(
    () => groupSessionsByDate(sessions),
    [sessions]
  );

  const handleSelect = async (id: string) => {
    await selectSession(id);
    onSelectSession?.(id);
  };

  const handleCreate = () => {
    if (onCreateSession) {
      onCreateSession();
    } else {
      void createNewSession();
    }
  };

  const renderSessionRow = (session: OrrenSession) => {
    const matchedAgent = agentById.get(String(session.agentId));
    const avatarUrl =
      session.agentAvatarUrl ||
      matchedAgent?.avatarUrl ||
      config.identity.agentAvatarUrl;
    const agentLabel =
      session.agentName ||
      matchedAgent?.name ||
      config.identity.agentName ||
      "Agent";

    return (
      <SessionRow
        key={session._id}
        session={session}
        active={session._id === activeSessionId}
        isBusy={archivingSessionId === session._id}
        avatarUrl={avatarUrl}
        agentLabel={agentLabel}
        shouldShowAgentAvatar={shouldShowAgentAvatar}
        shouldShowDate={shouldShowDate}
        archiveEnabled={archiveEnabled}
        readOnly={readOnly}
        renderSessionMeta={renderSessionMeta}
        onSelect={(id) => void handleSelect(id)}
        onArchive={(id) => void archiveSession(id)}
        onUnarchive={(id) => void unarchiveSession(id)}
      />
    );
  };

  return (
    <aside className={cn("orren-session-list", className)}>
      {headerSlot && (
        <div className="orren-session-header-slot">{headerSlot}</div>
      )}

      <div className="orren-session-list-top">
        <span className="orren-session-list-title">{title}</span>
        {!hideNewButton && !readOnly && (
          <button
            type="button"
            className="orren-primary-pill-btn"
            onClick={handleCreate}
          >
            <Plus size={13} />
            <span>New</span>
          </button>
        )}
      </div>

      <div className="orren-search-wrap">
        <Search size={13} className="orren-search-icon" />
        <input
          type="text"
          value={sessionSearch}
          onChange={(e) => setSessionSearch(e.target.value)}
          placeholder="Search sessions…"
          className="orren-search-input"
        />
      </div>

      <div className="orren-session-items">
        {sessionsLoading && sessions.length === 0 ? (
          <div className="orren-center-state orren-center-sm">
            <Loader2 size={15} className="orren-spin" />
            <span>Loading…</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="orren-empty-sessions">
            <MessageSquare size={18} />
            <span>No sessions yet</span>
          </div>
        ) : (
          groupedActiveSessions.map((group) => (
            <div key={group.label} className="orren-session-group">
              <div className="orren-session-group-label">{group.label}</div>
              {group.sessions.map(renderSessionRow)}
            </div>
          ))
        )}

        {(sessionsHasMore || archiveEnabled) && (
          <SessionListActions
            sessionsHasMore={sessionsHasMore}
            sessionsLoadingMore={sessionsLoadingMore}
            archiveEnabled={archiveEnabled}
            archivedSessionsLoading={archivedSessionsLoading}
            archivedSessionsExpanded={archivedSessionsExpanded}
            onLoadMore={() => void loadMoreSessions()}
            onToggleArchived={() => {
              if (archivedSessionsExpanded) {
                hideArchivedSessions();
              } else {
                void showArchivedSessions();
              }
            }}
          />
        )}

        {archiveEnabled && archivedSessionsExpanded && (
          <ArchivedSessionsSection
            archivedSessions={archivedSessions}
            archivedSessionsLoading={archivedSessionsLoading}
            archivedSessionsHasMore={archivedSessionsHasMore}
            archivedSessionsLoadingMore={archivedSessionsLoadingMore}
            onLoadMore={() => void loadMoreArchivedSessions()}
            renderRow={renderSessionRow}
          />
        )}
      </div>
    </aside>
  );
}
