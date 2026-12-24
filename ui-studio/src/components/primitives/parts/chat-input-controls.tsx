"use client";

import React from "react";
import type { RefObject } from "react";
import {
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  CornerDownLeft,
  ListPlus,
  Loader2,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import type {
  OrrenAgentInfo,
  OrrenDefaultMidRunBehavior,
} from "../../../types";
import type { ResolvedMidRunConfig } from "./chat-input-midrun";
import { cn } from "../../../lib/utils";

export interface ChatInputAgentPopoverProps {
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  showAvatars: boolean;
  onSelectAgent: (agent: OrrenAgentInfo) => void;
}

export function ChatInputAgentPopover({
  agents,
  selectedAgentId,
  showAvatars,
  onSelectAgent,
}: ChatInputAgentPopoverProps) {
  return (
    <div className="orren-at-popover" role="listbox" aria-label="Select agent">
      <div className="orren-at-popover-header">
        <span>Switch agent for next turn</span>
      </div>
      <div className="orren-at-popover-list">
        {agents.length === 0 ? (
          <div className="orren-at-empty">No matching agents</div>
        ) : (
          agents.map((agent) => {
            const active = agent._id === selectedAgentId;
            return (
              <button
                key={agent._id}
                type="button"
                role="option"
                aria-selected={active}
                className={cn(
                  "orren-at-option",
                  active && "orren-at-option-active"
                )}
                onClick={() => onSelectAgent(agent)}
              >
                {showAvatars ? (
                  <span className="orren-composer-agent-face" aria-hidden="true">
                    {agent.avatarUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={agent.avatarUrl} alt="" />
                    ) : (
                      <Bot size={13} />
                    )}
                  </span>
                ) : (
                  <Bot size={14} className="orren-at-option-icon" />
                )}
                <div className="orren-at-option-text">
                  <div className="orren-at-option-name">{agent.name}</div>
                  {(agent.description || agent.model) && (
                    <div className="orren-at-option-sub">
                      {agent.description || agent.model}
                    </div>
                  )}
                </div>
                {active && <Check size={13} className="orren-agent-item-check" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

export interface ChatInputAgentTriggerProps {
  agentMenuOpen: boolean;
  disabled: boolean;
  switchingAgent: boolean;
  showAvatars: boolean;
  selectedAgent: OrrenAgentInfo | null;
  onToggle: () => void;
}

export function ChatInputAgentTrigger({
  agentMenuOpen,
  disabled,
  switchingAgent,
  showAvatars,
  selectedAgent,
  onToggle,
}: ChatInputAgentTriggerProps) {
  return (
    <button
      type="button"
      className={cn(
        "orren-at-trigger-btn",
        agentMenuOpen && "orren-at-trigger-active"
      )}
      disabled={disabled}
      onClick={onToggle}
      title="Switch active agent (@)"
      aria-label="Switch active agent"
      aria-expanded={agentMenuOpen}
    >
      {showAvatars ? (
        <span className="orren-composer-agent-face" aria-hidden="true">
          {switchingAgent ? (
            <Loader2 size={13} className="orren-spin" />
          ) : selectedAgent?.avatarUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={selectedAgent.avatarUrl} alt="" />
          ) : (
            <Bot size={13} />
          )}
        </span>
      ) : switchingAgent ? (
        <Loader2 size={13} className="orren-spin" />
      ) : null}
      <span className="orren-at-trigger-name">
        {selectedAgent?.name || "Agent"}
      </span>
      <ChevronDown size={13} className="orren-at-trigger-chevron" />
    </button>
  );
}

interface ChatInputSplitSendMenuProps {
  sendMenuRef: RefObject<HTMLDivElement | null>;
  isSendMenuOpen: boolean;
  onToggleSendMenu: () => void;
  steerBlockedByAttachments: boolean;
  oppositeMidRunAction: OrrenDefaultMidRunBehavior;
  oppositeActionLabel: string;
  altKeyLabel: string;
  onSelectAlternate: () => void;
  primarySubmitDisabled: boolean;
  primaryActionLabel: string;
  effectiveMidRunDefault: OrrenDefaultMidRunBehavior;
  midRun: ResolvedMidRunConfig;
}

function ChatInputSplitSendMenu({
  sendMenuRef,
  isSendMenuOpen,
  onToggleSendMenu,
  steerBlockedByAttachments,
  oppositeMidRunAction,
  oppositeActionLabel,
  altKeyLabel,
  onSelectAlternate,
  primarySubmitDisabled,
  primaryActionLabel,
  effectiveMidRunDefault,
  midRun,
}: ChatInputSplitSendMenuProps) {
  return (
    <div className="orren-send-split-wrap" ref={sendMenuRef}>
      {isSendMenuOpen && (
        <div
          className="orren-send-menu"
          role="menu"
          aria-label="Send options while agent is responding"
        >
          <button
            type="button"
            role="menuitem"
            className="orren-send-menu-item"
            disabled={steerBlockedByAttachments}
            onClick={onSelectAlternate}
            title={
              steerBlockedByAttachments
                ? "Attachments can only be queued"
                : oppositeActionLabel
            }
          >
            <span className="orren-send-menu-item-label">
              {oppositeMidRunAction === "steer" ? (
                <CornerDownLeft size={13} />
              ) : (
                <ListPlus size={13} />
              )}
              <span>
                {oppositeMidRunAction === "steer" ? "Steer" : "Queue"}
              </span>
            </span>
            <kbd className="orren-send-menu-kbd">{altKeyLabel}</kbd>
          </button>
        </div>
      )}

      <div className="orren-send-split">
        <button
          type="submit"
          className="orren-send-split-main"
          disabled={primarySubmitDisabled}
          title={`${primaryActionLabel} (Enter)`}
          aria-label={primaryActionLabel}
        >
          {effectiveMidRunDefault === "queue" && midRun.allowMessageQueue ? (
            <ListPlus size={15} />
          ) : (
            <CornerDownLeft size={14} />
          )}
          <span>{effectiveMidRunDefault === "queue" ? "Queue" : "Steer"}</span>
        </button>
        <button
          type="button"
          className="orren-send-split-toggle"
          onClick={onToggleSendMenu}
          aria-label="Choose Queue or Steer"
          aria-haspopup="menu"
          aria-expanded={isSendMenuOpen}
          title="Switch between Queue and Steer"
        >
          <ChevronDown size={14} />
        </button>
      </div>
    </div>
  );
}

export interface ChatInputSendActionsProps {
  allowFileUploads: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  canAttachFiles: boolean;
  uploadingFile: boolean;
  onFilesSelected: (files: FileList) => void;
  isEditingQueued: boolean;
  onCancelQueuedEdit: () => void;
  primarySubmitDisabled: boolean;
  canCancel: boolean;
  onCancel: () => void;
  showSplitSendMenu: boolean;
  sendMenuRef: RefObject<HTMLDivElement | null>;
  isSendMenuOpen: boolean;
  onToggleSendMenu: () => void;
  steerBlockedByAttachments: boolean;
  oppositeMidRunAction: OrrenDefaultMidRunBehavior;
  oppositeActionLabel: string;
  altKeyLabel: string;
  onSelectAlternate: () => void;
  primaryActionLabel: string;
  effectiveMidRunDefault: OrrenDefaultMidRunBehavior;
  midRun: ResolvedMidRunConfig;
  isMidRunCompose: boolean;
  willAppendToPausedQueue: boolean;
}

export function ChatInputSendActions({
  allowFileUploads,
  fileInputRef,
  canAttachFiles,
  uploadingFile,
  onFilesSelected,
  isEditingQueued,
  onCancelQueuedEdit,
  primarySubmitDisabled,
  canCancel,
  onCancel,
  showSplitSendMenu,
  sendMenuRef,
  isSendMenuOpen,
  onToggleSendMenu,
  steerBlockedByAttachments,
  oppositeMidRunAction,
  oppositeActionLabel,
  altKeyLabel,
  onSelectAlternate,
  primaryActionLabel,
  effectiveMidRunDefault,
  midRun,
  isMidRunCompose,
  willAppendToPausedQueue,
}: ChatInputSendActionsProps) {
  return (
    <div className="orren-composer-actions">
      {allowFileUploads && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="orren-sr-only"
            onChange={(e) => {
              if (e.target.files?.length) {
                onFilesSelected(e.target.files);
              }
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="orren-composer-tool-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={!canAttachFiles || uploadingFile}
            title="Attach files"
            aria-label="Attach files"
          >
            {uploadingFile ? (
              <Loader2 size={17} className="orren-spin" />
            ) : (
              <Paperclip size={17} />
            )}
          </button>
        </>
      )}

      {isEditingQueued ? (
        <>
          <button
            type="button"
            className="orren-composer-secondary-btn"
            onClick={onCancelQueuedEdit}
            title="Cancel editing (Esc)"
            aria-label="Cancel editing queued message"
          >
            <X size={15} />
          </button>
          <button
            type="submit"
            className="orren-send-btn orren-send-btn-editing"
            disabled={primarySubmitDisabled}
            title="Save queued message (Enter)"
            aria-label="Save queued message"
          >
            <Check size={15} />
            <span className="orren-send-btn-label">Save</span>
          </button>
        </>
      ) : (
        <>
          {canCancel && (
            <button
              type="button"
              className="orren-stop-btn"
              onClick={onCancel}
              title="Stop agent"
              aria-label="Stop agent"
            >
              <Square size={12} fill="currentColor" />
            </button>
          )}

          {showSplitSendMenu ? (
            <ChatInputSplitSendMenu
              sendMenuRef={sendMenuRef}
              isSendMenuOpen={isSendMenuOpen}
              onToggleSendMenu={onToggleSendMenu}
              steerBlockedByAttachments={steerBlockedByAttachments}
              oppositeMidRunAction={oppositeMidRunAction}
              oppositeActionLabel={oppositeActionLabel}
              altKeyLabel={altKeyLabel}
              onSelectAlternate={onSelectAlternate}
              primarySubmitDisabled={primarySubmitDisabled}
              primaryActionLabel={primaryActionLabel}
              effectiveMidRunDefault={effectiveMidRunDefault}
              midRun={midRun}
            />
          ) : (
            <button
              type="submit"
              className="orren-send-btn"
              disabled={primarySubmitDisabled}
              title={primaryActionLabel}
              aria-label={primaryActionLabel}
              data-testid="orren-chat-send-btn"
            >
              {isMidRunCompose ? (
                effectiveMidRunDefault === "queue" &&
                midRun.allowMessageQueue ? (
                  <>
                    <ListPlus size={15} />
                    <span className="orren-send-btn-label">Queue</span>
                  </>
                ) : (
                  <>
                    <CornerDownLeft size={14} />
                    <span className="orren-send-btn-label">Steer</span>
                  </>
                )
              ) : willAppendToPausedQueue ? (
                <>
                  <ListPlus size={15} />
                  <span className="orren-send-btn-label">Queue</span>
                </>
              ) : (
                <>
                  <ArrowUp size={16} />
                  <span className="orren-send-btn-label">Send</span>
                </>
              )}
            </button>
          )}
        </>
      )}
    </div>
  );
}
