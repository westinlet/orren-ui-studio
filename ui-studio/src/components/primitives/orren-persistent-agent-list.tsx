"use client";

import React, { useMemo, useState } from "react";
import { EnvironmentIcon } from "./environment-icon";
import {
  Bot,
  EyeOff,
  Loader2,
  Monitor,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type {
  OrrenPersistentAgentThread,
  OrrenPersistentAvailableAgent,
} from "../../types";
import { cn, formatRelativeTime } from "../../lib/utils";

export interface OrrenPersistentAgentListProps {
  className?: string;
  title?: string;
  activeAgentId?: string | null;
  showComputerStatus?: boolean;
  showActions?: boolean;
  compact?: boolean;
  /** Icon-only rail mode for collapsed sidebars (displays agent avatars + status dots). */
  collapsed?: boolean;
  /** Optional callback invoked when the user clicks "+" while collapsed so a host sidebar can expand. */
  onRequestExpand?: () => void;
  /** Whether the dedicated "My Computer" page is currently active. */
  computerActive?: boolean;
  /** Called when the user clicks the bottom Computer entry to open "My Computer". */
  onOpenComputer?: () => void;
  onSelectAgent?: (thread: OrrenPersistentAgentThread) => void;
  onStartAgent?: (agent: OrrenPersistentAvailableAgent) => void;
}

export function OrrenPersistentAgentList({
  className,
  title = "Agents",
  activeAgentId,
  showComputerStatus = true,
  showActions = true,
  compact = false,
  collapsed = false,
  onRequestExpand,
  computerActive = false,
  onOpenComputer,
  onSelectAgent,
  onStartAgent,
}: OrrenPersistentAgentListProps) {
  const {
    persistentThreads,
    availablePersistentAgents,
    persistentComputer,
    persistentLoading,
    openingPersistentAgentId,
    computerActionBusy,
    activePersistentThread,
    openPersistentAgent,
    hidePersistentAgent,
    wakeComputer,
    pauseComputer,
    readOnly,
  } = useOrren();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");

  const selectedId = activeAgentId ?? activePersistentThread?.agentId ?? null;

  const filteredAvailable = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return availablePersistentAgents;
    return availablePersistentAgents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.model ?? "").toLowerCase().includes(q)
    );
  }, [availablePersistentAgents, pickerQuery]);

  const handleOpenExisting = async (thread: OrrenPersistentAgentThread) => {
    await openPersistentAgent(thread.agentId);
    onSelectAgent?.(thread);
  };

  const handleStartNew = async (agent: OrrenPersistentAvailableAgent) => {
    setPickerOpen(false);
    setPickerQuery("");
    await openPersistentAgent(agent.agentId);
    onStartAgent?.(agent);
  };

  const computerStateLabel =
    persistentComputer.sandboxStatus === "running"
      ? "Computer awake"
      : persistentComputer.sandboxStatus === "resizing"
        ? "Resizing computer…"
        : persistentComputer.sandboxStatus === "starting"
          ? "Waking computer…"
          : persistentComputer.sandboxStatus === "paused"
            ? "Computer sleeping"
            : "My Computer";

  const computerStateTone =
    persistentComputer.sandboxStatus === "running"
      ? "running"
      : persistentComputer.sandboxStatus === "starting" ||
          persistentComputer.sandboxStatus === "resizing"
        ? "starting"
        : "sleeping";

  if (collapsed) {
    return (
      <aside
        className={cn(
          "orren-persistent-list orren-persistent-list-collapsed",
          compact && "orren-persistent-list-compact",
          className
        )}
        data-testid="persistent-agent-list-collapsed"
      >
        <div className="orren-persistent-rail-items">
          {persistentThreads.map((thread) => {
            const isActive = thread.agentId === selectedId;
            const isBusy = openingPersistentAgentId === thread.agentId;
            const isRunning = thread.status === "running";
            const needsAttention =
              thread.status === "waiting_for_approval" ||
              thread.status === "waiting_for_input";
            const statusSuffix = isRunning
              ? " (Working…)"
              : needsAttention
                ? " (Waiting for you)"
                : ` (${thread.trackedEnvironmentName})`;

            return (
              <button
                key={thread.threadId}
                type="button"
                disabled={isBusy}
                onClick={() => void handleOpenExisting(thread)}
                title={`${thread.agentName}${statusSuffix}`}
                aria-label={thread.agentName}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "orren-persistent-rail-btn",
                  isActive && "orren-persistent-rail-btn-active"
                )}
                data-testid={`persistent-agent-rail-${thread.agentId}`}
              >
                <div className="orren-persistent-avatar-wrap">
                  <div className="orren-avatar orren-avatar-agent orren-avatar-sm">
                    {thread.agentAvatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thread.agentAvatarUrl}
                        alt={thread.agentName}
                        className="orren-avatar-img"
                      />
                    ) : (
                      <Bot size={14} />
                    )}
                  </div>
                  {isRunning && (
                    <span
                      className="orren-persistent-dot orren-persistent-dot-running"
                      aria-hidden="true"
                    />
                  )}
                  {!isRunning && needsAttention && (
                    <span
                      className="orren-persistent-dot orren-persistent-dot-attention"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </button>
            );
          })}

          {!readOnly && availablePersistentAgents.length > 0 && (
            <button
              type="button"
              className="orren-persistent-rail-add"
              onClick={() => {
                onRequestExpand?.();
                setPickerOpen(true);
              }}
              aria-label="Start conversation with another agent"
              title="Start conversation with another agent"
              data-testid="persistent-rail-add-agent-btn"
            >
              <Plus size={15} />
            </button>
          )}
        </div>

        {showComputerStatus && (
          <button
            type="button"
            onClick={() => onOpenComputer?.()}
            className={cn(
              "orren-persistent-rail-computer",
              `orren-persistent-computer-${computerStateTone}`,
              computerActive && "orren-persistent-rail-btn-active"
            )}
            title={`${computerStateLabel}${persistentComputer.computerTypeName ? ` (${persistentComputer.computerTypeName})` : ""}`}
            aria-label={computerStateLabel}
            aria-current={computerActive ? "page" : undefined}
            data-testid="persistent-computer-status-rail"
          >
            <Monitor size={14} />
          </button>
        )}
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "orren-persistent-list",
        compact && "orren-persistent-list-compact",
        className
      )}
    >
      <div className="orren-session-list-top">
        <span className="orren-session-list-title">{title}</span>
        <div className="orren-persistent-top-actions">
          {persistentLoading && (
            <Loader2 size={13} className="orren-spin orren-muted-icon" />
          )}
          {!readOnly && (
            <button
              type="button"
              className="orren-persistent-add-btn"
              onClick={() => setPickerOpen((v) => !v)}
              aria-label="Start conversation with another agent"
              title="Start conversation with another agent"
              data-testid="persistent-add-agent-btn"
            >
              {pickerOpen ? <X size={14} /> : <Plus size={14} />}
            </button>
          )}
        </div>
      </div>

      {pickerOpen && (
        <div className="orren-persistent-picker" data-testid="persistent-agent-picker">
          <div className="orren-persistent-picker-head">
            <span>Start new agent chat</span>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => setPickerOpen(false)}
              aria-label="Close agent picker"
            >
              <X size={12} />
            </button>
          </div>
          {availablePersistentAgents.length > 4 && (
            <div className="orren-search-wrap">
              <Search size={12} className="orren-search-icon" />
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Find an agent…"
                className="orren-search-input"
                autoFocus
              />
            </div>
          )}
          <div className="orren-persistent-picker-list">
            {filteredAvailable.length === 0 ? (
              <div className="orren-persistent-picker-empty">
                {availablePersistentAgents.length === 0
                  ? "You already have a persistent chat with every available agent."
                  : "No matching agents."}
              </div>
            ) : (
              filteredAvailable.map((agent) => {
                const opening = openingPersistentAgentId === agent.agentId;
                return (
                  <button
                    key={agent.agentId}
                    type="button"
                    disabled={opening}
                    onClick={() => void handleStartNew(agent)}
                    className="orren-persistent-picker-item"
                    data-testid={`persistent-picker-agent-${agent.agentId}`}
                  >
                    <div className="orren-avatar orren-avatar-agent orren-avatar-sm">
                      {agent.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={agent.avatarUrl}
                          alt={agent.name}
                          className="orren-avatar-img"
                        />
                      ) : (
                        <Bot size={13} />
                      )}
                    </div>
                    <div className="orren-agent-item-body">
                      <div className="orren-agent-item-name">{agent.name}</div>
                      <div className="orren-agent-item-sub">
                        {agent.computerEnabled ? "Shared Computer" : "Chat Agent"}
                      </div>
                    </div>
                    {opening ? (
                      <Loader2 size={13} className="orren-spin" />
                    ) : (
                      <Plus size={13} className="orren-muted-icon" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      <div className="orren-session-items">
        {persistentThreads.length === 0 ? (
          <div className="orren-empty-sessions">
            <Sparkles size={18} />
            <span>No active agent chats yet</span>
            {availablePersistentAgents.length > 0 && !readOnly && (
              <button
                type="button"
                className="orren-persistent-empty-cta"
                onClick={() => setPickerOpen(true)}
              >
                <Plus size={13} />
                Start with an agent
              </button>
            )}
          </div>
        ) : (
          persistentThreads.map((thread) => {
            const isActive = thread.agentId === selectedId;
            const isBusy = openingPersistentAgentId === thread.agentId;
            const isRunning = thread.status === "running";
            const needsAttention =
              thread.status === "waiting_for_approval" ||
              thread.status === "waiting_for_input";

            return (
              <div
                key={thread.threadId}
                className={cn(
                  "orren-persistent-item-wrap",
                  isActive && "orren-persistent-item-wrap-active"
                )}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleOpenExisting(thread)}
                  className={cn(
                    "orren-agent-item orren-persistent-item",
                    isActive && "orren-agent-item-active"
                  )}
                  data-testid={`persistent-agent-row-${thread.agentId}`}
                >
                  <div className="orren-persistent-avatar-wrap">
                    <div className="orren-avatar orren-avatar-agent orren-avatar-sm">
                      {thread.agentAvatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thread.agentAvatarUrl}
                          alt={thread.agentName}
                          className="orren-avatar-img"
                        />
                      ) : (
                        <Bot size={13} />
                      )}
                    </div>
                    {isRunning && (
                      <span
                        className="orren-persistent-dot orren-persistent-dot-running"
                        title="Agent is running"
                      />
                    )}
                    {!isRunning && needsAttention && (
                      <span
                        className="orren-persistent-dot orren-persistent-dot-attention"
                        title="Needs your input or approval"
                      />
                    )}
                  </div>
                  <div className="orren-agent-item-body">
                    <div className="orren-persistent-row-head">
                      <span className="orren-agent-item-name">
                        {thread.agentName}
                      </span>
                      {thread.displayNumber !== null && thread.computerEnabled && (
                        <span
                          className="orren-persistent-disp-pill"
                          title={`Dedicated virtual display :${thread.displayNumber}`}
                        >
                          :{thread.displayNumber}
                        </span>
                      )}
                    </div>
                    <div className="orren-agent-item-sub">
                      {isRunning
                        ? "Working…"
                        : needsAttention
                          ? "Waiting for you"
                          : <>
                            <EnvironmentIcon slug={thread.trackedEnvironmentSlug} size={12} spaced />
                            {thread.trackedEnvironmentName} · {formatRelativeTime(thread.lastMessageAt)}
                          </>}
                    </div>
                  </div>
                  {isBusy && <Loader2 size={13} className="orren-spin" />}
                </button>

                {showActions && !readOnly && (
                  <div className="orren-persistent-row-actions">
                    <button
                      type="button"
                      className="orren-persistent-row-action-btn"
                      title="Hide from list"
                      aria-label={`Hide ${thread.agentName}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void hidePersistentAgent(thread.agentId);
                      }}
                    >
                      <EyeOff size={12} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {showComputerStatus && (
        <div
          role={onOpenComputer ? "button" : undefined}
          tabIndex={onOpenComputer ? 0 : undefined}
          onClick={onOpenComputer ? () => onOpenComputer() : undefined}
          onKeyDown={
            onOpenComputer
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenComputer();
                  }
                }
              : undefined
          }
          className={cn(
            "orren-persistent-computer-bar",
            `orren-persistent-computer-${computerStateTone}`,
            onOpenComputer && "cursor-pointer",
            computerActive && "orren-persistent-computer-bar-active"
          )}
          aria-current={computerActive ? "page" : undefined}
          data-testid="persistent-computer-status-bar"
        >
          <div className="orren-persistent-computer-meta">
            <Monitor size={13} />
            <span className="orren-persistent-computer-label">
              {computerStateLabel}
              {persistentComputer.computerTypeName
                ? ` · ${persistentComputer.computerTypeName}`
                : ""}
            </span>
          </div>
          {!readOnly && (
            <div
              className="orren-persistent-computer-btns"
              onClick={(e) => e.stopPropagation()}
            >
              {persistentComputer.sandboxStatus === "running" ? (
                <button
                  type="button"
                  disabled={computerActionBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void pauseComputer();
                  }}
                  className="orren-persistent-computer-btn"
                  title="Sleep shared computer"
                >
                  {computerActionBusy ? (
                    <Loader2 size={12} className="orren-spin" />
                  ) : (
                    <Pause size={12} />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    computerActionBusy ||
                    persistentComputer.sandboxStatus === "starting" ||
                    persistentComputer.sandboxStatus === "resizing"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    void wakeComputer(selectedId ?? undefined);
                  }}
                  className="orren-persistent-computer-btn"
                  title="Wake shared computer"
                >
                  {computerActionBusy ||
                  persistentComputer.sandboxStatus === "starting" ||
                  persistentComputer.sandboxStatus === "resizing" ? (
                    <Loader2 size={12} className="orren-spin" />
                  ) : (
                    <Play size={12} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
