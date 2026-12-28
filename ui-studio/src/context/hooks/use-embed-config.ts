import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  deriveAuthIdentityKey,
  deriveTrustedOAuthOrigins,
  mergeDeclarativeClientContexts,
  type OrrenDeclarativeContextStore,
} from "@westinlet/orren-core";
import {
  OrrenRestClient,
  type OrrenClientTokenRequestContext,
  type OrrenRestClientOptions,
} from "../../client/orren-client";
import { themeToCssVariables } from "../../lib/utils";
import {
  DEFAULT_ORREN_EMBED_CONFIG,
  ORREN_SAMPLE_AGENTS,
  resolveFloatingWidgetSize,
  type OrrenAgentInfo,
  type OrrenCustomContext,
  type OrrenEmbedConfig,
  type OrrenEndUserStatus,
  type OrrenLimitEventInfo,
} from "../../types";
import type { OrrenProviderProps } from "../provider-types";

export function mergeOrrenConfig(
  partial?: Partial<OrrenEmbedConfig>
): OrrenEmbedConfig {
  if (!partial) return DEFAULT_ORREN_EMBED_CONFIG;
  const hasPartialBehavior = Boolean(partial.behavior);
  const legacySteerAndCancel =
    partial.behavior?.allowSteerAndCancel ??
    DEFAULT_ORREN_EMBED_CONFIG.behavior.allowSteerAndCancel;
  return {
    theme: {
      ...DEFAULT_ORREN_EMBED_CONFIG.theme,
      ...(partial.theme ?? {}),
      colors: {
        ...DEFAULT_ORREN_EMBED_CONFIG.theme.colors,
        ...(partial.theme?.colors ?? {}),
      },
    },
    layout: {
      ...DEFAULT_ORREN_EMBED_CONFIG.layout,
      ...(partial.layout ?? {}),
    },
    behavior: {
      ...DEFAULT_ORREN_EMBED_CONFIG.behavior,
      ...(partial.behavior ?? {}),
      allowCancel:
        partial.behavior?.allowCancel ??
        (hasPartialBehavior
          ? legacySteerAndCancel
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowCancel),
      allowSteer:
        partial.behavior?.allowSteer ??
        (hasPartialBehavior
          ? legacySteerAndCancel
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowSteer),
      allowMessageQueue:
        partial.behavior?.allowMessageQueue ??
        (hasPartialBehavior
          ? false
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowMessageQueue),
      defaultMidRunBehavior:
        partial.behavior?.defaultMidRunBehavior ??
        DEFAULT_ORREN_EMBED_CONFIG.behavior.defaultMidRunBehavior,
    },
    identity: {
      ...DEFAULT_ORREN_EMBED_CONFIG.identity,
      ...(partial.identity ?? {}),
    },
    ...(partial.limitUi ? { limitUi: { ...partial.limitUi } } : {}),
  };
}

function useEndUserLimitState(
  props: Pick<
    OrrenProviderProps,
    | "mode"
    | "authToken"
    | "getClientToken"
    | "proxyUrl"
    | "publicEmbedId"
    | "onLimitReached"
    | "onQuotaExceeded"
    | "onRateLimited"
    | "onUserDisabled"
  >,
  clientRef: React.MutableRefObject<OrrenRestClient | null>,
  authIdentityKey: string
) {
  const {
    mode = "live",
    authToken,
    getClientToken,
    proxyUrl,
    publicEmbedId,
    onLimitReached,
    onQuotaExceeded,
    onRateLimited,
    onUserDisabled,
  } = props;
  const [endUserStatus, setEndUserStatus] = useState<OrrenEndUserStatus | null>(
    null
  );
  const [limitError, setLimitError] = useState<OrrenLimitEventInfo | null>(null);
  const activeIdentityRef = useRef(authIdentityKey);
  activeIdentityRef.current = authIdentityKey;

  const onLimitReachedRef = useRef(onLimitReached);
  onLimitReachedRef.current = onLimitReached;
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;
  const onRateLimitedRef = useRef(onRateLimited);
  onRateLimitedRef.current = onRateLimited;
  const onUserDisabledRef = useRef(onUserDisabled);
  onUserDisabledRef.current = onUserDisabled;

  const emitLimitEvent = useCallback((info: OrrenLimitEventInfo) => {
    setLimitError(info);
    onLimitReachedRef.current?.(info);
    if (info.code === "end_user_quota_exceeded") onQuotaExceededRef.current?.(info);
    else if (info.code === "end_user_rate_limited") onRateLimitedRef.current?.(info);
    else if (info.code === "end_user_disabled") onUserDisabledRef.current?.(info);
  }, []);

  const refreshEndUserStatus = useCallback(async (): Promise<OrrenEndUserStatus | null> => {
    if (mode !== "live" || !clientRef.current) return null;
    const identityAtStart = activeIdentityRef.current;
    try {
      const next = await clientRef.current.getEndUserStatus();
      if (activeIdentityRef.current !== identityAtStart) return null;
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
  }, [clientRef, emitLimitEvent, mode]);

  const hasGetClientToken = Boolean(getClientToken);

  useEffect(() => {
    setEndUserStatus(null);
    setLimitError(null);
    if (mode !== "live") return;
    if (!authToken && !hasGetClientToken && !proxyUrl && !publicEmbedId) return;
    void refreshEndUserStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authIdentityKey, hasGetClientToken, mode, proxyUrl, publicEmbedId, refreshEndUserStatus]);

  const hardLockoutInfo: OrrenLimitEventInfo | null =
    endUserStatus?.blockReadAccess && endUserStatus.code
      ? {
          code: endUserStatus.code,
          status: endUserStatus.status,
          message: endUserStatus.message || "Your account is currently disabled.",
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

  return {
    endUserStatus,
    limitError,
    emitLimitEvent,
    refreshEndUserStatus,
    hardLockoutInfo,
  };
}

function createAuthAbortError(): Error {
  const err = new Error(
    "Authentication identity changed while request was in flight."
  );
  err.name = "AbortError";
  return err;
}

function useOrrenRestClientSync(
  props: OrrenProviderProps,
  effectiveSelectedAgentId: string | null,
  authIdentityKey: string
) {
  const {
    gatewayUrl,
    proxyUrl,
    appOrigin,
    allowedOAuthOrigins,
    getClientToken,
    authToken,
    publicEmbedId,
    organizationId,
    listSessionsAllAgents = false,
    environment,
    environmentId,
    branchId,
    versionId,
    userId,
    traceparent,
    tracestate,
    getTraceHeaders,
  } = props;

  const clientInstanceKey = JSON.stringify([
    authIdentityKey,
    gatewayUrl ?? "",
    proxyUrl ?? "",
    organizationId ?? "",
    publicEmbedId ?? "",
    userId ?? "",
  ]);
  const activeClientInstanceKeyRef = useRef(clientInstanceKey);
  activeClientInstanceKeyRef.current = clientInstanceKey;

  const getClientTokenRef = useRef(getClientToken);
  getClientTokenRef.current = getClientToken;
  const hasGetClientToken = Boolean(getClientToken);
  const stableGetClientToken = useMemo(() => {
    if (!hasGetClientToken) return undefined;
    const boundKey = clientInstanceKey;
    return (context?: OrrenClientTokenRequestContext) => {
      if (activeClientInstanceKeyRef.current !== boundKey) {
        throw createAuthAbortError();
      }
      const fn = getClientTokenRef.current;
      return fn ? fn(context) : Promise.resolve("");
    };
  }, [clientInstanceKey, hasGetClientToken]);

  const getTraceHeadersRef = useRef(getTraceHeaders);
  getTraceHeadersRef.current = getTraceHeaders;
  const hasGetTraceHeaders = Boolean(getTraceHeaders);
  const stableGetTraceHeaders = useMemo(() => {
    if (!hasGetTraceHeaders) return undefined;
    const boundKey = clientInstanceKey;
    return () => {
      if (activeClientInstanceKeyRef.current !== boundKey) {
        throw createAuthAbortError();
      }
      return getTraceHeadersRef.current?.();
    };
  }, [clientInstanceKey, hasGetTraceHeaders]);

  const allowedOAuthOriginsKey = allowedOAuthOrigins?.join("|") ?? "";
  const normalizedAllowedOAuthOrigins = useMemo(
    () => (allowedOAuthOriginsKey ? allowedOAuthOriginsKey.split("|") : undefined),
    [allowedOAuthOriginsKey]
  );
  const normalizedClientOpts = useMemo<OrrenRestClientOptions>(
    () => ({
      gatewayUrl,
      proxyUrl,
      appOrigin,
      allowedOAuthOrigins: normalizedAllowedOAuthOrigins,
      getClientToken: stableGetClientToken,
      authToken,
      publicEmbedId,
      organizationId,
      agentId: effectiveSelectedAgentId ?? undefined,
      listSessionsAllAgents,
      environment,
      environmentId,
      branchId,
      versionId,
      userId,
      traceparent,
      tracestate,
      getTraceHeaders: stableGetTraceHeaders,
    }),
    [
      gatewayUrl,
      proxyUrl,
      appOrigin,
      normalizedAllowedOAuthOrigins,
      stableGetClientToken,
      authToken,
      publicEmbedId,
      organizationId,
      effectiveSelectedAgentId,
      listSessionsAllAgents,
      environment,
      environmentId,
      branchId,
      versionId,
      userId,
      traceparent,
      tracestate,
      stableGetTraceHeaders,
    ]
  );

  const clientEntryRef = useRef<{
    key: string;
    client: OrrenRestClient;
    appliedOpts: OrrenRestClientOptions;
  } | null>(null);
  const clientRef = useRef<OrrenRestClient | null>(null);
  if (
    !clientEntryRef.current ||
    clientEntryRef.current.key !== clientInstanceKey
  ) {
    clientEntryRef.current?.client.invalidateAuth();
    clientEntryRef.current = {
      key: clientInstanceKey,
      client: new OrrenRestClient(normalizedClientOpts),
      appliedOpts: normalizedClientOpts,
    };
  }
  const activeClient = clientEntryRef.current.client;
  clientRef.current = activeClient;

  useEffect(() => {
    if (
      activeClient.isAuthInvalidated() ||
      (clientEntryRef.current?.client === activeClient &&
        clientEntryRef.current.appliedOpts === normalizedClientOpts)
    ) {
      return;
    }
    activeClient.updateOptions(normalizedClientOpts);
    if (clientEntryRef.current?.client === activeClient) {
      clientEntryRef.current.appliedOpts = normalizedClientOpts;
    }
  }, [activeClient, normalizedClientOpts]);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const entry = clientEntryRef.current;
      queueMicrotask(() => {
        if (!isMountedRef.current) {
          activeClientInstanceKeyRef.current = "";
          entry?.client.invalidateAuth();
        }
      });
    };
  }, []);

  const hasLiveCredentials = Boolean(
    proxyUrl || hasGetClientToken || authToken || publicEmbedId
  );

  return { clientRef, hasLiveCredentials };
}

export function useEmbedConfig(
  props: OrrenProviderProps,
  providedAuthIdentityKey?: string,
  declarativeContextStore?: OrrenDeclarativeContextStore
) {
  const {
    mode = "live",
    gatewayUrl,
    proxyUrl,
    appOrigin,
    allowedOAuthOrigins,
    authToken,
    userId,
    publicEmbedId,
    organizationId,
    agentId,
    agents: suppliedAgents,
    config: partialConfig,
    persistentMode = false,
    clientContext,
    getTurnContext,
    sessionContext,
    turnContext,
  } = props;

  const allowedOAuthOriginsKey = allowedOAuthOrigins?.join("|") ?? "";
  const trustedOAuthOrigins = useMemo(
    () =>
      deriveTrustedOAuthOrigins({
        gatewayUrl: gatewayUrl || "https://gateway.orren.so",
        proxyUrl,
        appOrigin,
        allowedOAuthOrigins: allowedOAuthOriginsKey
          ? allowedOAuthOriginsKey.split("|")
          : undefined,
        browserOrigin:
          typeof window !== "undefined" && window.location?.origin
            ? window.location.origin
            : null,
      }),
    [allowedOAuthOriginsKey, appOrigin, gatewayUrl, proxyUrl]
  );

  const config = useMemo(() => {
    const merged = mergeOrrenConfig(partialConfig);
    if (!persistentMode) return merged;
    return {
      ...merged,
      behavior: { ...merged.behavior, tokenUsageDisplay: "hidden" as const },
    };
  }, [partialConfig, persistentMode]);

  const cssVars = useMemo(() => {
    const widgetSize = resolveFloatingWidgetSize(config.layout);
    return {
      ...themeToCssVariables(config.theme),
      "--orren-widget-width": `${widgetSize.popoverWidth}px`,
      "--orren-widget-height": `${widgetSize.popoverHeight}px`,
    } as React.CSSProperties;
  }, [config.theme, config.layout]);

  const clientContextRef = useRef(clientContext);
  clientContextRef.current = clientContext;
  const getTurnContextRef = useRef(getTurnContext);
  getTurnContextRef.current = getTurnContext;
  const sessionContextRef = useRef(sessionContext);
  sessionContextRef.current = sessionContext;
  const turnContextRef = useRef(turnContext);
  turnContextRef.current = turnContext;

  const resolveOutgoingContexts = useCallback(async (): Promise<{
    clientContext?: OrrenCustomContext;
    turnContext?: OrrenCustomContext;
  }> => {
    const out: {
      clientContext?: OrrenCustomContext;
      turnContext?: OrrenCustomContext;
    } = {};
    const allowClient =
      config.behavior.allowClientContext !== undefined
        ? config.behavior.allowClientContext
        : !publicEmbedId;
    if (allowClient) {
      let resolvedClient = clientContextRef.current;
      if (getTurnContextRef.current) {
        try {
          const dynamicVal = await getTurnContextRef.current();
          if (dynamicVal !== undefined) resolvedClient = dynamicVal;
        } catch {
          // Fall back to static clientContext
        }
      }
      const mergedClient = mergeDeclarativeClientContexts(
        resolvedClient,
        declarativeContextStore?.snapshot() ?? []
      );
      if (mergedClient !== undefined) {
        out.clientContext = mergedClient;
      }
    }
    const serverTurn = turnContextRef.current;
    if (serverTurn !== undefined && serverTurn !== null) {
      out.turnContext = serverTurn;
    }
    return out;
  }, [config.behavior.allowClientContext, declarativeContextStore, publicEmbedId]);

  const [fetchedAgents, setFetchedAgents] = useState<OrrenAgentInfo[]>([]);
  const agents = useMemo<OrrenAgentInfo[]>(() => {
    if (suppliedAgents && suppliedAgents.length > 0) return suppliedAgents;
    if (mode === "preview") return ORREN_SAMPLE_AGENTS;
    return fetchedAgents;
  }, [fetchedAgents, mode, suppliedAgents]);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    () =>
      agentId ||
      suppliedAgents?.[0]?._id ||
      (mode === "preview" ? ORREN_SAMPLE_AGENTS[0]!._id : null)
  );

  const effectiveSelectedAgentId = useMemo(() => {
    if (selectedAgentId && agents.some((a) => a._id === selectedAgentId)) {
      return selectedAgentId;
    }
    if (agentId && agents.some((a) => a._id === agentId)) return agentId;
    return agents[0]?._id ?? agentId ?? null;
  }, [agentId, agents, selectedAgentId]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a._id === effectiveSelectedAgentId) ?? null,
    [agents, effectiveSelectedAgentId]
  );

  const computedAuthIdentityKey = useMemo(
    () =>
      deriveAuthIdentityKey({
        authToken,
        userId,
        organizationId,
        publicEmbedId,
        proxyUrl,
        gatewayUrl,
      }),
    [authToken, userId, organizationId, publicEmbedId, proxyUrl, gatewayUrl]
  );
  const authIdentityKey = providedAuthIdentityKey ?? computedAuthIdentityKey;

  const { clientRef, hasLiveCredentials } = useOrrenRestClientSync(
    props,
    effectiveSelectedAgentId,
    authIdentityKey
  );

  useEffect(() => {
    setFetchedAgents([]);
    if (mode !== "live" || !hasLiveCredentials) return;
    if (suppliedAgents && suppliedAgents.length > 0) return;
    let cancelled = false;
    void clientRef.current
      ?.listAgents()
      .then((res) => {
        if (!cancelled && Array.isArray(res.agents)) setFetchedAgents(res.agents);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clientRef, hasLiveCredentials, mode, suppliedAgents, authIdentityKey]);

  const limits = useEndUserLimitState(props, clientRef, authIdentityKey);

  return {
    config,
    cssVars,
    clientRef,
    hasLiveCredentials,
    trustedOAuthOrigins,
    sessionContextRef,
    resolveOutgoingContexts,
    agents,
    selectedAgentId,
    setSelectedAgentId,
    effectiveSelectedAgentId,
    selectedAgent,
    ...limits,
  };
}
