"use client";

import React from "react";
import { Waypoints } from "lucide-react";
import { isPendingToolApproval } from "@westinlet/orren-core";
import {
  isArtifactCardToolName,
  parseArtifactToolResult,
  parseFeedbackRequestToolResult,
  parseFeedbackSubmittedToolResult,
  parseMcpConnectToolResult,
  type OrrenBehaviorConfig,
  type OrrenLiveToolCall,
} from "../../../types";
import type { OrrenContextValue } from "../../../context/orren-provider";
import { OrrenToolCallCard } from "../orren-tool-call-card";
import { OrrenToolCallGroup } from "../orren-tool-call-group";
import { OrrenMcpConnectCard } from "../orren-mcp-connect-card";
import { OrrenToolApprovalCard } from "../orren-tool-approval-card";
import { OrrenUserQuestionCard } from "../orren-user-question-card";
import { OrrenFeedbackCard } from "../orren-feedback-card";
import {
  OrrenGeneratedImageCard,
  type OrrenGeneratedImageCall,
} from "../orren-generated-image-card";
import { OrrenArtifactCard } from "../orren-artifact-card";
import { OrrenDatabaseCard } from "../orren-databases";
import { OrrenSubagentTraceCard } from "./message-item-subagent";
import type { OrrenToolCallDescriptor } from "./message-item-types";

const DATABASE_CARD_TOOLS = new Set([
  "db_create_database",
  "db_create_table",
  "db_alter_table",
  "db_query",
  "db_sql_query",
  "db_insert_row",
  "db_bulk_upsert",
]);

export function mapLiveToolsToDescriptors(
  tools?: OrrenToolCallDescriptor[],
  liveTools?: OrrenLiveToolCall[]
): OrrenToolCallDescriptor[] {
  return [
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
}

function parseJsonRecord(value?: string | Record<string, unknown>): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "object") return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function isGenImageDescriptor(t: OrrenToolCallDescriptor): boolean {
  return t.toolName === "generate_image";
}

function getMcpConnectAllowedOrigins(
  orrenCtx: OrrenContextValue | null
): string[] {
  if (orrenCtx?.trustedOAuthOrigins) {
    return orrenCtx.trustedOAuthOrigins;
  }
  if (orrenCtx?.client) {
    return orrenCtx.client.getTrustedOrigins();
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return [window.location.origin];
  }
  return [];
}

function renderRegularToolBatch(
  batch: OrrenToolCallDescriptor[],
  opts: {
    behavior: OrrenBehaviorConfig;
    shouldGroupTools: boolean;
    renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  }
): React.ReactNode[] {
  if (batch.length === 0 || opts.behavior.toolCallsDisplay === "hidden") {
    return [];
  }
  if (opts.shouldGroupTools) {
    return [
      <OrrenToolCallGroup
        key={`group:${batch[0]!.toolCallId}`}
        tools={batch}
        display={opts.behavior.toolCallsDisplay}
        renderToolCall={opts.renderToolCall}
      />,
    ];
  }
  return batch.map((tool) => {
    if (opts.renderToolCall && opts.behavior.toolCallsDisplay === "detailed") {
      const custom = opts.renderToolCall(tool);
      if (custom !== undefined && custom !== null) {
        return <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>;
      }
    }
    return (
      <OrrenToolCallCard
        key={tool.toolCallId}
        toolName={tool.toolName}
        mcpServerName={tool.mcpServerName}
        args={tool.args}
        result={tool.result}
        isError={tool.isError}
        done={tool.done ?? true}
        approvalStatus={tool.approvalStatus}
        approvalScope={tool.approvalScope}
        approvalReason={tool.approvalReason}
        approvalResolution={tool.approvalResolution}
        display={opts.behavior.toolCallsDisplay}
      />
    );
  });
}

function renderArtifactCardNode(
  tool: OrrenToolCallDescriptor,
  orrenCtx: OrrenContextValue | null
): React.ReactNode | null {
  const isComplete = Boolean(tool.done || tool.result !== undefined);
  const parsedArtifact = parseArtifactToolResult(
    tool.result,
    tool.toolName,
    tool.args
  );
  if (isComplete && !parsedArtifact) {
    return null;
  }
  const rawArgsObj = parseJsonRecord(tool.args);
  const pendingTitle =
    typeof rawArgsObj.title === "string" && rawArgsObj.title.trim()
      ? rawArgsObj.title.trim()
      : tool.toolName === "artifact_save_image"
        ? "Saving image…"
        : "Updating page…";
  return (
    <OrrenArtifactCard
      key={tool.toolCallId}
      artifact={parsedArtifact}
      title={pendingTitle}
      artifactType={tool.toolName === "artifact_save_image" ? "image" : "page"}
      status={isComplete ? "complete" : "running"}
      isActive={Boolean(
        parsedArtifact?.artifactId &&
          orrenCtx?.activeArtifactId === parsedArtifact.artifactId
      )}
      onOpen={(id) => orrenCtx?.openArtifact(id)}
    />
  );
}

function renderDatabaseCardNode(
  tool: OrrenToolCallDescriptor,
  orrenCtx: OrrenContextValue | null
): React.ReactNode | null {
  if (!tool.result) return null;
  const parsedDb = parseJsonRecord(tool.result);
  const rawArgs = parseJsonRecord(tool.args);
  const dbId =
    (typeof parsedDb.databaseId === "string" && parsedDb.databaseId) ||
    (typeof rawArgs.databaseId === "string" && rawArgs.databaseId) ||
    null;
  if (!dbId) return null;

  const tblId =
    (typeof parsedDb.tableId === "string" && parsedDb.tableId) ||
    (typeof rawArgs.tableId === "string" && rawArgs.tableId) ||
    undefined;
  const dbName =
    (typeof parsedDb.name === "string" &&
      tool.toolName === "db_create_database" &&
      parsedDb.name) ||
    "Database";
  const tblName =
    (typeof parsedDb.name === "string" &&
      tool.toolName === "db_create_table" &&
      parsedDb.name) ||
    (typeof parsedDb.slug === "string" ? parsedDb.slug : undefined);

  return (
    <OrrenDatabaseCard
      key={tool.toolCallId}
      databaseId={dbId}
      databaseName={dbName}
      tableId={tblId}
      tableName={tblName}
      action={tool.toolName.replace(/^db_/, "")}
      rowsReturned={
        typeof parsedDb.rowsReturned === "number"
          ? parsedDb.rowsReturned
          : undefined
      }
      onOpen={(dId, tId) => {
        orrenCtx?.closeArtifact();
        orrenCtx?.openDatabase(dId, tId ?? null);
      }}
    />
  );
}

export interface BuildVisibleToolNodesParams {
  allTools: OrrenToolCallDescriptor[];
  behavior: OrrenBehaviorConfig;
  subagentDisplay: "hidden" | "badge" | "detailed";
  shouldGroupTools: boolean;
  orrenCtx: OrrenContextValue | null;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderToolApprovalCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderUserQuestionCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderFeedbackCard?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  renderGeneratedImages?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
}

type ToolResolution =
  | { kind: "skip" }
  | { kind: "regular" }
  | { kind: "special"; node: React.ReactNode };

function resolveSubagentToolNode(
  tool: OrrenToolCallDescriptor,
  subagentDisplay: "hidden" | "badge" | "detailed"
): ToolResolution | null {
  if (tool.toolName === "handoff_to_agent") {
    if (subagentDisplay === "detailed" && tool.isError) {
      return {
        kind: "special",
        node: (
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
        ),
      };
    }
    return { kind: "skip" };
  }

  if (tool.toolName === "call_subagent") {
    if (subagentDisplay === "hidden") return { kind: "skip" };
    if (subagentDisplay === "badge") {
      const label = tool.delegatedAgentName || tool.subagentAlias || "Subagent";
      return {
        kind: "special",
        node: (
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
        ),
      };
    }
    return {
      kind: "special",
      node: <OrrenSubagentTraceCard key={tool.toolCallId} tool={tool} />,
    };
  }

  return null;
}

function resolveSpecialToolNode(
  tool: OrrenToolCallDescriptor,
  params: BuildVisibleToolNodesParams,
  genImageState: {
    turnCalls: OrrenGeneratedImageCall[];
    rendered: boolean;
  }
): ToolResolution {
  if (tool.toolName === "update_plan") return { kind: "skip" };

  const subagentResult = resolveSubagentToolNode(tool, params.subagentDisplay);
  if (subagentResult) return subagentResult;

  if (isPendingToolApproval(tool)) {
    const custom = params.renderToolApprovalCard?.(tool);
    return {
      kind: "special",
      node:
        custom !== undefined && custom !== null ? (
          <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>
        ) : (
          <OrrenToolApprovalCard
            key={tool.toolCallId}
            approvalId={tool.approvalId!}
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
        ),
    };
  }

  if (tool.toolName === "ask_user") {
    const custom = params.renderUserQuestionCard?.(tool);
    return {
      kind: "special",
      node:
        custom !== undefined && custom !== null ? (
          <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>
        ) : (
          <OrrenUserQuestionCard
            key={tool.toolCallId}
            questionId={tool.questionId}
            toolCallId={tool.toolCallId}
            args={tool.args}
            result={tool.result}
            status={tool.questionStatus}
          />
        ),
    };
  }

  const isFeedbackTool =
    tool.toolName === "request_feedback" ||
    tool.toolName === "submit_feedback" ||
    Boolean(parseFeedbackRequestToolResult(tool.result)) ||
    Boolean(parseFeedbackSubmittedToolResult(tool.result));
  if (isFeedbackTool) {
    const custom = params.renderFeedbackCard?.(tool);
    return {
      kind: "special",
      node:
        custom !== undefined && custom !== null ? (
          <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>
        ) : (
          <OrrenFeedbackCard
            key={tool.toolCallId}
            toolCallId={tool.toolCallId}
            toolName={tool.toolName}
            questionId={tool.questionId}
            questionStatus={tool.questionStatus}
            args={tool.args}
            result={tool.result}
          />
        ),
    };
  }

  if (isGenImageDescriptor(tool)) {
    const custom = params.renderGeneratedImages?.(tool);
    if (custom !== undefined && custom !== null) {
      return {
        kind: "special",
        node: <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>,
      };
    }
    if (genImageState.rendered) return { kind: "skip" };
    genImageState.rendered = true;
    const calls =
      genImageState.turnCalls.length > 0
        ? genImageState.turnCalls
        : [
            {
              toolCallId: tool.toolCallId,
              toolName: tool.toolName,
              args: tool.args,
              result: tool.result,
              isError: tool.isError,
              done: tool.done ?? tool.result !== undefined,
              startedAt: tool.startedAt ?? tool.createdAt,
            },
          ];
    return {
      kind: "special",
      node: (
        <OrrenGeneratedImageCard
          key={`turn-generated-images-${genImageState.turnCalls[0]?.toolCallId ?? tool.toolCallId}`}
          calls={calls}
        />
      ),
    };
  }

  const mcpPayload = parseMcpConnectToolResult(tool.result, tool.toolName, {
    allowedOrigins: getMcpConnectAllowedOrigins(params.orrenCtx),
  });
  if (mcpPayload) {
    return {
      kind: "special",
      node: <OrrenMcpConnectCard key={tool.toolCallId} payload={mcpPayload} />,
    };
  }

  if (isArtifactCardToolName(tool.toolName) && !tool.isError) {
    const artifactNode = renderArtifactCardNode(tool, params.orrenCtx);
    if (artifactNode) {
      return {
        kind: "special",
        node: artifactNode,
      };
    }
  }

  if (DATABASE_CARD_TOOLS.has(tool.toolName) && !tool.isError) {
    const dbNode = renderDatabaseCardNode(tool, params.orrenCtx);
    if (dbNode) return { kind: "special", node: dbNode };
  }

  return { kind: "regular" };
}

export function buildVisibleToolNodes(
  params: BuildVisibleToolNodesParams
): React.ReactNode[] {
  const { allTools, behavior, shouldGroupTools, renderToolCall } = params;
  if (allTools.length === 0) return [];

  const nodes: React.ReactNode[] = [];
  let regularBatch: OrrenToolCallDescriptor[] = [];

  const flush = () => {
    if (regularBatch.length === 0) return;
    const batch = regularBatch;
    regularBatch = [];
    nodes.push(
      ...renderRegularToolBatch(batch, {
        behavior,
        shouldGroupTools,
        renderToolCall,
      })
    );
  };

  const genImageState = {
    turnCalls: !params.renderGeneratedImages
      ? allTools.filter(isGenImageDescriptor).map((t) => ({
          toolCallId: t.toolCallId,
          toolName: t.toolName,
          args: t.args,
          result: t.result,
          isError: t.isError,
          done: t.done ?? t.result !== undefined,
          startedAt: t.startedAt ?? t.createdAt,
        }))
      : [],
    rendered: false,
  };

  for (const tool of allTools) {
    const resolved = resolveSpecialToolNode(tool, params, genImageState);
    if (resolved.kind === "skip") continue;
    if (resolved.kind === "special") {
      flush();
      nodes.push(resolved.node);
      continue;
    }
    if (behavior.toolCallsDisplay === "hidden") continue;
    regularBatch.push(tool);
  }

  flush();
  return nodes;
}
