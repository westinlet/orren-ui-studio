import type {
  OrrenAgentInfo,
  OrrenCustomContext,
  OrrenDisplayStreamTicket,
  OrrenMemoryOverview,
  OrrenMemoryFileList,
  OrrenMemoryFileContent,
  OrrenMemoryScope,
  OrrenFeedbackRating,
  OrrenFeedbackRecord,
  OrrenFeedbackScope,
  OrrenFeedbackSource,
  OrrenMessageQueueState,
  OrrenPersistentListPayload,
  OrrenQueuedMessage,
  OrrenQueuePauseReason,
  OrrenSession,
  OrrenStep,
  OrrenToolApprovalDecision,
  OrrenToolApprovalPreference,
  OrrenToolApprovalRecord,
  OrrenToolApprovalResolution,
  OrrenToolApprovalScope,
  OrrenToolApprovalStatus,
  OrrenUploadedFile,
  OrrenUserComputerStatus,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
  OrrenUserQuestionStatus,
} from "../types";

export interface OrrenClientTokenResult {
  token: string;
  expiresAt?: number;
}

export interface OrrenRestClientOptions {
  /** Base URL of the Orren Agent Gateway (e.g. https://gateway.orren.so). Omit when using proxyUrl. */
  gatewayUrl?: string;
  /** Optional customer backend proxy base URL (e.g. /api/orren) that injects Authorization server-side. */
  proxyUrl?: string;
  /** Async callback returning a short-lived server-minted `orren_emb_...` client token. */
  getClientToken?: () => Promise<string | OrrenClientTokenResult>;
  /** Direct bearer token (e.g. pre-minted `orren_emb_...` client token). */
  authToken?: string;
  /** Public embed ID (`emb_...`) for opt-in Public/Anonymous Widget mode. */
  publicEmbedId?: string;
  /** Optional organization ID header (when using multi-org bearer tokens). */
  organizationId?: string;
  /** Default agentId used when creating sessions (optional for embed tokens which pin agentId). */
  agentId?: string;
  /** When true, GET /v1/sessions lists across all permitted agents rather than filtering to agentId. */
  listSessionsAllAgents?: boolean;
  /** Optional environment slug/id or branch/version targeting. */
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  /** Optional userId when using a backend proxy. */
  userId?: string;
  /** Optional static W3C Trace Context `traceparent` header to propagate into Orren agent runs. */
  traceparent?: string;
  /** Optional static W3C Trace Context `tracestate` header. */
  tracestate?: string;
  /**
   * Optional callback returning W3C Trace Context headers (`traceparent`, `tracestate`)
   * per request (e.g. from OpenTelemetry browser/server context).
   */
  getTraceHeaders?: () =>
    | Record<string, string>
    | null
    | undefined
    | Promise<Record<string, string> | null | undefined>;
}

export interface OrrenStreamEvent {
  type: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  result?: string;
  isError?: boolean;
  message?: string;
  content?: string;
  runId?: string;
  nextRunId?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  tokensBefore?: number;
  tokensAfter?: number;
  reason?: string;
  status?: string;
  approval?: OrrenToolApprovalRecord;
  pendingApprovals?: OrrenToolApprovalRecord[];
  approvalId?: string;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  question?: OrrenUserQuestionRecord;
  pendingQuestions?: OrrenUserQuestionRecord[];
  questionId?: string;
  questionStatus?: OrrenUserQuestionStatus;
  feedback?: OrrenFeedbackRecord;
  feedbackId?: string;
  queue?: OrrenMessageQueueState;
  itemId?: string;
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
  alias?: string;
  agentId?: string;
  agentName?: string;
  versionNumber?: number;
  model?: string;
  depth?: number;
  parentToolCallId?: string;
  totalTokens?: number;
  durationMs?: number;
  sessionId?: string;
  title?: string;
}

export interface CreateSessionOverrides {
  agentId?: string;
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  title?: string;
  reasoningEffort?:
    | "off"
    | "minimal"
    | "low"
    | "medium"
    | "high"
    | "xhigh"
    | "max";
  context?: OrrenCustomContext;
  mcpPlaceholders?: Record<string, string>;
  cliPlaceholders?: Record<string, string>;
}

function getOrCreateVisitorId(publicEmbedId: string): string {
  const storageKey = `orren_visitor_${publicEmbedId}`;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const existing = window.localStorage.getItem(storageKey);
      if (existing && existing.length >= 8) return existing;
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const created = Array.from(bytes, (b) =>
        b.toString(16).padStart(2, "0")
      ).join("");
      window.localStorage.setItem(storageKey, created);
      return created;
    }
  } catch {
    // Ignore storage access errors in sandboxed iframes
  }
  return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

async function consumeSseResponse(
  res: Response,
  onEvent: (event: OrrenStreamEvent) => void
): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const lines = frame.split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) continue;
        if (trimmed.startsWith("data:")) {
          const rawJson = trimmed.slice(5).trim();
          if (!rawJson || rawJson === "[DONE]") continue;
          try {
            const parsed = JSON.parse(rawJson) as OrrenStreamEvent;
            onEvent(parsed);
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    }
  }
}

export class OrrenRestClient {
  private opts: OrrenRestClientOptions;
  private cachedToken: string | null = null;
  private cachedTokenExpiresAt = 0;

  constructor(opts: OrrenRestClientOptions) {
    this.opts = opts;
  }

  updateOptions(opts: OrrenRestClientOptions) {
    const authChanged =
      opts.authToken !== this.opts.authToken ||
      opts.publicEmbedId !== this.opts.publicEmbedId ||
      opts.proxyUrl !== this.opts.proxyUrl ||
      opts.gatewayUrl !== this.opts.gatewayUrl;
    this.opts = opts;
    if (authChanged) {
      this.cachedToken = null;
      this.cachedTokenExpiresAt = 0;
    }
  }

  private getBaseUrl(): string {
    if (this.opts.proxyUrl) {
      return this.opts.proxyUrl.replace(/\/+$/, "");
    }
    const gw = (this.opts.gatewayUrl || "https://gateway.orren.so").replace(
      /\/+$/,
      ""
    );
    return `${gw}/v1`;
  }

  private async resolveBearerToken(forceRefresh = false): Promise<string | null> {
    if (this.opts.proxyUrl) return null;
    if (this.opts.authToken) return this.opts.authToken;

    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedToken &&
      this.cachedTokenExpiresAt > now + 30_000
    ) {
      return this.cachedToken;
    }

    if (this.opts.getClientToken) {
      const res = await this.opts.getClientToken();
      const tok = typeof res === "string" ? res.trim() : res.token?.trim();
      if (!tok) return null;
      this.cachedToken = tok;
      this.cachedTokenExpiresAt =
        typeof res === "string"
          ? now + 4 * 60 * 1000
          : res.expiresAt ?? now + 10 * 60 * 1000;
      return tok;
    }

    if (this.opts.publicEmbedId) {
      const gw = (this.opts.gatewayUrl || "https://gateway.orren.so").replace(
        /\/+$/,
        ""
      );
      const visitorId = getOrCreateVisitorId(this.opts.publicEmbedId);
      const response = await fetch(
        `${gw}/v1/embed/public/${encodeURIComponent(this.opts.publicEmbedId)}/token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitorId }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.token) {
        throw new Error(
          data.error || `Failed to obtain public widget token (${response.status}).`
        );
      }
      this.cachedToken = data.token;
      this.cachedTokenExpiresAt =
        typeof data.expiresAt === "number"
          ? data.expiresAt
          : now + 12 * 60 * 1000;
      return data.token;
    }

    return null;
  }

  private async buildHeaders(
    extra?: Record<string, string>,
    forceRefresh = false
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      ...extra,
    };
    const token = await this.resolveBearerToken(forceRefresh);
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (this.opts.organizationId) {
      headers["X-Organization-Id"] = this.opts.organizationId;
    }
    if (this.opts.traceparent) {
      headers["traceparent"] = this.opts.traceparent;
    }
    if (this.opts.tracestate) {
      headers["tracestate"] = this.opts.tracestate;
    }
    if (this.opts.getTraceHeaders) {
      try {
        const dynamicHeaders = await this.opts.getTraceHeaders();
        if (dynamicHeaders && typeof dynamicHeaders === "object") {
          for (const [key, val] of Object.entries(dynamicHeaders)) {
            const lower = key.toLowerCase();
            if (
              (lower === "traceparent" || lower === "tracestate") &&
              typeof val === "string" &&
              val.trim().length > 0
            ) {
              headers[lower] = val.trim();
            }
          }
        }
      } catch {
        // Ignore dynamic trace header errors so requests are never blocked
      }
    }
    return headers;
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {},
    allowRetry = true
  ): Promise<T> {
    const headers = await this.buildHeaders(
      init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : undefined
    );
    const res = await fetch(`${this.getBaseUrl()}${path}`, {
      ...init,
      headers: {
        ...headers,
        ...(init.headers as Record<string, string> | undefined),
      },
    });

    if (res.status === 401 && allowRetry && !this.opts.proxyUrl) {
      await this.resolveBearerToken(true);
      return this.requestJson<T>(path, init, false);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        (data as { error?: string }).error ||
          `Request failed (${res.status} ${res.statusText})`
      );
    }
    return data as T;
  }

  async listAgents(): Promise<{ agents: OrrenAgentInfo[] }> {
    return this.requestJson("/agents", { method: "GET" });
  }

  async listSessions(params?: {
    q?: string;
    limit?: number;
    cursor?: string | null;
    agentId?: string;
    archived?: "false" | "true" | "all";
  }): Promise<{
    sessions: OrrenSession[];
    nextCursor: string | null;
    isDone: boolean;
  }> {
    const qs = new URLSearchParams();
    const filterAgentId =
      params?.agentId ??
      (this.opts.listSessionsAllAgents ? undefined : this.opts.agentId);
    if (filterAgentId) qs.set("agentId", filterAgentId);
    if (!this.opts.listSessionsAllAgents) {
      if (this.opts.environmentId) {
        qs.set("environmentId", this.opts.environmentId);
      } else if (this.opts.environment) {
        qs.set("environment", this.opts.environment);
      }
    }
    if (this.opts.userId) qs.set("userId", this.opts.userId);
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    if (params?.archived) qs.set("archived", params.archived);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson(`/sessions${suffix}`, { method: "GET" });
  }

  async createSession(
    params?: CreateSessionOverrides
  ): Promise<{ session: OrrenSession }> {
    const body: Record<string, unknown> = {};
    const agentId = params?.agentId ?? this.opts.agentId;
    const environmentId = params?.environmentId ?? this.opts.environmentId;
    const environment = params?.environment ?? this.opts.environment;
    const branchId = params?.branchId ?? this.opts.branchId;
    const versionId = params?.versionId ?? this.opts.versionId;

    if (agentId) body.agentId = agentId;
    if (environmentId) body.environmentId = environmentId;
    else if (environment) body.environment = environment;
    if (branchId) body.branchId = branchId;
    if (versionId) body.versionId = versionId;
    if (this.opts.userId) body.userId = this.opts.userId;
    if (params?.title) body.title = params.title;
    if (params?.reasoningEffort) body.reasoningEffort = params.reasoningEffort;
    if (params?.context !== undefined) body.context = params.context;
    if (params?.mcpPlaceholders) body.mcpPlaceholders = params.mcpPlaceholders;
    if (params?.cliPlaceholders) body.cliPlaceholders = params.cliPlaceholders;

    return this.requestJson("/sessions", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async getSession(
    sessionId: string
  ): Promise<{
    session: OrrenSession;
    agent?: OrrenAgentInfo | null;
    agentVersion?: { _id: string; versionNumber: number; model: string } | null;
    steps: OrrenStep[];
    pendingApprovals?: OrrenToolApprovalRecord[];
    pendingQuestions?: OrrenUserQuestionRecord[];
    feedback?: OrrenFeedbackRecord[];
    queue?: OrrenMessageQueueState;
  }> {
    return this.requestJson(`/sessions/${encodeURIComponent(sessionId)}`, {
      method: "GET",
    });
  }

  async listApprovals(
    sessionId: string,
    status?: OrrenToolApprovalStatus
  ): Promise<{ approvals: OrrenToolApprovalRecord[] }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/approvals${qs}`,
      { method: "GET" }
    );
  }

  async resolveApproval(
    sessionId: string,
    approvalId: string,
    payload: {
      decision: OrrenToolApprovalDecision;
      scope?: OrrenToolApprovalScope;
      reason?: string;
      async?: boolean;
      waitMs?: number;
    }
  ): Promise<{
    approval: OrrenToolApprovalRecord;
    savedPreferenceId?: string | null;
    remainingPendingCount?: number;
    runId?: string;
    status?: string;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  }

  async resolveApprovalStream(
    sessionId: string,
    approvalId: string,
    payload: {
      decision: OrrenToolApprovalDecision;
      scope?: OrrenToolApprovalScope;
      reason?: string;
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const doFetch = async (forceRefresh: boolean) => {
      const headers = await this.buildHeaders(
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh
      );
      return fetch(
        `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal,
        }
      );
    };

    let res = await doFetch(false);
    if (res.status === 401 && !this.opts.proxyUrl) {
      res = await doFetch(true);
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        (errData as { error?: string }).error ||
          `Failed to resolve approval (${res.status})`
      );
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      return;
    }
    await consumeSseResponse(res, onEvent);
  }

  async listToolApprovalPreferences(
    agentId?: string
  ): Promise<{ preferences: OrrenToolApprovalPreference[] }> {
    const qs = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
    return this.requestJson(`/tool-approval-preferences${qs}`, {
      method: "GET",
    });
  }

  async revokeToolApprovalPreference(
    preferenceId: string
  ): Promise<{ deleted: boolean; preferenceId: string }> {
    return this.requestJson(
      `/tool-approval-preferences/${encodeURIComponent(preferenceId)}`,
      { method: "DELETE" }
    );
  }

  async switchSessionAgent(
    sessionId: string,
    params: {
      agentId: string;
      environmentId?: string;
      environment?: string;
      branchId?: string;
      versionId?: string;
    }
  ): Promise<{ ok: boolean; session: OrrenSession | null; agentName: string }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/agent`,
      {
        method: "PATCH",
        body: JSON.stringify(params),
      }
    );
  }

  async listRuns(
    sessionId: string
  ): Promise<{ runs: Array<{ _id: string; status: string }> }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/runs`,
      { method: "GET" }
    );
  }

  async attachRunEventsStream(
    sessionId: string,
    runId: string,
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const headers = await this.buildHeaders({ Accept: "text/event-stream" });
    const res = await fetch(
      `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/events`,
      { method: "GET", headers, signal }
    );
    if (!res.ok) return;
    await consumeSseResponse(res, onEvent);
  }

  async updateSessionContext(
    sessionId: string,
    context: OrrenCustomContext | null,
    options?: { merge?: boolean }
  ): Promise<{ ok: boolean; session: OrrenSession | null }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/context`,
      {
        method: "PATCH",
        body: JSON.stringify({
          context,
          ...(options?.merge ? { merge: true } : {}),
        }),
      }
    );
  }

  async sendMessageStream(
    sessionId: string,
    payload: {
      content: string;
      agentId?: string;
      fileIds?: string[];
      mcpPlaceholders?: Record<string, string>;
      sessionContext?: OrrenCustomContext | null;
      turnContext?: OrrenCustomContext | null;
      clientContext?: OrrenCustomContext | null;
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const doFetch = async (forceRefresh: boolean) => {
      const headers = await this.buildHeaders(
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh
      );
      return fetch(
        `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            content: payload.content,
            ...(payload.agentId ? { agentId: payload.agentId } : {}),
            ...(payload.fileIds && payload.fileIds.length > 0
              ? { fileIds: payload.fileIds }
              : {}),
            ...(payload.mcpPlaceholders
              ? { mcpPlaceholders: payload.mcpPlaceholders }
              : {}),
            ...(payload.sessionContext !== undefined
              ? { sessionContext: payload.sessionContext }
              : {}),
            ...(payload.turnContext !== undefined && payload.turnContext !== null
              ? { turnContext: payload.turnContext }
              : {}),
            ...(payload.clientContext !== undefined &&
            payload.clientContext !== null
              ? { clientContext: payload.clientContext }
              : {}),
            stream: true,
          }),
          signal,
        }
      );
    };

    let res = await doFetch(false);
    if (res.status === 401 && !this.opts.proxyUrl) {
      res = await doFetch(true);
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        (errData as { error?: string }).error ||
          `Failed to send message (${res.status})`
      );
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      const json = await res.json().catch(() => ({}));
      if ((json as { steered?: boolean }).steered) {
        onEvent({ type: "steer_injected", content: payload.content });
      } else {
        onEvent({ type: "turn_complete" });
      }
      return;
    }

    await consumeSseResponse(res, onEvent);
  }

  async steerSession(
    sessionId: string,
    content: string,
    options?: {
      turnContext?: OrrenCustomContext | null;
      clientContext?: OrrenCustomContext | null;
    }
  ): Promise<void> {
    await this.requestJson(`/sessions/${encodeURIComponent(sessionId)}/steer`, {
      method: "POST",
      body: JSON.stringify({
        content,
        ...(options?.turnContext !== undefined && options.turnContext !== null
          ? { turnContext: options.turnContext }
          : {}),
        ...(options?.clientContext !== undefined &&
        options.clientContext !== null
          ? { clientContext: options.clientContext }
          : {}),
      }),
    });
  }

  async getMessageQueue(
    sessionId: string
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(`/sessions/${encodeURIComponent(sessionId)}/queue`, {
      method: "GET",
    });
  }

  async enqueueMessage(
    sessionId: string,
    payload: {
      content: string;
      fileIds?: string[];
      turnContext?: OrrenCustomContext | null;
      clientContext?: OrrenCustomContext | null;
    }
  ): Promise<{
    item: OrrenQueuedMessage | null;
    queue: OrrenMessageQueueState;
    dispatchedRunId?: string | null;
  }> {
    return this.requestJson(`/sessions/${encodeURIComponent(sessionId)}/queue`, {
      method: "POST",
      body: JSON.stringify({
        content: payload.content,
        ...(payload.fileIds && payload.fileIds.length > 0
          ? { fileIds: payload.fileIds }
          : {}),
        ...(payload.turnContext !== undefined && payload.turnContext !== null
          ? { turnContext: payload.turnContext }
          : {}),
        ...(payload.clientContext !== undefined &&
        payload.clientContext !== null
          ? { clientContext: payload.clientContext }
          : {}),
      }),
    });
  }

  async updateQueuedMessage(
    sessionId: string,
    itemId: string,
    payload: { content: string; fileIds?: string[] }
  ): Promise<{
    item: OrrenQueuedMessage | null;
    queue: OrrenMessageQueueState;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          content: payload.content,
          ...(payload.fileIds !== undefined ? { fileIds: payload.fileIds } : {}),
        }),
      }
    );
  }

  async deleteQueuedMessage(
    sessionId: string,
    itemId: string
  ): Promise<{
    deleted: boolean;
    queue: OrrenMessageQueueState;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    );
  }

  async clearMessageQueue(
    sessionId: string
  ): Promise<{
    clearedCount: number;
    queue: OrrenMessageQueueState;
  }> {
    return this.requestJson(`/sessions/${encodeURIComponent(sessionId)}/queue`, {
      method: "DELETE",
    });
  }

  async reorderMessageQueue(
    sessionId: string,
    itemIds: string[]
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/reorder`,
      {
        method: "PUT",
        body: JSON.stringify({ itemIds }),
      }
    );
  }

  async pauseMessageQueue(
    sessionId: string,
    reason?: OrrenQueuePauseReason
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/pause`,
      {
        method: "POST",
        body: JSON.stringify({ reason: reason === "edit" ? "edit" : "user" }),
      }
    );
  }

  async resumeMessageQueue(
    sessionId: string
  ): Promise<{
    queue: OrrenMessageQueueState;
    dispatchedRunId?: string | null;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/resume`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  }

  async sendQueuedMessageNow(
    sessionId: string,
    itemId: string
  ): Promise<{
    ok: boolean;
    steered: boolean;
    runId: string | null;
    dispatchedRunId?: string | null;
    queue: OrrenMessageQueueState;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}/send-now`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  }

  async cancelSession(sessionId: string): Promise<void> {
    await this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/cancel`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  }

  async compactSession(
    sessionId: string,
    customInstructions?: string
  ): Promise<void> {
    await this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/compact`,
      {
        method: "POST",
        body: JSON.stringify(
          customInstructions ? { customInstructions } : {}
        ),
      }
    );
  }

  async pauseSession(sessionId: string): Promise<void> {
    await this.requestJson(`/sessions/${encodeURIComponent(sessionId)}/pause`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  }

  async archiveSession(
    sessionId: string
  ): Promise<{
    ok: boolean;
    alreadyArchived?: boolean;
    session: OrrenSession | null;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/archive`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  }

  async unarchiveSession(
    sessionId: string
  ): Promise<{
    ok: boolean;
    wasArchived?: boolean;
    session: OrrenSession | null;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/unarchive`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  }

  async updateMcpPlaceholders(
    sessionId: string,
    placeholders: Record<string, string>,
    mode: "merge" | "replace" = "merge"
  ): Promise<{ placeholderKeys: string[] }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/mcp-placeholders`,
      {
        method: "PATCH",
        body: JSON.stringify({ placeholders, mode }),
      }
    );
  }

  async updateCliPlaceholders(
    sessionId: string,
    placeholders: Record<string, string>,
    mode: "merge" | "replace" = "merge"
  ): Promise<{ cliPlaceholderKeys: string[] }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/cli-placeholders`,
      {
        method: "PATCH",
        body: JSON.stringify({ placeholders, mode }),
      }
    );
  }

  async createMcpConnectLink(
    sessionId: string,
    mcpServerId: string
  ): Promise<{ connectUrl: string; expiresAt?: number }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/mcp-oauth/connect-link`,
      {
        method: "POST",
        body: JSON.stringify({ mcpServerId }),
      }
    );
  }

  async listFiles(sessionId: string): Promise<{ files: OrrenUploadedFile[] }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/files`,
      { method: "GET" }
    );
  }

  async downloadFileBlob(sessionId: string, fileId: string): Promise<Blob> {
    const headers = await this.buildHeaders();
    const res = await fetch(
      `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(fileId)}/download`,
      { method: "GET", headers }
    );
    if (!res.ok) {
      throw new Error(`Failed to download file (${res.status}).`);
    }
    return res.blob();
  }

  async uploadFile(sessionId: string, file: File): Promise<OrrenUploadedFile> {
    const init = await this.requestJson<{
      uploadUrl: string;
      uploadToken: string;
    }>(`/sessions/${encodeURIComponent(sessionId)}/files/upload-url`, {
      method: "POST",
      body: JSON.stringify({
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      }),
    });

    const uploadRes = await fetch(init.uploadUrl, {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
    if (!uploadRes.ok) {
      throw new Error(`Failed to upload "${file.name}" (${uploadRes.status}).`);
    }
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      storageId?: string;
    };

    const completed = await this.requestJson<{ file: OrrenUploadedFile }>(
      `/sessions/${encodeURIComponent(sessionId)}/files/complete`,
      {
        method: "POST",
        body: JSON.stringify({
          uploadToken: init.uploadToken,
          storageId: uploadJson.storageId,
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        }),
      }
    );
    return completed.file;
  }

  async listQuestions(
    sessionId: string,
    status?: OrrenUserQuestionStatus
  ): Promise<{ questions: OrrenUserQuestionRecord[] }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/questions${qs}`,
      { method: "GET" }
    );
  }

  async resolveQuestion(
    sessionId: string,
    questionId: string,
    payload: {
      action: "answer" | "dismiss";
      answers?: OrrenUserQuestionAnswerItem[];
      feedback?: {
        rating: OrrenFeedbackRating;
        comment?: string;
        category?: string;
      };
      async?: boolean;
      waitMs?: number;
    }
  ): Promise<{
    question: OrrenUserQuestionRecord;
    remainingPendingCount?: number;
    runId?: string;
    status?: string;
  }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  }

  async sendMessageAsync(
    sessionId: string,
    content: string,
    fileIds?: string[],
    options?: {
      turnContext?: OrrenCustomContext | null;
      clientContext?: OrrenCustomContext | null;
    }
  ): Promise<{ runId?: string; status?: string }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          content,
          async: true,
          ...(fileIds?.length ? { fileIds } : {}),
          ...(options?.turnContext !== undefined && options.turnContext !== null
            ? { turnContext: options.turnContext }
            : {}),
          ...(options?.clientContext !== undefined &&
          options.clientContext !== null
            ? { clientContext: options.clientContext }
            : {}),
        }),
      }
    );
  }

  async resolveQuestionStream(
    sessionId: string,
    questionId: string,
    payload: {
      action: "answer" | "dismiss";
      answers?: OrrenUserQuestionAnswerItem[];
      feedback?: {
        rating: OrrenFeedbackRating;
        comment?: string;
        category?: string;
      };
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const doFetch = async (forceRefresh: boolean) => {
      const headers = await this.buildHeaders(
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh
      );
      return fetch(
        `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal,
        }
      );
    };

    let res = await doFetch(false);
    if (res.status === 401 && !this.opts.proxyUrl) {
      res = await doFetch(true);
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        (errData as { error?: string }).error ||
          `Failed to submit answer (${res.status})`
      );
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      return;
    }

    await consumeSseResponse(res, onEvent);
  }

  async listSessionFeedback(
    sessionId: string
  ): Promise<{ feedback: OrrenFeedbackRecord[] }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/feedback`,
      { method: "GET" }
    );
  }

  async submitSessionFeedback(
    sessionId: string,
    payload: {
      scope: OrrenFeedbackScope;
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
      category?: string;
      source?: OrrenFeedbackSource;
      requestId?: string;
      questionId?: string;
    }
  ): Promise<{ feedback: OrrenFeedbackRecord }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/feedback`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  }

  async submitBlockingFeedbackStream(
    sessionId: string,
    payload: {
      scope: OrrenFeedbackScope;
      rating: OrrenFeedbackRating;
      comment?: string;
      category?: string;
      source?: OrrenFeedbackSource;
      requestId?: string;
      questionId: string;
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const doFetch = async (forceRefresh: boolean) => {
      const headers = await this.buildHeaders(
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh
      );
      return fetch(
        `${this.getBaseUrl()}/sessions/${encodeURIComponent(sessionId)}/feedback`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal,
        }
      );
    };

    let res = await doFetch(false);
    if (res.status === 401 && !this.opts.proxyUrl) {
      res = await doFetch(true);
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        (errData as { error?: string }).error ||
          `Failed to submit feedback (${res.status})`
      );
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      return;
    }
    await consumeSseResponse(res, onEvent);
  }

  async deleteSessionFeedback(
    sessionId: string,
    feedbackId: string
  ): Promise<{ deletedId: string }> {
    return this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/feedback/${encodeURIComponent(feedbackId)}`,
      { method: "DELETE" }
    );
  }

  async deleteFile(sessionId: string, fileId: string): Promise<void> {
    await this.requestJson(
      `/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(fileId)}`,
      { method: "DELETE" }
    );
  }

  getDisplayStreamWsUrl(ticket: string): string {
    const base = this.getBaseUrl();
    const wsBase = base
      .replace(/^https:\/\//i, "wss://")
      .replace(/^http:\/\//i, "ws://");
    return `${wsBase}/persistent/displays/stream?ticket=${encodeURIComponent(ticket)}`;
  }

  async listPersistentAgents(): Promise<OrrenPersistentListPayload> {
    const qs = this.opts.userId
      ? `?userId=${encodeURIComponent(this.opts.userId)}`
      : "";
    return this.requestJson<OrrenPersistentListPayload>(
      `/persistent/agents${qs}`
    );
  }

  async openPersistentAgent(
    agentId: string,
    environment?: string
  ): Promise<{
    created: boolean;
    session: OrrenSession;
    computer: OrrenUserComputerStatus;
  }> {
    return this.requestJson(
      `/persistent/agents/${encodeURIComponent(agentId)}/open`,
      {
        method: "POST",
        body: JSON.stringify({
          ...(environment ? { environment } : {}),
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async switchPersistentEnvironment(
    agentId: string,
    environment: string
  ): Promise<{ session: OrrenSession; usedFallback?: boolean }> {
    return this.requestJson(
      `/persistent/agents/${encodeURIComponent(agentId)}/environment`,
      {
        method: "PATCH",
        body: JSON.stringify({
          environment,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async hidePersistentAgent(agentId: string): Promise<{ hidden: boolean }> {
    return this.requestJson(
      `/persistent/agents/${encodeURIComponent(agentId)}/hide`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async resetPersistentAgent(agentId: string): Promise<{
    session: OrrenSession;
    computer: OrrenUserComputerStatus;
  }> {
    return this.requestJson(
      `/persistent/agents/${encodeURIComponent(agentId)}/reset`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async getPersistentComputer(): Promise<{ computer: OrrenUserComputerStatus }> {
    const qs = this.opts.userId
      ? `?userId=${encodeURIComponent(this.opts.userId)}`
      : "";
    return this.requestJson(`/persistent/computer${qs}`);
  }

  async wakePersistentComputer(
    agentId?: string
  ): Promise<{ computer: OrrenUserComputerStatus }> {
    return this.requestJson(`/persistent/computer/wake`, {
      method: "POST",
      body: JSON.stringify({
        ...(agentId ? { agentId } : {}),
        ...(this.opts.userId ? { userId: this.opts.userId } : {}),
      }),
    });
  }

  async pausePersistentComputer(): Promise<{
    computer: OrrenUserComputerStatus;
  }> {
    return this.requestJson(`/persistent/computer/pause`, {
      method: "POST",
      body: JSON.stringify(
        this.opts.userId ? { userId: this.opts.userId } : {}
      ),
    });
  }

  async resetPersistentComputer(): Promise<{
    computer: OrrenUserComputerStatus;
  }> {
    return this.requestJson(`/persistent/computer/reset`, {
      method: "POST",
      body: JSON.stringify(
        this.opts.userId ? { userId: this.opts.userId } : {}
      ),
    });
  }

  async createDisplayStreamTicket(
    agentId: string
  ): Promise<OrrenDisplayStreamTicket> {
    return this.requestJson<OrrenDisplayStreamTicket>(
      `/persistent/agents/${encodeURIComponent(agentId)}/display-ticket`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async getMemoryOverview(): Promise<OrrenMemoryOverview> {
    const qs = this.opts.userId
      ? `?userId=${encodeURIComponent(this.opts.userId)}`
      : "";
    return this.requestJson<OrrenMemoryOverview>(`/memory${qs}`, {
      method: "GET",
    });
  }

  async listMemoryFiles(
    scope: OrrenMemoryScope,
    agentId?: string
  ): Promise<OrrenMemoryFileList> {
    const params = new URLSearchParams({ scope });
    if (scope === "agent" && agentId) params.set("agentId", agentId);
    if (this.opts.userId) params.set("userId", this.opts.userId);
    return this.requestJson<OrrenMemoryFileList>(
      `/memory/files?${params.toString()}`,
      { method: "GET" }
    );
  }

  async readMemoryFile(
    scope: OrrenMemoryScope,
    path: string,
    agentId?: string
  ): Promise<{ file: OrrenMemoryFileContent }> {
    const params = new URLSearchParams({ scope, path });
    if (scope === "agent" && agentId) params.set("agentId", agentId);
    if (this.opts.userId) params.set("userId", this.opts.userId);
    return this.requestJson<{ file: OrrenMemoryFileContent }>(
      `/memory/files/content?${params.toString()}`,
      { method: "GET" }
    );
  }

  async writeMemoryFile(payload: {
    scope: OrrenMemoryScope;
    agentId?: string;
    path: string;
    content: string;
  }): Promise<{
    scope: OrrenMemoryScope;
    agentId: string | null;
    path: string;
    byteSize: number;
    lineCount: number;
    usedBytes: number;
    limitBytes: number;
    fileCount: number;
    maxFiles: number;
    updatedAt: number;
  }> {
    return this.requestJson(`/memory/files`, {
      method: "PUT",
      body: JSON.stringify({
        ...payload,
        ...(this.opts.userId ? { userId: this.opts.userId } : {}),
      }),
    });
  }

  async deleteMemoryFile(
    scope: OrrenMemoryScope,
    options: { path?: string; agentId?: string; clearAll?: boolean }
  ): Promise<{ deleted?: boolean; deletedCount?: number; freedBytes: number }> {
    const params = new URLSearchParams({ scope });
    if (scope === "agent" && options.agentId) {
      params.set("agentId", options.agentId);
    }
    if (options.clearAll) {
      params.set("clearAll", "true");
    } else if (options.path) {
      params.set("path", options.path);
    }
    if (this.opts.userId) params.set("userId", this.opts.userId);
    return this.requestJson(`/memory/files?${params.toString()}`, {
      method: "DELETE",
    });
  }
}
