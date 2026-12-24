import { useCallback, useEffect, useMemo, useState } from "react";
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

export function useNativeConfigAndLimits({
  clientOpts,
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

  const emitLimitEvent = useCallback(
    (info: OrrenLimitEventInfo) => {
      setLimitError(info);
      onLimitReached?.(info);
      if (info.code === "end_user_quota_exceeded") onQuotaExceeded?.(info);
      else if (info.code === "end_user_rate_limited") onRateLimited?.(info);
      else if (info.code === "end_user_disabled") onUserDisabled?.(info);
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
    if (!designPreview) void refreshEndUserStatus();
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
    [emitLimitEvent, onError, refreshEndUserStatus, setError]
  );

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
        if (res.allowedAgents?.length) setAgents(res.allowedAgents);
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
  }, [client, designPreview, reportError, selectedAgentId, setAgents, setSelectedAgentId]);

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
