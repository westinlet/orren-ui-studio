import type {
  OrrenToolApprovalResolution,
  OrrenToolApprovalScope,
  OrrenToolApprovalStatus,
  OrrenUserQuestionStatus,
} from "../../../types";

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
