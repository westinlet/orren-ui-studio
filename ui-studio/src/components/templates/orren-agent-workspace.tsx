"use client";

import React, { useState } from "react";
import { History, Plus, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import { OrrenAgentList } from "../primitives/orren-agent-list";
import { OrrenSessionList } from "../primitives/orren-session-list";
import { OrrenChatPanel } from "./orren-chat-panel";

import { OrrenChatStart, type OrrenChatStartProps } from "../primitives/orren-chat-start";

export interface OrrenAgentWorkspaceProps {
  start?: OrrenChatStartProps;
  composerControls?: React.ReactNode;
  sidebarAction?: React.ReactNode;
  headerBadgesSlot?: React.ReactNode;
  headerRightSlot?: React.ReactNode;
  onNewChat?: () => void;
  className?: string;
  sidebarTitle?: string;
  agentsTitle?: string;
  autoFocus?: boolean;
}

export function OrrenAgentWorkspace({
  className, start, composerControls, sidebarAction, headerBadgesSlot, headerRightSlot, onNewChat,
  sidebarTitle = "Conversations",
  agentsTitle = "Agents",
  autoFocus,
}: OrrenAgentWorkspaceProps) {
  const { config, agents, activeSessionId, beginDraft, readOnly, persistentMode } = useOrren();
  const centered = config.layout.centeredStart && !persistentMode;
  const composing = centered && !readOnly && !activeSessionId;
  const [revision, setRevision] = useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const selectionMode = config.behavior.agentSelectionMode ?? "input";
  const showAgentPanel =
    Boolean(config.behavior.allowAgentSelection) &&
    (selectionMode === "panel" || selectionMode === "both") &&
    agents.length > 0;

  function startDraft() {
    beginDraft();
    setRevision(r => r + 1);
    setMobileSidebarOpen(false);
    onNewChat?.();
  }

  return (
    <div className={cn("orren-workspace", centered && "orren-guide", className)}>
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

        {centered && (!readOnly || sidebarAction) && (
          <div className="orren-guide-heading">
            {sidebarAction && <div>{sidebarAction}</div>}
            {!readOnly && (
              <button
                type="button"
                data-testid="chat-new-session-btn"
                onClick={startDraft}
              >
                <Plus size={17} /> New chat
              </button>
            )}
          </div>
        )}

        {showAgentPanel && (
          <div className="orren-workspace-agents-section">
            <OrrenAgentList
              title={agentsTitle}
              showSearch={false}
              onSelectAgent={() => setMobileSidebarOpen(false)}
            />
          </div>
        )}

        <div className="orren-workspace-sessions-section">
          <OrrenSessionList
            title={sidebarTitle}
            hideNewButton={centered}
            onSelectSession={() => setMobileSidebarOpen(false)}
          />
        </div>
      </div>

      {mobileSidebarOpen && (
        <div
          className="orren-mobile-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <div className="orren-workspace-main">
        {centered && <div className="orren-guide-mobile">
          <button type="button" className="orren-subtle-btn" aria-expanded={mobileSidebarOpen}
            onClick={() => setMobileSidebarOpen(true)}><History size={16} /> History</button>
          {!composing && !readOnly && <button type="button" className="orren-subtle-btn" onClick={startDraft}>
            <Plus size={16} /> New chat
          </button>}
        </div>}
        {composing ? <>
          <OrrenChatStart key={revision} {...start} autoFocus={start?.autoFocus ?? autoFocus} />
          {config.layout.showPoweredBy && <div className="orren-powered-by">Powered by <a href="https://orren.so" target="_blank" rel="noopener noreferrer">Orren</a></div>}
        </> : <OrrenChatPanel
          headerBadgesSlot={headerBadgesSlot}
          headerRightSlot={headerRightSlot}
          composerControls={composerControls}
          onToggleSidebar={centered ? undefined : () => setMobileSidebarOpen((v) => !v)}
          showNewChatButton={false}
          autoFocus={autoFocus}
        />}
      </div>
    </div>
  );
}
