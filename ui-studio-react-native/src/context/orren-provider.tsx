import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Linking, useColorScheme } from "react-native";
import {
  OrrenApiError,
  OrrenNativeClient,
  isOrrenLimitError,
  type OrrenNativeClientOptions,
  type OrrenStreamEvent,
} from "../client/orren-native-client";
import { OrrenLimitBanner } from "../components/primitives/orren-limit-banner";
import {
  mergeOrrenConfig,
  resolveNativeTheme,
  type ResolvedOrrenTheme,
} from "../theme";
import type { OrrenToolCallFormatter } from "../lib/format-tool-call";
import type {
  OrrenAgentInfo,
  OrrenCustomContext,
  OrrenDeepPartialConfig,
  OrrenEmbedConfig,
  OrrenEndUserStatus,
  OrrenFeedbackRating,
  OrrenLimitEventInfo,
  OrrenFileAttachment,
  OrrenMessageQueueState,
  OrrenNativeAdapters,
  OrrenParticipantOverride,
  OrrenPersistentAgentSummary,
  OrrenPickedFile,
  OrrenQueuedMessage,
  OrrenSession,
  OrrenSessionArchiveFilter,
  OrrenStep,
  OrrenTaskPlan,
  OrrenToolApprovalDecision,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUploadedFile,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../types";

export interface OrrenImageGalleryState {
  images: Array<{
    fileId: string;
    filename: string;
    localUri?: string;
    sessionId?: string;
  }>;
  initialIndex: number;
}

export interface OrrenContextValue {
  client: OrrenNativeClient;
  config: OrrenEmbedConfig;
  theme: ResolvedOrrenTheme;
  adapters: OrrenNativeAdapters;
  readOnly: boolean;
  designPreview: boolean;
  isLoadingConfig: boolean;
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  selectAgent: (agentId: string) => Promise<void>;
  sessions: OrrenSession[];
  activeSession: OrrenSession | null;
  activeSessionId: string | null;
  archiveFilter: OrrenSessionArchiveFilter;
  setArchiveFilter: (filter: OrrenSessionArchiveFilter) => void;
  sessionSearch: string;
  setSessionSearch: (search: string) => void;
  isLoadingSessions: boolean;
  refreshSessions: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  startNewSession: () => Promise<void>;
  archiveSession: (sessionId: string) => Promise<void>;
  unarchiveSession: (sessionId: string) => Promise<void>;
  steps: OrrenStep[];
  isLoadingSteps: boolean;
  isStreaming: boolean;
  error: string | null;
  clearError: () => void;
  sendMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  steerRun: (content: string) => Promise<void>;
  cancelRun: () => Promise<void>;
  taskPlan: OrrenTaskPlan | null;
  queue: OrrenMessageQueueState;
  editingQueuedItem: OrrenQueuedMessage | null;
  setEditingQueuedItem: (item: OrrenQueuedMessage | null) => void;
  enqueueMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  saveEditedQueuedMessage: (itemId: string, content: string) => Promise<void>;
  deleteQueuedMessage: (itemId: string) => Promise<void>;
  moveQueuedMessage: (itemId: string, direction: "up" | "down") => Promise<void>;
  toggleQueuePaused: () => Promise<void>;
  clearQueue: () => Promise<void>;
  sendQueuedMessageNow: (itemId: string) => Promise<void>;
  pendingApprovals: OrrenToolApprovalRecord[];
  resolveToolApproval: (
    approvalId: string,
    decision: OrrenToolApprovalDecision,
    scope?: OrrenToolApprovalScope
  ) => Promise<void>;
  pendingQuestions: OrrenUserQuestionRecord[];
  answerUserQuestion: (
    questionId: string,
    answers: OrrenUserQuestionAnswerItem[]
  ) => Promise<void>;
  submitFeedback: (params: {
    rating: OrrenFeedbackRating;
    stepId?: string;
    comment?: string;
  }) => Promise<void>;
  sessionFiles: OrrenUploadedFile[];
  refreshSessionFiles: () => Promise<void>;
  deleteSessionFile: (fileId: string) => Promise<void>;
  filesModalOpen: boolean;
  setFilesModalOpen: (open: boolean) => void;
  gallery: OrrenImageGalleryState | null;
  openGallery: (state: OrrenImageGalleryState) => void;
  closeGallery: () => void;
  persistentAgents: OrrenPersistentAgentSummary[];
  refreshPersistentAgents: () => Promise<void>;
  agentIdentity: { name: string; avatarUrl?: string };
  userIdentity: { name: string; avatarUrl?: string };
  agentNamesById: Record<string, string>;
  formatToolCall?: OrrenToolCallFormatter;
  simulateStream: () => void;
  endUserStatus: OrrenEndUserStatus | null;
  limitError: OrrenLimitEventInfo | null;
  refreshEndUserStatus: () => Promise<OrrenEndUserStatus | null>;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
}

const OrrenContext = createContext<OrrenContextValue | null>(null);

export function useOrren(): OrrenContextValue {
  const ctx = useContext(OrrenContext);
  if (!ctx) {
    throw new Error("useOrren must be used inside <OrrenProvider>.");
  }
  return ctx;
}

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

function normalizeGatewaySteps(rawSteps: unknown[]): OrrenStep[] {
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

    // Already normalized turn (e.g. Design Preview or optimistic step)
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
      continue;
    }

    if (kind === "compaction") {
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
      continue;
    }

    if (kind === "thinking" || kind === "tool_call" || kind === "assistant_text") {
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
      if (raw.agentName && !currentAssistant.agentName) {
        currentAssistant.agentName = raw.agentName;
      }
      if (kind === "thinking" && raw.content) {
        currentAssistant.reasoning = currentAssistant.reasoning
          ? `${currentAssistant.reasoning}\n${raw.content}`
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
        const isErr = Boolean(raw.isError || raw.toolIsError);
        const tc = {
          id: raw.toolCallId || raw._id,
          name: raw.toolName || "tool",
          mcpServerName: raw.mcpServerName,
          args: parsedArgs,
          result: raw.toolResult,
          isError: isErr,
          durationMs: raw.durationMs,
          createdAt: raw.createdAt,
          status: (isErr ? "error" : "done") as "error" | "done",
        };
        currentAssistant.toolCalls = [...(currentAssistant.toolCalls ?? []), tc];
      } else if (kind === "assistant_text") {
        currentAssistant._id = raw._id;
        currentAssistant.content = currentAssistant.content
          ? `${currentAssistant.content}\n\n${raw.content || ""}`
          : raw.content || "";
        if (raw.attachments?.length) {
          currentAssistant.attachments = [
            ...(currentAssistant.attachments ?? []),
            ...raw.attachments,
          ];
        }
      }
      if (raw.totalTokens || raw.inputTokens || raw.outputTokens) {
        const prev = currentAssistant.usage;
        currentAssistant.usage = {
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
  }

  flushAssistant();
  return out;
}

const DESIGN_PREVIEW_STEPS: OrrenStep[] = [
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

export interface OrrenProviderProps extends OrrenNativeClientOptions {
  /** Local theme/layout/behavior/identity overrides (merged on top of remote embedId config when present). */
  config?: OrrenDeepPartialConfig;
  agent?: OrrenParticipantOverride;
  user?: OrrenParticipantOverride;
  adapters?: OrrenNativeAdapters;
  initialSessionId?: string;
  readOnly?: boolean;
  designPreview?: boolean;
  onSessionChange?: (session: OrrenSession | null) => void;
  onError?: (error: Error) => void;
  /** Optional reactive client UI context sent on each turn when `config.behavior.allowClientContext !== false`. */
  clientContext?: OrrenCustomContext | null;
  /** Optional lazy callback returning per-turn client UI context right before sending/queuing/steering. */
  getTurnContext?: () =>
    | OrrenCustomContext
    | null
    | undefined
    | Promise<OrrenCustomContext | null | undefined>;
  /** Optional custom formatter to override default human-readable tool call display labels. */
  formatToolCall?: OrrenToolCallFormatter;
  onLimitReached?: (info: OrrenLimitEventInfo) => void;
  onQuotaExceeded?: (info: OrrenLimitEventInfo) => void;
  onRateLimited?: (info: OrrenLimitEventInfo) => void;
  onUserDisabled?: (info: OrrenLimitEventInfo) => void;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  children: React.ReactNode;
}

export function OrrenProvider({
  config: localConfig,
  agent: agentOverride,
  user: userOverride,
  adapters: customAdapters,
  initialSessionId,
  readOnly = false,
  designPreview = false,
  onSessionChange,
  onError,
  clientContext,
  getTurnContext,
  formatToolCall,
  onLimitReached,
  onQuotaExceeded,
  onRateLimited,
  onUserDisabled,
  onLimitCtaClick,
  renderLimitState,
  children,
  ...clientOpts
}: OrrenProviderProps) {
  const systemColorScheme = useColorScheme();
  const [remoteConfig, setRemoteConfig] =
    useState<OrrenDeepPartialConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  const client = useMemo(
    () => new OrrenNativeClient(clientOpts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      clientOpts.gatewayUrl,
      clientOpts.proxyUrl,
      clientOpts.authToken,
      clientOpts.embedId,
      clientOpts.mobileEmbedId,
      clientOpts.useMobileAttestation,
      clientOpts.agentId,
      clientOpts.environment,
      clientOpts.environmentId,
      clientOpts.traceparent,
      clientOpts.tracestate,
      clientOpts.getTraceHeaders,
    ]
  );

  const adapters = useMemo<OrrenNativeAdapters>(
    () => ({
      openUrl: async (url: string) => {
        const trimmed = url.trim();
        if (!/^(?:https?:\/\/|mailto:)/i.test(trimmed)) {
          return;
        }
        await Linking.openURL(trimmed);
      },
      ...customAdapters,
    }),
    [customAdapters]
  );

  const config = useMemo(
    () => mergeOrrenConfig(remoteConfig, localConfig),
    [remoteConfig, localConfig]
  );

  const theme = useMemo(
    () => resolveNativeTheme(config.theme, systemColorScheme),
    [config.theme, systemColorScheme]
  );

  const [agents, setAgents] = useState<OrrenAgentInfo[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    clientOpts.agentId ?? null
  );
  const [sessions, setSessions] = useState<OrrenSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSessionId ?? null
  );
  const [archiveFilter, setArchiveFilter] =
    useState<OrrenSessionArchiveFilter>("active");
  const [sessionSearch, setSessionSearch] = useState("");
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [steps, setSteps] = useState<OrrenStep[]>(
    designPreview ? DESIGN_PREVIEW_STEPS : []
  );
  const [isLoadingSteps, setIsLoadingSteps] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<OrrenMessageQueueState>({
    paused: false,
    pauseReason: null,
    items: [],
  });
  const [editingQueuedItem, setEditingQueuedItem] =
    useState<OrrenQueuedMessage | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<
    OrrenToolApprovalRecord[]
  >([]);
  const [pendingQuestions, setPendingQuestions] = useState<
    OrrenUserQuestionRecord[]
  >([]);
  const [sessionFiles, setSessionFiles] = useState<OrrenUploadedFile[]>([]);
  const [filesModalOpen, setFilesModalOpen] = useState(false);
  const [gallery, setGallery] = useState<OrrenImageGalleryState | null>(null);
  const [persistentAgents, setPersistentAgents] = useState<
    OrrenPersistentAgentSummary[]
  >([]);
  const [endUserStatus, setEndUserStatus] = useState<OrrenEndUserStatus | null>(
    null
  );
  const [limitError, setLimitError] = useState<OrrenLimitEventInfo | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  const emitLimitEvent = useCallback(
    (info: OrrenLimitEventInfo) => {
      setLimitError(info);
      onLimitReached?.(info);
      if (info.code === "end_user_quota_exceeded") {
        onQuotaExceeded?.(info);
      } else if (info.code === "end_user_rate_limited") {
        onRateLimited?.(info);
      } else if (info.code === "end_user_disabled") {
        onUserDisabled?.(info);
      }
    },
    [onLimitReached, onQuotaExceeded, onRateLimited, onUserDisabled]
  );

  const refreshEndUserStatus = useCallback(async () => {
    if (designPreview) return null;
    try {
      const next = await client.getEndUserStatus();
      setEndUserStatus(next);
      if (!next.allowed && next.code) {
        emitLimitEvent({
          code: next.code,
          status: next.status,
          message: next.message || "Usage limit reached.",
          reason: next.reason ?? null,
          readOnly: next.readOnly,
          blockReadAccess: next.blockReadAccess,
          retryAfterSeconds: next.rateLimit?.retryAfterSeconds ?? null,
          quota: next.quota,
          rateLimit: next.rateLimit ?? null,
          endUserStatus: next,
        });
      } else {
        setLimitError(null);
      }
      return next;
    } catch {
      return null;
    }
  }, [client, designPreview, emitLimitEvent]);

  useEffect(() => {
    if (designPreview) return;
    void refreshEndUserStatus();
  }, [designPreview, refreshEndUserStatus]);

  const reportError = useCallback(
    (err: unknown) => {
      if (isOrrenLimitError(err)) {
        emitLimitEvent(err.limitInfo);
        void refreshEndUserStatus();
        return;
      }
      const normalized =
        err instanceof Error ? err : new Error(String(err || "Unknown error"));
      setError(normalized.message);
      onError?.(normalized);
    },
    [emitLimitEvent, onError, refreshEndUserStatus]
  );

  // Sync remote config from UI Studio when embedId / mobileEmbedId is set
  useEffect(() => {
    if (designPreview) return;
    const embedId = client.getEmbedId();
    if (!embedId || !client.getApiBaseUrl()) return;
    let cancelled = false;
    setIsLoadingConfig(true);
    client
      .fetchRemoteEmbedConfig()
      .then((res) => {
        if (cancelled || !res) return;
        setRemoteConfig(res.config);
        if (res.allowedAgents?.length) {
          setAgents(res.allowedAgents);
        }
        if (!selectedAgentId && res.defaultAgentId) {
          setSelectedAgentId(res.defaultAgentId);
        }
      })
      .catch((err) => {
        if (!cancelled) reportError(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, designPreview, reportError, selectedAgentId]);

  const refreshSessions = useCallback(async () => {
    if (designPreview) return;
    setIsLoadingSessions(true);
    try {
      const list = await client.listSessions({
        agentId: selectedAgentId ?? undefined,
        search: sessionSearch.trim() || undefined,
        archiveFilter,
      });
      setSessions(list);
    } catch (err) {
      reportError(err);
    } finally {
      setIsLoadingSessions(false);
    }
  }, [archiveFilter, client, designPreview, reportError, selectedAgentId, sessionSearch]);

  useEffect(() => {
    if (designPreview || !client.getApiBaseUrl()) return;
    client
      .listAgents()
      .then((list) => {
        if (list.length > 0) {
          setAgents(list);
          setSelectedAgentId((prev) => prev || list[0]._id);
        }
      })
      .catch(() => {
        // Ignore if proxy or embed restricts /v1/agents
      });
  }, [client, designPreview]);

  useEffect(() => {
    if (designPreview || !client.getApiBaseUrl()) return;
    void refreshSessions();
  }, [designPreview, client, refreshSessions]);

  const loadSessionDetail = useCallback(
    async (sessionId: string) => {
      if (designPreview) return;
      setIsLoadingSteps(true);
      try {
        const data = await client.getSession(sessionId);
        setSteps(normalizeGatewaySteps(data.steps ?? []));
        setPendingApprovals(data.pendingApprovals ?? []);
        setPendingQuestions(data.pendingQuestions ?? []);
        if (data.queue) setQueue(data.queue);
        setSessions((prev) =>
          prev.some((s) => s._id === data.session._id)
            ? prev.map((s) => (s._id === data.session._id ? data.session : s))
            : [data.session, ...prev]
        );
        if (data.session.agentId) {
          setSelectedAgentId(data.session.agentId);
        }
        onSessionChange?.(data.session);
      } catch (err) {
        reportError(err);
      } finally {
        setIsLoadingSteps(false);
      }
    },
    [client, designPreview, onSessionChange, reportError]
  );

  const selectSession = useCallback(
    async (sessionId: string) => {
      streamAbortRef.current?.abort();
      setActiveSessionId(sessionId);
      setError(null);
      await loadSessionDetail(sessionId);
    },
    [loadSessionDetail]
  );

  const startNewSession = useCallback(async () => {
    streamAbortRef.current?.abort();
    setError(null);
    setPendingApprovals([]);
    setPendingQuestions([]);
    setQueue({ paused: false, pauseReason: null, items: [] });
    setEditingQueuedItem(null);
    if (config.layout.centeredStart || designPreview) {
      setActiveSessionId(null);
      setSteps([]);
      onSessionChange?.(null);
      return;
    }
    try {
      const created = await client.createSession({
        agentId: selectedAgentId ?? undefined,
      });
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created._id);
      setSteps([]);
      onSessionChange?.(created);
    } catch (err) {
      reportError(err);
    }
  }, [
    client,
    config.layout.centeredStart,
    designPreview,
    onSessionChange,
    reportError,
    selectedAgentId,
  ]);

  const selectAgent = useCallback(
    async (agentId: string) => {
      setSelectedAgentId(agentId);
      if (designPreview || !activeSessionId || isStreaming) return;
      try {
        const res = await client.switchSessionAgent(activeSessionId, agentId);
        setSessions((prev) =>
          prev.map((s) => (s._id === res.session._id ? res.session : s))
        );
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, designPreview, isStreaming, reportError]
  );

  const handleStreamEvent = useCallback(
    (
      evt: OrrenStreamEvent,
      assistantStepId: string,
      waitMode: boolean,
      bufferedRef: {
        text: string;
        reasoning: string;
        toolCalls: NonNullable<OrrenStep["toolCalls"]>;
        usage?: OrrenStep["usage"];
      }
    ) => {
      if (evt.type === "text_delta" || evt.type === "content_delta") {
        bufferedRef.text += evt.delta ?? "";
        if (!waitMode) {
          setSteps((prev) =>
            prev.map((s) =>
              s._id === assistantStepId
                ? { ...s, content: bufferedRef.text, isStreaming: true }
                : s
            )
          );
        }
      } else if (evt.type === "thinking_delta" || evt.type === "reasoning_delta") {
        bufferedRef.reasoning += evt.delta ?? "";
        if (!waitMode) {
          setSteps((prev) =>
            prev.map((s) =>
              s._id === assistantStepId
                ? { ...s, reasoning: bufferedRef.reasoning, isStreaming: true }
                : s
            )
          );
        }
      } else if (evt.type === "tool_call_start" || evt.type === "tool_start") {
        const now = Date.now();
        const id = evt.toolCallId || `tc_${now}`;
        bufferedRef.toolCalls = [
          ...bufferedRef.toolCalls.filter((t) => t.id !== id),
          {
            id,
            name: evt.toolName || "tool",
            mcpServerName: evt.mcpServerName,
            args: evt.args,
            startedAt: now,
            status: "running",
          },
        ];
        if (!waitMode) {
          setSteps((prev) =>
            prev.map((s) =>
              s._id === assistantStepId
                ? { ...s, toolCalls: [...bufferedRef.toolCalls] }
                : s
            )
          );
        }
      } else if (
        evt.type === "tool_end" ||
        evt.type === "tool_call_end" ||
        evt.type === "tool_result"
      ) {
        const id = evt.toolCallId || "";
        const finishedAt = Date.now();
        bufferedRef.toolCalls = bufferedRef.toolCalls.map((t) =>
          t.id === id
            ? {
                ...t,
                mcpServerName: evt.mcpServerName ?? t.mcpServerName,
                result: evt.result,
                isError: evt.isError,
                finishedAt,
                durationMs:
                  t.startedAt !== undefined
                    ? Math.max(0, finishedAt - t.startedAt)
                    : t.durationMs,
                status: evt.isError ? "error" : "done",
              }
            : t
        );
        if (!waitMode) {
          setSteps((prev) =>
            prev.map((s) =>
              s._id === assistantStepId
                ? { ...s, toolCalls: [...bufferedRef.toolCalls] }
                : s
            )
          );
        }
      } else if (evt.type === "tool_approval_required" && evt.approval) {
        setPendingApprovals((prev) => [
          ...prev.filter((a) => a._id !== evt.approval!._id),
          evt.approval!,
        ]);
      } else if (evt.type === "tool_approval_resolved") {
        const resolvedId = evt.approval?._id || evt.approvalId;
        if (resolvedId) {
          setPendingApprovals((prev) =>
            prev.filter((a) => a._id !== resolvedId)
          );
        }
      } else if (evt.type === "user_question_required" && evt.question) {
        setPendingQuestions((prev) => [
          ...prev.filter((q) => q._id !== evt.question!._id),
          evt.question!,
        ]);
      } else if (evt.type === "user_question_resolved") {
        const resolvedId = evt.question?._id || evt.questionId;
        if (resolvedId) {
          setPendingQuestions((prev) =>
            prev.filter((q) => q._id !== resolvedId)
          );
        }
      } else if (evt.type === "session_title_updated" && evt.title) {
        const sid = evt.sessionId || activeSessionId;
        setSessions((prev) =>
          prev.map((s) => (s._id === sid ? { ...s, title: evt.title } : s))
        );
      } else if (evt.type === "plan_update") {
        const nextPlan = evt.taskPlan ?? null;
        const sid = evt.sessionId || activeSessionId;
        if (sid) {
          setSessions((prev) =>
            prev.map((s) =>
              s._id === sid ? { ...s, taskPlan: nextPlan } : s
            )
          );
        }
      } else if (evt.type === "queue_updated" && evt.queue) {
        setQueue(evt.queue);
      } else if (evt.type === "usage" && evt.usage) {
        bufferedRef.usage = evt.usage;
      } else if (evt.type === "error" && evt.message) {
        setError(evt.message);
      } else if (
        evt.type === "done" ||
        evt.type === "turn_end" ||
        evt.type === "turn_complete"
      ) {
        setSteps((prev) =>
          prev.map((s) =>
            s._id === assistantStepId
              ? {
                  ...s,
                  content: bufferedRef.text || s.content,
                  reasoning: bufferedRef.reasoning || s.reasoning,
                  toolCalls:
                    bufferedRef.toolCalls.length > 0
                      ? [...bufferedRef.toolCalls]
                      : s.toolCalls,
                  usage: bufferedRef.usage ?? s.usage,
                  isStreaming: false,
                }
              : s
          )
        );
      }
    },
    [activeSessionId]
  );

  const clientContextRef = useRef(clientContext);
  clientContextRef.current = clientContext;
  const getTurnContextRef = useRef(getTurnContext);
  getTurnContextRef.current = getTurnContext;

  const resolveClientContext = useCallback(async (): Promise<
    OrrenCustomContext | undefined
  > => {
    if (config.behavior.allowClientContext === false) return undefined;
    let resolved = clientContextRef.current;
    if (getTurnContextRef.current) {
      try {
        const dynamicVal = await getTurnContextRef.current();
        if (dynamicVal !== undefined) resolved = dynamicVal;
      } catch {
        // Ignore callback failure
      }
    }
    return resolved !== undefined && resolved !== null ? resolved : undefined;
  }, [config.behavior.allowClientContext]);

  const sendMessage = useCallback(
    async (content: string, files?: OrrenPickedFile[]) => {
      const trimmed = content.trim();
      if (!trimmed && (!files || files.length === 0)) return;
      if (readOnly) return;
      setError(null);

      if (designPreview) {
        const userStep: OrrenStep = {
          _id: `u_${Date.now()}`,
          stepIndex: steps.length,
          type: "user",
          content: trimmed,
          attachments: files?.map((f, idx) => ({
            fileId: `local_${idx}`,
            filename: f.name,
            mimeType: f.type,
            sizeBytes: f.size,
            localUri: f.uri,
          })),
          createdAt: Date.now(),
        };
        const assistantId = `a_${Date.now() + 1}`;
        setSteps((prev) => [
          ...prev,
          userStep,
          {
            _id: assistantId,
            stepIndex: prev.length + 1,
            type: "assistant",
            content: "Preview response: your native React Native SDK is connected and styled!",
            createdAt: Date.now(),
          },
        ]);
        return;
      }

      let sid = activeSessionId;
      try {
        if (!sid) {
          const created = await client.createSession({
            agentId: selectedAgentId ?? undefined,
          });
          sid = created._id;
          setActiveSessionId(sid);
          setSessions((prev) => [created, ...prev]);
          onSessionChange?.(created);
        }

        const uploadedAttachments: OrrenFileAttachment[] = [];
        const fileIds: string[] = [];
        if (files && files.length > 0) {
          for (const file of files) {
            const uploaded = await client.uploadFile(sid, file);
            fileIds.push(uploaded._id);
            uploadedAttachments.push({
              fileId: uploaded._id,
              filename: uploaded.filename,
              mimeType: uploaded.mimeType,
              sizeBytes: uploaded.sizeBytes,
              localUri: file.uri,
            });
          }
        }

        const userStep: OrrenStep = {
          _id: `optimistic_u_${Date.now()}`,
          stepIndex: steps.length,
          type: "user",
          content: trimmed,
          attachments:
            uploadedAttachments.length > 0 ? uploadedAttachments : undefined,
          createdAt: Date.now(),
        };
        const assistantStepId = `optimistic_a_${Date.now() + 1}`;
        const activeAgent = agents.find((a) => a._id === selectedAgentId);
        const assistantStep: OrrenStep = {
          _id: assistantStepId,
          stepIndex: steps.length + 1,
          type: "assistant",
          content: "",
          agentId: selectedAgentId ?? undefined,
          agentName: activeAgent?.name,
          agentAvatarUrl: activeAgent?.avatarUrl,
          isStreaming: true,
          createdAt: Date.now(),
        };

        setSteps((prev) => [...prev, userStep, assistantStep]);
        setIsStreaming(true);

        const controller = new AbortController();
        streamAbortRef.current = controller;
        const bufferedRef = {
          text: "",
          reasoning: "",
          toolCalls: [] as NonNullable<OrrenStep["toolCalls"]>,
          usage: undefined as OrrenStep["usage"] | undefined,
        };
        const waitMode = config.behavior.streamingMode === "wait";

        const resolvedClientContext = await resolveClientContext();
        await client.sendMessageStream(
          sid,
          trimmed,
          (evt) => handleStreamEvent(evt, assistantStepId, waitMode, bufferedRef),
          {
            fileIds,
            agentId: selectedAgentId ?? undefined,
            ...(resolvedClientContext !== undefined
              ? { clientContext: resolvedClientContext }
              : {}),
            signal: controller.signal,
          }
        );

        await loadSessionDetail(sid);
        void refreshSessions();
      } catch (err) {
        reportError(err);
      } finally {
        setIsStreaming(false);
        streamAbortRef.current = null;
      }
    },
    [
      activeSessionId,
      agents,
      client,
      config.behavior.streamingMode,
      designPreview,
      handleStreamEvent,
      loadSessionDetail,
      onSessionChange,
      readOnly,
      refreshSessions,
      reportError,
      selectedAgentId,
      steps.length,
    ]
  );

  const steerRun = useCallback(
    async (content: string) => {
      if (!activeSessionId || !content.trim()) return;
      try {
        const resolvedClientContext = await resolveClientContext();
        await client.steerSession(activeSessionId, content.trim(), {
          ...(resolvedClientContext !== undefined
            ? { clientContext: resolvedClientContext }
            : {}),
        });
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, resolveClientContext]
  );

  const cancelRun = useCallback(async () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    if (!activeSessionId || designPreview) return;
    try {
      await client.cancelRun(activeSessionId);
      await loadSessionDetail(activeSessionId);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, loadSessionDetail, reportError]);

  const enqueueMessage = useCallback(
    async (content: string, files?: OrrenPickedFile[]) => {
      if (!activeSessionId) {
        await sendMessage(content, files);
        return;
      }
      try {
        const fileIds: string[] = [];
        if (files && files.length > 0) {
          for (const f of files) {
            const up = await client.uploadFile(activeSessionId, f);
            fileIds.push(up._id);
          }
        }
        const resolvedClientContext = await resolveClientContext();
        const res = await client.enqueueMessage(
          activeSessionId,
          content.trim(),
          fileIds,
          {
            ...(resolvedClientContext !== undefined
              ? { clientContext: resolvedClientContext }
              : {}),
          }
        );
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, sendMessage]
  );

  const saveEditedQueuedMessage = useCallback(
    async (itemId: string, content: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.updateQueuedMessage(
          activeSessionId,
          itemId,
          content.trim()
        );
        setQueue(res.queue);
        setEditingQueuedItem(null);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const deleteQueuedMessage = useCallback(
    async (itemId: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.deleteQueuedMessage(activeSessionId, itemId);
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const moveQueuedMessage = useCallback(
    async (itemId: string, direction: "up" | "down") => {
      if (!activeSessionId) return;
      const idx = queue.items.findIndex((i) => i._id === itemId);
      if (idx < 0) return;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= queue.items.length) return;
      const next = [...queue.items];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      try {
        const res = await client.reorderQueue(
          activeSessionId,
          next.map((i) => i._id)
        );
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, queue.items, reportError]
  );

  const toggleQueuePaused = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await client.setQueuePaused(activeSessionId, !queue.paused);
      setQueue(res.queue);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, queue.paused, reportError]);

  const clearQueue = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await client.clearQueue(activeSessionId);
      setQueue(res.queue);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, reportError]);

  const sendQueuedMessageNow = useCallback(
    async (itemId: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.sendQueuedMessageNow(activeSessionId, itemId);
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const resolveToolApproval = useCallback(
    async (
      approvalId: string,
      decision: OrrenToolApprovalDecision,
      scope: OrrenToolApprovalScope = "once"
    ) => {
      if (!activeSessionId) return;
      try {
        await client.resolveToolApproval(
          activeSessionId,
          approvalId,
          decision,
          scope
        );
        setPendingApprovals((prev) => prev.filter((a) => a._id !== approvalId));
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const answerUserQuestion = useCallback(
    async (questionId: string, answers: OrrenUserQuestionAnswerItem[]) => {
      if (!activeSessionId) return;
      try {
        await client.answerUserQuestion(activeSessionId, questionId, answers);
        setPendingQuestions((prev) => prev.filter((q) => q._id !== questionId));
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const submitFeedback = useCallback(
    async (params: {
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
    }) => {
      if (!activeSessionId || designPreview) return;
      try {
        await client.submitFeedback(activeSessionId, params);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, designPreview, reportError]
  );

  const refreshSessionFiles = useCallback(async () => {
    if (!activeSessionId || designPreview) return;
    try {
      const files = await client.listSessionFiles(activeSessionId);
      setSessionFiles(files);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, reportError]);

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (!activeSessionId) return;
      try {
        await client.deleteSessionFile(activeSessionId, fileId);
        setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  const archiveSession = useCallback(
    async (sessionId: string) => {
      try {
        await client.archiveSession(sessionId);
        await refreshSessions();
        if (sessionId === activeSessionId) {
          await loadSessionDetail(sessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, refreshSessions, reportError]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string) => {
      try {
        await client.unarchiveSession(sessionId);
        await refreshSessions();
        if (sessionId === activeSessionId) {
          await loadSessionDetail(sessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, refreshSessions, reportError]
  );

  const refreshPersistentAgents = useCallback(async () => {
    if (designPreview) return;
    try {
      const list = await client.listPersistentAgents();
      setPersistentAgents(list);
    } catch (err) {
      reportError(err);
    }
  }, [client, designPreview, reportError]);

  const simulateStream = useCallback(() => {
    const id = `sim_${Date.now()}`;
    const fullText =
      "Streaming natively in React Native with **zero WebView** and hardware **Proof-of-Possession** security.";
    setIsStreaming(true);
    setSteps((prev) => [
      ...prev,
      {
        _id: id,
        stepIndex: prev.length,
        type: "assistant",
        content: "",
        isStreaming: true,
        createdAt: Date.now(),
      },
    ]);
    let idx = 0;
    const timer = setInterval(() => {
      idx += 4;
      const chunk = fullText.slice(0, idx);
      const done = idx >= fullText.length;
      setSteps((prev) =>
        prev.map((s) =>
          s._id === id ? { ...s, content: chunk, isStreaming: !done } : s
        )
      );
      if (done) {
        clearInterval(timer);
        setIsStreaming(false);
      }
    }, 35);
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s._id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const activeAgentObj = useMemo(
    () => agents.find((a) => a._id === selectedAgentId),
    [agents, selectedAgentId]
  );

  const agentIdentity = useMemo(
    () => ({
      name:
        agentOverride?.name ||
        activeAgentObj?.name ||
        config.identity.agentName ||
        "Assistant",
      avatarUrl:
        agentOverride?.avatarUrl ||
        activeAgentObj?.avatarUrl ||
        config.identity.agentAvatarUrl,
    }),
    [agentOverride, activeAgentObj, config.identity]
  );

  const userIdentity = useMemo(
    () => ({
      name: userOverride?.name || config.identity.userName || "You",
      avatarUrl: userOverride?.avatarUrl || config.identity.userAvatarUrl,
    }),
    [userOverride, config.identity]
  );

  const agentNamesById = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of agents) {
      if (a._id && a.name) map[a._id] = a.name;
    }
    for (const p of persistentAgents) {
      if (p.agentId && p.agentName) map[p.agentId] = p.agentName;
    }
    return map;
  }, [agents, persistentAgents]);

  const value = useMemo<OrrenContextValue>(
    () => ({
      client,
      config,
      theme,
      adapters,
      readOnly,
      designPreview,
      isLoadingConfig,
      agents,
      selectedAgentId,
      selectAgent,
      sessions,
      activeSession,
      activeSessionId,
      archiveFilter,
      setArchiveFilter,
      sessionSearch,
      setSessionSearch,
      isLoadingSessions,
      refreshSessions,
      selectSession,
      startNewSession,
      archiveSession,
      unarchiveSession,
      steps,
      isLoadingSteps,
      isStreaming,
      error,
      clearError: () => setError(null),
      sendMessage,
      steerRun,
      cancelRun,
      taskPlan: activeSession?.taskPlan ?? null,
      queue,
      editingQueuedItem,
      setEditingQueuedItem,
      enqueueMessage,
      saveEditedQueuedMessage,
      deleteQueuedMessage,
      moveQueuedMessage,
      toggleQueuePaused,
      clearQueue,
      sendQueuedMessageNow,
      pendingApprovals,
      resolveToolApproval,
      pendingQuestions,
      answerUserQuestion,
      submitFeedback,
      sessionFiles,
      refreshSessionFiles,
      deleteSessionFile,
      filesModalOpen,
      setFilesModalOpen,
      gallery,
      openGallery: setGallery,
      closeGallery: () => setGallery(null),
      persistentAgents,
      refreshPersistentAgents,
      agentIdentity,
      userIdentity,
      agentNamesById,
      formatToolCall,
      simulateStream,
      endUserStatus,
      limitError,
      refreshEndUserStatus,
      renderLimitState,
      onLimitCtaClick,
    }),
    [
      activeSession,
      activeSessionId,
      adapters,
      agentIdentity,
      agentNamesById,
      agents,
      answerUserQuestion,
      archiveFilter,
      archiveSession,
      cancelRun,
      clearQueue,
      client,
      config,
      deleteQueuedMessage,
      deleteSessionFile,
      designPreview,
      editingQueuedItem,
      enqueueMessage,
      error,
      filesModalOpen,
      formatToolCall,
      gallery,
      isLoadingConfig,
      isLoadingSessions,
      isLoadingSteps,
      isStreaming,
      moveQueuedMessage,
      pendingApprovals,
      pendingQuestions,
      persistentAgents,
      queue,
      readOnly,
      refreshPersistentAgents,
      refreshSessionFiles,
      refreshSessions,
      resolveToolApproval,
      saveEditedQueuedMessage,
      selectAgent,
      selectSession,
      selectedAgentId,
      sendMessage,
      sendQueuedMessageNow,
      sessionFiles,
      sessionSearch,
      sessions,
      simulateStream,
      startNewSession,
      steerRun,
      steps,
      submitFeedback,
      theme,
      toggleQueuePaused,
      unarchiveSession,
      userIdentity,
      endUserStatus,
      limitError,
      refreshEndUserStatus,
      renderLimitState,
      onLimitCtaClick,
    ]
  );

  const hardLockoutInfo: OrrenLimitEventInfo | null =
    endUserStatus?.blockReadAccess && endUserStatus.code
      ? {
          code: endUserStatus.code,
          status: endUserStatus.status,
          message:
            endUserStatus.message || "Your account is currently disabled.",
          reason: endUserStatus.reason ?? null,
          readOnly: false,
          blockReadAccess: true,
          quota: endUserStatus.quota,
          rateLimit: endUserStatus.rateLimit ?? null,
          endUserStatus,
        }
      : limitError?.blockReadAccess
        ? limitError
        : null;

  return (
    <OrrenContext.Provider value={value}>
      {hardLockoutInfo ? (
        renderLimitState ? (
          renderLimitState(hardLockoutInfo)
        ) : (
          <OrrenLimitBanner
            status={endUserStatus}
            limitError={hardLockoutInfo}
            limitUi={config.limitUi}
            fullLockout={true}
            onCtaClick={onLimitCtaClick}
          />
        )
      ) : (
        children
      )}
    </OrrenContext.Provider>
  );
}
