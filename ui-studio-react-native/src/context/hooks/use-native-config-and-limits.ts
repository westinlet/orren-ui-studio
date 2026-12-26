import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, useColorScheme } from "react-native";
import { isSafeExternalUrl } from "@westinlet/orren-core";
import {
  OrrenNativeClient,
  isOrrenLimitError,
  type OrrenNativeClientOptions,
} from "../../client/orren-native-client";
import { mergeOrrenConfig, resolveNativeTheme } from "../../theme";
import type {
  OrrenAgentInfo,
  OrrenDeepPartialConfig,
  OrrenEndUserStatus,
  OrrenLimitEventInfo,
  OrrenNativeAdapters,
} from "../../types";

export interface UseNativeConfigAndLimitsParams {
  clientOpts: OrrenNativeClientOptions;
  authIdentityKey: string;
  localConfig?: OrrenDeepPartialConfig;
  customAdapters?: OrrenNativeAdapters;
  designPreview: boolean;
  selectedAgentId: string | null;
  setAgents: React.Dispatch<React.SetStateAction<OrrenAgentInfo[]>>;
  setSelectedAgentId: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  onError?: (error: Error) => void;
  onLimitReached?: (info: OrrenLimitEventInfo) => void;
  onQuotaExceeded?: (info: OrrenLimitEventInfo) => void;
  onRateLimited?: (info: OrrenLimitEventInfo) => void;
  onUserDisabled?: (info: OrrenLimitEventInfo) => void;
}

function useNativeClientSync(clientOpts: OrrenNativeClientOptions): OrrenNativeClient {
  const getClientTokenRef = useRef(clientOpts.getClientToken);
  getClientTokenRef.current = clientOpts.getClientToken;
  const hasGetClientToken = Boolean(clientOpts.getClientToken);
  const stableGetClientToken = useMemo(() => {
    if (!hasGetClientToken) return undefined;
    return (ctx?: { mobileDeviceKeyId?: string }) => {
      const fn = getClientTokenRef.current;
      return fn ? fn(ctx) : Promise.resolve("");
    };
  }, [hasGetClientToken]);

  const getTraceHeadersRef = useRef(clientOpts.getTraceHeaders);
  getTraceHeadersRef.current = clientOpts.getTraceHeaders;
  const hasGetTraceHeaders = Boolean(clientOpts.getTraceHeaders);
  const stableGetTraceHeaders = useMemo(() => {
    if (!hasGetTraceHeaders) return undefined;
    return () => getTraceHeadersRef.current?.();
  }, [hasGetTraceHeaders]);

  const allowedOAuthOriginsKey = clientOpts.allowedOAuthOrigins?.join("|") ?? "";
  const normalizedAllowedOAuthOrigins = useMemo(
    () => (allowedOAuthOriginsKey ? allowedOAuthOriginsKey.split("|") : undefined),
    [allowedOAuthOriginsKey]
  );
  const normalizedClientOpts = useMemo<OrrenNativeClientOptions>(
    () => ({
      gatewayUrl: clientOpts.gatewayUrl,
      proxyUrl: clientOpts.proxyUrl,
      appOrigin: clientOpts.appOrigin,
      allowedOAuthOrigins: normalizedAllowedOAuthOrigins,
      getClientToken: stableGetClientToken,
      authToken: clientOpts.authToken,
      embedId: clientOpts.embedId,
      mobileEmbedId: clientOpts.mobileEmbedId,
      useMobileAttestation: clientOpts.useMobileAttestation,
      attestationProvider: clientOpts.attestationProvider,
      storage: clientOpts.storage,
      androidCloudProjectNumber: clientOpts.androidCloudProjectNumber,
      agentId: clientOpts.agentId,
      environment: clientOpts.environment,
      environmentId: clientOpts.environmentId,
      branchId: clientOpts.branchId,
      versionId: clientOpts.versionId,
      userId: clientOpts.userId,
      listSessionsAllAgents: clientOpts.listSessionsAllAgents,
      traceparent: clientOpts.traceparent,
      tracestate: clientOpts.tracestate,
      getTraceHeaders: stableGetTraceHeaders,
    }),
    [
      clientOpts.gatewayUrl,
      clientOpts.proxyUrl,
      clientOpts.appOrigin,
      normalizedAllowedOAuthOrigins,
      stableGetClientToken,
      clientOpts.authToken,
      clientOpts.embedId,
      clientOpts.mobileEmbedId,
      clientOpts.useMobileAttestation,
      clientOpts.attestationProvider,
      clientOpts.storage,
      clientOpts.androidCloudProjectNumber,
      clientOpts.agentId,
      clientOpts.environment,
      clientOpts.environmentId,
      clientOpts.branchId,
      clientOpts.versionId,
      clientOpts.userId,
      clientOpts.listSessionsAllAgents,
      clientOpts.traceparent,
      clientOpts.tracestate,
      stableGetTraceHeaders,
    ]
  );

  const clientRef = useRef<OrrenNativeClient | null>(null);
  if (!clientRef.current) {
    clientRef.current = new OrrenNativeClient(normalizedClientOpts);
  }
  useEffect(() => {
    clientRef.current?.updateOptions(normalizedClientOpts);
  }, [normalizedClientOpts]);
  return clientRef.current;
}

export function useNativeConfigAndLimits({
  clientOpts,
  authIdentityKey,
  localConfig,
  customAdapters,
  designPreview,
  selectedAgentId,
  setAgents,
  setSelectedAgentId,
  setError,
  onError,
  onLimitReached,
  onQuotaExceeded,
  onRateLimited,
  onUserDisabled,
}: UseNativeConfigAndLimitsParams) {
  const systemColorScheme = useColorScheme();
  const [remoteConfig, setRemoteConfig] =
    useState<OrrenDeepPartialConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [endUserStatus, setEndUserStatus] = useState<OrrenEndUserStatus | null>(
    null
  );
  const [limitError, setLimitError] = useState<OrrenLimitEventInfo | null>(null);
  const activeIdentityRef = useRef(authIdentityKey);
  activeIdentityRef.current = authIdentityKey;

  const client = useNativeClientSync(clientOpts);

  const adapters = useMemo<OrrenNativeAdapters>(
    () => ({
      openUrl: async (url: string) => {
        const trimmed = url.trim();
        if (!isSafeExternalUrl(trimmed)) return;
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

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onLimitReachedRef = useRef(onLimitReached);
  onLimitReachedRef.current = onLimitReached;
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;
  const onRateLimitedRef = useRef(onRateLimited);
  onRateLimitedRef.current = onRateLimited;
  const onUserDisabledRef = useRef(onUserDisabled);
  onUserDisabledRef.current = onUserDisabled;
  const selectedAgentIdRef = useRef(selectedAgentId);
  selectedAgentIdRef.current = selectedAgentId;

  const emitLimitEvent = useCallback((info: OrrenLimitEventInfo) => {
    setLimitError(info);
    onLimitReachedRef.current?.(info);
    if (info.code === "end_user_quota_exceeded") onQuotaExceededRef.current?.(info);
    else if (info.code === "end_user_rate_limited") onRateLimitedRef.current?.(info);
    else if (info.code === "end_user_disabled") onUserDisabledRef.current?.(info);
  }, []);

  const refreshEndUserStatus = useCallback(async () => {
    if (designPreview) return null;
    const identityAtStart = activeIdentityRef.current;
    try {
      const next = await client.getEndUserStatus();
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
  }, [client, designPreview, emitLimitEvent]);

  useEffect(() => {
    setEndUserStatus(null);
    setLimitError(null);
    setRemoteConfig(null);
    if (!designPreview) void refreshEndUserStatus();
  }, [authIdentityKey, designPreview, refreshEndUserStatus]);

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
      onErrorRef.current?.(normalized);
    },
    [emitLimitEvent, refreshEndUserStatus, setError]
  );

  const reportErrorRef = useRef(reportError);
  reportErrorRef.current = reportError;
  const embedId = client.getEmbedId();
  const apiBaseUrl = client.getApiBaseUrl();

  useEffect(() => {
    if (designPreview) return;
    if (!embedId || !apiBaseUrl) return;
    let cancelled = false;
    setIsLoadingConfig(true);
    client
      .fetchRemoteEmbedConfig()
      .then((res) => {
        if (cancelled || !res) return;
        setRemoteConfig(res.config);
        if (res.allowedAgents?.length) setAgents(res.allowedAgents);
        if (!selectedAgentIdRef.current && res.defaultAgentId) {
          setSelectedAgentId(res.defaultAgentId);
        }
      })
      .catch((err) => {
        if (!cancelled) reportErrorRef.current(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, authIdentityKey, client, designPreview, embedId, setAgents, setSelectedAgentId]);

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

  return {
    client,
    adapters,
    config,
    theme,
    isLoadingConfig,
    endUserStatus,
    limitError,
    refreshEndUserStatus,
    reportError,
    hardLockoutInfo,
  };
}
