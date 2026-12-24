"use client";

import React from "react";
import { EnvironmentIcon } from "../environment-icon";
import {
  Bot,
  EyeOff,
  Loader2,
  Monitor,
  Pause,
  Play,
  Plus,
  Search,
  X,
} from "lucide-react";
import type {
  OrrenPersistentAgentThread,
  OrrenPersistentAvailableAgent,
  OrrenUserComputerStatus,
} from "../../../types";
import { cn, formatRelativeTime } from "../../../lib/utils";

export function getComputerDisplayState(
  sandboxStatus: OrrenUserComputerStatus["sandboxStatus"]
): {
  label: string;
  tone: "running" | "starting" | "sleeping";
} {
  const label =
    sandboxStatus === "running"
      ? "Computer awake"
      : sandboxStatus === "resizing"
        ? "Resizing computer…"
        : sandboxStatus === "starting"
          ? "Waking computer…"
          : sandboxStatus === "paused"
            ? "Computer sleeping"
            : "My Computer";

  const tone =
    sandboxStatus === "running"
      ? "running"
      : sandboxStatus === "starting" || sandboxStatus === "resizing"
        ? "starting"
        : "sleeping";

  return { label, tone };
}

export interface PersistentAgentRailProps {
  className?: string;
  compact: boolean;
  threads: OrrenPersistentAgentThread[];
  availableAgents: OrrenPersistentAvailableAgent[];
  selectedId: string | null;
  openingAgentId: string | null;
  readOnly: boolean;
  showComputerStatus: boolean;
  computerActive: boolean;
  computerStateLabel: string;
  computerStateTone: "running" | "starting" | "sleeping";
  computerTypeName?: string | null;
  onOpenExisting: (thread: OrrenPersistentAgentThread) => void;
  onAddClick: () => void;
  onOpenComputer?: () => void;
}

export function PersistentAgentRail({
  className,
  compact,
  threads,
  availableAgents,
  selectedId,
  openingAgentId,
  readOnly,
  showComputerStatus,
  computerActive,
  computerStateLabel,
  computerStateTone,
  computerTypeName,
  onOpenExisting,
  onAddClick,
  onOpenComputer,
}: PersistentAgentRailProps) {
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
        {threads.map((thread) => {
          const isActive = thread.agentId === selectedId;
          const isBusy = openingAgentId === thread.agentId;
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
              onClick={() => onOpenExisting(thread)}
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

        {!readOnly && availableAgents.length > 0 && (
          <button
            type="button"
            className="orren-persistent-rail-add"
            onClick={onAddClick}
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
          title={`${computerStateLabel}${computerTypeName ? ` (${computerTypeName})` : ""}`}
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

export interface PersistentAgentPickerProps {
  availableAgents: OrrenPersistentAvailableAgent[];
  filteredAvailable: OrrenPersistentAvailableAgent[];
  pickerQuery: string;
  openingAgentId: string | null;
  onQueryChange: (value: string) => void;
  onClose: () => void;
  onStartNew: (agent: OrrenPersistentAvailableAgent) => void;
}

export function PersistentAgentPicker({
  availableAgents,
  filteredAvailable,
  pickerQuery,
  openingAgentId,
  onQueryChange,
  onClose,
  onStartNew,
}: PersistentAgentPickerProps) {
  return (
    <div
      className="orren-persistent-picker"
      data-testid="persistent-agent-picker"
    >
      <div className="orren-persistent-picker-head">
        <span>Start new agent chat</span>
        <button
          type="button"
          className="orren-icon-btn"
          onClick={onClose}
          aria-label="Close agent picker"
        >
          <X size={12} />
        </button>
      </div>
      {availableAgents.length > 4 && (
        <div className="orren-search-wrap">
          <Search size={12} className="orren-search-icon" />
          <input
            type="text"
            value={pickerQuery}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Find an agent…"
            className="orren-search-input"
            autoFocus
          />
        </div>
      )}
      <div className="orren-persistent-picker-list">
        {filteredAvailable.length === 0 ? (
          <div className="orren-persistent-picker-empty">
            {availableAgents.length === 0
              ? "You already have a persistent chat with every available agent."
              : "No matching agents."}
          </div>
        ) : (
          filteredAvailable.map((agent) => {
            const opening = openingAgentId === agent.agentId;
            return (
              <button
                key={agent.agentId}
                type="button"
                disabled={opening}
                onClick={() => onStartNew(agent)}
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
  );
}

export interface PersistentAgentRowProps {
  thread: OrrenPersistentAgentThread;
  isActive: boolean;
  isBusy: boolean;
  showActions: boolean;
  readOnly: boolean;
  onOpenExisting: (thread: OrrenPersistentAgentThread) => void;
  onHide: (agentId: string) => void;
}

export function PersistentAgentRow({
  thread,
  isActive,
  isBusy,
  showActions,
  readOnly,
  onOpenExisting,
  onHide,
}: PersistentAgentRowProps) {
  const isRunning = thread.status === "running";
  const needsAttention =
    thread.status === "waiting_for_approval" ||
    thread.status === "waiting_for_input";

  return (
    <div
      className={cn(
        "orren-persistent-item-wrap",
        isActive && "orren-persistent-item-wrap-active"
      )}
    >
      <button
        type="button"
        disabled={isBusy}
        onClick={() => onOpenExisting(thread)}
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
            <span className="orren-agent-item-name">{thread.agentName}</span>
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
            {isRunning ? (
              "Working…"
            ) : needsAttention ? (
              "Waiting for you"
            ) : (
              <>
                <EnvironmentIcon
                  slug={thread.trackedEnvironmentSlug}
                  size={12}
                  spaced
                />
                {thread.trackedEnvironmentName} ·{" "}
                {formatRelativeTime(thread.lastMessageAt)}
              </>
            )}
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
              onHide(thread.agentId);
            }}
          >
            <EyeOff size={12} />
          </button>
        </div>
      )}
    </div>
  );
}

export interface PersistentComputerStatusBarProps {
  persistentComputer: OrrenUserComputerStatus;
  computerStateLabel: string;
  computerStateTone: "running" | "starting" | "sleeping";
  computerActive: boolean;
  computerActionBusy: boolean;
  readOnly: boolean;
  selectedId: string | null;
  onOpenComputer?: () => void;
  onPauseComputer: () => void;
  onWakeComputer: (agentId?: string) => void;
}

export function PersistentComputerStatusBar({
  persistentComputer,
  computerStateLabel,
  computerStateTone,
  computerActive,
  computerActionBusy,
  readOnly,
  selectedId,
  onOpenComputer,
  onPauseComputer,
  onWakeComputer,
}: PersistentComputerStatusBarProps) {
  const isTransitioning =
    computerActionBusy ||
    persistentComputer.sandboxStatus === "starting" ||
    persistentComputer.sandboxStatus === "resizing";

  return (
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
                onPauseComputer();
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
              disabled={isTransitioning}
              onClick={(e) => {
                e.stopPropagation();
                onWakeComputer(selectedId ?? undefined);
              }}
              className="orren-persistent-computer-btn"
              title="Wake shared computer"
            >
              {isTransitioning ? (
                <Loader2 size={12} className="orren-spin" />
              ) : (
                <Play size={12} />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
