"use client";

import React, { useEffect, useRef } from "react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import { OrrenSessionHeader } from "../primitives/orren-session-header";
import { OrrenMessageList } from "../primitives/orren-message-list";
import { OrrenChatInput } from "../primitives/orren-chat-input";
import type { OrrenToolCallDescriptor } from "../primitives/orren-message-item";

export interface OrrenChatPanelProps {
  className?: string;
  headerBadgesSlot?: React.ReactNode;
  headerRightSlot?: React.ReactNode;
  onToggleSidebar?: () => void;
  showNewChatButton?: boolean;
  showFilesButton?: boolean;
  showAgentPicker?: boolean;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  emptyState?: React.ReactNode;
  autoFocus?: boolean;
}

export function OrrenChatPanel({
  className,
  headerBadgesSlot,
  headerRightSlot,
  onToggleSidebar,
  showNewChatButton = true,
  showFilesButton = true,
  showAgentPicker,
  renderToolCall,
  emptyState,
  autoFocus,
}: OrrenChatPanelProps) {
  const {
    config,
    persistentMode,
    persistentThreads,
    selectedAgentId,
    activeSessionId,
    selectSession,
  } = useOrren();

  const lastAutoSelectedPersistentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!persistentMode) {
      lastAutoSelectedPersistentRef.current = null;
      return;
    }
    const targetThread =
      (selectedAgentId
        ? persistentThreads.find((t) => t.agentId === selectedAgentId)
        : undefined) ?? persistentThreads[0];
    if (!targetThread) return;
    if (
      activeSessionId !== targetThread.sessionId &&
      lastAutoSelectedPersistentRef.current !== targetThread.sessionId
    ) {
      lastAutoSelectedPersistentRef.current = targetThread.sessionId;
      void selectSession(targetThread.sessionId);
    }
  }, [
    activeSessionId,
    persistentMode,
    persistentThreads,
    selectSession,
    selectedAgentId,
  ]);

  return (
    <div className={cn("orren-chat-panel", className)}>
      <OrrenSessionHeader
        onToggleSidebar={onToggleSidebar}
        badgesSlot={headerBadgesSlot}
        rightSlot={headerRightSlot}
        showNewChatButton={persistentMode ? false : showNewChatButton}
        showArchiveButton={persistentMode ? false : undefined}
        showFilesButton={showFilesButton}
      />
      <OrrenMessageList
        renderToolCall={renderToolCall}
        emptyState={emptyState}
      />
      <OrrenChatInput showAgentPicker={showAgentPicker} autoFocus={autoFocus} />
      {config.layout.showPoweredBy && (
        <div className="orren-powered-by">
          <span>Powered by</span>
          <a
            href="https://orren.sh"
            target="_blank"
            rel="noopener noreferrer"
            className="orren-powered-by-link"
          >
            Orren.sh
          </a>
        </div>
      )}
    </div>
  );
}
