"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, Loader2, Plug } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import {
  isSafeExternalUrl,
  isSafeMcpConnectUrl,
  type OrrenMcpConnectPayload,
} from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenMcpConnectCardProps {
  payload: OrrenMcpConnectPayload;
  isConnected?: boolean;
  onConnected?: (serverName: string) => void;
  className?: string;
}

function resolveValidatedOAuthUrl(
  rawUrl: string,
  allowedOrigins: string[]
): {
  safeUrl: string;
  origin: string;
} | null {
  if (!isSafeMcpConnectUrl(rawUrl, { allowedOrigins })) return null;
  try {
    const resolved = new URL(rawUrl, window.location.origin);
    const href = resolved.toString();
    if (!isSafeExternalUrl(href)) return null;
    const normalizedAllowed = new Set(
      allowedOrigins.map((origin) => origin.toLowerCase())
    );
    if (!normalizedAllowed.has(resolved.origin.toLowerCase())) {
      return null;
    }
    return { safeUrl: href, origin: resolved.origin };
  } catch {
    return null;
  }
}

function openOAuthPopup(
  safeUrl: string,
  popupRef: React.MutableRefObject<Window | null>,
  pollTimerRef: React.MutableRefObject<ReturnType<typeof setInterval> | null>,
  onClosed: () => void
): void {
  if (pollTimerRef.current !== null) {
    clearInterval(pollTimerRef.current);
    pollTimerRef.current = null;
  }

  const width = 560;
  const height = 720;
  const left = Math.max(
    0,
    Math.round((window.screenX || 0) + (window.outerWidth - width) / 2)
  );
  const top = Math.max(
    0,
    Math.round((window.screenY || 0) + (window.outerHeight - height) / 2)
  );

  const popup = window.open(
    safeUrl,
    "orren-mcp-oauth",
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );
  popupRef.current = popup;

  if (!popup) {
    onClosed();
    window.open(safeUrl, "_blank", "noopener,noreferrer");
    return;
  }

  pollTimerRef.current = setInterval(() => {
    if (popup.closed) {
      if (pollTimerRef.current !== null) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      popupRef.current = null;
      onClosed();
    }
  }, 600);
}

function isClientInvalidated(
  client: { isAuthInvalidated?: () => boolean } | null | undefined
): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function useMcpConnectCardController(
  payload: OrrenMcpConnectPayload,
  onConnected?: (serverName: string) => void
) {
  const {
    mode,
    authIdentityKey,
    client,
    trustedOAuthOrigins,
    refreshMcpConnectLink,
    refreshActiveSession,
  } = useOrren();
  const [authorizing, setAuthorizing] = useState(false);
  const [justConnected, setJustConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expectedOriginRef = useRef<string | null>(null);
  const popupIdentityRef = useRef<string | null>(null);

  const clearTimers = () => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (previewTimerRef.current !== null) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      popupRef.current = null;
      expectedOriginRef.current = null;
      popupIdentityRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    clearTimers();
    popupRef.current = null;
    expectedOriginRef.current = null;
    popupIdentityRef.current = null;
    setAuthorizing(false);
    setJustConnected(false);
    setErrorMsg(null);
  }, [authIdentityKey]);

  useEffect(() => {
    const expectedIdentity = authIdentityKey;
    const onMessage = (event: MessageEvent) => {
      if (!mountedRef.current || authIdentityKeyRef.current !== expectedIdentity) {
        return;
      }
      if (
        popupIdentityRef.current !== null &&
        popupIdentityRef.current !== authIdentityKeyRef.current
      ) {
        return;
      }
      const expectedOrigin = expectedOriginRef.current || window.location.origin;
      if (event.origin !== expectedOrigin && event.origin !== window.location.origin) {
        return;
      }
      if (popupRef.current && event.source && event.source !== popupRef.current) {
        return;
      }
      const data = event.data as {
        type?: string;
        mcpServerId?: string;
        serverName?: string;
        error?: string;
      } | null;
      if (!data || typeof data !== "object") return;
      const matchesServer =
        data.mcpServerId === payload.mcpServerId ||
        data.serverName === payload.serverName;
      if (!matchesServer) return;

      if (data.type === "orren:mcp_oauth_connected") {
        setAuthorizing(false);
        setJustConnected(true);
        setErrorMsg(null);
        onConnected?.(payload.serverName);
        void refreshActiveSession();
      } else if (data.type === "orren:mcp_oauth_error") {
        setAuthorizing(false);
        setErrorMsg(data.error || "OAuth authorization failed.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [authIdentityKey, onConnected, payload.mcpServerId, payload.serverName, refreshActiveSession]);

  const handleConnect = async () => {
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedClient = client;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      isClientInvalidated(capturedClient);

    setErrorMsg(null);
    if (mode === "preview" || payload.connectUrl === "#sample-oauth-preview") {
      setAuthorizing(true);
      if (previewTimerRef.current !== null) {
        clearTimeout(previewTimerRef.current);
      }
      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        if (!mountedRef.current || authIdentityKeyRef.current !== expectedIdentity) {
          return;
        }
        setAuthorizing(false);
        setJustConnected(true);
        onConnected?.(payload.serverName);
      }, 900);
      return;
    }

    if (isClientInvalidated(capturedClient)) return;

    setAuthorizing(true);
    let targetUrl = payload.connectUrl;
    const isExpired =
      typeof payload.expiresAt === "number" &&
      Date.now() >= payload.expiresAt - 5_000;

    if (isExpired) {
      try {
        const refreshed = await refreshMcpConnectLink(payload.mcpServerId);
        if (isStale()) return;
        if (!refreshed?.connectUrl) {
          setAuthorizing(false);
          setErrorMsg("Failed to refresh OAuth connect link.");
          return;
        }
        targetUrl = refreshed.connectUrl;
      } catch (err) {
        if (isStale()) return;
        setAuthorizing(false);
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Failed to refresh OAuth connect link."
        );
        return;
      }
    }

    if (isStale()) return;

    const allowedOrigins =
      trustedOAuthOrigins ??
      (capturedClient
        ? capturedClient.getTrustedOrigins()
        : typeof window !== "undefined" && window.location?.origin
          ? [window.location.origin]
          : []);
    const validated = resolveValidatedOAuthUrl(targetUrl, allowedOrigins);
    if (!validated) {
      setAuthorizing(false);
      setErrorMsg("Blocked invalid OAuth connection URL.");
      return;
    }

    expectedOriginRef.current = validated.origin;
    popupIdentityRef.current = expectedIdentity;
    openOAuthPopup(validated.safeUrl, popupRef, pollTimerRef, () => {
      if (!isStale()) {
        setAuthorizing(false);
      }
    });
  };

  return { authorizing, justConnected, errorMsg, handleConnect };
}

export function OrrenMcpConnectCard({
  payload,
  isConnected = false,
  onConnected,
  className,
}: OrrenMcpConnectCardProps) {
  const { authorizing, justConnected, errorMsg, handleConnect } =
    useMcpConnectCardController(payload, onConnected);
  const connected = isConnected || justConnected;

  return (
    <div
      className={cn(
        "orren-mcp-card",
        connected && "orren-mcp-card-connected",
        className
      )}
    >
      <div className="orren-mcp-card-top">
        <div className="orren-mcp-card-icon">
          {connected ? <CheckCircle2 size={15} /> : <Plug size={15} />}
        </div>
        <div className="orren-mcp-card-info">
          <div className="orren-mcp-card-title">
            <span>{payload.serverName}</span>
            <span
              className={cn(
                "orren-mcp-pill",
                connected && "orren-mcp-pill-connected"
              )}
            >
              {connected ? "Connected" : "Authorization required"}
            </span>
          </div>
          {payload.reason ? (
            <div className="orren-mcp-card-desc">{payload.reason}</div>
          ) : payload.description ? (
            <div className="orren-mcp-card-desc">{payload.description}</div>
          ) : null}
        </div>
      </div>

      {errorMsg && <div className="orren-mcp-card-error">{errorMsg}</div>}

      {!connected && (
        <div className="orren-mcp-card-actions">
          <button
            type="button"
            className="orren-primary-pill-btn"
            disabled={authorizing}
            onClick={() => void handleConnect()}
          >
            {authorizing ? (
              <>
                <Loader2 size={13} className="orren-spin" />
                <span>Waiting for authorization…</span>
              </>
            ) : (
              <>
                <KeyRound size={13} />
                <span>Connect {payload.serverName}</span>
                <ExternalLink size={12} />
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
