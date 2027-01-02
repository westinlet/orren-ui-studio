"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type {
  OrrenBehaviorConfig,
  OrrenDatabaseMetadataIndex,
  OrrenLayoutConfig,
  OrrenLiveToolCall,
  OrrenStepAttachment,
} from "../../types";
import { cn, formatTime, getInitials } from "../../lib/utils";
import { useOptionalOrren } from "../../context/orren-provider";
import { OrrenMarkdown } from "./orren-markdown";
import { OrrenReasoningBlock } from "./orren-reasoning-block";
import { OrrenMessageAttachments } from "./orren-image-gallery";
import { SubagentHandoffPill } from "./parts/message-item-subagent";
import {
  buildVisibleToolNodes,
  mapLiveToolsToDescriptors,
} from "./parts/message-item-tools";
import { MessageItemFooter } from "./parts/message-item-footer";
import type {
  OrrenHandoffMeta,
  OrrenNestedSubagentStep,
  OrrenToolCallDescriptor,
} from "./parts/message-item-types";

export type {
  OrrenHandoffMeta,
  OrrenNestedSubagentStep,
  OrrenToolCallDescriptor,
};

export interface OrrenMessageItemProps {
  role: "user" | "assistant";
  senderName: string;
  avatarUrl?: string;
  content?: string;
  reasoning?: string;
  tools?: OrrenToolCallDescriptor[];
  liveTools?: OrrenLiveToolCall[];
  handoffMeta?: OrrenHandoffMeta;
  attachments?: OrrenStepAttachment[];
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  totalCostUsd?: number;
  uncachedInputCostUsd?: number;
  cachedInputCostUsd?: number;
  cacheWriteCostUsd?: number;
  outputCostUsd?: number;
  costSource?: "provider" | "custom" | "catalog" | "unpriced";
  timestamp?: number;
  isStreaming?: boolean;
  isSteer?: boolean;
  /** Canonical assistant message stepId used to anchor per-message feedback. */
  feedbackStepId?: string;
  layout: OrrenLayoutConfig;
  behavior: OrrenBehaviorConfig;
  /** Optional session-wide database/table name lookup built from prior tool calls. */
  databaseMetadata?: OrrenDatabaseMetadataIndex;
  /** Optional custom tool call renderer (return null/undefined to fall back to default card). */
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  /** Optional custom tool approval card renderer (return null/undefined to fall back to default card). */
  renderToolApprovalCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  /** Optional custom user question card renderer (return null/undefined to fall back to default card). */
  renderUserQuestionCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  /** Optional custom feedback card renderer (return null/undefined to fall back to default card). */
  renderFeedbackCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  /** Optional custom generated images card renderer (return null/undefined to fall back to default card). */
  renderGeneratedImages?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  className?: string;
}

export function OrrenMessageItem({
  role,
  senderName,
  avatarUrl,
  content,
  reasoning,
  tools,
  liveTools,
  handoffMeta,
  attachments,
  inputTokens,
  cachedInputTokens,
  outputTokens,
  totalTokens,
  totalCostUsd,
  uncachedInputCostUsd,
  cachedInputCostUsd,
  cacheWriteCostUsd,
  outputCostUsd,
  costSource,
  timestamp,
  isStreaming = false,
  isSteer = false,
  feedbackStepId,
  layout,
  behavior,
  databaseMetadata,
  renderToolCall,
  renderToolApprovalCard,
  renderUserQuestionCard,
  renderFeedbackCard,
  renderGeneratedImages,
  className,
}: OrrenMessageItemProps) {
  const isUser = role === "user";
  const styleMode = isUser ? layout.userMessageStyle : layout.agentMessageStyle;
  const isBubble = styleMode === "bubble";
  const allTools = mapLiveToolsToDescriptors(tools, liveTools);
  const orrenCtx = useOptionalOrren();
  const subagentDisplay = behavior.subagentDisplay ?? "hidden";

  const visibleToolNodes = isUser
    ? []
    : buildVisibleToolNodes({
        allTools,
        behavior,
        subagentDisplay,
        shouldGroupTools: behavior.groupToolCalls !== false,
        orrenCtx,
        databaseMetadata,
        renderToolCall,
        renderToolApprovalCard,
        renderUserQuestionCard,
        renderFeedbackCard,
        renderGeneratedImages,
      });

  return (
    <div
      data-slot="message"
      data-status={isStreaming ? "streaming" : "complete"}
      className={cn(
        "orren-msg-row",
        isUser ? "orren-msg-row-user" : "orren-msg-row-agent",
        isBubble ? "orren-msg-style-bubble" : "orren-msg-style-flat",
        className
      )}
    >
      {layout.showAvatars && (
        <div
          className={cn(
            "orren-avatar",
            isUser ? "orren-avatar-user" : "orren-avatar-agent"
          )}
          aria-hidden="true"
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={senderName} className="orren-avatar-img" />
          ) : isUser ? (
            <span>{getInitials(senderName, "U")}</span>
          ) : (
            <Sparkles size={14} />
          )}
        </div>
      )}

      <div
        className={cn(
          "orren-msg-column",
          isUser && isBubble && "orren-msg-column-user-bubble"
        )}
      >
        {(layout.showSenderNames || layout.showTimestamps || isSteer) && (
          <div
            className={cn(
              "orren-msg-meta",
              isUser && isBubble && "orren-msg-meta-right"
            )}
          >
            {layout.showSenderNames && (
              <span className="orren-msg-sender">{senderName}</span>
            )}
            {isSteer && <span className="orren-steer-pill">Steer</span>}
            {layout.showTimestamps && timestamp && (
              <span className="orren-msg-time">{formatTime(timestamp)}</span>
            )}
          </div>
        )}

        <div
          className={cn(
            "orren-msg-surface",
            isUser && isBubble && "orren-bubble-user",
            !isUser && isBubble && "orren-bubble-agent",
            !isBubble && "orren-flat-surface"
          )}
        >
          {!isUser && handoffMeta && subagentDisplay !== "hidden" && (
            <SubagentHandoffPill
              handoffMeta={handoffMeta}
              subagentDisplay={subagentDisplay}
            />
          )}

          {!isUser && reasoning && (
            <OrrenReasoningBlock
              content={reasoning}
              display={behavior.reasoningDisplay}
              streaming={
                isStreaming && !content && !allTools.some((tool) => tool.done === false)
              }
            />
          )}

          {visibleToolNodes.length > 0 && (
            <div className="orren-tools-stack">{visibleToolNodes}</div>
          )}

          {attachments && attachments.length > 0 && (
            <OrrenMessageAttachments
              attachments={attachments}
              showImageThumbnails={layout.imageAttachmentDisplay === "thumbnails"}
            />
          )}

          {content ? (
            isUser ? (
              <OrrenMarkdown content={content} className="orren-md-user" />
            ) : (
              <OrrenMarkdown content={content} streaming={isStreaming} />
            )
          ) : isStreaming &&
            !(reasoning && behavior.reasoningDisplay !== "hidden") &&
            visibleToolNodes.length === 0 ? (
            <div className="orren-typing-dots" aria-label="Agent is responding">
              <span />
              <span />
              <span />
            </div>
          ) : null}
        </div>

        <MessageItemFooter
          isUser={isUser}
          isBubble={isBubble}
          isStreaming={isStreaming}
          content={content}
          hasVisibleTools={visibleToolNodes.length > 0}
          feedbackStepId={feedbackStepId}
          behavior={behavior}
          inputTokens={inputTokens}
          cachedInputTokens={cachedInputTokens}
          outputTokens={outputTokens}
          totalTokens={totalTokens}
          totalCostUsd={totalCostUsd}
          uncachedInputCostUsd={uncachedInputCostUsd}
          cachedInputCostUsd={cachedInputCostUsd}
          cacheWriteCostUsd={cacheWriteCostUsd}
          outputCostUsd={outputCostUsd}
          costSource={costSource}
        />
      </div>
    </div>
  );
}
