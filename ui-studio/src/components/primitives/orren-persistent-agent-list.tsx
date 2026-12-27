"use client";

import React, { useMemo, useRef, useState } from "react";
import { Loader2, Plus, Sparkles, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type {
  OrrenPersistentAgentThread,
  OrrenPersistentAvailableAgent,
} from "../../types";
import { cn } from "../../lib/utils";
import {
  getComputerDisplayState,
  PersistentAgentPicker,
  PersistentAgentRail,
  PersistentAgentRow,
  PersistentComputerStatusBar,
} from "./parts/orren-persistent-agent-list-parts";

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

function useScopedPickerState(authIdentityKey: string) {
  const [pickerState, setPickerState] = useState<{
    authIdentityKey: string;
    open: boolean;
    query: string;
  }>(() => ({ authIdentityKey, open: false, query: "" }));
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  const isCurrentPickerScope = pickerState.authIdentityKey === authIdentityKey;
  const pickerOpen = isCurrentPickerScope && pickerState.open;
  const pickerQuery = isCurrentPickerScope ? pickerState.query : "";

  const setPickerOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setPickerState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const inScope = prev.authIdentityKey === currentIdentity;
      const currentOpen = inScope && prev.open;
      const resolved = typeof next === "function" ? next(currentOpen) : next;
      return {
        authIdentityKey: currentIdentity,
        open: resolved,
        query: inScope ? prev.query : "",
      };
    });
  };

  const setPickerQuery = (next: string | ((prev: string) => string)) => {
    setPickerState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const inScope = prev.authIdentityKey === currentIdentity;
      const currentQuery = inScope ? prev.query : "";
      const resolved = typeof next === "function" ? next(currentQuery) : next;
      return {
        authIdentityKey: currentIdentity,
        open: inScope && prev.open,
        query: resolved,
      };
    });
  };

  return { pickerOpen, setPickerOpen, pickerQuery, setPickerQuery };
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
    authIdentityKey,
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

  const { pickerOpen, setPickerOpen, pickerQuery, setPickerQuery } =
    useScopedPickerState(authIdentityKey);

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

  const { label: computerStateLabel, tone: computerStateTone } =
    getComputerDisplayState(persistentComputer.sandboxStatus);

  if (collapsed) {
    return (
      <PersistentAgentRail
        className={className}
        compact={compact}
        threads={persistentThreads}
        availableAgents={availablePersistentAgents}
        selectedId={selectedId}
        openingAgentId={openingPersistentAgentId}
        readOnly={readOnly}
        showComputerStatus={showComputerStatus}
        computerActive={computerActive}
        computerStateLabel={computerStateLabel}
        computerStateTone={computerStateTone}
        computerTypeName={persistentComputer.computerTypeName}
        onOpenExisting={(thread) => void handleOpenExisting(thread)}
        onAddClick={() => {
          onRequestExpand?.();
          setPickerOpen(true);
        }}
        onOpenComputer={onOpenComputer}
      />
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
        <PersistentAgentPicker
          availableAgents={availablePersistentAgents}
          filteredAvailable={filteredAvailable}
          pickerQuery={pickerQuery}
          openingAgentId={openingPersistentAgentId}
          onQueryChange={setPickerQuery}
          onClose={() => setPickerOpen(false)}
          onStartNew={(agent) => void handleStartNew(agent)}
        />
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
          persistentThreads.map((thread) => (
            <PersistentAgentRow
              key={thread.threadId}
              thread={thread}
              isActive={thread.agentId === selectedId}
              isBusy={openingPersistentAgentId === thread.agentId}
              showActions={showActions}
              readOnly={readOnly}
              onOpenExisting={(t) => void handleOpenExisting(t)}
              onHide={(id) => void hidePersistentAgent(id)}
            />
          ))
        )}
      </div>

      {showComputerStatus && (
        <PersistentComputerStatusBar
          persistentComputer={persistentComputer}
          computerStateLabel={computerStateLabel}
          computerStateTone={computerStateTone}
          computerActive={computerActive}
          computerActionBusy={computerActionBusy}
          readOnly={readOnly}
          selectedId={selectedId}
          onOpenComputer={onOpenComputer}
          onPauseComputer={() => void pauseComputer()}
          onWakeComputer={(id) => void wakeComputer(id)}
        />
      )}
    </aside>
  );
}
