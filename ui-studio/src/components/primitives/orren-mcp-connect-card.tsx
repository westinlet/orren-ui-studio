"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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

function useMcpOAuthMessageListener(params: {
  authIdentityKey: string;
  scopeKey: string;
  payload: OrrenMcpConnectPayload;
  mountedRef: React.MutableRefObject<boolean>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  scopeKeyRef: React.MutableRefObject<string>;
  popupRef: React.MutableRefObject<Window | null>;
  pollTimerRef: React.MutableRefObject<ReturnType<typeof setInterval> | null>;
  expectedOriginRef: React.MutableRefObject<string | null>;
  popupIdentityRef: React.MutableRefObject<string | null>;
  closeActivePopup: () => void;
  setAuthorizing: React.Dispatch<React.SetStateAction<boolean>>;
  setJustConnected: React.Dispatch<React.SetStateAction<boolean>>;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
  onConnected?: (serverName: string) => void;
  refreshActiveSession: () => Promise<void>;
}) {
  const {
    authIdentityKey,
    scopeKey,
    payload,
    mountedRef,
    authIdentityKeyRef,
    scopeKeyRef,
    popupRef,
    pollTimerRef,
    expectedOriginRef,
    popupIdentityRef,
    closeActivePopup,
    setAuthorizing,
    setJustConnected,
    setErrorMsg,
    onConnected,
    refreshActiveSession,
  } = params;

  useEffect(() => {
    const expectedIdentity = authIdentityKey;
    const expectedScopeKey = scopeKey;
    const onMessage = (event: MessageEvent) => {
      if (
        !mountedRef.current ||
        authIdentityKeyRef.current !== expectedIdentity ||
        scopeKeyRef.current !== expectedScopeKey
      ) {
        return;
      }
      if (
        !popupRef.current ||
        popupIdentityRef.current !== authIdentityKeyRef.current ||
        !expectedOriginRef.current ||
        event.origin !== expectedOriginRef.current ||
        event.source !== popupRef.current
      ) {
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
        if (pollTimerRef.current !== null) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        closeActivePopup();
        setAuthorizing(false);
        setJustConnected(true);
        setErrorMsg(null);
        onConnected?.(payload.serverName);
        void refreshActiveSession();
      } else if (data.type === "orren:mcp_oauth_error") {
        if (pollTimerRef.current !== null) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        closeActivePopup();
        setAuthorizing(false);
        setErrorMsg(data.error || "OAuth authorization failed.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    authIdentityKey,
    authIdentityKeyRef,
    closeActivePopup,
    expectedOriginRef,
    mountedRef,
    onConnected,
    payload.mcpServerId,
    payload.serverName,
    pollTimerRef,
    popupIdentityRef,
    popupRef,
    refreshActiveSession,
    scopeKey,
    scopeKeyRef,
    setAuthorizing,
    setErrorMsg,
    setJustConnected,
  ]);
}

function useMcpConnectCardController(
  payload: OrrenMcpConnectPayload,
  onConnected?: (serverName: string) => void
) {
  const {
    mode,
    authIdentityKey,
    activeSessionId,
    client,
    trustedOAuthOrigins,
    refreshMcpConnectLink,
    refreshActiveSession,
  } = useOrren();
  const scopeKey = `${authIdentityKey}\0${activeSessionId ?? ""}\0${payload.mcpServerId}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  const [authorizing, setAuthorizing] = useState(false);
  const [justConnected, setJustConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;
  const prevEffectScopeKeyRef = useRef(scopeKey);
  const connectSeqRef = useRef(0);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expectedOriginRef = useRef<string | null>(null);
  const popupIdentityRef = useRef<string | null>(null);

  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    setAuthorizing(false);
    setJustConnected(false);
    setErrorMsg(null);
  }

  const clearTimers = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (previewTimerRef.current !== null) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const closeActivePopup = useCallback(() => {
    try {
      popupRef.current?.close();
    } catch {
      // ignore cross-origin or already-closed popup errors
    }
    popupRef.current = null;
    expectedOriginRef.current = null;
    popupIdentityRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      connectSeqRef.current += 1;
      clearTimers();
      closeActivePopup();
    };
  }, [clearTimers, closeActivePopup]);

  useEffect(() => {
    if (prevEffectScopeKeyRef.current === scopeKey) return;
    prevEffectScopeKeyRef.current = scopeKey;
    connectSeqRef.current += 1;
    clearTimers();
    closeActivePopup();
  }, [scopeKey, clearTimers, closeActivePopup]);

  useMcpOAuthMessageListener({
    authIdentityKey,
    scopeKey,
    payload,
    mountedRef,
    authIdentityKeyRef,
    scopeKeyRef,
    popupRef,
    pollTimerRef,
    expectedOriginRef,
    popupIdentityRef,
    closeActivePopup,
    setAuthorizing,
    setJustConnected,
    setErrorMsg,
    onConnected,
    refreshActiveSession,
  });

  const handleConnect = async () => {
    const expectedIdentity = authIdentityKeyRef.current;
    const expectedScopeKey = scopeKeyRef.current;
    const seq = ++connectSeqRef.current;
    const capturedClient = client;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      scopeKeyRef.current !== expectedScopeKey ||
      connectSeqRef.current !== seq ||
      isClientInvalidated(capturedClient);

    setErrorMsg(null);
    if (mode === "preview" || payload.connectUrl === "#sample-oauth-preview") {
      setAuthorizing(true);
      if (previewTimerRef.current !== null) {
        clearTimeout(previewTimerRef.current);
      }
      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        if (
          !mountedRef.current ||
          authIdentityKeyRef.current !== expectedIdentity ||
          scopeKeyRef.current !== expectedScopeKey ||
          connectSeqRef.current !== seq
        ) {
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
