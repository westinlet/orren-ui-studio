import {
  ORREN_LIMIT_ERROR_CODES,
  decodeJwtExpiryMs,
  deriveAuthIdentityKey,
  deriveTrustedOAuthOrigins,
  flushSseJsonBuffer,
  mapLimitCodeToStatus,
  parseSseJsonChunk,
} from "@westinlet/orren-core";
import { createNativeAttestationProvider } from "../attestation/native-attestation";
import type {
  OrrenAgentInfo,
  OrrenArtifactComment,
  OrrenArtifactDetail,
  OrrenArtifactSummary,
  OrrenArtifactWorkspace,
  OrrenAttestationProvider,
  OrrenCustomContext,
  OrrenEndUserStatus,
  OrrenFeedbackRating,
  OrrenFeedbackRecord,
  OrrenLimitErrorCode,
  OrrenLimitEventInfo,
  OrrenMessageQueueState,
  OrrenPersistentAgentSummary,
  OrrenPickedFile,
  OrrenQueuedMessage,
  OrrenRemoteEmbedConfigResponse,
  OrrenSession,
  OrrenStep,
  OrrenStorageAdapter,
  OrrenTaskPlan,
  OrrenToolApprovalDecision,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUploadedFile,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../types";

export interface OrrenClientTokenResult {
  token: string;
  expiresAt?: number;
  requirePoP?: boolean;
}

export interface OrrenNativeClientOptions {
  /** Base URL of the Orren Agent Gateway (e.g. https://gateway.orren.so). Omit when using proxyUrl. */
  gatewayUrl?: string;
  /** Optional customer backend proxy base URL (e.g. https://api.myapp.com/orren). */
  proxyUrl?: string;
  /** Optional application origin hosting `/api/mcp-oauth/*` for custom or self-hosted deployments. */
  appOrigin?: string;
  /** Optional additional trusted origins permitted for MCP OAuth connect redirects. */
  allowedOAuthOrigins?: string[];
  /** Async callback returning a short-lived server-minted `orren_emb_...` token. Receives attested `mobileDeviceKeyId` when attestation is enabled. */
  getClientToken?: (ctx?: {
    mobileDeviceKeyId?: string;
  }) => Promise<string | OrrenClientTokenResult>;
  /** Direct bearer token (for local dev or pre-minted tokens). */
  authToken?: string;
  /** Saved Setup Public ID (`emb_...`) for remote config sync and/or Mobile App Attestation. */
  embedId?: string;
  /** Shortcut enabling standalone Mobile App Attestation mode for this Saved Setup ID. */
  mobileEmbedId?: string;
  /** Enable hardware attestation & per-request X-Orren-PoP even when using getClientToken. */
  useMobileAttestation?: boolean;
  /** Optional custom attestation provider (defaults to built-in Apple App Attest / Android Play Integrity native module). */
  attestationProvider?: OrrenAttestationProvider;
  /** Optional storage adapter (e.g. AsyncStorage) for caching attested device keyId across app launches. */
  storage?: OrrenStorageAdapter;
  /** Optional Android Google Cloud Project Number (auto-loaded from GET /v1/embed/configs/:publicId when omitted). */
  androidCloudProjectNumber?: string;
  agentId?: string;
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  userId?: string;
  listSessionsAllAgents?: boolean;
  /** Optional static W3C Trace Context `traceparent` header propagated into Orren runs. */
  traceparent?: string;
  /** Optional static W3C Trace Context `tracestate` header. */
  tracestate?: string;
  /** Optional callback returning W3C Trace Context headers (`traceparent`, `tracestate`) per request. */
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
  mcpServerId?: string;
  mcpServerName?: string;
  serverName?: string;
  connectUrl?: string;
  expiresAt?: number;
  targetMachineId?: string;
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
  approvalStatus?: string;
  approvalScope?: string;
  approvalReason?: string;
  approvalResolution?: string;
  question?: OrrenUserQuestionRecord;
  pendingQuestions?: OrrenUserQuestionRecord[];
  questionId?: string;
  questionStatus?: string;
  feedback?: OrrenFeedbackRecord;
  taskPlan?: OrrenTaskPlan | null;
  queue?: OrrenMessageQueueState;
  sessionId?: string;
  title?: string;
}

const boundNativeAuthSignals = new WeakMap<AbortSignal, AbortSignal>();

function combineAbortSignals(
  authSignal: AbortSignal,
  callerSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  if (!callerSignal || callerSignal === authSignal) {
    return { signal: authSignal, cleanup: () => {} };
  }
  if (boundNativeAuthSignals.get(callerSignal) === authSignal) {
    return { signal: callerSignal, cleanup: () => {} };
  }
  const controller = new AbortController();
  boundNativeAuthSignals.set(controller.signal, authSignal);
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

function parseSseChunk(
  chunk: string,
  bufferRef: { value: string },
  onEvent: (event: OrrenStreamEvent) => void
) {
  parseSseJsonChunk(chunk, bufferRef, onEvent);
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

export class OrrenNativeClient {
  private opts: OrrenNativeClientOptions;
  private cachedToken: string | null = null;
  private cachedTokenExpiresAt = 0;
  private tokenRequiresPoP = false;
  private attestedKeyId: string | null = null;
  private attestedDone = false;
  private attestationProvider: OrrenAttestationProvider;
  private remoteConfigCache: OrrenRemoteEmbedConfigResponse | null = null;
  private pendingTokenPromise: Promise<string | null> | null = null;
  private authEpoch = 0;
  private tokenFetchEpoch = 0;
  private authInvalidated = false;
  private authAbortController = new AbortController();

  constructor(opts: OrrenNativeClientOptions) {
    this.opts = opts;
    this.attestationProvider =
      opts.attestationProvider ?? createNativeAttestationProvider(opts.storage);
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
    this.tokenRequiresPoP = false;
    this.pendingTokenPromise = null;
    this.remoteConfigCache = null;
    if (!this.authAbortController.signal.aborted) {
      this.authAbortController.abort(this.createAuthEpochAbortError());
    }
  }

  private assertAuthEpoch(expectedEpoch: number): void {
    if (this.authInvalidated || this.authEpoch !== expectedEpoch) {
      throw this.createAuthEpochAbortError();
    }
  }

  public getTrustedOrigins(): string[] {
    return deriveTrustedOAuthOrigins({
      gatewayUrl: this.opts.gatewayUrl,
      proxyUrl: this.opts.proxyUrl,
      appOrigin: this.opts.appOrigin,
      allowedOAuthOrigins: this.opts.allowedOAuthOrigins,
    });
  }

  public updateOptions(next: OrrenNativeClientOptions): void {
    const prev = this.opts;
    const prevIdentityKey = deriveAuthIdentityKey({
      authToken: prev.authToken,
      userId: prev.userId,
      embedId: prev.embedId,
      mobileEmbedId: prev.mobileEmbedId,
      proxyUrl: prev.proxyUrl,
      gatewayUrl: prev.gatewayUrl,
    });
    const nextIdentityKey = deriveAuthIdentityKey({
      authToken: next.authToken,
      userId: next.userId,
      embedId: next.embedId,
      mobileEmbedId: next.mobileEmbedId,
      proxyUrl: next.proxyUrl,
      gatewayUrl: next.gatewayUrl,
    });
    const tokenChanged = prev.authToken !== next.authToken;
    const identityChanged =
      nextIdentityKey !== prevIdentityKey ||
      prev.gatewayUrl !== next.gatewayUrl ||
      prev.proxyUrl !== next.proxyUrl ||
      prev.embedId !== next.embedId ||
      prev.mobileEmbedId !== next.mobileEmbedId ||
      prev.useMobileAttestation !== next.useMobileAttestation ||
      prev.userId !== next.userId ||
      prev.getClientToken !== next.getClientToken;
    this.opts = next;
    if (next.attestationProvider && next.attestationProvider !== prev.attestationProvider) {
      this.attestationProvider = next.attestationProvider;
    } else if (!next.attestationProvider && prev.storage !== next.storage) {
      this.attestationProvider = createNativeAttestationProvider(next.storage);
    }
    if (identityChanged) {
      this.authEpoch += 1;
      this.tokenFetchEpoch += 1;
      this.cachedToken = null;
      this.cachedTokenExpiresAt = 0;
      this.tokenRequiresPoP = false;
      this.pendingTokenPromise = null;
      this.remoteConfigCache = null;
      if (prev.embedId !== next.embedId || prev.mobileEmbedId !== next.mobileEmbedId) {
        this.attestedKeyId = null;
        this.attestedDone = false;
      }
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

  public getBaseUrl(): string {
    const raw = (this.opts.gatewayUrl || "").trim();
    return raw.replace(/\/+$/, "");
  }

  public getApiBaseUrl(): string {
    if (this.opts.proxyUrl) {
      return this.opts.proxyUrl.trim().replace(/\/+$/, "");
    }
    const gw = this.getBaseUrl();
    return gw ? `${gw}/v1` : "";
  }

  public getEmbedId(): string | undefined {
    return this.opts.mobileEmbedId || this.opts.embedId;
  }

  public isMobileAttestationMode(): boolean {
    return Boolean(this.opts.mobileEmbedId || this.opts.useMobileAttestation);
  }

  public async fetchRemoteEmbedConfig(
    force = false,
    expectedEpoch?: number
  ): Promise<OrrenRemoteEmbedConfigResponse | null> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const embedId = this.getEmbedId();
    const apiBase = this.getApiBaseUrl();
    if (!embedId || !apiBase) return null;
    if (!force && this.remoteConfigCache) return this.remoteConfigCache;
    let res: Response;
    try {
      res = await fetch(
        `${apiBase}/embed/configs/${encodeURIComponent(embedId)}`,
        { signal: authSignal }
      );
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      this.assertAuthEpoch(requestEpoch);
      throw new Error(
        (body as { error?: string }).error ||
          `Failed to load embed config (${res.status}).`
      );
    }
    const data = (await res.json()) as OrrenRemoteEmbedConfigResponse;
    this.assertAuthEpoch(requestEpoch);
    this.remoteConfigCache = data;
    return data;
  }

  /**
   * Ensures this device has completed hardware attestation with the Gateway for `embedId`
   * and returns its attested `keyId` (useful when passing `mobileDeviceKeyId` to your backend).
   */
  public async ensureAttestedDevice(options?: {
    forceRegenerate?: boolean;
    expectedEpoch?: number;
  }): Promise<{
    keyId: string;
    token?: string;
    expiresAt?: number;
  }> {
    const requestEpoch = options?.expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const embedId = this.getEmbedId();
    if (!embedId) {
      throw new Error("embedId or mobileEmbedId is required for Mobile App Attestation.");
    }
    const base = this.getBaseUrl();
    if (!base) {
      throw new Error("gatewayUrl is required for Mobile App Attestation.");
    }

    const fetchEpoch = this.tokenFetchEpoch;
    const storage = this.opts.storage;
    const provider = this.attestationProvider;
    const configuredCloudProjectNumber = this.opts.androidCloudProjectNumber;
    const storageAttestedFlag = `orren_attested_ok_${embedId}`;
    const forceRegenerate = Boolean(options?.forceRegenerate);
    const keyInfo = await provider.ensureDeviceKey(embedId, {
      forceRegenerate,
    });
    this.assertAuthEpoch(requestEpoch);
    this.attestedKeyId = keyInfo.keyId;

    let alreadyAttested = !forceRegenerate && this.attestedDone;
    if (!forceRegenerate && !alreadyAttested && storage) {
      const storedFlag = await storage.getItem(storageAttestedFlag);
      this.assertAuthEpoch(requestEpoch);
      alreadyAttested = storedFlag === keyInfo.keyId;
    }

    if (alreadyAttested) {
      this.assertAuthEpoch(requestEpoch);
      this.attestedDone = true;
      return { keyId: keyInfo.keyId };
    }

    const remoteCfg = await this.fetchRemoteEmbedConfig(false, requestEpoch).catch(
      (err) => {
        if (err instanceof Error && err.name === "AbortError") throw err;
        return null;
      }
    );
    this.assertAuthEpoch(requestEpoch);
    const cloudProjectNumber =
      configuredCloudProjectNumber ||
      remoteCfg?.mobile?.androidCloudProjectNumber;

    // 1. Request single-use challenge
    let chalRes: Response;
    try {
      chalRes = await fetch(
        `${base}/v1/embed/mobile/${encodeURIComponent(embedId)}/challenge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: provider.platform,
            purpose: "attest",
            keyId: keyInfo.keyId,
          }),
          signal: authSignal,
        }
      );
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!chalRes.ok) {
      const errBody = await chalRes.json().catch(() => ({}));
      this.assertAuthEpoch(requestEpoch);
      throw new Error(
        (errBody as { error?: string }).error ||
          `Mobile attestation challenge failed (${chalRes.status}).`
      );
    }
    const { challenge } = (await chalRes.json()) as { challenge: string };
    this.assertAuthEpoch(requestEpoch);

    // 2. Run native Apple App Attest or Android Play Integrity + Keystore signing
    const proof = await provider.attest({
      embedId,
      keyId: keyInfo.keyId,
      challenge,
      jkt: keyInfo.jkt,
      androidCloudProjectNumber: cloudProjectNumber,
    });
    this.assertAuthEpoch(requestEpoch);

    // 3. Submit attestation to Gateway
    let attRes: Response;
    try {
      attRes = await fetch(
        `${base}/v1/embed/mobile/${encodeURIComponent(embedId)}/attest`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: provider.platform,
            challenge,
            keyId: keyInfo.keyId,
            ...proof,
          }),
          signal: authSignal,
        }
      );
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!attRes.ok) {
      const errBody = await attRes.json().catch(() => ({}));
      this.assertAuthEpoch(requestEpoch);
      throw new Error(
        (errBody as { error?: string }).error ||
          `Mobile attestation failed (${attRes.status}).`
      );
    }
    const attData = (await attRes.json()) as {
      token: string;
      expiresAt: number;
      keyId: string;
      requirePoP?: boolean;
    };
    this.assertAuthEpoch(requestEpoch);

    this.attestedDone = true;
    await storage?.setItem(storageAttestedFlag, keyInfo.keyId);
    this.assertAuthEpoch(requestEpoch);
    if (
      this.tokenFetchEpoch === fetchEpoch &&
      this.opts.mobileEmbedId &&
      !this.opts.getClientToken
    ) {
      this.cachedToken = attData.token;
      this.cachedTokenExpiresAt = attData.expiresAt;
      this.tokenRequiresPoP = Boolean(attData.requirePoP ?? true);
    }

    return {
      keyId: keyInfo.keyId,
      token: attData.token,
      expiresAt: attData.expiresAt,
    };
  }

  private async refreshAttestedMobileToken(
    expectedEpoch?: number
  ): Promise<string> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const embedId = this.getEmbedId();
    const base = this.getBaseUrl();
    if (!embedId || !base) {
      throw new Error("mobileEmbedId and gatewayUrl are required.");
    }
    const storage = this.opts.storage;
    const provider = this.attestationProvider;

    const ensured = await this.ensureAttestedDevice({
      expectedEpoch: requestEpoch,
    });
    this.assertAuthEpoch(requestEpoch);
    if (ensured.token) {
      return ensured.token;
    }

    // Request assertion challenge for token refresh
    let chalRes: Response;
    try {
      chalRes = await fetch(
        `${base}/v1/embed/mobile/${encodeURIComponent(embedId)}/challenge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: provider.platform,
            purpose: "assertion",
            keyId: ensured.keyId,
          }),
          signal: authSignal,
        }
      );
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!chalRes.ok) {
      const errBody = await chalRes.json().catch(() => ({}));
      this.assertAuthEpoch(requestEpoch);
      throw new Error(
        (errBody as { error?: string }).error ||
          `Mobile token challenge failed (${chalRes.status}).`
      );
    }
    const { challenge } = (await chalRes.json()) as { challenge: string };
    this.assertAuthEpoch(requestEpoch);

    const assertion = await provider.signChallenge({
      embedId,
      keyId: ensured.keyId,
      challenge,
    });
    this.assertAuthEpoch(requestEpoch);

    let tokRes: Response;
    try {
      tokRes = await fetch(
        `${base}/v1/embed/mobile/${encodeURIComponent(embedId)}/token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: provider.platform,
            challenge,
            keyId: ensured.keyId,
            assertion,
          }),
          signal: authSignal,
        }
      );
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (tokRes.status === 401) {
      const errBody = (await tokRes.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
      };
      this.assertAuthEpoch(requestEpoch);
      if (errBody.code === "MOBILE_DEVICE_UNKNOWN") {
        // Server doesn't recognize key (e.g. rotated or fresh DB); delete cached hardware key
        // and re-attest once with a fresh key so iOS App Attest never fails with DCError.invalidKey.
        this.assertAuthEpoch(requestEpoch);
        this.attestedDone = false;
        this.attestedKeyId = null;
        await storage?.removeItem?.(`orren_attested_ok_${embedId}`);
        this.assertAuthEpoch(requestEpoch);
        await storage?.removeItem?.(`orren_ios_attest_key_${embedId}`);
        this.assertAuthEpoch(requestEpoch);
        await provider.resetDeviceKey?.(embedId);
        this.assertAuthEpoch(requestEpoch);
        const reattested = await this.ensureAttestedDevice({
          forceRegenerate: true,
          expectedEpoch: requestEpoch,
        });
        this.assertAuthEpoch(requestEpoch);
        if (reattested.token) return reattested.token;
      }
      throw new Error(errBody.error || "Mobile device token refresh failed.");
    }
    if (!tokRes.ok) {
      const errBody = await tokRes.json().catch(() => ({}));
      this.assertAuthEpoch(requestEpoch);
      throw new Error(
        (errBody as { error?: string }).error ||
          `Mobile token refresh failed (${tokRes.status}).`
      );
    }
    const data = (await tokRes.json()) as {
      token: string;
      expiresAt: number;
      requirePoP?: boolean;
    };
    this.assertAuthEpoch(requestEpoch);
    return data.token;
  }

  public async resolveAccessToken(
    forceRefresh = false,
    expectedEpoch?: number
  ): Promise<string | null> {
    const epoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(epoch);
    if (this.opts.proxyUrl && !this.opts.getClientToken && !this.opts.authToken && !this.opts.mobileEmbedId) {
      return null;
    }
    if (this.opts.authToken) {
      return this.opts.authToken;
    }
    if (forceRefresh) {
      this.tokenFetchEpoch += 1;
      this.cachedToken = null;
      this.cachedTokenExpiresAt = 0;
      this.pendingTokenPromise = null;
    }
    if (
      !forceRefresh &&
      this.cachedToken &&
      this.cachedTokenExpiresAt > Date.now() + 25_000
    ) {
      return this.cachedToken;
    }
    if (!forceRefresh && this.pendingTokenPromise) {
      return this.pendingTokenPromise;
    }

    const fetchEpoch = this.tokenFetchEpoch;
    const getClientTokenFn = this.opts.getClientToken;
    const mobileEmbedId = this.opts.mobileEmbedId;
    const useMobileAttestation = this.opts.useMobileAttestation;
    const embedId = this.getEmbedId();

    const work = (async () => {
      if (getClientTokenFn) {
        let mobileDeviceKeyId: string | undefined;
        if (useMobileAttestation && embedId) {
          let attested: { keyId: string; token?: string; expiresAt?: number };
          try {
            attested = await this.ensureAttestedDevice({
              expectedEpoch: epoch,
            });
          } catch (err) {
            this.assertAuthEpoch(epoch);
            throw err;
          }
          this.assertAuthEpoch(epoch);
          mobileDeviceKeyId = attested.keyId;
        }
        this.assertAuthEpoch(epoch);
        let res: string | OrrenClientTokenResult;
        try {
          res = await getClientTokenFn({ mobileDeviceKeyId });
        } catch (err) {
          this.assertAuthEpoch(epoch);
          throw err;
        }
        this.assertAuthEpoch(epoch);
        const tok = typeof res === "string" ? res : res.token;
        const jwtExpMs = decodeJwtExpiryMs(tok);
        if (this.tokenFetchEpoch === fetchEpoch && this.authEpoch === epoch) {
          if (typeof res === "string") {
            const fallback = Date.now() + 240_000;
            this.cachedToken = res;
            this.cachedTokenExpiresAt =
              jwtExpMs !== null ? Math.min(jwtExpMs, fallback) : fallback;
            this.tokenRequiresPoP = Boolean(mobileDeviceKeyId);
          } else {
            const fallback = res.expiresAt ?? Date.now() + 240_000;
            this.cachedToken = res.token;
            this.cachedTokenExpiresAt =
              jwtExpMs !== null ? Math.min(jwtExpMs, fallback) : fallback;
            this.tokenRequiresPoP = Boolean(
              res.requirePoP ?? Boolean(mobileDeviceKeyId)
            );
          }
        }
        return tok;
      }

      if (mobileEmbedId) {
        let tok: string;
        try {
          tok = await this.refreshAttestedMobileToken(epoch);
        } catch (err) {
          this.assertAuthEpoch(epoch);
          throw err;
        }
        this.assertAuthEpoch(epoch);
        const jwtExpMs = decodeJwtExpiryMs(tok);
        if (this.tokenFetchEpoch === fetchEpoch && this.authEpoch === epoch) {
          this.cachedToken = tok;
          this.cachedTokenExpiresAt =
            jwtExpMs !== null ? jwtExpMs : Date.now() + 240_000;
          this.tokenRequiresPoP = true;
        }
        return tok;
      }
      return null;
    })();

    this.pendingTokenPromise = work;
    try {
      return await work;
    } finally {
      if (this.pendingTokenPromise === work) {
        this.pendingTokenPromise = null;
      }
    }
  }

  private createAuthEpochAbortError(): Error {
    const err = new Error(
      "Authentication identity changed while request was in flight."
    );
    err.name = "AbortError";
    return err;
  }

  public async buildRequestHeaders(
    method: string,
    pathWithQuery: string,
    extraHeaders?: Record<string, string>,
    forceRefreshToken = false,
    expectedEpoch?: number
  ): Promise<Record<string, string>> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const traceparent = this.opts.traceparent;
    const tracestate = this.opts.tracestate;
    const getTraceHeaders = this.opts.getTraceHeaders;
    const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
    const token = await this.resolveAccessToken(forceRefreshToken, requestEpoch);
    this.assertAuthEpoch(requestEpoch);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      if (this.tokenRequiresPoP) {
        const embedId = this.getEmbedId();
        const keyId = this.attestedKeyId;
        if (!embedId || !keyId) {
          throw new Error(
            "Token requires X-Orren-PoP but no attested device key is available."
          );
        }
        const cleanPath = pathWithQuery.split("?")[0];
        const gatewayPathname = cleanPath.startsWith("/v1/")
          ? cleanPath
          : `/v1${cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`}`;
        headers["X-Orren-PoP"] = await this.attestationProvider.createPoPHeader({
          embedId,
          keyId,
          method,
          pathname: gatewayPathname,
          accessToken: token,
        });
        this.assertAuthEpoch(requestEpoch);
      }
    }
    if (traceparent) {
      headers.traceparent = traceparent;
    }
    if (tracestate) {
      headers.tracestate = tracestate;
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

  private async requestJson<T>(
    method: string,
    path: string,
    body?: unknown,
    expectedEpoch?: number
  ): Promise<T> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const apiBase = this.getApiBaseUrl();
    const url = `${apiBase}${path}`;
    const execute = async (forceRefresh: boolean) => {
      const headers = await this.buildRequestHeaders(
        method,
        path,
        body !== undefined ? { "Content-Type": "application/json" } : undefined,
        forceRefresh,
        requestEpoch
      );
      this.assertAuthEpoch(requestEpoch);
      try {
        const response = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: authSignal,
        });
        this.assertAuthEpoch(requestEpoch);
        return response;
      } catch (err) {
        this.assertAuthEpoch(requestEpoch);
        throw err;
      }
    };

    let res = await execute(false);
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 401 && !this.opts.authToken && !this.opts.proxyUrl) {
      this.assertAuthEpoch(requestEpoch);
      res = await execute(true);
      this.assertAuthEpoch(requestEpoch);
    }

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      this.assertAuthEpoch(requestEpoch);
      throw new OrrenApiError(
        (typeof errData.error === "string" && errData.error) ||
          `Request failed (${res.status})`,
        res.status,
        errData,
        res.headers.get("Retry-After")
      );
    }
    const parsed = (await res.json()) as T;
    this.assertAuthEpoch(requestEpoch);
    return parsed;
  }

  public async getEndUserStatus(sessionId?: string): Promise<OrrenEndUserStatus> {
    const suffix = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    return this.requestJson<OrrenEndUserStatus>("GET", `/embed/me/status${suffix}`);
  }

  private emitJsonStreamFallback(
    parsedJson: Record<string, unknown>,
    body: unknown | undefined,
    onEvent: (event: OrrenStreamEvent) => void
  ): void {
    if (parsedJson.steered === true) {
      const bodyObj =
        body && typeof body === "object"
          ? (body as { content?: unknown })
          : null;
      onEvent({
        type: "steer_injected",
        ...(typeof bodyObj?.content === "string"
          ? { content: bodyObj.content }
          : {}),
      });
    } else {
      onEvent({ type: "turn_complete" });
    }
  }

  private streamSseViaXhr(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: unknown | undefined,
    onEvent: (event: OrrenStreamEvent) => void,
    requestEpoch: number,
    signal?: AbortSignal
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const bufferRef = { value: "" };
      let lastIndex = 0;
      let settled = false;

      const isEpochStale = () =>
        this.authInvalidated || this.authEpoch !== requestEpoch;

      const onAbort = () => {
        if (isEpochStale()) {
          abortAndReject(this.createAuthEpochAbortError());
          return;
        }
        try {
          xhr.abort();
        } catch {
          // ignore
        }
        if (!settled) {
          settled = true;
          cleanup();
          resolve();
        }
      };

      const cleanup = () => {
        signal?.removeEventListener("abort", onAbort);
      };

      const settleReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const abortAndReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          xhr.abort();
        } catch {
          // ignore
        }
        reject(err);
      };

      const abortIfStale = (): boolean => {
        if (!isEpochStale()) return false;
        abortAndReject(this.createAuthEpochAbortError());
        return true;
      };

      if (abortIfStale()) return;

      if (signal) {
        if (signal.aborted) {
          settled = true;
          resolve();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }

      xhr.open(method, url, true);
      for (const [k, v] of Object.entries(headers)) {
        xhr.setRequestHeader(k, v);
      }

      const isJsonResponse = () => {
        const ct =
          typeof xhr.getResponseHeader === "function"
            ? (xhr.getResponseHeader("Content-Type") || "").toLowerCase()
            : "";
        return ct.includes("application/json") && !ct.includes("text/event-stream");
      };

      const guardedOnEvent = (event: OrrenStreamEvent) => {
        if (abortIfStale()) return;
        onEvent(event);
      };

      const flushDelta = () => {
        if (abortIfStale()) return;
        if (isJsonResponse()) return;
        const text = xhr.responseText || "";
        if (text.length > lastIndex) {
          const delta = text.slice(lastIndex);
          lastIndex = text.length;
          parseSseChunk(delta, bufferRef, guardedOnEvent);
        }
      };

      xhr.onprogress = () => {
        try {
          flushDelta();
        } catch (err) {
          abortAndReject(err);
        }
      };
      xhr.onreadystatechange = () => {
        if (xhr.readyState === 3 || xhr.readyState === 4) {
          try {
            flushDelta();
          } catch (err) {
            abortAndReject(err);
          }
        }
      };
      xhr.onload = () => {
        if (abortIfStale() || settled) return;
        cleanup();
        if (xhr.status >= 200 && xhr.status < 300) {
          if (isJsonResponse()) {
            let parsedJson: Record<string, unknown> = {};
            try {
              const raw = JSON.parse(xhr.responseText || "{}") as unknown;
              if (raw && typeof raw === "object" && !Array.isArray(raw)) {
                parsedJson = raw as Record<string, unknown>;
              }
            } catch {
              // ignore malformed JSON
            }
            if (abortIfStale() || settled) return;
            try {
              this.emitJsonStreamFallback(parsedJson, body, guardedOnEvent);
            } catch (err) {
              abortAndReject(err);
              return;
            }
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }
          try {
            flushDelta();
            if (abortIfStale() || settled) return;
            flushSseJsonBuffer(bufferRef, guardedOnEvent);
          } catch (err) {
            abortAndReject(err);
            return;
          }
          if (!settled) {
            settled = true;
            resolve();
          }
        } else {
          let errData: Record<string, unknown> | undefined;
          try {
            const parsed = JSON.parse(xhr.responseText) as unknown;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              errData = parsed as Record<string, unknown>;
            }
          } catch {
            // ignore non-JSON error body
          }
          const msg =
            (errData && typeof errData.error === "string" && errData.error) ||
            `Stream request failed (${xhr.status})`;
          const retryAfter =
            typeof xhr.getResponseHeader === "function"
              ? xhr.getResponseHeader("Retry-After")
              : null;
          settleReject(new OrrenApiError(msg, xhr.status, errData, retryAfter));
        }
      };
      xhr.onerror = () => {
        if (abortIfStale() || settled) return;
        settleReject(new Error("Network error while streaming response."));
      };
      xhr.onabort = () => {
        if (settled) return;
        cleanup();
        settled = true;
        if (isEpochStale()) {
          reject(this.createAuthEpochAbortError());
        } else {
          resolve();
        }
      };

      xhr.send(body !== undefined ? JSON.stringify(body) : null);
    });
  }

  private async streamSseViaFetch(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: unknown | undefined,
    onEvent: (event: OrrenStreamEvent) => void,
    requestEpoch: number,
    signal?: AbortSignal
  ): Promise<void> {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      this.assertAuthEpoch(requestEpoch);
      throw new OrrenApiError(
        (typeof errData.error === "string" && errData.error) ||
          `Stream failed (${res.status})`,
        res.status,
        errData,
        res.headers.get("Retry-After")
      );
    }
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("text/event-stream") || !res.body) {
      const parsedJson = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      this.assertAuthEpoch(requestEpoch);
      this.emitJsonStreamFallback(parsedJson, body, onEvent);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const bufferRef = { value: "" };
    const guardedOnEvent = (event: OrrenStreamEvent) => {
      this.assertAuthEpoch(requestEpoch);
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
        this.assertAuthEpoch(requestEpoch);
        const { value, done } = await reader.read();
        if (this.authInvalidated || this.authEpoch !== requestEpoch) {
          void reader.cancel().catch(() => {});
          throw this.createAuthEpochAbortError();
        }
        if (done) break;
        parseSseChunk(
          decoder.decode(value, { stream: true }),
          bufferRef,
          guardedOnEvent
        );
      }
      this.assertAuthEpoch(requestEpoch);
      const trailingDecoded = decoder.decode();
      if (trailingDecoded) {
        parseSseChunk(trailingDecoded, bufferRef, guardedOnEvent);
      }
      this.assertAuthEpoch(requestEpoch);
      flushSseJsonBuffer(bufferRef, guardedOnEvent);
    } catch (err) {
      if (this.authInvalidated || this.authEpoch !== requestEpoch) {
        void reader.cancel().catch(() => {});
      }
      this.assertAuthEpoch(requestEpoch);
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

  private async streamSseAttempt(
    method: string,
    path: string,
    body: unknown | undefined,
    onEvent: (event: OrrenStreamEvent) => void,
    forceRefresh: boolean,
    signal?: AbortSignal,
    expectedEpoch?: number
  ): Promise<void> {
    const requestEpoch = expectedEpoch ?? this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const apiBase = this.getApiBaseUrl();
    const url = `${apiBase}${path}`;
    const headers = await this.buildRequestHeaders(
      method,
      path,
      {
        Accept: "text/event-stream",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      forceRefresh,
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);

    const combined = combineAbortSignals(authSignal, signal);
    try {
      if (typeof XMLHttpRequest !== "undefined") {
        await this.streamSseViaXhr(
          method,
          url,
          headers,
          body,
          onEvent,
          requestEpoch,
          combined.signal
        );
        return;
      }

      await this.streamSseViaFetch(
        method,
        url,
        headers,
        body,
        onEvent,
        requestEpoch,
        combined.signal
      );
    } finally {
      combined.cleanup();
    }
  }

  /**
   * Streams SSE events using XMLHttpRequest progressive responseText reading
   * (works reliably in React Native Hermes/JSC on both iOS and Android without polyfills),
   * with automatic fetch ReadableStream fallback when XMLHttpRequest is unavailable.
   */
  public async streamSse(
    method: string,
    path: string,
    body: unknown | undefined,
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    try {
      await this.streamSseAttempt(
        method,
        path,
        body,
        onEvent,
        false,
        signal,
        requestEpoch
      );
    } catch (err) {
      if (
        err instanceof OrrenApiError &&
        err.status === 401 &&
        !this.opts.authToken &&
        !this.opts.proxyUrl &&
        !signal?.aborted
      ) {
        this.assertAuthEpoch(requestEpoch);
        await this.streamSseAttempt(
          method,
          path,
          body,
          onEvent,
          true,
          signal,
          requestEpoch
        );
        return;
      }
      throw err;
    }
  }

  // ---- Agents ----
  public async listAgents(): Promise<OrrenAgentInfo[]> {
    const res = await this.requestJson<{ agents: OrrenAgentInfo[] }>(
      "GET",
      "/agents"
    );
    return res.agents ?? [];
  }

  // ---- Sessions ----
  public async listSessions(params?: {
    agentId?: string;
    search?: string;
    archiveFilter?: "active" | "archived" | "all";
    limit?: number;
  }): Promise<OrrenSession[]> {
    const q = new URLSearchParams();
    if (params?.agentId && !this.opts.listSessionsAllAgents) {
      q.set("agentId", params.agentId);
    }
    if (params?.search?.trim()) q.set("q", params.search.trim());
    if (params?.archiveFilter) {
      const archivedParam =
        params.archiveFilter === "active"
          ? "false"
          : params.archiveFilter === "archived"
            ? "true"
            : "all";
      q.set("archived", archivedParam);
    }
    if (params?.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    const res = await this.requestJson<{ sessions: OrrenSession[] }>(
      "GET",
      `/sessions${qs ? `?${qs}` : ""}`
    );
    return res.sessions ?? [];
  }

  public async createSession(params?: {
    agentId?: string;
    title?: string;
  }): Promise<OrrenSession> {
    const res = await this.requestJson<{ session: OrrenSession }>(
      "POST",
      "/sessions",
      {
        ...(params?.agentId || this.opts.agentId
          ? { agentId: params?.agentId || this.opts.agentId }
          : {}),
        ...(this.opts.environment ? { environment: this.opts.environment } : {}),
        ...(this.opts.environmentId
          ? { environmentId: this.opts.environmentId }
          : {}),
        ...(this.opts.branchId ? { branchId: this.opts.branchId } : {}),
        ...(this.opts.versionId ? { versionId: this.opts.versionId } : {}),
        ...(this.opts.userId ? { userId: this.opts.userId } : {}),
        ...(params?.title ? { title: params.title } : {}),
      }
    );
    return res.session;
  }

  public async getSession(sessionId: string): Promise<{
    session: OrrenSession;
    steps: OrrenStep[];
    pendingApprovals?: OrrenToolApprovalRecord[];
    pendingQuestions?: OrrenUserQuestionRecord[];
    queue?: OrrenMessageQueueState;
  }> {
    return this.requestJson(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}`
    );
  }

  public async switchSessionAgent(
    sessionId: string,
    agentId: string
  ): Promise<{ session: OrrenSession }> {
    return this.requestJson(
      "PATCH",
      `/sessions/${encodeURIComponent(sessionId)}/agent`,
      { agentId }
    );
  }

  public async archiveSession(sessionId: string): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/archive`
    );
  }

  public async unarchiveSession(sessionId: string): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/unarchive`
    );
  }

  // ---- Messaging, Streaming, Mid-Run Controls ----
  public async sendMessageStream(
    sessionId: string,
    content: string,
    onEvent: (event: OrrenStreamEvent) => void,
    options?: {
      fileIds?: string[];
      agentId?: string;
      clientContext?: OrrenCustomContext | null;
      signal?: AbortSignal;
    }
  ): Promise<void> {
    await this.streamSse(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      {
        content,
        stream: true,
        ...(options?.fileIds && options.fileIds.length > 0
          ? { fileIds: options.fileIds }
          : {}),
        ...(options?.agentId ? { agentId: options.agentId } : {}),
        ...(options?.clientContext !== undefined &&
        options.clientContext !== null
          ? { clientContext: options.clientContext }
          : {}),
      },
      onEvent,
      options?.signal
    );
  }

  public async attachRunEventsStream(
    sessionId: string,
    runId: string,
    onEvent: (event: OrrenStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    await this.streamSse(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/events`,
      undefined,
      onEvent,
      signal
    );
  }

  public async steerSession(
    sessionId: string,
    content: string,
    options?: { clientContext?: OrrenCustomContext | null }
  ): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/steer`,
      {
        content,
        ...(options?.clientContext !== undefined &&
        options.clientContext !== null
          ? { clientContext: options.clientContext }
          : {}),
      }
    );
  }

  public async cancelRun(sessionId: string): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/cancel`
    );
  }

  // ---- Message Queue ----
  public async enqueueMessage(
    sessionId: string,
    content: string,
    fileIds?: string[],
    options?: { clientContext?: OrrenCustomContext | null }
  ): Promise<{
    queue: OrrenMessageQueueState;
    item?: OrrenQueuedMessage;
    dispatchedRunId?: string;
    runId?: string;
  }> {
    return this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/queue`,
      {
        content,
        ...(fileIds && fileIds.length > 0 ? { fileIds } : {}),
        ...(options?.clientContext !== undefined &&
        options.clientContext !== null
          ? { clientContext: options.clientContext }
          : {}),
      }
    );
  }

  public async updateQueuedMessage(
    sessionId: string,
    itemId: string,
    content: string
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      "PATCH",
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`,
      { content }
    );
  }

  public async deleteQueuedMessage(
    sessionId: string,
    itemId: string
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      "DELETE",
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`
    );
  }

  public async reorderQueue(
    sessionId: string,
    itemIds: string[]
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      "PUT",
      `/sessions/${encodeURIComponent(sessionId)}/queue/reorder`,
      { itemIds }
    );
  }

  public async setQueuePaused(
    sessionId: string,
    paused: boolean
  ): Promise<{
    queue: OrrenMessageQueueState;
    dispatchedRunId?: string;
    runId?: string;
  }> {
    return this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/queue/${paused ? "pause" : "resume"}`
    );
  }

  public async clearQueue(
    sessionId: string
  ): Promise<{ queue: OrrenMessageQueueState }> {
    return this.requestJson(
      "DELETE",
      `/sessions/${encodeURIComponent(sessionId)}/queue`
    );
  }

  public async sendQueuedMessageNow(
    sessionId: string,
    itemId: string
  ): Promise<{
    queue: OrrenMessageQueueState;
    dispatchedRunId?: string;
    runId?: string;
  }> {
    return this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}/send-now`
    );
  }

  // ---- Approvals, Questions & Feedback ----
  public async resolveToolApproval(
    sessionId: string,
    approvalId: string,
    decision: OrrenToolApprovalDecision,
    scope: OrrenToolApprovalScope = "once",
    reason?: string
  ): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`,
      { decision, scope, ...(reason ? { reason } : {}) }
    );
  }

  public async resolveToolApprovalStream(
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
    await this.streamSse(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`,
      {
        decision: payload.decision,
        scope: payload.scope ?? "once",
        ...(payload.reason ? { reason: payload.reason } : {}),
        stream: true,
      },
      onEvent,
      signal
    );
  }

  public async answerUserQuestion(
    sessionId: string,
    questionId: string,
    answers: OrrenUserQuestionAnswerItem[],
    options?: {
      action?: "answer" | "dismiss";
      feedback?: {
        rating: OrrenFeedbackRating;
        comment?: string;
        category?: string;
      };
    }
  ): Promise<void> {
    await this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}`,
      {
        action: options?.action ?? "answer",
        ...(options?.feedback ? { feedback: options.feedback } : { answers }),
      }
    );
  }

  public async resolveUserQuestionStream(
    sessionId: string,
    questionId: string,
    payload: {
      action?: "answer" | "dismiss";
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
    await this.streamSse(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}`,
      {
        action: payload.action ?? "answer",
        ...(payload.feedback
          ? { feedback: payload.feedback }
          : payload.answers
            ? { answers: payload.answers }
            : {}),
        stream: true,
      },
      onEvent,
      signal
    );
  }

  public async submitFeedback(
    sessionId: string,
    params: {
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
    }
  ): Promise<{ feedback: OrrenFeedbackRecord }> {
    return this.requestJson(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/feedback`,
      {
        scope: params.stepId ? "message" : "session",
        rating: params.rating,
        ...(params.stepId ? { stepId: params.stepId } : {}),
        ...(params.comment ? { comment: params.comment } : {}),
        source: "user_inline",
      }
    );
  }

  // ---- Files ----
  public async listSessionFiles(
    sessionId: string
  ): Promise<OrrenUploadedFile[]> {
    const res = await this.requestJson<{ files: OrrenUploadedFile[] }>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/files`
    );
    return res.files ?? [];
  }

  public async uploadFile(
    sessionId: string,
    file: OrrenPickedFile
  ): Promise<OrrenUploadedFile> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const mimeType = file.type || "application/octet-stream";
    let fileRes: Response;
    try {
      fileRes = await fetch(file.uri, { signal: authSignal });
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    const blob = await fileRes.blob();
    this.assertAuthEpoch(requestEpoch);
    const sizeBytes = file.size ?? blob.size;

    const init = await this.requestJson<{
      uploadUrl: string;
      uploadToken: string;
    }>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/files/upload-url`,
      {
        filename: file.name,
        mimeType,
        sizeBytes,
      },
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);

    let uploadRes: Response;
    try {
      uploadRes = await fetch(init.uploadUrl, {
        method: "POST",
        headers: { "Content-Type": mimeType },
        body: blob,
        signal: authSignal,
      });
    } catch (err) {
      this.assertAuthEpoch(requestEpoch);
      throw err;
    }
    this.assertAuthEpoch(requestEpoch);
    if (!uploadRes.ok) {
      throw new Error(`File upload failed (${uploadRes.status})`);
    }
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      storageId?: string;
    };
    this.assertAuthEpoch(requestEpoch);

    const completed = await this.requestJson<{ file: OrrenUploadedFile }>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/files/complete`,
      {
        uploadToken: init.uploadToken,
        storageId: uploadJson.storageId,
        filename: file.name,
        mimeType,
        sizeBytes,
      },
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);
    return completed.file;
  }

  public async deleteSessionFile(
    sessionId: string,
    fileId: string
  ): Promise<void> {
    await this.requestJson(
      "DELETE",
      `/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(fileId)}`
    );
  }

  public getFileDownloadPath(sessionId: string, fileId: string): string {
    return `/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(fileId)}/download`;
  }

  public async getAuthenticatedImageSource(
    sessionId: string,
    fileId: string
  ): Promise<{ uri: string; headers: Record<string, string> }> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const apiBase = this.getApiBaseUrl();
    const path = this.getFileDownloadPath(sessionId, fileId);
    const headers = await this.buildRequestHeaders(
      "GET",
      path,
      undefined,
      false,
      requestEpoch
    );
    this.assertAuthEpoch(requestEpoch);
    return {
      uri: `${apiBase}${path}`,
      headers,
    };
  }

  // ---- Persistent Agents ----
  public async listPersistentAgents(): Promise<OrrenPersistentAgentSummary[]> {
    const qs = this.opts.userId
      ? `?userId=${encodeURIComponent(this.opts.userId)}`
      : "";
    const res = await this.requestJson<{
      started?: Array<{
        agentId: string;
        agentName?: string;
        agentAvatarUrl?: string;
        sessionId?: string;
        displayNumber?: number | null;
        status?: string;
        updatedAt?: number;
      }>;
      available?: Array<{
        _id?: string;
        agentId?: string;
        name?: string;
        agentName?: string;
        avatarUrl?: string;
        agentAvatarUrl?: string;
      }>;
      computer?: {
        sandboxStatus?: string;
      } | null;
      items?: OrrenPersistentAgentSummary[];
      agents?: OrrenPersistentAgentSummary[];
    }>("GET", `/persistent/agents${qs}`);

    if (Array.isArray(res.started) || Array.isArray(res.available)) {
      const computerStatus = res.computer?.sandboxStatus;
      const byAgentId = new Map<string, OrrenPersistentAgentSummary>();
      for (const thread of res.started ?? []) {
        if (!thread?.agentId) continue;
        byAgentId.set(thread.agentId, {
          agentId: thread.agentId,
          agentName: thread.agentName || thread.agentId,
          agentAvatarUrl: thread.agentAvatarUrl,
          sessionId: thread.sessionId,
          displayNumber:
            typeof thread.displayNumber === "number"
              ? thread.displayNumber
              : undefined,
          computerStatus,
          status: thread.status,
          updatedAt: thread.updatedAt,
        });
      }
      for (const avail of res.available ?? []) {
        const id = avail._id || avail.agentId;
        if (!id || byAgentId.has(id)) continue;
        byAgentId.set(id, {
          agentId: id,
          agentName: avail.name || avail.agentName || id,
          agentAvatarUrl: avail.avatarUrl || avail.agentAvatarUrl,
          computerStatus,
        });
      }
      return Array.from(byAgentId.values());
    }

    return res.items ?? res.agents ?? [];
  }

  public async openPersistentAgent(
    agentId: string,
    environment?: string
  ): Promise<{
    created: boolean;
    session: OrrenSession;
    computer?: { sandboxStatus?: string };
  }> {
    return this.requestJson(
      "POST",
      `/persistent/agents/${encodeURIComponent(agentId)}/open`,
      {
        ...(environment ? { environment } : {}),
        ...(this.opts.userId ? { userId: this.opts.userId } : {}),
      }
    );
  }

  // ---- Artifacts ----
  public async listArtifactsWorkspace(): Promise<OrrenArtifactWorkspace> {
    return this.requestJson<OrrenArtifactWorkspace>("GET", "/artifacts");
  }

  public async searchArtifacts(
    query: string
  ): Promise<{ results: OrrenArtifactSummary[] }> {
    return this.requestJson<{ results: OrrenArtifactSummary[] }>(
      "GET",
      `/artifacts/search?q=${encodeURIComponent(query)}`
    );
  }

  public async getArtifact(
    artifactId: string
  ): Promise<{ artifact: OrrenArtifactDetail }> {
    return this.requestJson<{ artifact: OrrenArtifactDetail }>(
      "GET",
      `/artifacts/${encodeURIComponent(artifactId)}`
    );
  }

  public async createArtifactPage(payload: {
    title: string;
    content?: string;
    folderPath?: string;
    tags?: string[];
  }): Promise<{ artifact: OrrenArtifactDetail }> {
    return this.requestJson<{ artifact: OrrenArtifactDetail }>(
      "POST",
      "/artifacts/pages",
      payload
    );
  }

  public async editArtifactPage(
    artifactId: string,
    payload: { baseRevision: number; content: string; title?: string }
  ): Promise<{
    ok?: boolean;
    conflict?: boolean;
    revision?: number;
    markdown?: string;
    error?: string;
  }> {
    const requestEpoch = this.authEpoch;
    this.assertAuthEpoch(requestEpoch);
    const authSignal = this.authAbortController.signal;
    const apiBase = this.getApiBaseUrl();
    const path = `/artifacts/${encodeURIComponent(artifactId)}`;
    const url = `${apiBase}${path}`;
    const execute = async (forceRefresh: boolean) => {
      const headers = await this.buildRequestHeaders(
        "PATCH",
        path,
        { "Content-Type": "application/json" },
        forceRefresh,
        requestEpoch
      );
      this.assertAuthEpoch(requestEpoch);
      try {
        const response = await fetch(url, {
          method: "PATCH",
          headers,
          body: JSON.stringify(payload),
          signal: authSignal,
        });
        this.assertAuthEpoch(requestEpoch);
        return response;
      } catch (err) {
        this.assertAuthEpoch(requestEpoch);
        throw err;
      }
    };

    let res = await execute(false);
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 401 && !this.opts.authToken && !this.opts.proxyUrl) {
      this.assertAuthEpoch(requestEpoch);
      res = await execute(true);
      this.assertAuthEpoch(requestEpoch);
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    this.assertAuthEpoch(requestEpoch);
    if (res.status === 409) {
      return {
        ...(data as { revision?: number; markdown?: string; error?: string }),
        ok: false,
        conflict: true,
      };
    }
    if (!res.ok) {
      throw new OrrenApiError(
        (typeof data.error === "string" && data.error) ||
          `Request failed (${res.status})`,
        res.status,
        data,
        res.headers.get("Retry-After")
      );
    }
    return data as {
      ok?: boolean;
      conflict?: boolean;
      revision?: number;
      markdown?: string;
    };
  }

  public async createArtifactComment(
    artifactId: string,
    payload: { body: string; parentCommentId?: string }
  ): Promise<{ comment: OrrenArtifactComment }> {
    return this.requestJson(
      "POST",
      `/artifacts/${encodeURIComponent(artifactId)}/comments`,
      payload
    );
  }
}
