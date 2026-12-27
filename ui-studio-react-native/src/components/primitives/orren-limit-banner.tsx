import React from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { isSafeExternalUrl } from "@westinlet/orren-core";
import { useOrren } from "../../context/orren-context";
import type {
  OrrenEndUserStatus,
  OrrenLimitEventInfo,
  OrrenLimitUiConfig,
} from "../../types";

async function safeOpenUrl(
  openUrl: ((url: string) => Promise<void> | void) | undefined,
  url: string
): Promise<void> {
  if (!openUrl) return;
  try {
    await Promise.resolve(openUrl(url));
  } catch {
    // Ignore URL open failures to prevent unhandled promise rejections
  }
}

export interface OrrenLimitBannerProps {
  status: OrrenEndUserStatus | null;
  limitError?: OrrenLimitEventInfo | null;
  limitUi?: OrrenLimitUiConfig;
  fullLockout?: boolean;
  onCtaClick?: (info: OrrenLimitEventInfo) => void;
  style?: StyleProp<ViewStyle>;
}

export function OrrenLimitBanner({
  status,
  limitError,
  limitUi,
  fullLockout = false,
  onCtaClick,
  style,
}: OrrenLimitBannerProps) {
  const { theme, adapters } = useOrren();
  const code = limitError?.code ?? status?.code;
  if (!code) return null;

  const isDisabled = code === "end_user_disabled";
  const isSessionCap = code === "session_cost_limit_exceeded";
  const isQuota =
    code === "end_user_quota_exceeded" ||
    code === "end_user_spend_limit_exceeded";
  const isRate = code === "end_user_rate_limited";

  const title = isDisabled
    ? limitUi?.disabledTitle || "Account paused"
    : isSessionCap
      ? "Session limit reached"
      : isQuota
        ? limitUi?.quotaExceededTitle || "Usage limit reached"
        : isRate
          ? "Slow down for a moment"
          : "Temporarily unavailable";

  const retrySec =
    limitError?.retryAfterSeconds ??
    status?.rateLimit?.retryAfterSeconds ??
    null;

  const message = isDisabled
    ? limitUi?.disabledMessage ||
      status?.message ||
      limitError?.message ||
      "Your account is currently disabled."
    : isQuota
      ? limitUi?.quotaExceededMessage ||
        status?.message ||
        limitError?.message ||
        "You've reached your usage quota."
      : isRate
        ? limitUi?.rateLimitedMessage ||
          status?.message ||
          limitError?.message ||
          (retrySec
            ? `Rate limit reached. Try again in ${retrySec}s.`
            : "Rate limit reached. Please try again shortly.")
        : status?.message ||
          limitError?.message ||
          "Usage capacity has been temporarily reached. Please try again later.";

  const ctaLabel = isDisabled
    ? limitUi?.disabledCtaLabel
    : isQuota
      ? limitUi?.quotaExceededCtaLabel
      : undefined;
  const ctaUrl = isDisabled
    ? limitUi?.disabledCtaUrl
    : isQuota
      ? limitUi?.quotaExceededCtaUrl
      : undefined;

  const info: OrrenLimitEventInfo = limitError ?? {
    code,
    status: status?.status ?? "quota_exceeded",
    message,
    reason: status?.reason ?? null,
    readOnly: status?.readOnly ?? true,
    blockReadAccess: status?.blockReadAccess ?? false,
    retryAfterSeconds: retrySec,
    quota: status?.quota ?? null,
    rateLimit: status?.rateLimit ?? null,
    endUserStatus: status,
  };

  const handlePress = () => {
    onCtaClick?.(info);
    if (ctaUrl && isSafeExternalUrl(ctaUrl)) {
      void safeOpenUrl(adapters?.openUrl, ctaUrl);
    }
  };

  return (
    <View
      style={[
        fullLockout
          ? {
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              backgroundColor: theme.colors.background,
              gap: 12,
            }
          : {
              padding: 12,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            },
        style,
      ]}
    >
      <View style={fullLockout ? { alignItems: "center", gap: 6 } : { flex: 1, gap: 2 }}>
        <Text
          style={{
            fontSize: fullLockout ? 16 : 13.5,
            fontWeight: "600",
            color: theme.colors.text,
            textAlign: fullLockout ? "center" : "left",
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontSize: 12.5,
            color: theme.colors.mutedText,
            textAlign: fullLockout ? "center" : "left",
          }}
        >
          {message}
        </Text>
      </View>
      {ctaLabel ? (
        <Pressable
          onPress={handlePress}
          style={{
            backgroundColor: theme.colors.primary,
            borderRadius: theme.radiusSm,
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "600",
              color: theme.colors.primaryForeground,
            }}
          >
            {ctaLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
