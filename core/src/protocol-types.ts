export type OrrenCoreLimitErrorCode =
  | "end_user_disabled"
  | "end_user_quota_exceeded"
  | "end_user_spend_limit_exceeded"
  | "session_cost_limit_exceeded"
  | "end_user_rate_limited"
  | "user_group_limit_exceeded"
  | "external_usage_limit_exceeded"
  | "usage_limit_exceeded"
  | "billing_required";

export type OrrenCoreLimitStatus =
  | "disabled"
  | "quota_exceeded"
  | "spend_limit_exceeded"
  | "session_cost_limit_exceeded"
  | "rate_limited"
  | "group_limit_exceeded"
  | "global_limit_exceeded";

export type OrrenCoreEndUserLimitStatus = "active" | OrrenCoreLimitStatus;

export const ORREN_LIMIT_ERROR_CODES: ReadonlySet<string> = new Set<string>([
  "end_user_disabled",
  "end_user_quota_exceeded",
  "end_user_spend_limit_exceeded",
  "session_cost_limit_exceeded",
  "end_user_rate_limited",
  "user_group_limit_exceeded",
  "external_usage_limit_exceeded",
  "usage_limit_exceeded",
  "billing_required",
]);

export function mapLimitCodeToStatus(code: string): OrrenCoreLimitStatus {
  switch (code) {
    case "end_user_disabled":
      return "disabled";
    case "end_user_quota_exceeded":
      return "quota_exceeded";
    case "end_user_spend_limit_exceeded":
      return "spend_limit_exceeded";
    case "session_cost_limit_exceeded":
      return "session_cost_limit_exceeded";
    case "end_user_rate_limited":
      return "rate_limited";
    case "user_group_limit_exceeded":
      return "group_limit_exceeded";
    default:
      return "global_limit_exceeded";
  }
}

export interface OrrenStreamUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface OrrenSseFrame {
  event?: string;
  id?: string;
  retry?: number;
  data: string;
}

export interface OrrenWsFrame {
  type: string;
  payload?: Record<string, unknown>;
  raw: string;
}

export interface OrrenGuardrailMatchedEntity {
  category: string;
  count: number;
}

export interface OrrenCoreStreamEvent {
  type: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  mcpServerId?: string;
  mcpServerName?: string;
  serverName?: string;
  connectUrl?: string;
  expiresAt?: number;
  args?: Record<string, unknown>;
  result?: string;
  isError?: boolean;
  message?: string;
  content?: string;
  runId?: string;
  nextRunId?: string;
  targetMachineId?: string;
  usage?: OrrenStreamUsage;
  tokensBefore?: number;
  tokensAfter?: number;
  reason?: string;
  status?: string;
  sessionId?: string;
  title?: string;
  artifactId?: string;
  artifactType?: string;
  event?: string;
  databaseEvent?: Record<string, unknown>;
  stage?: string;
  ruleId?: string;
  ruleName?: string;
  ruleType?: string;
  source?: string;
  action?: string;
  outcome?: string;
  matchedEntities?: OrrenGuardrailMatchedEntity[];
}

export type OrrenCoreDefaultMidRunBehavior = "queue" | "steer";
export type OrrenCoreQueuePauseReason = "user" | "cancelled" | "error" | "edit";
