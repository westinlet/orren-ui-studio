import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrrenRestClient } from "../../client/orren-client";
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
  clientRef: React.MutableRefObject<OrrenRestClient | null>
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
    try {
      const next = await clientRef.current.getEndUserStatus();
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

  useEffect(() => {
    if (mode !== "live") return;
    if (!authToken && !getClientToken && !proxyUrl && !publicEmbedId) return;
    void refreshEndUserStatus();
  }, [authToken, getClientToken, mode, proxyUrl, publicEmbedId, refreshEndUserStatus]);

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

export function useEmbedConfig(props: OrrenProviderProps) {
  const {
    mode = "live",
    gatewayUrl,
    proxyUrl,
    getClientToken,
    authToken,
    publicEmbedId,
    organizationId,
    agentId,
    agents: suppliedAgents,
    listSessionsAllAgents = false,
    environment,
    environmentId,
    branchId,
    versionId,
    userId,
    traceparent,
    tracestate,
    getTraceHeaders,
    config: partialConfig,
    persistentMode = false,
    clientContext,
    getTurnContext,
    sessionContext,
    turnContext,
  } = props;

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
      if (resolvedClient !== undefined && resolvedClient !== null) {
        out.clientContext = resolvedClient;
      }
    }
    const serverTurn = turnContextRef.current;
    if (serverTurn !== undefined && serverTurn !== null) {
      out.turnContext = serverTurn;
    }
    return out;
  }, [config.behavior.allowClientContext, publicEmbedId]);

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

  const clientRef = useRef<OrrenRestClient | null>(null);
  const clientOptions = {
    gatewayUrl,
    proxyUrl,
    getClientToken,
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
    getTraceHeaders,
  };
  if (!clientRef.current) {
    clientRef.current = new OrrenRestClient(clientOptions);
  }
  useEffect(() => {
    clientRef.current?.updateOptions(clientOptions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gatewayUrl,
    proxyUrl,
    getClientToken,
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
    getTraceHeaders,
  ]);

  const hasLiveCredentials = Boolean(
    proxyUrl || getClientToken || authToken || publicEmbedId
  );

  useEffect(() => {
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
  }, [hasLiveCredentials, mode, suppliedAgents, authToken, publicEmbedId, proxyUrl, organizationId]);

  const limits = useEndUserLimitState(props, clientRef);

  return {
    config,
    cssVars,
    clientRef,
    hasLiveCredentials,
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
