"use client";

import React, { useEffect, useRef } from "react";
import { useOrren } from "../../context/orren-provider";
import { shouldRunPersistentAutoSelect } from "../../lib/session-lifecycle-guards";
import { OrrenSessionHeader } from "../primitives/orren-session-header";
import {
  OrrenMessageList,
  type OrrenSystemEventDescriptor,
} from "../primitives/orren-message-list";
import { OrrenChatInput } from "../primitives/orren-chat-input";
import { OrrenArtifactLayout } from "./orren-artifact-layout";
import type { OrrenToolCallDescriptor } from "../primitives/orren-message-item";

export interface OrrenChatPanelProps {
  className?: string;
  headerBadgesSlot?: React.ReactNode;
  headerRightSlot?: React.ReactNode;
  composerControls?: React.ReactNode;
  onToggleSidebar?: () => void;
  showNewChatButton?: boolean;
  showFilesButton?: boolean;
  showAgentPicker?: boolean;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderSystemEvent?: (event: OrrenSystemEventDescriptor) => React.ReactNode;
  emptyState?: React.ReactNode;
  autoFocus?: boolean;
}

export function OrrenChatPanel({
  className,
  headerBadgesSlot,
  headerRightSlot,
  composerControls,
  onToggleSidebar,
  showNewChatButton = true,
  showFilesButton = true,
  showAgentPicker,
  renderToolCall,
  renderSystemEvent,
  emptyState,
  autoFocus,
}: OrrenChatPanelProps) {
  const {
    mode,
    hasLiveCredentials,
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
    if (
      !shouldRunPersistentAutoSelect({
        mode,
        persistentMode,
        hasLiveCredentials,
      })
    ) {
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
    mode,
    hasLiveCredentials,
    activeSessionId,
    persistentMode,
    persistentThreads,
    selectSession,
    selectedAgentId,
  ]);

  return (
    <OrrenArtifactLayout
      className={className}
      composer={
        <OrrenChatInput
          showAgentPicker={showAgentPicker}
          controls={composerControls}
          autoFocus={autoFocus}
        />
      }
      footer={
        config.layout.showPoweredBy && (
          <div className="orren-powered-by">
            <span>Powered by</span>
            <a
              href="https://orren.so"
              target="_blank"
              rel="noopener noreferrer"
              className="orren-powered-by-link"
            >
              Orren
            </a>
          </div>
        )
      }
    >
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
        renderSystemEvent={renderSystemEvent}
        emptyState={emptyState}
      />
    </OrrenArtifactLayout>
  );
}
