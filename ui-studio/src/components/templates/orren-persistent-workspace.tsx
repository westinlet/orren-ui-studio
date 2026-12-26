"use client";

import React, { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { shouldRunPersistentAutoSelect } from "../../lib/session-lifecycle-guards";
import { cn } from "../../lib/utils";
import { OrrenChatInput } from "../primitives/orren-chat-input";
import { OrrenComputerViewer } from "../primitives/orren-computer-viewer";
import { OrrenMessageList } from "../primitives/orren-message-list";
import { OrrenPersistentAgentList } from "../primitives/orren-persistent-agent-list";
import { OrrenPersistentHeader } from "../primitives/orren-persistent-header";
import { OrrenArtifactLayout } from "./orren-artifact-layout";

export interface OrrenPersistentWorkspaceProps {
  className?: string;
  agentsTitle?: string;
  /** Hide the built-in left agent list when hosted inside an outer sidebar (e.g. Orren dashboard). */
  hideSidebar?: boolean;
  /** Hide the built-in top session header when mounting <OrrenPersistentHeader /> in an outer app topbar. */
  hideHeader?: boolean;
  /** Pin a specific agentId to open automatically when mounted. */
  activeAgentId?: string | null;
}

export function OrrenPersistentWorkspace({
  className,
  agentsTitle = "Agents",
  hideSidebar = false,
  hideHeader = false,
  activeAgentId,
}: OrrenPersistentWorkspaceProps) {
  const {
    client,
    mode,
    hasLiveCredentials,
    persistentThreads,
    activePersistentThread,
    activeSessionId,
    selectSession,
    openPersistentAgent,
    computerViewerOpen,
    setComputerViewerOpen,
  } = useOrren();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const lastRequestedSessionRef = useRef<string | null>(null);
  const lastOpenedAgentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeSessionId) {
      lastRequestedSessionRef.current = null;
      lastOpenedAgentRef.current = null;
    }
  }, [activeSessionId]);

  useEffect(() => {
    lastRequestedSessionRef.current = null;
    lastOpenedAgentRef.current = null;
  }, [client]);

  useEffect(() => {
    if (!shouldRunPersistentAutoSelect({ mode, hasLiveCredentials })) return;
    if (activeAgentId) {
      const existingThread = persistentThreads.find(
        (t) => t.agentId === activeAgentId
      );
      if (existingThread) {
        if (
          activeSessionId !== existingThread.sessionId &&
          lastRequestedSessionRef.current !== existingThread.sessionId
        ) {
          lastRequestedSessionRef.current = existingThread.sessionId;
          void selectSession(existingThread.sessionId);
        }
        return;
      }
      if (lastOpenedAgentRef.current !== activeAgentId) {
        lastOpenedAgentRef.current = activeAgentId;
        void openPersistentAgent(activeAgentId);
      }
      return;
    }

    if (persistentThreads.length > 0) {
      const target = activePersistentThread ?? persistentThreads[0]!;
      if (
        activeSessionId !== target.sessionId &&
        lastRequestedSessionRef.current !== target.sessionId
      ) {
        lastRequestedSessionRef.current = target.sessionId;
        void selectSession(target.sessionId);
      }
    }
  }, [
    mode,
    hasLiveCredentials,
    activeAgentId,
    activePersistentThread,
    activeSessionId,
    openPersistentAgent,
    persistentThreads,
    selectSession,
  ]);

  const activeThread = activePersistentThread;

  return (
    <div
      className={cn(
        "orren-workspace orren-persistent-workspace",
        hideSidebar && "orren-persistent-workspace-nosidebar",
        className
      )}
    >
      {!hideSidebar && (
        <>
          <div
            className={cn(
              "orren-workspace-sidebar",
              mobileSidebarOpen && "orren-workspace-sidebar-open"
            )}
          >
            <div className="orren-mobile-sidebar-close">
              <button
                type="button"
                className="orren-icon-btn"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={16} />
              </button>
            </div>
            <OrrenPersistentAgentList
              title={agentsTitle}
              activeAgentId={activeThread?.agentId ?? activeAgentId}
              onSelectAgent={() => setMobileSidebarOpen(false)}
              onStartAgent={() => setMobileSidebarOpen(false)}
            />
          </div>

          {mobileSidebarOpen && (
            <div
              className="orren-mobile-backdrop"
              onClick={() => setMobileSidebarOpen(false)}
            />
          )}
        </>
      )}

      <div className="orren-workspace-main">
        {activeThread ? (
          <OrrenArtifactLayout composer={<OrrenChatInput />}>
            {!hideHeader && (
              <OrrenPersistentHeader
                onToggleSidebar={
                  hideSidebar ? undefined : () => setMobileSidebarOpen((v) => !v)
                }
              />
            )}
            {computerViewerOpen && activeThread.computerEnabled && (
              <div className="orren-persistent-viewer-dock">
                <OrrenComputerViewer
                  agentId={activeThread.agentId}
                  agentName={activeThread.agentName}
                  displayNumber={activeThread.displayNumber}
                  onClose={() => setComputerViewerOpen(false)}
                />
              </div>
            )}
            <OrrenMessageList />
          </OrrenArtifactLayout>
        ) : (
          <div className="orren-persistent-empty-main">
            <Sparkles size={24} />
            <strong>Select or start a persistent agent</strong>
            <p>
              Each agent maintains one continuous conversation and gets its own
              virtual display on your shared computer.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
