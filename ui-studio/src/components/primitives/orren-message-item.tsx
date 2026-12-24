"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, Sparkles, Waypoints } from "lucide-react";
import {
  parseArtifactToolResult,
  parseFeedbackRequestToolResult,
  parseFeedbackSubmittedToolResult,
  parseMcpConnectToolResult,
  type OrrenBehaviorConfig,
  type OrrenLayoutConfig,
  type OrrenLiveToolCall,
  type OrrenStepAttachment,
  type OrrenToolApprovalResolution,
  type OrrenToolApprovalScope,
  type OrrenToolApprovalStatus,
  type OrrenUserQuestionStatus,
} from "../../types";
import { cn, formatTime, formatTokens, getInitials } from "../../lib/utils";
import { formatToolCallDisplay } from "../../lib/format-tool-call";
import { useOptionalOrren } from "../../context/orren-provider";
import { MessageCopy, OrrenMarkdown } from "./orren-markdown";
import { OrrenReasoningBlock } from "./orren-reasoning-block";
import { OrrenToolCallCard } from "./orren-tool-call-card";
import { OrrenToolCallGroup } from "./orren-tool-call-group";
import { OrrenTokenBadge } from "./orren-token-badge";
import { OrrenMcpConnectCard } from "./orren-mcp-connect-card";
import { OrrenToolApprovalCard } from "./orren-tool-approval-card";
import { OrrenUserQuestionCard } from "./orren-user-question-card";
import { OrrenFeedbackCard } from "./orren-feedback-card";
import {
  OrrenGeneratedImageCard,
  parseGeneratedImagesToolResult,
} from "./orren-generated-image-card";
import { OrrenArtifactCard } from "./orren-artifact-card";
import { OrrenDatabaseCard } from "./orren-databases";
import { OrrenMessageFeedbackBar } from "./orren-message-feedback-bar";
import { OrrenMessageAttachments } from "./orren-image-gallery";

export interface OrrenNestedSubagentStep {
  id: string;
  kind: "thinking" | "tool_call";
  toolName?: string;
  args?: string;
  result?: string;
  content?: string;
  isError?: boolean;
  durationMs?: number;
}

export interface OrrenHandoffMeta {
  agentName: string;
  alias?: string;
  versionNumber?: number;
  model?: string;
  reason?: string;
}

export interface OrrenToolCallDescriptor {
  toolCallId: string;
  toolName: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  durationMs?: number;
  createdAt?: number;
  startedAt?: number;
  finishedAt?: number;
  done?: boolean;
  approvalId?: string;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  questionId?: string;
  questionStatus?: OrrenUserQuestionStatus;
  feedbackRequestId?: string;
  mcpServerId?: string;
  mcpServerName?: string;
  delegationMode?: "handoff" | "tool";
  delegationDepth?: number;
  subagentAlias?: string;
  delegatedAgentId?: string;
  delegatedAgentName?: string;
  delegatedVersionNumber?: number;
  delegatedModel?: string;
  delegationReason?: string;
  delegatedTokens?: number;
  delegatedCostUsd?: number;
  nestedSteps?: OrrenNestedSubagentStep[];
}

function OrrenSubagentTraceCard({ tool }: { tool: OrrenToolCallDescriptor }) {
  const [open, setOpen] = useState(Boolean(tool.isError));
  const orrenCtx = useOptionalOrren();
  const parsedArgs =
    typeof tool.args === "string"
      ? (() => {
          try {
            return JSON.parse(tool.args) as Record<string, unknown>;
          } catch {
            return {};
          }
        })()
      : (tool.args ?? {});
  const taskText =
    typeof parsedArgs.task === "string" ? parsedArgs.task : undefined;
  const specialistLabel =
    tool.delegatedAgentName ||
    tool.subagentAlias ||
    (typeof parsedArgs.agent === "string" ? parsedArgs.agent : "Subagent");
  const nestedCount = (tool.nestedSteps ?? []).filter(
    (st) => st.kind === "tool_call"
  ).length;

  return (
    <div
      className="orren-tool-card"
      data-slot="subagent-trace"
      data-error={tool.isError ? "true" : undefined}
    >
      <button
        type="button"
        className="orren-tool-card-header"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          width: "100%",
          textAlign: "left",
          background: "transparent",
          border: 0,
          padding: "6px 10px",
          cursor: "pointer",
          fontSize: "12px",
        }}
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <Waypoints size={13} />
        <span style={{ fontWeight: 600 }}>{specialistLabel}</span>
        {tool.delegatedVersionNumber !== undefined && (
          <span style={{ opacity: 0.7 }}>v{tool.delegatedVersionNumber}</span>
        )}
        {tool.delegatedModel && (
          <span style={{ opacity: 0.65, fontSize: "11px" }}>
            · {tool.delegatedModel}
          </span>
        )}
        <span style={{ marginLeft: "auto", opacity: 0.7, fontSize: "11px" }}>
          {[
            nestedCount > 0
              ? `${nestedCount} tool${nestedCount === 1 ? "" : "s"}`
              : null,
            tool.durationMs
              ? `${(tool.durationMs / 1000).toFixed(1)}s`
              : null,
            tool.delegatedTokens
              ? `${formatTokens(tool.delegatedTokens)} tok`
              : null,
            typeof tool.delegatedCostUsd === "number" &&
            tool.delegatedCostUsd > 0
              ? `$${tool.delegatedCostUsd.toFixed(4)}`
              : null,
            tool.isError ? "Error" : tool.done === false ? "Running…" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </button>
      {open && (
        <div
          style={{
            padding: "8px 10px 10px",
            borderTop: "1px solid var(--orren-border, rgba(128,128,128,0.2))",
            fontSize: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {taskText && (
            <div>
              <div style={{ fontSize: "11px", opacity: 0.65, marginBottom: "2px" }}>
                Task
              </div>
              <div style={{ whiteSpace: "pre-wrap" }}>{taskText}</div>
            </div>
          )}
          {tool.nestedSteps && tool.nestedSteps.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <div style={{ fontSize: "11px", opacity: 0.65 }}>
                Subagent steps ({tool.nestedSteps.length})
              </div>
              {tool.nestedSteps.map((st) => {
                const nestedFormatted =
                  st.kind === "tool_call" && st.toolName
                    ? formatToolCallDisplay(
                        {
                          toolName: st.toolName,
                          args: st.args,
                          result: st.result,
                          status: st.isError ? "error" : "complete",
                          agentNamesById: orrenCtx?.agentNamesById,
                        },
                        orrenCtx?.formatToolCall
                      )
                    : null;
                return (
                  <details
                    key={st.id}
                    style={{
                      border: "1px solid var(--orren-border, rgba(128,128,128,0.2))",
                      borderRadius: "6px",
                      padding: "4px 8px",
                    }}
                  >
                    <summary
                      style={{ cursor: "pointer", fontSize: "11px" }}
                      title={nestedFormatted?.rawToolName}
                    >
                      {st.kind === "thinking"
                        ? "Reasoning"
                        : nestedFormatted?.label || st.toolName || "Tool call"}
                    </summary>
                    {nestedFormatted && (
                      <div
                        style={{
                          fontSize: "10.5px",
                          opacity: 0.65,
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                          marginTop: "4px",
                        }}
                      >
                        {nestedFormatted.rawToolName}
                      </div>
                    )}
                    {st.args && (
                      <pre style={{ fontSize: "11px", overflowX: "auto", margin: "4px 0" }}>
                        {st.args}
                      </pre>
                    )}
                    {(st.result || st.content) && (
                      <pre style={{ fontSize: "11px", overflowX: "auto", margin: "4px 0", whiteSpace: "pre-wrap" }}>
                        {st.result || st.content}
                      </pre>
                    )}
                  </details>
                );
              })}
            </div>
          )}
          {tool.result && (
            <div>
              <div style={{ fontSize: "11px", opacity: 0.65, marginBottom: "2px" }}>
                Returned output
              </div>
              <pre style={{ fontSize: "11px", overflowX: "auto", whiteSpace: "pre-wrap", margin: 0 }}>
                {tool.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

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
  const allTools: OrrenToolCallDescriptor[] = [
    ...(tools ?? []),
    ...(liveTools ?? []).map((t) => ({
      toolCallId: t.toolCallId,
      toolName: t.toolName,
      args: t.args,
      result: t.result,
      isError: t.isError,
      durationMs: t.durationMs,
      startedAt: t.startedAt,
      finishedAt: t.finishedAt,
      done: t.done,
      approvalId: t.approvalId,
      approvalStatus: t.approvalStatus,
      approvalScope: t.approvalScope,
      approvalReason: t.approvalReason,
      approvalResolution: t.approvalResolution,
      questionId: t.questionId,
      questionStatus: t.questionStatus,
      feedbackRequestId: t.feedbackRequestId,
      mcpServerId: t.mcpServerId,
      mcpServerName: t.mcpServerName,
      delegationMode: t.delegationMode,
      delegationDepth: t.delegationDepth,
      subagentAlias: t.subagentAlias,
      delegatedAgentId: t.delegatedAgentId,
      delegatedAgentName: t.delegatedAgentName,
      delegatedVersionNumber: t.delegatedVersionNumber,
      delegatedModel: t.delegatedModel,
      delegationReason: t.delegationReason,
      delegatedTokens: t.delegatedTokens,
      delegatedCostUsd: t.delegatedCostUsd,
    })),
  ];

  const orrenCtx = useOptionalOrren();
  const subagentDisplay = behavior.subagentDisplay ?? "hidden";
  const shouldGroupTools = behavior.groupToolCalls !== false;
  const hasOutputText = Boolean(content && content.trim().length > 0);

  // MCP OAuth Connect cards AND human-prompted Tool Approval cards MUST remain visible even when regular tool call logs are hidden
  const visibleToolNodes = (() => {
    if (isUser || allTools.length === 0) return [];

    const nodes: React.ReactNode[] = [];
    let regularBatch: OrrenToolCallDescriptor[] = [];

    const flushRegularBatch = (isTrailingBatch: boolean) => {
      if (regularBatch.length === 0) return;
      const batch = regularBatch;
      regularBatch = [];
      if (behavior.toolCallsDisplay === "hidden") return;

      if (shouldGroupTools) {
        const groupIsActive = isTrailingBatch && isStreaming && !hasOutputText;
        nodes.push(
          <OrrenToolCallGroup
            key={`group:${batch[0]!.toolCallId}`}
            tools={batch}
            display={behavior.toolCallsDisplay}
            isActive={groupIsActive}
            renderToolCall={renderToolCall}
          />
        );
      } else {
        for (const tool of batch) {
          if (renderToolCall && behavior.toolCallsDisplay === "detailed") {
            const custom = renderToolCall(tool);
            if (custom !== undefined && custom !== null) {
              nodes.push(
                <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>
              );
              continue;
            }
          }
          nodes.push(
            <OrrenToolCallCard
              key={tool.toolCallId}
              toolName={tool.toolName}
              mcpServerName={tool.mcpServerName}
              args={tool.args}
              result={tool.result}
              isError={tool.isError}
              done={tool.done ?? true}
              approvalResolution={tool.approvalResolution}
              display={behavior.toolCallsDisplay}
            />
          );
        }
      }
    };

    const isGenImageDescriptor = (t: OrrenToolCallDescriptor) =>
      t.toolName === "generate_image" ||
      Boolean(parseGeneratedImagesToolResult(t.result));
    const turnGeneratedImageCalls = !renderGeneratedImages
      ? allTools.filter(isGenImageDescriptor).map((t) => ({
          toolCallId: t.toolCallId,
          args: t.args,
          result: t.result,
          isError: t.isError,
          done: t.done ?? t.result !== undefined,
          startedAt: t.startedAt ?? t.createdAt,
        }))
      : [];
    let renderedTurnGeneratedImages = false;

    for (const tool of allTools) {
      // Live task plan updates are rendered in the docked OrrenTaskPlanTray above the composer
      if (tool.toolName === "update_plan") {
        continue;
      }

      // Subagent routing & delegation tool rendering respects `behavior.subagentDisplay`
      if (tool.toolName === "handoff_to_agent") {
        if (subagentDisplay === "detailed" && tool.isError) {
          flushRegularBatch(false);
          nodes.push(
            <OrrenToolCallCard
              key={tool.toolCallId}
              toolName={tool.toolName}
              mcpServerName={tool.mcpServerName}
              args={tool.args}
              result={tool.result}
              isError={true}
              done={tool.done ?? true}
              display="detailed"
            />
          );
        }
        continue;
      }
      if (tool.toolName === "call_subagent") {
        if (subagentDisplay === "hidden") continue;
        flushRegularBatch(false);
        if (subagentDisplay === "badge") {
          const label =
            tool.delegatedAgentName || tool.subagentAlias || "Subagent";
          nodes.push(
            <div
              key={tool.toolCallId}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "11px",
                opacity: 0.78,
                padding: "2px 8px",
                borderRadius: "999px",
                border: "1px solid var(--orren-border, rgba(128,128,128,0.25))",
              }}
            >
              <Waypoints size={11} />
              <span>Consulted {label}</span>
            </div>
          );
        } else {
          nodes.push(<OrrenSubagentTraceCard key={tool.toolCallId} tool={tool} />);
        }
        continue;
      }
      if (tool.approvalId) {
        flushRegularBatch(false);
        if (renderToolApprovalCard) {
          const customApproval = renderToolApprovalCard(tool);
          if (customApproval !== undefined && customApproval !== null) {
            nodes.push(
              <React.Fragment key={tool.toolCallId}>
                {customApproval}
              </React.Fragment>
            );
            continue;
          }
        }
        nodes.push(
          <OrrenToolApprovalCard
            key={tool.toolCallId}
            approvalId={tool.approvalId}
            toolCallId={tool.toolCallId}
            toolName={tool.toolName}
            serverName={tool.mcpServerName}
            args={tool.args}
            result={tool.result}
            isError={tool.isError}
            done={tool.done ?? tool.result !== undefined}
            status={tool.approvalStatus ?? "pending"}
            scope={tool.approvalScope}
            reason={tool.approvalReason}
            resolution={tool.approvalResolution}
          />
        );
        continue;
      }
      // First-class Ask User Question cards ALWAYS render (ignoring toolCallsDisplay: "hidden")
      if (tool.toolName === "ask_user") {
        flushRegularBatch(false);
        if (renderUserQuestionCard) {
          const customQ = renderUserQuestionCard(tool);
          if (customQ !== undefined && customQ !== null) {
            nodes.push(
              <React.Fragment key={tool.toolCallId}>{customQ}</React.Fragment>
            );
            continue;
          }
        }
        nodes.push(
          <OrrenUserQuestionCard
            key={tool.toolCallId}
            questionId={tool.questionId}
            toolCallId={tool.toolCallId}
            args={tool.args}
            result={tool.result}
            status={tool.questionStatus}
          />
        );
        continue;
      }
      // First-class Feedback cards ALWAYS render for request_feedback & submit_feedback
      const isFeedbackTool =
        tool.toolName === "request_feedback" ||
        tool.toolName === "submit_feedback" ||
        Boolean(parseFeedbackRequestToolResult(tool.result)) ||
        Boolean(parseFeedbackSubmittedToolResult(tool.result));
      if (isFeedbackTool) {
        flushRegularBatch(false);
        if (renderFeedbackCard) {
          const customFb = renderFeedbackCard(tool);
          if (customFb !== undefined && customFb !== null) {
            nodes.push(
              <React.Fragment key={tool.toolCallId}>{customFb}</React.Fragment>
            );
            continue;
          }
        }
        nodes.push(
          <OrrenFeedbackCard
            key={tool.toolCallId}
            toolCallId={tool.toolCallId}
            toolName={tool.toolName}
            questionId={tool.questionId}
            questionStatus={tool.questionStatus}
            args={tool.args}
            result={tool.result}
          />
        );
        continue;
      }
      // First-class Generated Image cards ALWAYS render (ignoring toolCallsDisplay: "hidden")
      const isGeneratedImageTool = isGenImageDescriptor(tool);
      if (isGeneratedImageTool) {
        flushRegularBatch(false);
        if (renderGeneratedImages) {
          const customImg = renderGeneratedImages(tool);
          if (customImg !== undefined && customImg !== null) {
            nodes.push(
              <React.Fragment key={tool.toolCallId}>{customImg}</React.Fragment>
            );
            continue;
          }
        }
        if (!renderedTurnGeneratedImages) {
          renderedTurnGeneratedImages = true;
          nodes.push(
            <OrrenGeneratedImageCard
              key={`turn-generated-images-${turnGeneratedImageCalls[0]?.toolCallId ?? tool.toolCallId}`}
              calls={
                turnGeneratedImageCalls.length > 0
                  ? turnGeneratedImageCalls
                  : [
                      {
                        toolCallId: tool.toolCallId,
                        args: tool.args,
                        result: tool.result,
                        isError: tool.isError,
                        done: tool.done ?? tool.result !== undefined,
                        startedAt: tool.startedAt ?? tool.createdAt,
                      },
                    ]
              }
            />
          );
        }
        continue;
      }
      const mcpPayload = parseMcpConnectToolResult(tool.result, tool.toolName);
      if (mcpPayload) {
        flushRegularBatch(false);
        nodes.push(
          <OrrenMcpConnectCard key={tool.toolCallId} payload={mcpPayload} />
        );
        continue;
      }
      const isArtifactCardTool =
        tool.toolName === "artifact_create_page" ||
        tool.toolName === "artifact_edit_page" ||
        tool.toolName === "artifact_save_image";
      if (isArtifactCardTool && !tool.isError) {
        const parsedArtifact = parseArtifactToolResult(
          tool.result,
          tool.toolName
        );
        const rawArgsObj = (() => {
          if (!tool.args) return {} as Record<string, unknown>;
          if (typeof tool.args === "object") {
            return tool.args as Record<string, unknown>;
          }
          try {
            return JSON.parse(tool.args) as Record<string, unknown>;
          } catch {
            return {} as Record<string, unknown>;
          }
        })();
        const pendingTitle =
          typeof rawArgsObj.title === "string"
            ? rawArgsObj.title
            : tool.toolName === "artifact_save_image"
              ? "Saving image…"
              : "Updating page…";
        flushRegularBatch(false);
        nodes.push(
          <OrrenArtifactCard
            key={tool.toolCallId}
            artifact={parsedArtifact}
            title={pendingTitle}
            artifactType={
              tool.toolName === "artifact_save_image" ? "image" : "page"
            }
            status={tool.done || tool.result !== undefined ? "complete" : "running"}
            isActive={
              Boolean(
                parsedArtifact?.artifactId &&
                  orrenCtx?.activeArtifactId === parsedArtifact.artifactId
              )
            }
            onOpen={(id) => orrenCtx?.openArtifact(id)}
          />
        );
        continue;
      }
      const isDatabaseCardTool =
        tool.toolName === "db_create_database" ||
        tool.toolName === "db_create_table" ||
        tool.toolName === "db_alter_table" ||
        tool.toolName === "db_query" ||
        tool.toolName === "db_sql_query" ||
        tool.toolName === "db_insert_row" ||
        tool.toolName === "db_bulk_upsert";
      if (isDatabaseCardTool && !tool.isError && tool.result) {
        const parsedDb = (() => {
          try {
            const raw =
              typeof tool.result === "string"
                ? JSON.parse(tool.result)
                : tool.result;
            return raw && typeof raw === "object"
              ? (raw as Record<string, unknown>)
              : null;
          } catch {
            return null;
          }
        })();
        const rawArgs = (() => {
          if (!tool.args) return {} as Record<string, unknown>;
          if (typeof tool.args === "object")
            return tool.args as Record<string, unknown>;
          try {
            return JSON.parse(tool.args) as Record<string, unknown>;
          } catch {
            return {} as Record<string, unknown>;
          }
        })();
        const dbId =
          (typeof parsedDb?.databaseId === "string" && parsedDb.databaseId) ||
          (typeof rawArgs.databaseId === "string" && rawArgs.databaseId) ||
          null;
        if (dbId) {
          const tblId =
            (typeof parsedDb?.tableId === "string" && parsedDb.tableId) ||
            (typeof rawArgs.tableId === "string" && rawArgs.tableId) ||
            undefined;
          const dbName =
            (typeof parsedDb?.name === "string" &&
              tool.toolName === "db_create_database" &&
              parsedDb.name) ||
            "Database";
          const tblName =
            (typeof parsedDb?.name === "string" &&
              tool.toolName === "db_create_table" &&
              parsedDb.name) ||
            (typeof parsedDb?.slug === "string" ? parsedDb.slug : undefined);
          flushRegularBatch(false);
          nodes.push(
            <OrrenDatabaseCard
              key={tool.toolCallId}
              databaseId={dbId}
              databaseName={dbName}
              tableId={tblId}
              tableName={tblName}
              action={tool.toolName.replace(/^db_/, "")}
              rowsReturned={
                typeof parsedDb?.rowsReturned === "number"
                  ? parsedDb.rowsReturned
                  : undefined
              }
              onOpen={(dId, tId) => {
                orrenCtx?.closeArtifact();
                orrenCtx?.openDatabase(dId, tId ?? null);
              }}
            />
          );
          continue;
        }
      }
      if (behavior.toolCallsDisplay === "hidden") continue;
      regularBatch.push(tool);
    }

    flushRegularBatch(true);
    return nodes;
  })();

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
            // eslint-disable-next-line @next/next/no-img-element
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
            <div
              data-slot="subagent-handoff-pill"
              title={
                subagentDisplay === "detailed"
                  ? handoffMeta.reason || undefined
                  : undefined
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "5px",
                fontSize: "11px",
                opacity: 0.82,
                padding: "2px 8px",
                marginBottom: "6px",
                borderRadius: "999px",
                border: "1px solid var(--orren-border, rgba(128,128,128,0.25))",
              }}
            >
              <Waypoints size={11} />
              <span>
                {subagentDisplay === "detailed"
                  ? `Routed to ${handoffMeta.agentName}`
                  : `Handled by ${handoffMeta.agentName}`}
              </span>
              {subagentDisplay === "detailed" &&
                handoffMeta.versionNumber !== undefined && (
                  <span style={{ opacity: 0.7 }}>
                    · v{handoffMeta.versionNumber}
                  </span>
                )}
              {subagentDisplay === "detailed" && handoffMeta.model && (
                <span style={{ opacity: 0.7 }}>· {handoffMeta.model}</span>
              )}
              {subagentDisplay === "detailed" && handoffMeta.reason && (
                <span style={{ opacity: 0.65 }}>— {handoffMeta.reason}</span>
              )}
            </div>
          )}

          {!isUser && reasoning && (
            <OrrenReasoningBlock
              content={reasoning}
              display={behavior.reasoningDisplay}
              streaming={isStreaming && !content && !allTools.some((tool) => !tool.done)}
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
              <OrrenMarkdown
                content={content}
                className="orren-md-user"
              />
            ) : (
              <OrrenMarkdown content={content} streaming={isStreaming} />
            )
          ) : isStreaming && !(reasoning && behavior.reasoningDisplay !== "hidden") && visibleToolNodes.length === 0 ? (
            <div className="orren-typing-dots" aria-label="Agent is responding">
              <span />
              <span />
              <span />
            </div>
          ) : null}
        </div>

        {isUser ? (
          content && (behavior.allowMessageCopy ?? true) ? (
            <div
              className={cn(
                "orren-msg-footer",
                isBubble && "orren-msg-footer-right"
              )}
              data-slot="message-actions"
            >
              <MessageCopy text={content} label="Copy message" />
            </div>
          ) : null
        ) : (
          <div className="orren-msg-footer" data-slot="message-actions">
            {isStreaming ? (
              content || visibleToolNodes.length > 0 ? (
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
        )}
      </div>
    </div>
  );
}
