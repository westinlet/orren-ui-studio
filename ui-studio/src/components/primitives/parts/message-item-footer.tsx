"use client";

import React from "react";
import type { OrrenBehaviorConfig } from "../../../types";
import { cn } from "../../../lib/utils";
import { MessageCopy } from "../orren-markdown";
import { OrrenTokenBadge } from "../orren-token-badge";
import { OrrenMessageFeedbackBar } from "../orren-message-feedback-bar";

export interface MessageItemFooterProps {
  isUser: boolean;
  isBubble: boolean;
  isStreaming: boolean;
  content?: string;
  hasVisibleTools: boolean;
  feedbackStepId?: string;
  behavior: OrrenBehaviorConfig;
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
}

export function MessageItemFooter({
  isUser,
  isBubble,
  isStreaming,
  content,
  hasVisibleTools,
  feedbackStepId,
  behavior,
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
}: MessageItemFooterProps) {
  if (isUser) {
    if (!content || !(behavior.allowMessageCopy ?? true)) return null;
    return (
      <div
        className={cn(
          "orren-msg-footer",
          isBubble && "orren-msg-footer-right"
        )}
        data-slot="message-actions"
      >
        <MessageCopy text={content} label="Copy message" />
      </div>
    );
  }

  return (
    <div className="orren-msg-footer" data-slot="message-actions">
      {isStreaming ? (
        content || hasVisibleTools ? (
          <span className="orren-generating" role="status">
            <span className="orren-generating-dot" aria-hidden="true" />
            <span className="orren-generating-text">
              {content ? "Writing" : "Working"}
            </span>
            <span className="orren-generating-ellipsis" aria-hidden="true">
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
          </span>
        ) : null
      ) : (
        <>
          {content && (behavior.allowMessageCopy ?? true) && (
            <MessageCopy text={content} />
          )}
          {behavior.allowMessageFeedback && feedbackStepId && (
            <OrrenMessageFeedbackBar stepId={feedbackStepId} />
          )}
          {(behavior.showMessageTokenUsage ?? true) && (
            <OrrenTokenBadge
              mode={behavior.tokenUsageDisplay}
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
          )}
        </>
      )}
    </div>
  );
}
