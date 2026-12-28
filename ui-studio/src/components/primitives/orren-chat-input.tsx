"use client";

import React from "react";
import { cn } from "../../lib/utils";
import { OrrenLimitBanner } from "./orren-limit-banner";
import {
  ChatInputAttachments,
  ChatInputBanners,
} from "./parts/chat-input-banners";
import {
  ChatInputAgentPopover,
  ChatInputAgentTrigger,
  ChatInputSendActions,
} from "./parts/chat-input-controls";
import { useChatInputController } from "./parts/chat-input-hooks";

export interface OrrenChatInputProps {
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Override whether the @ agent switcher button/menu is shown in the composer. */
  showAgentPicker?: boolean;
  /** Optional inline pills/controls rendered beside the agent switcher in the composer footer. */
  controls?: React.ReactNode;
  /** Hide the floating message queue docked above the composer (useful when rendering <OrrenMessageQueue /> separately). */
  hideMessageQueue?: boolean;
  /** Hide the docked collapsible task plan tray above the composer (useful when rendering <OrrenTaskPlanTray /> separately). */
  hideTaskPlan?: boolean;
  /** Focus the composer textarea on mount and when switching sessions. */
  autoFocus?: boolean;
}

export function OrrenChatInput({
  className,
  placeholder,
  disabled = false,
  showAgentPicker,
  controls,
  hideMessageQueue = false,
  hideTaskPlan = false,
  autoFocus = false,
}: OrrenChatInputProps) {
  const c = useChatInputController({
    placeholder,
    disabled,
    showAgentPicker,
    autoFocus,
  });
  const { orren } = c;

  if (c.activeLimitInfo) {
    return (
      <div className={cn("orren-composer-wrap", className)}>
        {orren.renderLimitState ? (
          orren.renderLimitState(c.activeLimitInfo)
        ) : (
          <OrrenLimitBanner
            status={orren.endUserStatus}
            limitError={c.activeLimitInfo}
            limitUi={orren.config.limitUi}
            onCtaClick={orren.onLimitCtaClick}
          />
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void c.submitWithAction();
      }}
      onDragOver={(e) => {
        if (!c.canAttachFiles) return;
        e.preventDefault();
        c.setDraggingOver(true);
      }}
      onDragLeave={() => c.setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        c.setDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          void c.handleFiles(e.dataTransfer.files);
        }
      }}
      className={cn(
        "orren-composer-wrap",
        c.draggingOver && "orren-composer-dragging",
        className
      )}
    >
      <ChatInputBanners
        hasPendingApproval={c.hasPendingApproval}
        isArchived={c.isArchived}
        activeSession={orren.activeSession}
        readOnly={orren.readOnly}
        archiveEnabled={c.archiveEnabled}
        isUnarchiving={c.isUnarchiving}
        onUnarchive={(id) => void orren.unarchiveSession(id)}
        hideTaskPlan={hideTaskPlan}
        hideMessageQueue={hideMessageQueue}
        isEditingQueued={c.isEditingQueued}
        editingQueuedMessage={orren.editingQueuedMessage}
        editingIndex={c.editingIndex}
        queuePauseReason={orren.messageQueue.pauseReason}
        primarySubmitDisabled={c.primarySubmitDisabled}
        onCancelQueuedEdit={() => void c.handleCancelQueuedEdit()}
        onSaveQueuedEdit={() => void c.handleSaveQueuedEdit()}
        composerNotice={c.composerNotice}
        onDismissNotice={() => c.setComposerNotice(null)}
      />

      <ChatInputAttachments
        isEditingQueued={c.isEditingQueued}
        effectiveAttachmentsForEdit={c.effectiveAttachmentsForEdit}
        pendingAttachments={orren.pendingAttachments}
        imageAttachmentDisplay={orren.config.layout.imageAttachmentDisplay}
        onRemoveEditingAttachment={c.handleRemoveEditingAttachment}
        onRemovePendingAttachment={(id) => void orren.removeAttachment(id)}
        onOpenGallery={orren.openImageGallery}
      />

      <div className="orren-composer-relative" ref={c.menuContainerRef}>
        {c.agentPickerEnabled && c.agentMenuOpen && !c.isEditingQueued && (
          <ChatInputAgentPopover
            agents={c.filteredAgents}
            selectedAgentId={orren.selectedAgentId}
            showAvatars={orren.config.layout.showAvatars}
            onSelectAgent={(agent) => void c.handleSelectAgent(agent)}
          />
        )}

        <div
          className={cn(
            "orren-composer-box",
            c.isEditingQueued && "orren-composer-editing"
          )}
        >
          <textarea
            ref={c.textareaRef}
            rows={1}
            autoFocus={autoFocus}
            value={c.value}
            disabled={c.isDisabled || (c.isMidRunCompose && !c.canSubmitMidRun)}
            onChange={(e) => {
              c.handleTextChange(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={c.handleKeyDown}
            placeholder={c.effectivePlaceholder}
            className="orren-composer-textarea"
            data-testid="orren-chat-textarea"
          />

          <div className="orren-composer-footer">
            {!c.isEditingQueued && (c.agentPickerEnabled || controls) && (
              <div className="orren-composer-controls">
                {c.agentPickerEnabled && (
                  <ChatInputAgentTrigger
                    agentMenuOpen={c.agentMenuOpen}
                    disabled={c.isDisabled || orren.isRunning || orren.switchingAgent}
                    switchingAgent={orren.switchingAgent}
                    showAvatars={orren.config.layout.showAvatars}
                    selectedAgent={orren.selectedAgent}
                    onToggle={() => {
                      c.setMentionQuery("");
                      c.setAgentMenuOpen((v) => !v);
                    }}
                  />
                )}
                {controls}
              </div>
            )}

            <ChatInputSendActions
              allowFileUploads={orren.config.behavior.allowFileUploads}
              fileInputRef={c.fileInputRef}
              canAttachFiles={c.canAttachFiles}
              uploadingFile={orren.uploadingFile}
              onFilesSelected={(files) => void c.handleFiles(files)}
              isEditingQueued={c.isEditingQueued}
              onCancelQueuedEdit={() => void c.handleCancelQueuedEdit()}
              primarySubmitDisabled={c.primarySubmitDisabled}
              canCancel={c.canCancel}
              onCancel={() => void orren.cancel()}
              showSplitSendMenu={c.showSplitSendMenu}
              sendMenuRef={c.sendMenuRef}
              isSendMenuOpen={c.isSendMenuOpen}
              onToggleSendMenu={() => c.setSendMenuOpen((v) => !v)}
              steerBlockedByAttachments={c.steerBlockedByAttachments}
              oppositeMidRunAction={c.oppositeMidRunAction}
              oppositeActionLabel={c.oppositeActionLabel}
              altKeyLabel={c.altKeyLabel}
              onSelectAlternate={c.handleSelectAlternateFromMenu}
              primaryActionLabel={c.primaryActionLabel}
              effectiveMidRunDefault={c.effectiveMidRunDefault}
              midRun={c.midRun}
              isMidRunCompose={c.isMidRunCompose}
              willAppendToPausedQueue={c.willAppendToPausedQueue}
            />
          </div>
        </div>
      </div>

      {c.showHintBar && (
        <div className="orren-composer-hint">
          <span className="orren-composer-hint-text">
            Queue is paused · <kbd>Enter</kbd> appends to queue · Click{" "}
            <strong>Resume</strong> above to send
          </span>
        </div>
      )}
    </form>
  );
}
