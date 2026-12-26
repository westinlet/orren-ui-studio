import type { OrrenCoreStreamEvent, OrrenStreamUsage } from "./protocol-types";

export interface OrrenHeadlessToolCall {
  id: string;
  toolName: string;
  mcpServerName?: string;
  args: string;
  result?: string;
  isError?: boolean;
  done: boolean;
  startedAt: number;
  finishedAt?: number;
  durationMs?: number;
}

export interface OrrenHeadlessMcpOauthNotice {
  mcpServerId?: string;
  serverName?: string;
  reason?: string;
  connectUrl?: string;
}

export interface OrrenHeadlessRunState {
  isStreaming: boolean;
  runId: string | null;
  text: string;
  reasoning: string;
  toolCalls: OrrenHeadlessToolCall[];
  usage: OrrenStreamUsage | null;
  error: string | null;
  redirectTargetMachineId?: string | null;
  mcpOauthRequired?: OrrenHeadlessMcpOauthNotice | null;
}

export function createInitialHeadlessRunState(): OrrenHeadlessRunState {
  return {
    isStreaming: false,
    runId: null,
    text: "",
    reasoning: "",
    toolCalls: [],
    usage: null,
    error: null,
    redirectTargetMachineId: null,
    mcpOauthRequired: null,
  };
}

/**
 * Pure reducer applying a single Orren stream event to headless run state.
 */
export function reduceHeadlessStreamEvent(
  state: OrrenHeadlessRunState,
  event: OrrenCoreStreamEvent,
  nowMs: number = Date.now()
): OrrenHeadlessRunState {
  switch (event.type) {
    case "run_started":
    case "start":
      return {
        ...state,
        isStreaming: true,
        runId: event.runId ?? state.runId,
        error: null,
      };
    case "text_delta":
    case "delta":
      return {
        ...state,
        isStreaming: true,
        text: state.text + (event.delta ?? ""),
      };
    case "reasoning_delta":
    case "thinking_delta":
      return {
        ...state,
        isStreaming: true,
        reasoning: state.reasoning + (event.delta ?? ""),
      };
    case "tool_start":
    case "tool_call":
      return applyToolStart(state, event, nowMs);
    case "tool_end":
    case "tool_result":
      return applyToolEnd(state, event, nowMs);
    case "usage":
      return {
        ...state,
        usage: event.usage ?? state.usage,
      };
    case "session_redirect":
      return {
        ...state,
        redirectTargetMachineId: event.targetMachineId ?? null,
      };
    case "mcp_oauth_required":
      return {
        ...state,
        mcpOauthRequired: {
          mcpServerId: event.mcpServerId,
          serverName: event.serverName ?? event.mcpServerName,
          reason: event.reason,
          connectUrl: event.connectUrl,
        },
      };
    case "error":
    case "run_failed":
      return {
        ...state,
        isStreaming: false,
        usage: event.usage ?? state.usage,
        error: event.message ?? "Stream error",
      };
    case "done":
    case "turn_complete":
    case "run_completed":
    case "run_cancelled":
    case "cancelled":
      return {
        ...state,
        isStreaming: false,
        usage: event.usage ?? state.usage,
      };
    default:
      return state;
  }
}

function applyToolStart(
  state: OrrenHeadlessRunState,
  event: OrrenCoreStreamEvent,
  nowMs: number
): OrrenHeadlessRunState {
  const id = event.toolCallId ?? `tc_${state.toolCalls.length + 1}`;
  const args = event.args ? JSON.stringify(event.args) : "{}";
  const next: OrrenHeadlessToolCall = {
    id,
    toolName: event.toolName ?? "tool",
    mcpServerName: event.mcpServerName,
    args,
    done: false,
    startedAt: nowMs,
  };
  return {
    ...state,
    isStreaming: true,
    toolCalls: upsertById(state.toolCalls, next, (item) => item.id),
  };
}

function applyToolEnd(
  state: OrrenHeadlessRunState,
  event: OrrenCoreStreamEvent,
  nowMs: number
): OrrenHeadlessRunState {
  const targetId = event.toolCallId;
  const idx = targetId
    ? state.toolCalls.findIndex((t) => t.id === targetId)
    : state.toolCalls.findIndex((t) => !t.done);
  if (idx === -1) return state;

  const existing = state.toolCalls[idx]!;
  const updated: OrrenHeadlessToolCall = {
    ...existing,
    result: event.result ?? existing.result,
    isError: event.isError ?? existing.isError,
    done: true,
    finishedAt: nowMs,
    durationMs: Math.max(0, nowMs - existing.startedAt),
  };
  const nextCalls = [...state.toolCalls];
  nextCalls[idx] = updated;
  return { ...state, toolCalls: nextCalls };
}

export function upsertById<T>(
  items: readonly T[],
  nextItem: T,
  getId: (item: T) => string
): T[] {
  const id = getId(nextItem);
  const idx = items.findIndex((item) => getId(item) === id);
  if (idx === -1) return [...items, nextItem];
  const copy = [...items];
  copy[idx] = nextItem;
  return copy;
}

export function removeById<T>(
  items: readonly T[],
  id: string,
  getId: (item: T) => string
): T[] {
  return items.filter((item) => getId(item) !== id);
}
