"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, Layers, Loader2, Sparkles, X } from "lucide-react";
import { isPendingToolApproval } from "@westinlet/orren-core";
import { useOrren } from "../../context/orren-provider";
import {
  buildDatabaseMetadataIndex,
  collectTurnDatabaseCards,
  parseArtifactToolResult,
  parseFeedbackRequestToolResult,
  parseFeedbackSubmittedToolResult,
  parseMcpConnectToolResult,
  type OrrenDatabaseMetadataIndex,
  type OrrenStep,
} from "../../types";
import { syncTranscriptScroll, type TranscriptPosition } from "../../lib/transcript-scroll";
import { cn, formatTokens } from "../../lib/utils";
import {
  OrrenMessageItem,
  type OrrenHandoffMeta,
  type OrrenNestedSubagentStep,
  type OrrenToolCallDescriptor,
} from "./orren-message-item";
import { parseGeneratedImagesToolResult } from "./orren-generated-image-card";

type GroupedTimelineItem =
  | {
      type: "user";
      id: string;
      content: string;
      isSteer: boolean;
      attachments?: OrrenStep["attachments"];
      timestamp: number;
    }
  | {
      type: "assistant";
      id: string;
      feedbackStepId?: string;
      agentName?: string;
      handoffMeta?: OrrenHandoffMeta;
      reasoningParts: string[];
      tools: OrrenToolCallDescriptor[];
      contentParts: string[];
      inputTokens: number;
      cachedInputTokens: number;
      outputTokens: number;
      totalTokens: number;
      hasCost: boolean;
      totalCostUsd: number;
      uncachedInputCostUsd: number;
      cachedInputCostUsd: number;
      cacheWriteCostUsd: number;
      outputCostUsd: number;
      costSource?: "provider" | "custom" | "catalog" | "unpriced";
      timestamp: number;
    }
  | {
      type: "compaction";
      id: string;
      summary: string;
      tokensBefore?: number;
      tokensAfter?: number;
      reason?: string;
      totalCostUsd?: number;
      timestamp: number;
    }
  | {
      type: "system";
      id: string;
      content: string;
      timestamp: number;
    };

function groupStepsIntoTurns(steps: OrrenStep[]): GroupedTimelineItem[] {
  const items: GroupedTimelineItem[] = [];
  let currentAssistant: Extract<GroupedTimelineItem, { type: "assistant" }> | null =
    null;

  // Group nested subagent execution steps under their parent `call_subagent` toolCallId
  const nestedByParentToolCallId = new Map<string, OrrenNestedSubagentStep[]>();
  for (const step of steps) {
    if (!step.parentToolCallId) continue;
    if (step.kind !== "thinking" && step.kind !== "tool_call") continue;
    const list = nestedByParentToolCallId.get(step.parentToolCallId) ?? [];
    list.push({
      id: step._id,
      kind: step.kind,
      toolName: step.toolName,
      args: step.toolArgs,
      result: step.toolResult,
      content: step.content,
      isError: step.isError ?? step.toolIsError,
      durationMs: step.durationMs,
    });
    nestedByParentToolCallId.set(step.parentToolCallId, list);
  }

  const flushAssistant = () => {
    if (currentAssistant) {
      items.push(currentAssistant);
      currentAssistant = null;
    }
  };

  for (const step of steps) {
    if (step.parentToolCallId) continue;
    if (step.kind === "user_message" || step.kind === "steer_message") {
      flushAssistant();
      items.push({
        type: "user",
        id: step._id,
        content: step.content || "",
        isSteer: step.kind === "steer_message",
        attachments: step.attachments,
        timestamp: step.createdAt,
      });
    } else if (step.kind === "compaction") {
      flushAssistant();
      items.push({
        type: "compaction",
        id: step._id,
        summary: step.content || "Context compacted.",
        tokensBefore: step.tokensBefore,
        tokensAfter: step.tokensAfter,
        reason: step.compactionReason,
        totalCostUsd: step.totalCostUsd,
        timestamp: step.createdAt,
      });
    } else if (step.kind === "system_event") {
      flushAssistant();
      const content = step.content || "";
      if (/^Switched active agent to\b/i.test(content)) {
        continue;
      }
      items.push({
        type: "system",
        id: step._id,
        content,
        timestamp: step.createdAt,
      });
    } else {
      if (
        currentAssistant &&
        step.agentName &&
        currentAssistant.agentName &&
        step.agentName !== currentAssistant.agentName
      ) {
        flushAssistant();
      }
      if (!currentAssistant) {
        currentAssistant = {
          type: "assistant",
          id: step._id,
          feedbackStepId: step._id,
          agentName: step.agentName,
          reasoningParts: [],
          tools: [],
          contentParts: [],
          inputTokens: 0,
          cachedInputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          hasCost: false,
          totalCostUsd: 0,
          uncachedInputCostUsd: 0,
          cachedInputCostUsd: 0,
          cacheWriteCostUsd: 0,
          outputCostUsd: 0,
          timestamp: step.createdAt,
        };
      }
      if (!currentAssistant.agentName && step.agentName) {
        currentAssistant.agentName = step.agentName;
      }
      if (
        step.delegationMode === "handoff" &&
        step.kind !== "tool_call" &&
        (step.delegatedAgentName || step.agentName)
      ) {
        currentAssistant.handoffMeta = {
          agentName: step.delegatedAgentName || step.agentName || "Specialist",
          alias: step.subagentAlias,
          versionNumber: step.delegatedVersionNumber,
          model: step.delegatedModel || step.model,
          reason: step.delegationReason,
        };
      }
      if (step.kind === "thinking" && step.content) {
        currentAssistant.reasoningParts.push(step.content);
      } else if (step.kind === "tool_call") {
        const callId = step.toolCallId || step._id;
        currentAssistant.tools.push({
          toolCallId: callId,
          toolName: step.toolName || "tool",
          args: step.toolArgs,
          result: step.toolResult,
          isError: step.isError ?? step.toolIsError,
          durationMs: step.durationMs,
          createdAt: step.createdAt,
          done:
            step.approvalStatus === "pending" ||
            step.questionStatus === "pending" ||
            (step.approvalStatus === "approved" && step.toolResult === undefined)
              ? false
              : true,
          approvalId: step.approvalId,
          approvalStatus: step.approvalStatus,
          approvalScope: step.approvalScope,
          approvalReason: step.approvalReason,
          approvalResolution: step.approvalResolution,
          questionId: step.questionId,
          questionStatus: step.questionStatus,
          feedbackRequestId: step.feedbackRequestId,
          mcpServerId: step.mcpServerId,
          mcpServerName: step.mcpServerName,
          delegationMode: step.delegationMode,
          delegationDepth: step.delegationDepth,
          subagentAlias: step.subagentAlias,
          delegatedAgentId: step.delegatedAgentId,
          delegatedAgentName: step.delegatedAgentName,
          delegatedVersionNumber: step.delegatedVersionNumber,
          delegatedModel: step.delegatedModel,
          delegationReason: step.delegationReason,
          delegatedTokens: step.delegatedTokens,
          delegatedCostUsd: step.delegatedCostUsd,
          nestedSteps: nestedByParentToolCallId.get(callId),
        });
      } else if (step.kind === "assistant_text" && step.content) {
        currentAssistant.contentParts.push(step.content);
        currentAssistant.feedbackStepId = step._id;
      }
      currentAssistant.inputTokens += step.inputTokens ?? 0;
      currentAssistant.cachedInputTokens += step.cachedInputTokens ?? 0;
      currentAssistant.outputTokens += step.outputTokens ?? 0;
      currentAssistant.totalTokens +=
        step.totalTokens ?? (step.inputTokens ?? 0) + (step.outputTokens ?? 0);
      if (typeof step.totalCostUsd === "number") {
        currentAssistant.hasCost = true;
        currentAssistant.totalCostUsd += step.totalCostUsd;
        currentAssistant.uncachedInputCostUsd += step.uncachedInputCostUsd ?? 0;
        currentAssistant.cachedInputCostUsd += step.cachedInputCostUsd ?? 0;
        currentAssistant.cacheWriteCostUsd += step.cacheWriteCostUsd ?? 0;
        currentAssistant.outputCostUsd += step.outputCostUsd ?? 0;
        if (step.costSource) {
          currentAssistant.costSource = step.costSource;
        }
      }
      currentAssistant.timestamp = step.createdAt;
    }
  }

  flushAssistant();
  return items;
}

// Adapted from shadcn AI Elements Chat's Message Scroller pattern.
// Keep the viewport local to the embed, including when it lives inside a scrolling page.
function MessageScroller({
  children,
  className,
  loading,
  topSlot,
}: React.PropsWithChildren<{
  className?: string;
  loading: boolean;
  topSlot?: React.ReactNode;
}>) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const position = useRef<TranscriptPosition | null>(null);
  const scrollInputUntil = useRef(0);
  const [showJump, setShowJump] = useState(false);

  // An async wheel or keyboard scroll can arrive several frames after input.
  // A resize or a queued event from our own scroll must not consume the gesture.
  function markScrollInput() {
    scrollInputUntil.current = performance.now() + 400;
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!event.deltaY || event.ctrlKey || event.defaultPrevented) return;
    const viewport = event.currentTarget;
    // Leave scrollable code blocks and tool output in control of their own wheel.
    for (let node = event.target as Element | null; node && node !== viewport; node = node.parentElement) {
      if (node.scrollHeight <= node.clientHeight || !/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
      if (event.deltaY < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight) return;
    }
    if (event.deltaY < 0) markScrollInput();
    else scrollInputUntil.current = 0;
    // Only pixel deltas are comparable to the measured distance to the bottom.
    syncPosition(event.deltaMode === 0 ? event.deltaY : Math.sign(event.deltaY));
  }

  // Negative deltas also signal an upward keyboard scroll before it moves.
  function syncPosition(scrollDelta = 0) {
    const viewport = viewportRef.current;
    if (!viewport?.clientHeight) return;
    const previous = position.current;
    const next = syncTranscriptScroll(
      viewport, previous, performance.now() < scrollInputUntil.current, scrollDelta
    );
    position.current = next;
    if (previous?.following !== next.following) setShowJump(!next.following);
  }

  function jumpToLatest() {
    scrollInputUntil.current = 0;
    position.current = null;
    syncPosition();
  }

  // Pin optimistic sends and streamed updates before paint. The observer also
  // handles asynchronous layout changes, e.g. images, tools and composer growth.
  useLayoutEffect(() => {
    if (!loading) syncPosition();
  }, [children, loading]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content || loading) return;

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => syncPosition());
    observer.observe(content);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [loading]);

  return (
    <div className={cn("orren-scroller", className)} data-slot="message-scroller">
      {topSlot ? <div className="orren-error-banner-dock">{topSlot}</div> : null}
      <div
        ref={viewportRef}
        className="orren-message-list"
        data-slot="message-scroller-viewport"
        role="region"
        aria-label="Conversation"
        tabIndex={0}
        onWheel={handleWheel}
        onTouchMove={markScrollInput}
        onPointerMove={(event) => {
          if (event.buttons) markScrollInput();
        }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) markScrollInput();
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "End" && !event.shiftKey) {
            event.preventDefault();
            jumpToLatest();
          } else if (["ArrowUp", "PageUp", "Home"].includes(event.key) || (event.shiftKey && event.key === " ")) {
            markScrollInput();
            syncPosition(-1);
          }
        }}
        onScroll={loading ? undefined : () => syncPosition()}
      >
        <div ref={contentRef} className="orren-scroller-content" data-slot="message-scroller-content">
          {children}
        </div>
      </div>
      {showJump && !loading && (
        <button
          type="button"
          className="orren-jump-latest"
          aria-label="Jump to latest message"
          onClick={jumpToLatest}
        >
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export interface OrrenSystemEventDescriptor {
  id: string;
  content: string;
  timestamp: number;
}

export interface OrrenMessageListProps {
  className?: string;
  emptyState?: React.ReactNode;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderToolApprovalCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderUserQuestionCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderFeedbackCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderGeneratedImages?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  /** Optional custom system event renderer (return null/undefined to fall back to default notice). */
  renderSystemEvent?: (event: OrrenSystemEventDescriptor) => React.ReactNode;
}

type AssistantTimelineItem = Extract<GroupedTimelineItem, { type: "assistant" }>;

interface WelcomeEmptyStateProps {
  agentAvatarUrl?: string;
  agentName: string;
  welcomeTitle: string;
  welcomeSubtitle?: string;
  starterPrompts: string[];
  readOnly: boolean;
  onSelectPrompt: (prompt: string) => void;
}

function WelcomeEmptyState({
  agentAvatarUrl,
  agentName,
  welcomeTitle,
  welcomeSubtitle,
  starterPrompts,
  readOnly,
  onSelectPrompt,
}: WelcomeEmptyStateProps) {
  return (
    <div className="orren-welcome">
      <div className="orren-welcome-icon">
        {agentAvatarUrl ? (
          <img
            src={agentAvatarUrl}
            alt={agentName}
            className="orren-avatar-img"
          />
        ) : (
          <Sparkles size={20} />
        )}
      </div>
      <h3 className="orren-welcome-title">{welcomeTitle}</h3>
      {welcomeSubtitle && (
        <p className="orren-welcome-subtitle">{welcomeSubtitle}</p>
      )}
      {!readOnly && starterPrompts.length > 0 && (
        <div className="orren-starters">
          {starterPrompts
            .filter((p) => p.trim())
            .map((prompt, idx) => (
              <button
                key={`${prompt}-${idx}`}
                type="button"
                className="orren-starter-btn"
                onClick={() => onSelectPrompt(prompt)}
              >
                {prompt}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

interface AssistantTurnRowProps {
  item: AssistantTimelineItem;
  allowedMcpOrigins: string[];
  resolvedAgent: { name: string; avatarUrl?: string };
  layout: ReturnType<typeof useOrren>["config"]["layout"];
  behavior: ReturnType<typeof useOrren>["config"]["behavior"];
  databaseMetadata?: OrrenDatabaseMetadataIndex;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderToolApprovalCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderUserQuestionCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderFeedbackCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderGeneratedImages?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
}

function AssistantTurnRow({
  item,
  allowedMcpOrigins,
  resolvedAgent,
  layout,
  behavior,
  databaseMetadata,
  renderToolCall,
  renderToolApprovalCard,
  renderUserQuestionCard,
  renderFeedbackCard,
  renderGeneratedImages,
}: AssistantTurnRowProps) {
  const hasMcpConnect = item.tools.some((t) =>
    Boolean(
      parseMcpConnectToolResult(t.result, t.toolName, {
        allowedOrigins: allowedMcpOrigins,
      })
    )
  );
  const hasPendingApproval = item.tools.some((t) => isPendingToolApproval(t));
  const hasInteractivePlatformCard = item.tools.some(
    (t) =>
      t.toolName === "ask_user" ||
      t.toolName === "request_feedback" ||
      t.toolName === "submit_feedback" ||
      t.toolName === "generate_image" ||
      Boolean(parseFeedbackRequestToolResult(t.result)) ||
      Boolean(parseFeedbackSubmittedToolResult(t.result)) ||
      Boolean(parseGeneratedImagesToolResult(t.result, t.toolName)) ||
      Boolean(parseArtifactToolResult(t.result, t.toolName, t.args))
  ) || collectTurnDatabaseCards(item.tools, databaseMetadata).length > 0;
  const subagentDisplay = behavior.subagentDisplay ?? "hidden";
  const visibleToolsCount = item.tools.filter((t) => {
    if (t.toolName === "update_plan") {
      return false;
    }
    if (t.toolName === "handoff_to_agent") {
      return subagentDisplay === "detailed" && Boolean(t.isError);
    }
    if (t.toolName === "call_subagent") {
      return subagentDisplay !== "hidden";
    }
    return behavior.toolCallsDisplay !== "hidden";
  }).length;
  const hasVisibleContent =
    item.contentParts.length > 0 ||
    hasMcpConnect ||
    hasPendingApproval ||
    hasInteractivePlatformCard ||
    (behavior.reasoningDisplay !== "hidden" && item.reasoningParts.length > 0) ||
    visibleToolsCount > 0;

  if (!hasVisibleContent) return null;

  const effectiveSenderName =
    item.handoffMeta && subagentDisplay === "hidden"
      ? resolvedAgent.name
      : item.agentName || resolvedAgent.name;

  return (
    <OrrenMessageItem
      role="assistant"
      senderName={effectiveSenderName}
      avatarUrl={resolvedAgent.avatarUrl}
      content={item.contentParts.join("\n\n")}
      reasoning={item.reasoningParts.join("\n\n")}
      tools={item.tools}
      handoffMeta={item.handoffMeta}
      inputTokens={item.inputTokens}
      cachedInputTokens={item.cachedInputTokens}
      outputTokens={item.outputTokens}
      totalTokens={item.totalTokens}
      totalCostUsd={item.hasCost ? item.totalCostUsd : undefined}
      uncachedInputCostUsd={
        item.hasCost ? item.uncachedInputCostUsd : undefined
      }
      cachedInputCostUsd={item.hasCost ? item.cachedInputCostUsd : undefined}
      cacheWriteCostUsd={item.hasCost ? item.cacheWriteCostUsd : undefined}
      outputCostUsd={item.hasCost ? item.outputCostUsd : undefined}
      costSource={item.costSource}
      timestamp={item.timestamp}
      feedbackStepId={item.feedbackStepId}
      layout={layout}
      behavior={behavior}
      databaseMetadata={databaseMetadata}
      renderToolCall={renderToolCall}
      renderToolApprovalCard={renderToolApprovalCard}
      renderUserQuestionCard={renderUserQuestionCard}
      renderFeedbackCard={renderFeedbackCard}
      renderGeneratedImages={renderGeneratedImages}
    />
  );
}

function MessageListErrorBanner({
  error,
  onClear,
}: {
  error: string;
  onClear: () => void;
}) {
  return (
    <div className="orren-error-banner" role="alert">
      <div className="orren-error-left">
        <AlertTriangle size={14} />
        <span>{error}</span>
      </div>
      <button
        type="button"
        className="orren-icon-btn"
        onClick={onClear}
        aria-label="Dismiss error"
      >
        <X size={13} />
      </button>
    </div>
  );
}

function filterEffectiveLiveTools(
  liveTools: ReturnType<typeof useOrren>["liveTools"],
  steps: OrrenStep[],
  streamingMode: ReturnType<typeof useOrren>["config"]["behavior"]["streamingMode"]
) {
  const persistedToolCallIds = new Set<string>();
  for (const st of steps) {
    if (st.toolCallId) persistedToolCallIds.add(st.toolCallId);
  }
  const deduped = liveTools.filter((t) => !persistedToolCallIds.has(t.toolCallId));
  return streamingMode === "wait"
    ? deduped.filter(
        (t) =>
          isPendingToolApproval(t) ||
          Boolean(t.questionId) ||
          t.toolName === "ask_user" ||
          t.toolName === "request_feedback" ||
          t.toolName === "generate_image"
      )
    : deduped;
}

function buildSessionDatabaseMetadata(
  steps: readonly OrrenStep[]
): OrrenDatabaseMetadataIndex {
  return buildDatabaseMetadataIndex(
    steps
      .filter((s) => s.kind === "tool_call")
      .map((s) => ({
        toolCallId: s.toolCallId || s._id,
        toolName: s.toolName,
        args: s.toolArgs,
        result: s.toolResult,
        isError: s.isError ?? s.toolIsError,
      }))
  );
}

export function OrrenMessageList({
  className,
  emptyState,
  renderToolCall,
  renderToolApprovalCard,
  renderUserQuestionCard,
  renderFeedbackCard,
  renderGeneratedImages,
  renderSystemEvent,
}: OrrenMessageListProps) {
  const {
    client,
    trustedOAuthOrigins,
    config,
    readOnly,
    resolvedAgent,
    resolvedUser,
    steps,
    stepsLoading,
    activeSessionId,
    isRunning,
    isCompacting,
    streamingThinking,
    streamingText,
    liveTools,
    pendingApprovals,
    pendingQuestions,
    error,
    clearError,
    sendMessage,
  } = useOrren();

  const rawAllowedMcpOrigins =
    trustedOAuthOrigins ??
    (client
      ? client.getTrustedOrigins()
      : typeof window !== "undefined" && window.location?.origin
        ? [window.location.origin]
        : []);
  const allowedMcpOriginsKey = rawAllowedMcpOrigins.join("|");
  const allowedMcpOrigins = useMemo(
    () => (allowedMcpOriginsKey ? allowedMcpOriginsKey.split("|") : []),
    [allowedMcpOriginsKey]
  );

  const grouped = useMemo(() => groupStepsIntoTurns(steps), [steps]);
  const sessionDatabaseMetadata = useMemo(
    () => buildSessionDatabaseMetadata(steps),
    [steps]
  );

  const effectiveLiveTools = useMemo(
    () =>
      filterEffectiveLiveTools(liveTools, steps, config.behavior.streamingMode),
    [config.behavior.streamingMode, liveTools, steps]
  );

  const showWelcome = !stepsLoading && grouped.length === 0 && !isRunning;
  const isWaitMode = config.behavior.streamingMode === "wait";

  return (
    <MessageScroller
      key={activeSessionId ?? "draft"}
      className={className}
      loading={stepsLoading}
      topSlot={error && <MessageListErrorBanner error={error} onClear={clearError} />}
    >

      {stepsLoading ? (
        <div className="orren-center-state">
          <Loader2 size={18} className="orren-spin" />
          <span>Loading conversation…</span>
        </div>
      ) : showWelcome ? (
        emptyState ?? (
          <WelcomeEmptyState
            agentAvatarUrl={resolvedAgent.avatarUrl}
            agentName={resolvedAgent.name}
            welcomeTitle={config.identity.welcomeTitle}
            welcomeSubtitle={config.identity.welcomeSubtitle}
            starterPrompts={config.identity.starterPrompts}
            readOnly={readOnly}
            onSelectPrompt={(prompt) => void sendMessage(prompt)}
          />
        )
      ) : (
        <div className="orren-timeline" role="log" aria-relevant="additions">
          {/* The same row owns live and saved content, including open disclosures.
              Optimistic IDs are replaced when the gateway commits the turn. */}
          {(isRunning ? [...grouped, { type: "live" } as const] : grouped).map((item, index) => {
            if (item.type === "live") {
              return (
                <OrrenMessageItem
                  key={`assistant-${index}`}
                  role="assistant"
                  senderName={resolvedAgent.name}
                  avatarUrl={resolvedAgent.avatarUrl}
                  content={isWaitMode ? undefined : streamingText}
                  reasoning={isWaitMode ? undefined : streamingThinking}
                  liveTools={effectiveLiveTools}
                  isStreaming={
                    pendingApprovals.length === 0 && pendingQuestions.length === 0
                  }
                  layout={config.layout}
                  behavior={config.behavior}
                  databaseMetadata={sessionDatabaseMetadata}
                  renderToolCall={renderToolCall}
                  renderToolApprovalCard={renderToolApprovalCard}
                  renderUserQuestionCard={renderUserQuestionCard}
                  renderFeedbackCard={renderFeedbackCard}
                  renderGeneratedImages={renderGeneratedImages}
                />
              );
            }
            if (item.type === "user") {
              return (
                <OrrenMessageItem
                  key={`user-${index}`}
                  role="user"
                  senderName={resolvedUser.name}
                  avatarUrl={resolvedUser.avatarUrl}
                  content={item.content}
                  attachments={item.attachments}
                  timestamp={item.timestamp}
                  isSteer={item.isSteer}
                  layout={config.layout}
                  behavior={config.behavior}
                />
              );
            }

            if (item.type === "compaction") {
              if (!config.behavior.showCompactionNotices) return null;
              return (
                <div key={item.id} className="orren-compaction-card">
                  <Layers size={13} />
                  <span>
                    Context compacted
                    {item.tokensBefore && item.tokensAfter
                      ? ` (${formatTokens(item.tokensBefore)} → ${formatTokens(item.tokensAfter)} tokens)`
                      : ""}
                  </span>
                </div>
              );
            }

            if (item.type === "system") {
              if (renderSystemEvent) {
                const custom = renderSystemEvent({
                  id: item.id,
                  content: item.content,
                  timestamp: item.timestamp,
                });
                if (custom !== undefined && custom !== null) {
                  return <React.Fragment key={item.id}>{custom}</React.Fragment>;
                }
              }
              if (!item.content) return null;
              return (
                <div key={item.id} className="orren-system-event">
                  {item.content}
                </div>
              );
            }

            return (
              <AssistantTurnRow
                key={`assistant-${index}`}
                item={item}
                allowedMcpOrigins={allowedMcpOrigins}
                resolvedAgent={resolvedAgent}
                layout={config.layout}
                behavior={config.behavior}
                databaseMetadata={sessionDatabaseMetadata}
                renderToolCall={renderToolCall}
                renderToolApprovalCard={renderToolApprovalCard}
                renderUserQuestionCard={renderUserQuestionCard}
                renderFeedbackCard={renderFeedbackCard}
                renderGeneratedImages={renderGeneratedImages}
              />
            );
          })}

          {isCompacting && config.behavior.showCompactionNotices && (
            <div className="orren-compaction-card">
              <Loader2 size={13} className="orren-spin" />
              <span>Compacting conversation context…</span>
            </div>
          )}
        </div>
      )}
    </MessageScroller>
  );
}
