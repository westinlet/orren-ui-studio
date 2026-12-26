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

  const clientRef = useRef<OrrenNativeClient | null>(null);
  if (!clientRef.current) {
    clientRef.current = new OrrenNativeClient(clientOpts);
  } else {
    clientRef.current.updateOptions(clientOpts);
  }
  const client = clientRef.current;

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
  }, [apiBaseUrl, client, designPreview, embedId, setAgents, setSelectedAgentId]);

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
