import {
  ORREN_LIMIT_ERROR_CODES,
  decodeJwtExpiryMs,
  deriveAuthIdentityKey,
  deriveTrustedOAuthOrigins,
  flushSseJsonBuffer,
  mapLimitCodeToStatus,
  parseSseJsonChunk,
} from "@westinlet/orren-core";
import {
  DEFAULT_RESPONSE_HEADERS_TIMEOUT_MS,
  DEFAULT_SSE_IDLE_TIMEOUT_MS,
  DEFAULT_TOKEN_RESOLVE_TIMEOUT_MS,
  createRequestTimeoutError,
  createResponseHeadersTimeoutGuard,
  racePromiseWithSignalAndTimeout,
  resolvePositiveTimeoutMs,
} from "./request-timeouts";
import type {
  OrrenAgentInfo,
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
  OrrenArtifactCommentStatus,
  OrrenArtifactDetail,
  OrrenArtifactEditResult,
  OrrenArtifactOrgShareRole,
  OrrenArtifactPresenceMode,
  OrrenArtifactPublicAccess,
  OrrenArtifactShareRole,
  OrrenArtifactSummary,
  OrrenArtifactType,
  OrrenArtifactVersion,
  OrrenArtifactWorkspace,
  OrrenCustomContext,
  OrrenDisplayStreamTicket,
  OrrenEndUserStatus,
  OrrenLimitErrorCode,
  OrrenLimitEventInfo,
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
  OrrenTaskPlan,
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

export interface OrrenClientTokenRequestContext {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

export interface OrrenRestClientOptions {
  /** Base URL of the Orren Agent Gateway (e.g. https://gateway.orren.so). Omit when using proxyUrl. */
  gatewayUrl?: string;
  /** Optional customer backend proxy base URL (e.g. /api/orren) that injects Authorization server-side. */
  proxyUrl?: string;
  /** Optional application origin hosting `/api/mcp-oauth/*` for custom or self-hosted deployments. */
  appOrigin?: string;
  /** Optional additional trusted origins permitted for MCP OAuth connect redirects. */
  allowedOAuthOrigins?: string[];
  /** Async callback returning a short-lived server-minted `orren_emb_...` client token. */
  getClientToken?: (
    context?: OrrenClientTokenRequestContext
  ) => Promise<string | OrrenClientTokenResult>;
  /** Maximum time (ms) to wait for `getClientToken()` or public token exchange (default 15s). */
  tokenResolveTimeoutMs?: number;
  /** Maximum time (ms) to wait for HTTP response headers before aborting (default 30s). */
  responseHeadersTimeoutMs?: number;
  /** Maximum idle time (ms) between SSE bytes/keepalives before aborting a stalled stream (default 90s). */
  sseIdleTimeoutMs?: number;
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
  artifactId?: string;
  artifactType?: OrrenArtifactType;
  event?: string;
  path?: string;
  revision?: number;
  merged?: boolean;
  commentId?: string;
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
  taskPlan?: OrrenTaskPlan | null;
  queue?: OrrenMessageQueueState;
  itemId?: string;
  mcpServerId?: string;
  mcpServerName?: string;
  serverName?: string;
  connectUrl?: string;
  expiresAt?: number;
  targetMachineId?: string;
  databaseEvent?: {
    databaseId?: string;
    tableId?: string;
    type?: string;
  };
  databaseId?: string;
  tableId?: string;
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

const boundAuthSignals = new WeakMap<AbortSignal, AbortSignal>();

function combineAbortSignals(
  authSignal: AbortSignal,
  callerSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  if (!callerSignal || callerSignal === authSignal) {
    return { signal: authSignal, cleanup: () => {} };
  }
  if (boundAuthSignals.get(callerSignal) === authSignal) {
    return { signal: callerSignal, cleanup: () => {} };
  }
  const controller = new AbortController();
  boundAuthSignals.set(controller.signal, authSignal);
  const abortWithReason = (source: AbortSignal) => {
    if (controller.signal.aborted) return;
    if (source.reason !== undefined) {
      controller.abort(source.reason);
    } else {
      controller.abort();
    }
  };
  if (authSignal.aborted) {
    abortWithReason(authSignal);
    return { signal: controller.signal, cleanup: () => {} };
  }
  if (callerSignal.aborted) {
    abortWithReason(callerSignal);
    return { signal: controller.signal, cleanup: () => {} };
  }
  const onAuthAbort = () => abortWithReason(authSignal);
  const onCallerAbort = () => abortWithReason(callerSignal);
  authSignal.addEventListener("abort", onAuthAbort, { once: true });
  callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      authSignal.removeEventListener("abort", onAuthAbort);
      callerSignal.removeEventListener("abort", onCallerAbort);
    },
  };
}

async function consumeSseResponse(
  res: Response,
  onEvent: (event: OrrenStreamEvent) => void,
  assertEpoch?: () => void,
  signal?: AbortSignal,
  idleTimeoutMs = DEFAULT_SSE_IDLE_TIMEOUT_MS
): Promise<void> {
  assertEpoch?.();
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const bufferRef = { value: "" };
  const guardedOnEvent = (event: OrrenStreamEvent) => {
    assertEpoch?.();
    onEvent(event);
  };
  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  if (signal) {
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  }

  try {
    while (true) {
      assertEpoch?.();
      const { value, done } = await racePromiseWithSignalAndTimeout(
        reader.read(),
        {
          timeoutMs: idleTimeoutMs,
          timeoutMessage: "Connection to agent timed out while waiting for stream data.",
          signal,
        }
      );
      assertEpoch?.();
      if (done) break;
      parseSseJsonChunk(
        decoder.decode(value, { stream: true }),
        bufferRef,
        guardedOnEvent
      );
    }
    assertEpoch?.();
    const trailingDecoded = decoder.decode();
    if (trailingDecoded) {
      parseSseJsonChunk(trailingDecoded, bufferRef, guardedOnEvent);
    }
    assertEpoch?.();
    flushSseJsonBuffer(bufferRef, guardedOnEvent);
  } catch (err) {
    void reader.cancel().catch(() => {});
    assertEpoch?.();
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

export class OrrenApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly reason?: string | null;
  readonly retryAfterSeconds?: number | null;
  readonly readOnly?: boolean;
  readonly blockReadAccess?: boolean;
  readonly quota?: OrrenEndUserStatus["quota"] | null;
  readonly rateLimit?: OrrenEndUserStatus["rateLimit"] | null;
  readonly limitInfo?: OrrenLimitEventInfo;

  constructor(
    message: string,
    status: number,
    payload?: Record<string, unknown>,
    retryAfterHeader?: string | null
  ) {
    super(message);
    this.name = "OrrenApiError";
    this.status = status;
    const code = typeof payload?.code === "string" ? payload.code : undefined;
    this.code = code;
    this.reason = typeof payload?.reason === "string" ? payload.reason : null;
    const headerRetry = retryAfterHeader ? Number(retryAfterHeader) : NaN;
    const bodyRetry =
      typeof payload?.retryAfterSeconds === "number"
        ? payload.retryAfterSeconds
        : NaN;
    this.retryAfterSeconds = Number.isFinite(bodyRetry)
      ? bodyRetry
      : Number.isFinite(headerRetry)
        ? headerRetry
        : null;
    this.readOnly =
      typeof payload?.readOnly === "boolean" ? payload.readOnly : undefined;
    this.blockReadAccess =
      typeof payload?.blockReadAccess === "boolean"
        ? payload.blockReadAccess
        : undefined;
    this.quota =
      (payload?.quota as OrrenEndUserStatus["quota"] | null | undefined) ?? null;
    this.rateLimit =
      (payload?.rateLimit as OrrenEndUserStatus["rateLimit"] | null | undefined) ??
      null;

    if (code && ORREN_LIMIT_ERROR_CODES.has(code)) {
      const limitStatus: OrrenEndUserStatus["status"] =
        mapLimitCodeToStatus(code);
      this.limitInfo = {
        code: code as OrrenLimitErrorCode,
        status: limitStatus,
        message,
        reason: this.reason,
        readOnly: this.readOnly ?? true,
        blockReadAccess: this.blockReadAccess ?? false,
        retryAfterSeconds: this.retryAfterSeconds,
        quota: this.quota,
        rateLimit: this.rateLimit,
      };
    }
  }
}

export function isOrrenLimitError(err: unknown): err is OrrenApiError & {
  limitInfo: OrrenLimitEventInfo;
} {
  return err instanceof OrrenApiError && Boolean(err.limitInfo);
}

export class OrrenRestClient {
  private opts: OrrenRestClientOptions;
  private cachedToken: string | null = null;
  private cachedTokenExpiresAt = 0;
  private inflightTokenPromise: Promise<string | null> | null = null;
  private authEpoch = 0;
  private tokenFetchEpoch = 0;
  private authInvalidated = false;
  private authAbortController = new AbortController();

  constructor(opts: OrrenRestClientOptions) {
    this.opts = opts;
  }

  public isAuthInvalidated(): boolean {
    return this.authInvalidated;
  }

  public invalidateAuth(): void {
    this.authInvalidated = true;
    this.authEpoch += 1;
    this.tokenFetchEpoch += 1;
    this.cachedToken = null;
    this.cachedTokenExpiresAt = 0;
    this.inflightTokenPromise = null;
    if (!this.authAbortController.signal.aborted) {
      this.authAbortController.abort(this.createAuthEpochAbortError());
    }
  }

  private assertAuthEpoch(expectedEpoch: number): void {
    if (this.authInvalidated || this.authEpoch !== expectedEpoch) {
      throw this.createAuthEpochAbortError();
    }
  }

  getTrustedOrigins(): string[] {
    const browserOrigin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : null;
    return deriveTrustedOAuthOrigins({
      gatewayUrl: this.opts.gatewayUrl || "https://gateway.orren.so",
      proxyUrl: this.opts.proxyUrl,
      appOrigin: this.opts.appOrigin,
      allowedOAuthOrigins: this.opts.allowedOAuthOrigins,
      browserOrigin,
    });
  }

  updateOptions(opts: OrrenRestClientOptions) {
    const prevIdentityKey = deriveAuthIdentityKey({
      authToken: this.opts.authToken,
      userId: this.opts.userId,
      organizationId: this.opts.organizationId,
      publicEmbedId: this.opts.publicEmbedId,
      proxyUrl: this.opts.proxyUrl,
      gatewayUrl: this.opts.gatewayUrl,
    });
    const nextIdentityKey = deriveAuthIdentityKey({
      authToken: opts.authToken,
      userId: opts.userId,
      organizationId: opts.organizationId,
      publicEmbedId: opts.publicEmbedId,
      proxyUrl: opts.proxyUrl,
      gatewayUrl: opts.gatewayUrl,
    });
    const tokenChanged = opts.authToken !== this.opts.authToken;
    const identityChanged =
      nextIdentityKey !== prevIdentityKey ||
      opts.publicEmbedId !== this.opts.publicEmbedId ||
      opts.proxyUrl !== this.opts.proxyUrl ||
      opts.gatewayUrl !== this.opts.gatewayUrl ||
      opts.organizationId !== this.opts.organizationId ||
      opts.userId !== this.opts.userId ||
      opts.getClientToken !== this.opts.getClientToken;
    this.opts = opts;
    if (identityChanged) {
      this.authEpoch += 1;
      this.tokenFetchEpoch += 1;
      this.cachedToken = null;
      this.cachedTokenExpiresAt = 0;
      this.inflightTokenPromise = null;
      if (!this.authAbortController.signal.aborted) {
        this.authAbortController.abort(this.createAuthEpochAbortError());
      }
      if (!this.authInvalidated) {
        this.authAbortController = new AbortController();
      }
    } else if (tokenChanged) {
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

  private getTokenResolveTimeoutMs(): number {
    return resolvePositiveTimeoutMs(
      this.opts.tokenResolveTimeoutMs,
      DEFAULT_TOKEN_RESOLVE_TIMEOUT_MS
    );
  }

  private getResponseHeadersTimeoutMs(): number {
    return resolvePositiveTimeoutMs(
      this.opts.responseHeadersTimeoutMs,
      DEFAULT_RESPONSE_HEADERS_TIMEOUT_MS
    );
  }

  private getSseIdleTimeoutMs(): number {
    return resolvePositiveTimeoutMs(
      this.opts.sseIdleTimeoutMs,
      DEFAULT_SSE_IDLE_TIMEOUT_MS
    );
  }

  private async resolveBearerToken(
    forceRefresh = false,
    expectedEpoch?: number,
    callerSignal?: AbortSignal
  ): Promise<string | null> {
    const epoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(epoch);
    if (this.opts.proxyUrl) return null;
    if (this.opts.authToken) return this.opts.authToken;

    const tokenTimeoutMs = this.getTokenResolveTimeoutMs();

    if (forceRefresh) {
      this.tokenFetchEpoch += 1;
      this.cachedToken = null;
      this.cachedTokenExpiresAt = 0;
      this.inflightTokenPromise = null;
    }

    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedToken &&
      this.cachedTokenExpiresAt > now + 30_000
    ) {
      return this.cachedToken;
    }

    if (!forceRefresh && this.inflightTokenPromise) {
      return racePromiseWithSignalAndTimeout(this.inflightTokenPromise, {
        timeoutMs: tokenTimeoutMs,
        timeoutMessage:
          "Timed out obtaining authentication token. Please try again.",
        signal: callerSignal,
      });
    }

    const fetchEpoch = this.tokenFetchEpoch;
    const authSignal = this.authAbortController.signal;
    const getClientTokenFn = this.opts.getClientToken;
    const publicEmbedId = this.opts.publicEmbedId;
    const gatewayUrl = this.opts.gatewayUrl;

    const work = (async (): Promise<string | null> => {
      const fetchNow = Date.now();
      const timeoutGuard = createResponseHeadersTimeoutGuard(
        tokenTimeoutMs,
        "Timed out obtaining authentication token. Please try again.",
        authSignal
      );
      try {
        if (getClientTokenFn) {
          let res: string | OrrenClientTokenResult;
          try {
            res = await racePromiseWithSignalAndTimeout(
              getClientTokenFn({
                forceRefresh,
                signal: timeoutGuard.signal,
              }),
              {
                timeoutMs: tokenTimeoutMs,
                timeoutMessage:
                  "Timed out obtaining authentication token. Please try again.",
                signal: authSignal,
                abortErrorFactory: () => this.createAuthEpochAbortError(),
              }
            );
          } catch (err) {
            this.assertAuthEpoch(epoch);
            throw err;
          }
          this.assertAuthEpoch(epoch);
          const tok = typeof res === "string" ? res.trim() : res.token?.trim();
          if (!tok) return null;
          const jwtExpMs = decodeJwtExpiryMs(tok);
          const fallbackExpMs =
            typeof res === "string"
              ? fetchNow + 4 * 60 * 1000
              : res.expiresAt ?? fetchNow + 10 * 60 * 1000;
          if (this.tokenFetchEpoch === fetchEpoch && this.authEpoch === epoch) {
            this.cachedToken = tok;
            this.cachedTokenExpiresAt =
              jwtExpMs !== null
                ? Math.min(jwtExpMs, fallbackExpMs)
                : fallbackExpMs;
          }
          return tok;
        }

        if (publicEmbedId) {
          const gw = (gatewayUrl || "https://gateway.orren.so").replace(
            /\/+$/,
            ""
          );
          const visitorId = getOrCreateVisitorId(publicEmbedId);
          let response: Response;
          try {
            response = await fetch(
              `${gw}/v1/embed/public/${encodeURIComponent(publicEmbedId)}/token`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ visitorId }),
                signal: timeoutGuard.signal,
              }
            );
          } catch (err) {
            this.assertAuthEpoch(epoch);
            if (timeoutGuard.didTimeout()) {
              throw createRequestTimeoutError(
                "Timed out obtaining authentication token. Please try again."
              );
            }
            throw err;
          }
          const data = await response.json().catch(() => ({}));
          this.assertAuthEpoch(epoch);
          if (!response.ok || !data.token) {
            throw new Error(
              data.error ||
                `Failed to obtain public widget token (${response.status}).`
            );
          }
          const jwtExpMs = decodeJwtExpiryMs(data.token);
          const fallbackExpMs =
            typeof data.expiresAt === "number"
              ? data.expiresAt
              : fetchNow + 12 * 60 * 1000;
          if (this.tokenFetchEpoch === fetchEpoch && this.authEpoch === epoch) {
            this.cachedToken = data.token;
            this.cachedTokenExpiresAt =
              jwtExpMs !== null
                ? Math.min(jwtExpMs, fallbackExpMs)
                : fallbackExpMs;
          }
          return data.token;
        }

        return null;
      } finally {
        timeoutGuard.cleanup();
      }
    })();

    this.inflightTokenPromise = work;
    const clearInflight = () => {
      if (this.inflightTokenPromise === work) {
        this.inflightTokenPromise = null;
      }
    };
    // Ensure a rejected/timed-out token promise never causes an unhandled rejection
    // if the caller aborts before `work` settles.
    work.then(clearInflight, clearInflight);

    return racePromiseWithSignalAndTimeout(work, {
      timeoutMs: tokenTimeoutMs,
      timeoutMessage:
        "Timed out obtaining authentication token. Please try again.",
      signal: callerSignal,
    });
  }

  private createAuthEpochAbortError(): Error {
    const err = new Error(
      "Authentication identity changed while request was in flight."
    );
    err.name = "AbortError";
    return err;
  }

  private async buildHeaders(
    extra?: Record<string, string>,
    forceRefresh = false,
    expectedEpoch?: number,
    callerSignal?: AbortSignal
  ): Promise<Record<string, string>> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const orgId = this.opts.organizationId;
    const traceparent = this.opts.traceparent;
    const tracestate = this.opts.tracestate;
    const getTraceHeaders = this.opts.getTraceHeaders;
    const headers: Record<string, string> = {
      ...extra,
    };
    const token = await this.resolveBearerToken(
      forceRefresh,
      requestEpoch,
      callerSignal
    );
    this.assertAuthEpoch(requestEpoch);
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (orgId) {
      headers["X-Organization-Id"] = orgId;
    }
    if (traceparent) {
      headers["traceparent"] = traceparent;
    }
    if (tracestate) {
      headers["tracestate"] = tracestate;
    }
    if (getTraceHeaders) {
      try {
        const dynamicHeaders = await getTraceHeaders();
        this.assertAuthEpoch(requestEpoch);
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
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          throw err;
        }
        // Ignore dynamic trace header errors so requests are never blocked
      }
    }
    return headers;
  }

  private async fetchWithAuthSnapshot(
    path: string,
    init: RequestInit,
    extraHeaders?: Record<string, string>,
    forceRefresh = false,
    expectedEpoch?: number
  ): Promise<Response> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const baseUrl = this.getBaseUrl();
    const combined = combineAbortSignals(authSignal, init.signal ?? undefined);
    let headersTimeout: ReturnType<
      typeof createResponseHeadersTimeoutGuard
    > | null = null;
    try {
      const headers = await this.buildHeaders(
        extraHeaders,
        forceRefresh,
        requestEpoch,
        combined.signal
      );
      this.assertAuthEpoch(requestEpoch);
      headersTimeout = createResponseHeadersTimeoutGuard(
        this.getResponseHeadersTimeoutMs(),
        "Request timed out waiting for server response. Please try again.",
        combined.signal
      );
      const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        signal: headersTimeout.signal,
        headers: {
          ...headers,
          ...(init.headers as Record<string, string> | undefined),
        },
      });
      headersTimeout.disarmTimeout();
      this.assertAuthEpoch(requestEpoch);
      return res;
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      if (headersTimeout?.didTimeout()) {
        throw createRequestTimeoutError(
          "Request timed out waiting for server response. Please try again."
        );
      }
      throw err;
    } finally {
      headersTimeout?.cleanup();
      combined.cleanup();
    }
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {},
    allowRetry = true,
    expectedEpoch?: number
  ): Promise<T> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const res = await this.fetchWithAuthSnapshot(
      path,
      init,
      init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : undefined,
      false,
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);

    if (res.status === 401 && allowRetry && !this.opts.proxyUrl && !this.opts.authToken) {
      this.assertAuthEpoch(requestEpoch);
      await this.resolveBearerToken(true, requestEpoch);
      this.assertAuthEpoch(requestEpoch);
      return this.requestJson<T>(path, init, false, requestEpoch);
    }

    const data = await res.json().catch(() => ({}));
    this.assertAuthEpoch(requestEpoch);
    if (!res.ok) {
      const payload =
        data && typeof data === "object"
          ? (data as Record<string, unknown>)
          : undefined;
      const errMsg =
        (payload && typeof payload.error === "string" && payload.error) ||
        `Request failed (${res.status} ${res.statusText})`;
      throw new OrrenApiError(
        errMsg,
        res.status,
        payload,
        res.headers.get("Retry-After")
      );
    }
    return data as T;
  }

  async getEndUserStatus(sessionId?: string): Promise<OrrenEndUserStatus> {
    const qs = new URLSearchParams();
    if (this.opts.userId) qs.set("userId", this.opts.userId);
    if (sessionId) qs.set("sessionId", sessionId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<OrrenEndUserStatus>(`/embed/me/status${suffix}`, {
      method: "GET",
    });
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
      overrideAccountId?: string;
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
      overrideAccountId?: string;
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const path = `/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal: combined.signal,
        },
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh,
        requestEpoch
      );

    try {
      let res = await doFetch(false);
      this.assertAuthEpoch(requestEpoch);
      if (res.status === 401 && !this.opts.proxyUrl) {
        res = await doFetch(true);
        this.assertAuthEpoch(requestEpoch);
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        this.assertAuthEpoch(requestEpoch);
        throw new Error(
          (errData as { error?: string }).error ||
            `Failed to resolve approval (${res.status})`
        );
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream") || !res.body) {
        return;
      }
      await consumeSseResponse(
        res,
        onEvent,
        () => this.assertAuthEpoch(requestEpoch),
        combined.signal,
        this.getSseIdleTimeoutMs()
      );
    } finally {
      combined.cleanup();
    }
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
      targetMode?: "latest";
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
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const path = `/sessions/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/events`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        { method: "GET", signal: combined.signal },
        { Accept: "text/event-stream" },
        forceRefresh,
        requestEpoch
      );
    try {
      let res = await doFetch(false);
      this.assertAuthEpoch(requestEpoch);
      if (res.status === 401 && !this.opts.proxyUrl) {
        res = await doFetch(true);
        this.assertAuthEpoch(requestEpoch);
      }
      if (!res.ok) return;
      await consumeSseResponse(
        res,
        onEvent,
        () => this.assertAuthEpoch(requestEpoch),
        combined.signal,
        this.getSseIdleTimeoutMs()
      );
    } finally {
      combined.cleanup();
    }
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
      activeArtifactId?: string | null;
      activeDatabaseId?: string | null;
      activeTableId?: string | null;
    },
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const path = `/sessions/${encodeURIComponent(sessionId)}/messages`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        {
          method: "POST",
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
            ...(payload.activeArtifactId
              ? { activeArtifactId: payload.activeArtifactId }
              : {}),
            ...(payload.activeDatabaseId
              ? { activeDatabaseId: payload.activeDatabaseId }
              : {}),
            ...(payload.activeTableId
              ? { activeTableId: payload.activeTableId }
              : {}),
            stream: true,
          }),
          signal: combined.signal,
        },
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh,
        requestEpoch
      );

    try {
      let res = await doFetch(false);
      this.assertAuthEpoch(requestEpoch);
      if (res.status === 401 && !this.opts.proxyUrl) {
        res = await doFetch(true);
        this.assertAuthEpoch(requestEpoch);
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        this.assertAuthEpoch(requestEpoch);
        const payload =
          errData && typeof errData === "object"
            ? (errData as Record<string, unknown>)
            : undefined;
        throw new OrrenApiError(
          (payload && typeof payload.error === "string" && payload.error) ||
            `Failed to send message (${res.status})`,
          res.status,
          payload,
          res.headers.get("Retry-After")
        );
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream") || !res.body) {
        const json = await res.json().catch(() => ({}));
        this.assertAuthEpoch(requestEpoch);
        if ((json as { steered?: boolean }).steered) {
          onEvent({ type: "steer_injected", content: payload.content });
        } else {
          onEvent({ type: "turn_complete" });
        }
        return;
      }

      await consumeSseResponse(
        res,
        onEvent,
        () => this.assertAuthEpoch(requestEpoch),
        combined.signal,
        this.getSseIdleTimeoutMs()
      );
    } finally {
      combined.cleanup();
    }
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
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const path = `/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(fileId)}/download`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        { method: "GET" },
        undefined,
        forceRefresh,
        requestEpoch
      );
    let res = await doFetch(false);
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 401 && !this.opts.proxyUrl) {
      this.assertAuthEpoch(requestEpoch);
      res = await doFetch(true);
      this.assertAuthEpoch(requestEpoch);
    }
    if (!res.ok) {
      throw new Error(`Failed to download file (${res.status}).`);
    }
    const blob = await res.blob();
    this.assertAuthEpoch(requestEpoch);
    return blob;
  }

  async uploadFile(sessionId: string, file: File): Promise<OrrenUploadedFile> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const init = await this.requestJson<{
      uploadUrl: string;
      uploadToken: string;
    }>(
      `/sessions/${encodeURIComponent(sessionId)}/files/upload-url`,
      {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        }),
      },
      true,
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);

    let uploadRes: Response;
    try {
      uploadRes = await fetch(init.uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
        signal: authSignal,
      });
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!uploadRes.ok) {
      throw new Error(`Failed to upload "${file.name}" (${uploadRes.status}).`);
    }
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      storageId?: string;
    };
    this.assertAuthEpoch(requestEpoch);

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
      },
      true,
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);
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
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const path = `/sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal: combined.signal,
        },
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh,
        requestEpoch
      );

    try {
      let res = await doFetch(false);
      this.assertAuthEpoch(requestEpoch);
      if (res.status === 401 && !this.opts.proxyUrl) {
        res = await doFetch(true);
        this.assertAuthEpoch(requestEpoch);
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        this.assertAuthEpoch(requestEpoch);
        throw new Error(
          (errData as { error?: string }).error ||
            `Failed to submit answer (${res.status})`
        );
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream") || !res.body) {
        return;
      }

      await consumeSseResponse(
        res,
        onEvent,
        () => this.assertAuthEpoch(requestEpoch),
        combined.signal,
        this.getSseIdleTimeoutMs()
      );
    } finally {
      combined.cleanup();
    }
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
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const path = `/sessions/${encodeURIComponent(sessionId)}/feedback`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            stream: true,
          }),
          signal: combined.signal,
        },
        {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        forceRefresh,
        requestEpoch
      );

    try {
      let res = await doFetch(false);
      this.assertAuthEpoch(requestEpoch);
      if (res.status === 401 && !this.opts.proxyUrl) {
        res = await doFetch(true);
        this.assertAuthEpoch(requestEpoch);
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        this.assertAuthEpoch(requestEpoch);
        throw new Error(
          (errData as { error?: string }).error ||
            `Failed to submit feedback (${res.status})`
        );
      }
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream") || !res.body) {
        return;
      }
      await consumeSseResponse(
        res,
        onEvent,
        () => this.assertAuthEpoch(requestEpoch),
        combined.signal,
        this.getSseIdleTimeoutMs()
      );
    } finally {
      combined.cleanup();
    }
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

  private toAbsoluteWsUrl(httpBase: string): string {
    const trimmed = httpBase.trim();
    const resolved = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : typeof window !== "undefined" && window.location?.origin
        ? new URL(trimmed || "/", window.location.origin)
            .toString()
            .replace(/\/+$/, "")
        : trimmed;
    return resolved
      .replace(/^https:\/\//i, "wss://")
      .replace(/^http:\/\//i, "ws://");
  }

  getDisplayStreamWsUrl(
    ticket: string,
    _mode: "watch" | "control" = "watch"
  ): string {
    const wsBase = this.toAbsoluteWsUrl(this.getBaseUrl());
    return `${wsBase}/persistent/displays/stream?ticket=${encodeURIComponent(ticket)}`;
  }

  getVncWsUrlFromPath(wsPath: string): string {
    if (/^wss?:\/\//i.test(wsPath)) {
      return wsPath;
    }
    const base = this.getBaseUrl();
    const normalizedPath = wsPath.startsWith("/") ? wsPath : `/${wsPath}`;
    if (this.opts.proxyUrl) {
      const wsBase = this.toAbsoluteWsUrl(base);
      const proxyPath = normalizedPath.startsWith("/v1/")
        ? normalizedPath.slice(3)
        : normalizedPath;
      return `${wsBase}${proxyPath}`;
    }
    const origin = base.replace(/\/v1$/i, "");
    const wsOrigin = this.toAbsoluteWsUrl(origin);
    return `${wsOrigin}${normalizedPath}`;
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

  async createComputerVncTicket(params?: {
    agentId?: string;
    mode?: "watch" | "control";
  }): Promise<OrrenDisplayStreamTicket> {
    return this.requestJson<OrrenDisplayStreamTicket>(
      `/persistent/computer/vnc-ticket`,
      {
        method: "POST",
        body: JSON.stringify({
          ...(params?.agentId ? { agentId: params.agentId } : {}),
          ...(params?.mode ? { mode: params.mode } : {}),
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async createDisplayStreamTicket(
    agentId: string,
    mode: "watch" | "control" = "watch"
  ): Promise<OrrenDisplayStreamTicket> {
    return this.requestJson<OrrenDisplayStreamTicket>(
      `/persistent/computer/display-ticket`,
      {
        method: "POST",
        body: JSON.stringify({
          agentId,
          mode,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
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

  // ============================================================================
  // ARTIFACTS API (/v1/artifacts/*)
  // ============================================================================

  private artifactUserQuery(extra?: Record<string, string | undefined>): string {
    const params = new URLSearchParams();
    if (this.opts.userId) params.set("userId", this.opts.userId);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (v !== undefined && v !== "") params.set(k, v);
      }
    }
    const str = params.toString();
    return str ? `?${str}` : "";
  }

  async listArtifactsWorkspace(filters?: {
    type?: OrrenArtifactType;
    tag?: string;
    folderId?: string;
  }): Promise<OrrenArtifactWorkspace> {
    return this.requestJson<OrrenArtifactWorkspace>(
      `/artifacts${this.artifactUserQuery({
        type: filters?.type,
        tag: filters?.tag,
        folderId: filters?.folderId,
      })}`,
      { method: "GET" }
    );
  }

  async searchArtifacts(params: {
    query: string;
    type?: OrrenArtifactType;
    tag?: string;
    includeShared?: boolean;
    limit?: number;
  }): Promise<{ results: OrrenArtifactSummary[] }> {
    return this.requestJson<{ results: OrrenArtifactSummary[] }>(
      `/artifacts/search${this.artifactUserQuery({
        q: params.query,
        type: params.type,
        tag: params.tag,
        includeShared:
          params.includeShared === false ? "false" : undefined,
        limit: params.limit ? String(params.limit) : undefined,
      })}`,
      { method: "GET" }
    );
  }

  async getArtifact(artifactId: string): Promise<{ artifact: OrrenArtifactDetail }> {
    return this.requestJson<{ artifact: OrrenArtifactDetail }>(
      `/artifacts/${encodeURIComponent(artifactId)}${this.artifactUserQuery()}`,
      { method: "GET" }
    );
  }

  async createArtifactPage(payload: {
    title: string;
    content?: string;
    folderId?: string;
    folderPath?: string;
    tags?: string[];
    sessionId?: string;
  }): Promise<{ artifact: OrrenArtifactDetail }> {
    return this.requestJson<{ artifact: OrrenArtifactDetail }>(
      `/artifacts/pages${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async editArtifactPage(
    artifactId: string,
    payload: {
      baseRevision: number;
      content?: string;
      edits?: Array<{ oldText: string; newText: string; replaceAll?: boolean }>;
      title?: string;
      summary?: string;
      forceOverwrite?: boolean;
    }
  ): Promise<OrrenArtifactEditResult> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const path = `/artifacts/${encodeURIComponent(artifactId)}${this.artifactUserQuery()}`;
    const body = JSON.stringify({
      ...payload,
      ...(this.opts.userId ? { userId: this.opts.userId } : {}),
    });
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        {
          method: "PATCH",
          body,
        },
        { "Content-Type": "application/json" },
        forceRefresh,
        requestEpoch
      );
    let res = await doFetch(false);
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 401 && !this.opts.proxyUrl) {
      this.assertAuthEpoch(requestEpoch);
      res = await doFetch(true);
      this.assertAuthEpoch(requestEpoch);
    }
    const data = (await res.json().catch(() => ({}))) as OrrenArtifactEditResult;
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 409) {
      return { ...data, ok: false, conflict: true };
    }
    if (!res.ok) {
      throw new Error(data.error || `Failed to save page (HTTP ${res.status}).`);
    }
    return data;
  }

  async updateArtifactMeta(
    artifactId: string,
    payload: {
      title?: string;
      folderId?: string | null;
      folderPath?: string;
      setTags?: string[];
      addTags?: string[];
      removeTags?: string[];
    }
  ): Promise<{ artifact: OrrenArtifactSummary }> {
    return this.requestJson<{ artifact: OrrenArtifactSummary }>(
      `/artifacts/${encodeURIComponent(artifactId)}/meta${this.artifactUserQuery()}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async trashArtifact(artifactId: string, permanent = false): Promise<void> {
    await this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}${this.artifactUserQuery({
        permanent: permanent ? "true" : undefined,
      })}`,
      { method: "DELETE" }
    );
  }

  async restoreArtifact(artifactId: string): Promise<void> {
    await this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/restore${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async emptyArtifactTrash(): Promise<{
    purgedArtifacts: number;
    purgedFolders: number;
    freedBytes: number;
  }> {
    return this.requestJson(`/artifacts/trash/empty${this.artifactUserQuery()}`, {
      method: "POST",
      body: JSON.stringify(
        this.opts.userId ? { userId: this.opts.userId } : {}
      ),
    });
  }

  async createArtifactFolder(payload: {
    name?: string;
    parentFolderId?: string;
    path?: string;
  }): Promise<{ folderId?: string; folderPath: string }> {
    return this.requestJson(`/artifacts/folders${this.artifactUserQuery()}`, {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        ...(this.opts.userId ? { userId: this.opts.userId } : {}),
      }),
    });
  }

  async renameOrMoveArtifactFolder(
    folderId: string,
    payload: {
      name?: string;
      parentFolderId?: string | null;
      targetFolderPath?: string;
    }
  ): Promise<{ folderId: string; name: string; path: string }> {
    return this.requestJson(
      `/artifacts/folders/${encodeURIComponent(folderId)}${this.artifactUserQuery()}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async trashArtifactFolder(folderId: string): Promise<void> {
    await this.requestJson(
      `/artifacts/folders/${encodeURIComponent(folderId)}${this.artifactUserQuery()}`,
      { method: "DELETE" }
    );
  }

  async restoreArtifactFolder(folderId: string): Promise<void> {
    await this.requestJson(
      `/artifacts/folders/${encodeURIComponent(folderId)}/restore${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async listArtifactVersions(
    artifactId: string
  ): Promise<{ versions: OrrenArtifactVersion[] }> {
    return this.requestJson<{ versions: OrrenArtifactVersion[] }>(
      `/artifacts/${encodeURIComponent(artifactId)}/versions${this.artifactUserQuery()}`,
      { method: "GET" }
    );
  }

  async restoreArtifactVersion(
    artifactId: string,
    revision: number
  ): Promise<OrrenArtifactEditResult> {
    return this.requestJson<OrrenArtifactEditResult>(
      `/artifacts/${encodeURIComponent(artifactId)}/versions/${revision}/restore${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async saveSessionImageAsArtifact(payload: {
    sessionFileId: string;
    sessionId?: string;
    title?: string;
    folderPath?: string;
    tags?: string[];
  }): Promise<{ artifact: OrrenArtifactDetail }> {
    return this.requestJson<{ artifact: OrrenArtifactDetail }>(
      `/artifacts/images${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async createArtifactComment(
    artifactId: string,
    payload: {
      body: string;
      parentCommentId?: string;
      anchor?: OrrenArtifactCommentAnchor;
    }
  ): Promise<{ comment: OrrenArtifactComment }> {
    return this.requestJson<{ comment: OrrenArtifactComment }>(
      `/artifacts/${encodeURIComponent(artifactId)}/comments${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async updateArtifactCommentStatus(
    artifactId: string,
    commentId: string,
    status: OrrenArtifactCommentStatus
  ): Promise<{ ok: boolean; status: OrrenArtifactCommentStatus }> {
    return this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/comments/${encodeURIComponent(commentId)}${this.artifactUserQuery()}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          status,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async acceptAllAddressedArtifactComments(
    artifactId: string
  ): Promise<{ resolvedCount: number }> {
    return this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/comments/accept-all${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify(
          this.opts.userId ? { userId: this.opts.userId } : {}
        ),
      }
    );
  }

  async upsertArtifactShare(
    artifactId: string,
    payload: { granteeUserId?: string; granteeEmail?: string; role: OrrenArtifactShareRole }
  ): Promise<{ shareId: string; granteeUserId: string; role: OrrenArtifactShareRole }> {
    return this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/shares${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async removeArtifactShare(artifactId: string, granteeUserId: string): Promise<void> {
    await this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/shares/${encodeURIComponent(granteeUserId)}${this.artifactUserQuery()}`,
      { method: "DELETE" }
    );
  }

  async setArtifactOrgShareRole(
    artifactId: string,
    orgShareRole: OrrenArtifactOrgShareRole
  ): Promise<{ ok: boolean; orgShareRole: OrrenArtifactOrgShareRole }> {
    return this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/org-share${this.artifactUserQuery()}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          orgShareRole,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async setArtifactPublicLink(
    artifactId: string,
    payload: { publicAccess: OrrenArtifactPublicAccess; rotateToken?: boolean }
  ): Promise<{ publicAccess: OrrenArtifactPublicAccess; publicShareToken: string | null }> {
    return this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/public-link${this.artifactUserQuery()}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          ...payload,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    );
  }

  async heartbeatArtifactPresence(
    artifactId: string,
    mode: OrrenArtifactPresenceMode
  ): Promise<void> {
    await this.requestJson(
      `/artifacts/${encodeURIComponent(artifactId)}/presence${this.artifactUserQuery()}`,
      {
        method: "POST",
        body: JSON.stringify({
          mode,
          ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        }),
      }
    ).catch(() => {});
  }

  getArtifactImageUrl(artifactId: string, preview = false): string {
    return `${this.getBaseUrl()}/artifacts/${encodeURIComponent(artifactId)}/image${this.artifactUserQuery({
      preview: preview ? "1" : undefined,
    })}`;
  }

  async downloadArtifactImageBlob(
    artifactId: string,
    preview = false
  ): Promise<Blob> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const path = `/artifacts/${encodeURIComponent(artifactId)}/image${this.artifactUserQuery({
      preview: preview ? "1" : undefined,
    })}`;
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        { method: "GET" },
        undefined,
        forceRefresh,
        requestEpoch
      );
    let res = await doFetch(false);
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 401 && !this.opts.proxyUrl) {
      this.assertAuthEpoch(requestEpoch);
      res = await doFetch(true);
      this.assertAuthEpoch(requestEpoch);
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch artifact image (HTTP ${res.status}).`);
    }
    const blob = await res.blob();
    this.assertAuthEpoch(requestEpoch);
    return blob;
  }

  /**
   * Subscribe to live Server-Sent Events for an Artifact (`artifact_updated`,
   * `comment_updated`, `presence_updated`, `share_updated`).
   */
  private async readSseJsonStream(
    path: string,
    onParsed: (parsed: Record<string, unknown>) => void,
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted || this.authInvalidated) return;
    const requestEpoch = this.authEpoch;
    const combined = combineAbortSignals(this.authAbortController.signal, signal);
    const doFetch = (forceRefresh: boolean) =>
      this.fetchWithAuthSnapshot(
        path,
        { method: "GET", signal: combined.signal },
        { Accept: "text/event-stream" },
        forceRefresh,
        requestEpoch
      );
    try {
      let res: Response;
      try {
        res = await doFetch(false);
        if (res.status === 401 && !this.opts.proxyUrl && !combined.signal.aborted) {
          res = await doFetch(true);
        }
      } catch (err) {
        if (
          combined.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        throw err;
      }
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const bufferRef = { value: "" };
      const guardedOnParsed = (parsed: Record<string, unknown>) => {
        this.assertAuthEpoch(requestEpoch);
        onParsed(parsed);
      };
      const onAbort = () => {
        void reader.cancel().catch(() => {});
      };
      if (combined.signal.aborted) {
        onAbort();
      } else {
        combined.signal.addEventListener("abort", onAbort, { once: true });
      }
      try {
        while (true) {
          this.assertAuthEpoch(requestEpoch);
          const { done, value } = await reader.read();
          this.assertAuthEpoch(requestEpoch);
          if (done) break;
          parseSseJsonChunk(
            decoder.decode(value, { stream: true }),
            bufferRef,
            guardedOnParsed
          );
        }
        this.assertAuthEpoch(requestEpoch);
        const trailingDecoded = decoder.decode();
        if (trailingDecoded) {
          parseSseJsonChunk(trailingDecoded, bufferRef, guardedOnParsed);
        }
        this.assertAuthEpoch(requestEpoch);
        flushSseJsonBuffer(bufferRef, guardedOnParsed);
      } catch (err) {
        void reader.cancel().catch(() => {});
        if (
          combined.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        throw err;
      } finally {
        combined.signal.removeEventListener("abort", onAbort);
        try {
          reader.releaseLock();
        } catch {
          // ignore
        }
      }
    } finally {
      combined.cleanup();
    }
  }

  async subscribeArtifactStream(
    artifactId: string,
    onEvent: (event: Record<string, unknown>) => void,
    signal?: AbortSignal
  ): Promise<void> {
    await this.readSseJsonStream(
      `/artifacts/${encodeURIComponent(artifactId)}/stream${this.artifactUserQuery()}`,
      onEvent,
      signal
    );
  }

  // ---------------------------------------------------------------------------
  // Structured Databases (/v1/databases/*)
  // ---------------------------------------------------------------------------

  async listDatabases(opts?: {
    scope?: "all" | "personal" | "organization";
    includeTables?: boolean;
  }): Promise<{ databases: import("../types").OrrenDatabaseSummary[] }> {
    const params = new URLSearchParams();
    if (opts?.scope) params.set("scope", opts.scope);
    if (opts?.includeTables) params.set("includeTables", "true");
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.requestJson(`/databases${qs}`, { method: "GET" });
  }

  async createDatabase(payload: {
    name: string;
    description?: string;
    scope?: "personal" | "organization";
  }): Promise<{ databaseId: string; name: string; slug: string; scope: string }> {
    return this.requestJson(`/databases`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async getDatabase(databaseId: string): Promise<{
    database: import("../types").OrrenDatabaseSummary;
    tables: import("../types").OrrenDatabaseTable[];
  }> {
    return this.requestJson(`/databases/${encodeURIComponent(databaseId)}`, {
      method: "GET",
    });
  }

  async deleteDatabase(databaseId: string): Promise<{ deleted: boolean }> {
    return this.requestJson(`/databases/${encodeURIComponent(databaseId)}`, {
      method: "DELETE",
    });
  }

  async createDatabaseTable(
    databaseId: string,
    payload: {
      name: string;
      description?: string;
      columns: Array<Record<string, unknown>>;
    }
  ): Promise<{ tableId: string; name: string; slug: string }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables`,
      { method: "POST", body: JSON.stringify(payload) }
    );
  }

  async queryDatabaseTable(
    databaseId: string,
    tableId: string,
    query: Record<string, unknown>
  ): Promise<import("../types").OrrenDatabaseQueryResult> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables/${encodeURIComponent(tableId)}/query`,
      { method: "POST", body: JSON.stringify(query) }
    );
  }

  async runDatabaseSql(
    databaseId: string,
    sql: string,
    opts?: { params?: unknown[]; limit?: number }
  ): Promise<{
    columns: string[];
    rows: Record<string, unknown>[];
    hasMore: boolean;
    execMs: number;
  }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/sql`,
      { method: "POST", body: JSON.stringify({ sql, ...(opts ?? {}) }) }
    );
  }

  async insertDatabaseRow(
    databaseId: string,
    tableId: string,
    data: Record<string, unknown>
  ): Promise<{ row: Record<string, unknown> }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables/${encodeURIComponent(tableId)}/rows`,
      { method: "POST", body: JSON.stringify({ data }) }
    );
  }

  async updateDatabaseRow(
    databaseId: string,
    tableId: string,
    rowId: string,
    data: Record<string, unknown>
  ): Promise<{ row: Record<string, unknown> }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`,
      { method: "PATCH", body: JSON.stringify({ data }) }
    );
  }

  async deleteDatabaseRow(
    databaseId: string,
    tableId: string,
    rowId: string
  ): Promise<{ deleted: boolean }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`,
      { method: "DELETE" }
    );
  }

  async alterDatabaseTableSchema(
    databaseId: string,
    tableId: string,
    operations: Array<Record<string, unknown>>,
    dryRun = false
  ): Promise<Record<string, unknown>> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/tables/${encodeURIComponent(tableId)}/schema`,
      { method: "POST", body: JSON.stringify({ operations, dryRun }) }
    );
  }

  async listDatabaseSnapshots(
    databaseId: string,
    tableId?: string
  ): Promise<{ snapshots: import("../types").OrrenDatabaseSnapshot[] }> {
    const qs = tableId ? `?tableId=${encodeURIComponent(tableId)}` : "";
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/snapshots${qs}`,
      { method: "GET" }
    );
  }

  async restoreDatabaseSnapshot(
    databaseId: string,
    snapshotId: string
  ): Promise<{ restored: boolean; restoredRowCount: number }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: "POST", body: JSON.stringify({}) }
    );
  }

  async deleteDatabaseSnapshot(
    databaseId: string,
    snapshotId: string
  ): Promise<{ deleted: boolean }> {
    return this.requestJson(
      `/databases/${encodeURIComponent(databaseId)}/snapshots/${encodeURIComponent(snapshotId)}`,
      { method: "DELETE" }
    );
  }

  async subscribeDatabaseStream(
    databaseId: string,
    onEvent: (event: import("../types").OrrenDatabaseEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    await this.readSseJsonStream(
      `/databases/${encodeURIComponent(databaseId)}/stream`,
      (parsed) => {
        if (parsed && typeof parsed.type === "string") {
          onEvent(parsed as unknown as import("../types").OrrenDatabaseEvent);
        }
      },
      signal
    );
  }
}
