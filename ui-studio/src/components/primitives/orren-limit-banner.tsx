"use client";

import React from "react";
import { AlertCircle, Clock, Lock, Sparkles } from "lucide-react";
import type {
  OrrenEndUserStatus,
  OrrenLimitEventInfo,
  OrrenLimitUiConfig,
} from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenLimitBannerProps {
  status: OrrenEndUserStatus | null;
  limitError?: OrrenLimitEventInfo | null;
  limitUi?: OrrenLimitUiConfig;
  fullLockout?: boolean;
  onCtaClick?: (info: OrrenLimitEventInfo) => void;
  className?: string;
}

function formatResetDate(resetsAt?: number | null): string | null {
  if (!resetsAt || !Number.isFinite(resetsAt)) return null;
  try {
    return new Date(resetsAt).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

export function OrrenLimitBanner({
  status,
  limitError,
  limitUi,
  fullLockout = false,
  onCtaClick,
  className,
}: OrrenLimitBannerProps) {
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

  const resetStr = formatResetDate(
    limitError?.quota?.resetsAt ?? status?.quota?.resetsAt
  );
  const retrySec =
    limitError?.retryAfterSeconds ??
    status?.rateLimit?.retryAfterSeconds ??
    null;

  const defaultMessage = isDisabled
    ? limitUi?.disabledMessage ||
      status?.message ||
      limitError?.message ||
      "Your account is currently disabled."
    : isQuota
      ? limitUi?.quotaExceededMessage ||
        status?.message ||
        limitError?.message ||
        (resetStr
          ? `You've used your allowance for this cycle (resets ${resetStr}).`
          : "You've reached your usage quota.")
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
    message: defaultMessage,
    reason: status?.reason ?? null,
    readOnly: status?.readOnly ?? true,
    blockReadAccess: status?.blockReadAccess ?? false,
    retryAfterSeconds: retrySec,
    quota: status?.quota ?? null,
    rateLimit: status?.rateLimit ?? null,
    endUserStatus: status,
  };

  const Icon = isDisabled
    ? Lock
    : isQuota
      ? Sparkles
      : isRate
        ? Clock
        : AlertCircle;

  const handleCta = () => {
    onCtaClick?.(info);
    if (ctaUrl && typeof window !== "undefined") {
      try {
        const parsed = new URL(ctaUrl, window.location.href);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          window.open(parsed.toString(), "_blank", "noopener,noreferrer");
        }
      } catch {
        // Ignore invalid URL
      }
    }
  };

  return (
    <div
      className={cn(
        fullLockout ? "orren-limit-lockout" : "orren-limit-banner",
        className
      )}
      role="alert"
      data-orren-limit-code={code}
    >
      <div className="orren-limit-banner-body">
        <span className="orren-limit-banner-icon" aria-hidden="true">
          <Icon size={fullLockout ? 18 : 15} />
        </span>
        <div className="orren-limit-banner-copy">
          <div className="orren-limit-banner-title">{title}</div>
          <div className="orren-limit-banner-message">{defaultMessage}</div>
        </div>
      </div>
      {(ctaLabel || onCtaClick) && (ctaLabel || isQuota || isDisabled) && ctaLabel && (
        <button
          type="button"
          className="orren-limit-banner-cta"
          onClick={handleCta}
        >
          {ctaLabel}
        </button>
      )}
    </div>
  );
}
