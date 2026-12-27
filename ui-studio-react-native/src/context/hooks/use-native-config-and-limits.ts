import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, useColorScheme } from "react-native";
import {
  deriveTrustedOAuthOrigins,
  isSafeExternalUrl,
} from "@westinlet/orren-core";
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
  OrrenStorageAdapter,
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

function createAuthAbortError(): Error {
  const err = new Error(
    "Authentication identity changed while request was in flight."
  );
  err.name = "AbortError";
  return err;
}

function useNativeClientSync(
  clientOpts: OrrenNativeClientOptions,
  authIdentityKey: string,
  adapterStorage?: OrrenStorageAdapter
): OrrenNativeClient {
  const clientInstanceKey = JSON.stringify([
    authIdentityKey,
    clientOpts.gatewayUrl ?? "",
    clientOpts.proxyUrl ?? "",
    clientOpts.embedId ?? "",
    clientOpts.mobileEmbedId ?? "",
    clientOpts.userId ?? "",
    Boolean(clientOpts.useMobileAttestation),
  ]);
  const activeClientInstanceKeyRef = useRef(clientInstanceKey);
  activeClientInstanceKeyRef.current = clientInstanceKey;

  const getClientTokenRef = useRef(clientOpts.getClientToken);
  getClientTokenRef.current = clientOpts.getClientToken;
  const hasGetClientToken = Boolean(clientOpts.getClientToken);
  const stableGetClientToken = useMemo(() => {
    if (!hasGetClientToken) return undefined;
    const boundKey = clientInstanceKey;
    return (ctx?: { mobileDeviceKeyId?: string }) => {
      if (activeClientInstanceKeyRef.current !== boundKey) {
        throw createAuthAbortError();
      }
      const fn = getClientTokenRef.current;
      return fn ? fn(ctx) : Promise.resolve("");
    };
  }, [clientInstanceKey, hasGetClientToken]);

  const getTraceHeadersRef = useRef(clientOpts.getTraceHeaders);
  getTraceHeadersRef.current = clientOpts.getTraceHeaders;
  const hasGetTraceHeaders = Boolean(clientOpts.getTraceHeaders);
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

  const allowedOAuthOriginsKey = clientOpts.allowedOAuthOrigins?.join("|") ?? "";
  const normalizedAllowedOAuthOrigins = useMemo(
    () => (allowedOAuthOriginsKey ? allowedOAuthOriginsKey.split("|") : undefined),
    [allowedOAuthOriginsKey]
  );
  const effectiveStorage = clientOpts.storage ?? adapterStorage;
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
      storage: effectiveStorage,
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
      effectiveStorage,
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

  const clientEntryRef = useRef<{
    key: string;
    client: OrrenNativeClient;
    appliedOpts: OrrenNativeClientOptions;
  } | null>(null);
  if (
    !clientEntryRef.current ||
    clientEntryRef.current.key !== clientInstanceKey
  ) {
    clientEntryRef.current?.client.invalidateAuth();
    clientEntryRef.current = {
      key: clientInstanceKey,
      client: new OrrenNativeClient(normalizedClientOpts),
      appliedOpts: normalizedClientOpts,
    };
  }
  const client = clientEntryRef.current.client;
  useEffect(() => {
    if (
      client.isAuthInvalidated() ||
      (clientEntryRef.current?.client === client &&
        clientEntryRef.current.appliedOpts === normalizedClientOpts)
    ) {
      return;
    }
    client.updateOptions(normalizedClientOpts);
    if (clientEntryRef.current?.client === client) {
      clientEntryRef.current.appliedOpts = normalizedClientOpts;
    }
  }, [client, normalizedClientOpts]);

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

  return client;
}

function resolveHardLockoutInfo(
  endUserStatus: OrrenEndUserStatus | null,
  limitError: OrrenLimitEventInfo | null
): OrrenLimitEventInfo | null {
  if (endUserStatus?.blockReadAccess && endUserStatus.code) {
    return {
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
    };
  }
  return limitError?.blockReadAccess ? limitError : null;
}

function useNativeRemoteEmbedConfig(params: {
  client: OrrenNativeClient;
  clientOpts: OrrenNativeClientOptions;
  authIdentityKey: string;
  designPreview: boolean;
  selectedAgentIdRef: React.MutableRefObject<string | null>;
  reportErrorRef: React.MutableRefObject<(err: unknown) => void>;
  setRemoteConfig: React.Dispatch<
    React.SetStateAction<OrrenDeepPartialConfig | null>
  >;
  setAgents: React.Dispatch<React.SetStateAction<OrrenAgentInfo[]>>;
  setSelectedAgentId: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const {
    client,
    clientOpts,
    authIdentityKey,
    designPreview,
    selectedAgentIdRef,
    reportErrorRef,
    setRemoteConfig,
    setAgents,
    setSelectedAgentId,
  } = params;
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const embedId = clientOpts.mobileEmbedId || clientOpts.embedId;
  const apiBaseUrl = useMemo(() => {
    if (clientOpts.proxyUrl) {
      return clientOpts.proxyUrl.trim().replace(/\/+$/, "");
    }
    const gw = (clientOpts.gatewayUrl || "").trim().replace(/\/+$/, "");
    return gw ? `${gw}/v1` : "";
  }, [clientOpts.gatewayUrl, clientOpts.proxyUrl]);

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
  }, [
    apiBaseUrl,
    authIdentityKey,
    client,
    designPreview,
    embedId,
    reportErrorRef,
    selectedAgentIdRef,
    setAgents,
    setRemoteConfig,
    setSelectedAgentId,
  ]);

  return isLoadingConfig;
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
  const [endUserStatus, setEndUserStatus] = useState<OrrenEndUserStatus | null>(
    null
  );
  const [limitError, setLimitError] = useState<OrrenLimitEventInfo | null>(null);
  const activeIdentityRef = useRef(authIdentityKey);
  activeIdentityRef.current = authIdentityKey;

  const client = useNativeClientSync(
    clientOpts,
    authIdentityKey,
    customAdapters?.storage
  );

  const allowedOAuthOriginsKey = clientOpts.allowedOAuthOrigins?.join("|") ?? "";
  const trustedOAuthOrigins = useMemo(
    () =>
      deriveTrustedOAuthOrigins({
        gatewayUrl: clientOpts.gatewayUrl,
        proxyUrl: clientOpts.proxyUrl,
        appOrigin: clientOpts.appOrigin,
        allowedOAuthOrigins: allowedOAuthOriginsKey
          ? allowedOAuthOriginsKey.split("|")
          : undefined,
      }),
    [
      allowedOAuthOriginsKey,
      clientOpts.appOrigin,
      clientOpts.gatewayUrl,
      clientOpts.proxyUrl,
    ]
  );

  const adapters = useMemo<OrrenNativeAdapters>(
    () => ({
      openUrl: async (url: string) => {
        const trimmed = url.trim();
        if (!isSafeExternalUrl(trimmed)) return;
        try {
          await Linking.openURL(trimmed);
        } catch {
          // Prevent unhandled promise rejection if the OS cannot open the URL
        }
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
  const isLoadingConfig = useNativeRemoteEmbedConfig({
    client,
    clientOpts,
    authIdentityKey,
    designPreview,
    selectedAgentIdRef,
    reportErrorRef,
    setRemoteConfig,
    setAgents,
    setSelectedAgentId,
  });

  const hardLockoutInfo = resolveHardLockoutInfo(endUserStatus, limitError);

  return {
    client,
    trustedOAuthOrigins,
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
