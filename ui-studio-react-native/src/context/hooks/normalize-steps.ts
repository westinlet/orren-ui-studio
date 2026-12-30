import { isDeniedToolApproval } from "@westinlet/orren-core";
import type {
  OrrenFileAttachment,
  OrrenStep,
  OrrenToolApprovalResolution,
  OrrenToolApprovalScope,
  OrrenToolApprovalStatus,
} from "../../types";

interface RawGatewayStep {
  _id: string;
  stepIndex?: number;
  kind?: string;
  type?: string;
  content?: string;
  reasoning?: string;
  toolCallId?: string;
  toolName?: string;
  mcpServerName?: string;
  toolArgs?: string;
  toolResult?: string;
  toolCalls?: OrrenStep["toolCalls"];
  isError?: boolean;
  toolIsError?: boolean;
  durationMs?: number;
  approvalId?: string;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  attachments?: OrrenFileAttachment[];
  usage?: OrrenStep["usage"];
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  totalCostUsd?: number;
  tokensBefore?: number;
  tokensAfter?: number;
  agentId?: string;
  agentName?: string;
  agentAvatarUrl?: string;
  createdAt: number;
  isStreaming?: boolean;
}

function mergeAssistantStep(
  current: OrrenStep,
  raw: RawGatewayStep,
  kind: string
): void {
  if (raw.agentName && !current.agentName) {
    current.agentName = raw.agentName;
  }
  if (kind === "thinking" && raw.content) {
    current.reasoning = current.reasoning
      ? `${current.reasoning}\n${raw.content}`
      : raw.content;
  } else if (kind === "tool_call") {
    let parsedArgs: Record<string, unknown> | undefined;
    if (raw.toolArgs) {
      try {
        parsedArgs = JSON.parse(raw.toolArgs) as Record<string, unknown>;
      } catch {
        parsedArgs = { raw: raw.toolArgs };
      }
    }
    const isDenied = isDeniedToolApproval(raw);
    const isErr = Boolean(raw.isError || raw.toolIsError || isDenied);
    const isRunning =
      raw.approvalStatus === "pending" ||
      (raw.approvalStatus === "approved" && raw.toolResult === undefined);
    current.toolCalls = [
      ...(current.toolCalls ?? []),
      {
        id: raw.toolCallId || raw._id,
        name: raw.toolName || "tool",
        mcpServerName: raw.mcpServerName,
        args: parsedArgs,
        result: raw.toolResult,
        isError: isErr,
        durationMs: raw.durationMs,
        createdAt: raw.createdAt,
        status: (isRunning ? "running" : isErr ? "error" : "done") as
          | "running"
          | "error"
          | "done",
        approvalId: raw.approvalId,
        approvalStatus: raw.approvalStatus,
        approvalScope: raw.approvalScope,
        approvalReason: raw.approvalReason,
        approvalResolution: raw.approvalResolution,
      },
    ];
  } else if (kind === "assistant_text") {
    current._id = raw._id;
    current.content = current.content
      ? `${current.content}\n\n${raw.content || ""}`
      : raw.content || "";
    if (raw.attachments?.length) {
      current.attachments = [...(current.attachments ?? []), ...raw.attachments];
    }
  }
  if (raw.totalTokens || raw.inputTokens || raw.outputTokens) {
    const prev = current.usage;
    current.usage = {
      inputTokens: (prev?.inputTokens ?? 0) + (raw.inputTokens ?? 0),
      cachedInputTokens:
        (prev?.cachedInputTokens ?? 0) + (raw.cachedInputTokens ?? 0),
      outputTokens: (prev?.outputTokens ?? 0) + (raw.outputTokens ?? 0),
      totalTokens: (prev?.totalTokens ?? 0) + (raw.totalTokens ?? 0),
      costUsd:
        raw.totalCostUsd !== undefined
          ? (prev?.costUsd ?? 0) + raw.totalCostUsd
          : prev?.costUsd,
    };
  }
}

export function normalizeGatewaySteps(rawSteps: unknown[]): OrrenStep[] {
  const out: OrrenStep[] = [];
  let currentAssistant: OrrenStep | null = null;

  const flushAssistant = () => {
    if (currentAssistant) {
      out.push(currentAssistant);
      currentAssistant = null;
    }
  };

  for (let i = 0; i < rawSteps.length; i++) {
    const raw = rawSteps[i] as RawGatewayStep;
    if (!raw || typeof raw !== "object") continue;

    if (!raw.kind && raw.type) {
      flushAssistant();
      out.push(raw as OrrenStep);
      continue;
    }

    const kind = raw.kind || "";
    if (kind === "user_message" || kind === "steer_message") {
      flushAssistant();
      out.push({
        _id: raw._id,
        stepIndex: raw.stepIndex ?? i,
        type: "user",
        content: raw.content || "",
        attachments: raw.attachments,
        createdAt: raw.createdAt,
      });
    } else if (kind === "compaction") {
      flushAssistant();
      out.push({
        _id: raw._id,
        stepIndex: raw.stepIndex ?? i,
        type: "compaction",
        content: raw.content,
        tokensBefore: raw.tokensBefore,
        tokensAfter: raw.tokensAfter,
        createdAt: raw.createdAt,
      });
    } else if (
      kind === "thinking" ||
      kind === "tool_call" ||
      kind === "assistant_text"
    ) {
      if (!currentAssistant) {
        currentAssistant = {
          _id: raw._id,
          stepIndex: raw.stepIndex ?? i,
          type: "assistant",
          content: "",
          agentId: raw.agentId,
          agentName: raw.agentName,
          agentAvatarUrl: raw.agentAvatarUrl,
          createdAt: raw.createdAt,
        };
      }
      mergeAssistantStep(currentAssistant, raw, kind);
    }
  }

  flushAssistant();
  return out;
}

export const DESIGN_PREVIEW_STEPS: OrrenStep[] = [
  {
    _id: "preview_1",
    stepIndex: 0,
    type: "user",
    content: "Can you check why mobile checkout latency spiked over the last hour?",
    createdAt: Date.now() - 120_000,
  },
  {
    _id: "preview_2",
    stepIndex: 1,
    type: "assistant",
    reasoning:
      "I should inspect the API p95 latency metric and recent deploys to isolate whether the spike is regional or tied to a release.",
    toolCalls: [
      {
        id: "tc_1",
        name: "metrics.query_latency",
        args: { service: "checkout-api", window: "1h", quantile: "p95" },
        result: '{"p95_ms": 842, "baseline_ms": 190, "region": "us-west-2"}',
        status: "done",
      },
    ],
    content:
      "Checkout **p95 latency** jumped from `190ms` to `842ms` in `us-west-2` starting 42 minutes ago.\n\n### Root cause\n- Connection pool saturation on `orders-replica-2`\n- Retry storm triggered by mobile clients timing out at 500ms\n\nWould you like me to draft a rollback or bump the pool limit?",
    usage: { inputTokens: 1420, outputTokens: 218, totalTokens: 1638 },
    createdAt: Date.now() - 95_000,
  },
];
