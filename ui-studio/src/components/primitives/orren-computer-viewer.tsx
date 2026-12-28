"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Eye,
  Hand,
  Loader2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenSandboxStatus } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenComputerViewerProps {
  agentId: string;
  agentName?: string;
  displayNumber?: number | null;
  className?: string;
  onClose?: () => void;
}

interface StreamMessage {
  type: string;
  data?: string;
  mimeType?: string;
  sandboxStatus?: OrrenSandboxStatus;
  displayNumber?: number;
  interactive?: boolean;
  message?: string;
}

const ALLOWED_FRAME_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const SAFE_BASE64_RE = /^[A-Za-z0-9+/=\s]+$/;

function sanitizeFrameMimeType(raw?: string): string | null {
  if (!raw) return "image/png";
  const normalized = raw.trim().toLowerCase();
  return ALLOWED_FRAME_MIME_TYPES.has(normalized) ? normalized : null;
}

function handleJsonStreamMessage(
  raw: string,
  callbacks: {
    setFrameSrc: React.Dispatch<React.SetStateAction<string | null>>;
    setLiveStatus: React.Dispatch<React.SetStateAction<OrrenSandboxStatus>>;
    setLiveDisplayNumber: React.Dispatch<React.SetStateAction<number | null>>;
    setInteractive: React.Dispatch<React.SetStateAction<boolean>>;
    setWarning: React.Dispatch<React.SetStateAction<string | null>>;
  }
) {
  try {
    const msg = JSON.parse(raw) as StreamMessage;
    if (
      msg.type === "frame" &&
      typeof msg.data === "string" &&
      msg.data.length > 0
    ) {
      const safeMime = sanitizeFrameMimeType(msg.mimeType);
      if (safeMime && SAFE_BASE64_RE.test(msg.data)) {
        callbacks.setFrameSrc(`data:${safeMime};base64,${msg.data}`);
        callbacks.setLiveStatus("running");
        callbacks.setWarning(null);
      }
    } else if (msg.type === "status") {
      if (msg.sandboxStatus) callbacks.setLiveStatus(msg.sandboxStatus);
      if (typeof msg.displayNumber === "number") {
        callbacks.setLiveDisplayNumber(msg.displayNumber);
      }
    } else if (msg.type === "interactive_state") {
      callbacks.setInteractive(Boolean(msg.interactive));
    } else if (msg.type === "warning" && msg.message) {
      callbacks.setWarning(msg.message);
    }
  } catch {
    // Ignore non-JSON VNC control messages
  }
}

function attachDisplayWebSocketHandlers(
  ws: WebSocket,
  isStale: () => boolean,
  isVncBinaryRoute: boolean,
  requestControlOnOpen: boolean,
  protocolModeRef: React.MutableRefObject<"unknown" | "rfb" | "json">,
  callbacks: {
    setProtocolMode: React.Dispatch<React.SetStateAction<"unknown" | "rfb" | "json">>;
    setConnecting: React.Dispatch<React.SetStateAction<boolean>>;
    setConnected: React.Dispatch<React.SetStateAction<boolean>>;
    setFrameSrc: React.Dispatch<React.SetStateAction<string | null>>;
    setLiveStatus: React.Dispatch<React.SetStateAction<OrrenSandboxStatus>>;
    setLiveDisplayNumber: React.Dispatch<React.SetStateAction<number | null>>;
    setInteractive: React.Dispatch<React.SetStateAction<boolean>>;
    setWarning: React.Dispatch<React.SetStateAction<string | null>>;
  }
) {
  ws.onopen = () => {
    if (isStale()) {
      ws.close();
      return;
    }
    callbacks.setConnecting(false);
    callbacks.setConnected(true);
    callbacks.setWarning(null);
    if (isVncBinaryRoute) {
      callbacks.setLiveStatus("running");
    } else if (requestControlOnOpen) {
      ws.send(JSON.stringify({ type: "set_interactive", enabled: true }));
    }
  };
  ws.onmessage = (ev) => {
    if (isStale()) return;
    if (typeof ev.data !== "string") {
      protocolModeRef.current = "rfb";
      callbacks.setProtocolMode("rfb");
      callbacks.setLiveStatus("running");
      callbacks.setWarning(null);
      return;
    }
    protocolModeRef.current = "json";
    callbacks.setProtocolMode("json");
    handleJsonStreamMessage(ev.data, {
      setFrameSrc: callbacks.setFrameSrc,
      setLiveStatus: callbacks.setLiveStatus,
      setLiveDisplayNumber: callbacks.setLiveDisplayNumber,
      setInteractive: callbacks.setInteractive,
      setWarning: callbacks.setWarning,
    });
  };
  ws.onerror = () => {
    if (isStale()) return;
    protocolModeRef.current = "unknown";
    callbacks.setProtocolMode("unknown");
    callbacks.setConnecting(false);
    callbacks.setConnected(false);
    callbacks.setLiveStatus((prev) => (prev === "starting" ? "paused" : prev));
    callbacks.setWarning("Display stream connection interrupted.");
  };
  ws.onclose = () => {
    if (isStale()) return;
    protocolModeRef.current = "unknown";
    callbacks.setProtocolMode("unknown");
    callbacks.setConnecting(false);
    callbacks.setConnected(false);
    callbacks.setLiveStatus((prev) => (prev === "starting" ? "paused" : prev));
  };
}

function useComputerStream(
  agentId: string,
  displayNumber: number | null | undefined
) {
  const {
    mode,
    authIdentityKey,
    persistentComputer,
    createDisplayTicket,
    readOnly,
  } = useOrren();

  const [interactive, setInteractive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [liveStatus, setLiveStatus] = useState<OrrenSandboxStatus>(
    persistentComputer.sandboxStatus
  );
  const [liveDisplayNumber, setLiveDisplayNumber] = useState<number | null>(
    displayNumber ?? null
  );
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [protocolMode, setProtocolMode] = useState<"unknown" | "rfb" | "json">(
    "unknown"
  );
  const wsRef = useRef<WebSocket | null>(null);
  const protocolModeRef = useRef<"unknown" | "rfb" | "json">("unknown");
  const connectSeqRef = useRef(0);
  const unmountedRef = useRef(false);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  useEffect(() => {
    setFrameSrc(null);
    setWarning(null);
    setConnected(false);
    setInteractive(false);
  }, [authIdentityKey]);

  useEffect(() => {
    setLiveStatus(persistentComputer.sandboxStatus);
  }, [persistentComputer.sandboxStatus]);

  useEffect(() => {
    if (typeof displayNumber === "number") {
      setLiveDisplayNumber(displayNumber);
    }
  }, [displayNumber]);

  const connectStream = useCallback(
    async (ticketMode: "watch" | "control" = "watch") => {
      const expectedIdentity = authIdentityKey;
      if (
        unmountedRef.current ||
        authIdentityKeyRef.current !== expectedIdentity
      ) {
        return;
      }
      const seq = ++connectSeqRef.current;
      const isStale = () =>
        unmountedRef.current ||
        connectSeqRef.current !== seq ||
        authIdentityKeyRef.current !== expectedIdentity;

      protocolModeRef.current = "unknown";
      setProtocolMode("unknown");
      setConnected(false);
      setFrameSrc(null);

      if (mode === "preview") {
        setLiveStatus(persistentComputer.sandboxStatus);
        setLiveDisplayNumber(displayNumber ?? 10);
        return;
      }

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setConnecting(true);
      setWarning(null);
      try {
        const issued = await createDisplayTicket(agentId, ticketMode);
        if (isStale()) return;
        if (!issued || !issued.wsUrl) {
          setConnecting(false);
          return;
        }
        setLiveDisplayNumber(issued.ticket.displayNumber);
        setLiveStatus(issued.ticket.sandboxStatus);
        const grantedControl =
          ticketMode === "control" &&
          (issued.ticket.mode ?? "control") === "control";
        setInteractive(grantedControl);

        const isVncBinaryRoute = issued.wsUrl.includes("/persistent/computer/vnc");
        const ws = isVncBinaryRoute
          ? new WebSocket(issued.wsUrl, ["binary"])
          : new WebSocket(issued.wsUrl);
        ws.binaryType = "arraybuffer";
        if (isStale()) {
          ws.close();
          return;
        }
        wsRef.current = ws;
        attachDisplayWebSocketHandlers(
          ws,
          isStale,
          isVncBinaryRoute,
          grantedControl,
          protocolModeRef,
          {
            setProtocolMode,
            setConnecting,
            setConnected,
            setFrameSrc,
            setLiveStatus,
            setLiveDisplayNumber,
            setInteractive,
            setWarning,
          }
        );
      } catch (err) {
        if (isStale()) return;
        setConnecting(false);
        setWarning(
          err instanceof Error ? err.message : "Failed to connect to display."
        );
      }
    },
    [
      agentId,
      authIdentityKey,
      createDisplayTicket,
      displayNumber,
      mode,
      persistentComputer.sandboxStatus,
    ]
  );

  useEffect(() => {
    unmountedRef.current = false;
    void connectStream("watch");
    return () => {
      unmountedRef.current = true;
      connectSeqRef.current += 1;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connectStream]);

  const toggleInteractive = () => {
    if (readOnly) return;
    const next = !interactive;
    if (!next && protocolModeRef.current === "json") {
      setInteractive(false);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: "set_interactive", enabled: false })
        );
      }
      return;
    }
    void connectStream(next ? "control" : "watch");
  };

  const sendInput = (event: Record<string, unknown>) => {
    if (!interactive || readOnly || protocolModeRef.current !== "json") return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "input", event }));
    }
  };

  return {
    wsRef,
    protocolModeRef,
    protocolMode,
    connected,
    interactive,
    connecting,
    liveStatus,
    setLiveStatus,
    liveDisplayNumber,
    frameSrc,
    setFrameSrc,
    warning,
    setWarning,
    connectStream,
    toggleInteractive,
    sendInput,
  };
}

interface ComputerViewerToolbarProps {
  agentName?: string;
  liveStatus: OrrenSandboxStatus;
  interactive: boolean;
  readOnly: boolean;
  computerActionBusy: boolean;
  mode: string;
  onToggleInteractive: () => void;
  onPause: () => void;
  onWake: () => void;
  onToggleReset: () => void;
  onReconnect: () => void;
  onClose?: () => void;
}

function ComputerViewerToolbar({
  agentName,
  liveStatus,
  interactive,
  readOnly,
  computerActionBusy,
  mode,
  onToggleInteractive,
  onPause,
  onWake,
  onToggleReset,
  onReconnect,
  onClose,
}: ComputerViewerToolbarProps) {
  return (
    <div className="orren-computer-toolbar">
      <div className="orren-computer-toolbar-left">
        <Monitor size={14} />
        <span className="orren-computer-title">
          {agentName ? `${agentName} Display` : "Virtual Display"}
        </span>
        <span
          className={cn(
            "orren-computer-status-pill",
            liveStatus === "running"
              ? "orren-computer-pill-running"
              : liveStatus === "starting"
                ? "orren-computer-pill-starting"
                : "orren-computer-pill-paused"
          )}
        >
          {liveStatus === "running"
            ? "Running"
            : liveStatus === "starting"
              ? "Waking…"
              : "Sleeping"}
        </span>
      </div>

      <div className="orren-computer-toolbar-right">
        {!readOnly && (
          <button
            type="button"
            onClick={onToggleInteractive}
            className={cn(
              "orren-computer-btn",
              interactive && "orren-computer-btn-active"
            )}
            title={
              interactive
                ? "Interactive control active (click to return to View-Only)"
                : "View-Only (click to Take Control)"
            }
            data-testid="computer-viewer-control-toggle"
          >
            {interactive ? <Hand size={13} /> : <Eye size={13} />}
            <span>{interactive ? "Controlling" : "Take Control"}</span>
          </button>
        )}

        {!readOnly && liveStatus === "running" ? (
          <button
            type="button"
            disabled={computerActionBusy}
            onClick={onPause}
            className="orren-computer-btn"
            title="Sleep shared computer"
          >
            <Pause size={13} />
            <span>Sleep</span>
          </button>
        ) : !readOnly ? (
          <button
            type="button"
            disabled={computerActionBusy}
            onClick={onWake}
            className="orren-computer-btn"
            title="Wake shared computer"
          >
            <Play size={13} />
            <span>Wake</span>
          </button>
        ) : null}

        {!readOnly && (
          <button
            type="button"
            disabled={computerActionBusy}
            onClick={onToggleReset}
            className="orren-computer-btn"
            title="Reset shared computer VM"
          >
            <RotateCcw size={13} />
          </button>
        )}

        {mode !== "preview" && (
          <button
            type="button"
            onClick={onReconnect}
            className="orren-computer-btn"
            title="Reconnect display stream"
          >
            <RefreshCw size={13} />
          </button>
        )}

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="orren-computer-btn"
            aria-label="Close display viewer"
          >
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

interface ComputerViewerStageProps {
  screenRef: React.RefObject<HTMLDivElement | null>;
  mode: string;
  agentName?: string;
  liveStatus: OrrenSandboxStatus;
  protocolMode: "unknown" | "rfb" | "json";
  connected: boolean;
  interactive: boolean;
  connecting: boolean;
  frameSrc: string | null;
  readOnly: boolean;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onWheel: (e: React.WheelEvent<HTMLDivElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onWake: () => void;
  onReconnect: () => void;
}

function ComputerViewerStage({
  screenRef,
  mode,
  agentName,
  liveStatus,
  protocolMode,
  connected,
  interactive,
  connecting,
  frameSrc,
  readOnly,
  onClick,
  onWheel,
  onKeyDown,
  onWake,
  onReconnect,
}: ComputerViewerStageProps) {
  return (
    <div
      ref={screenRef}
      tabIndex={interactive ? 0 : -1}
      onClick={onClick}
      onContextMenu={(e) => {
        if (interactive) {
          e.preventDefault();
          onClick(e);
        }
      }}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
      className={cn(
        "orren-computer-stage",
        interactive && "orren-computer-stage-interactive"
      )}
    >
      {mode === "preview" ? (
        <div className="orren-computer-preview-mock">
          <div className="orren-computer-preview-chrome">
            <span />
            <span />
            <span />
            <div className="orren-computer-preview-url">
              Chromium (Isolated Agent Profile)
            </div>
          </div>
          <div className="orren-computer-preview-body">
            <Monitor size={28} />
            <strong>{agentName || "Persistent Agent"} Virtual Display</strong>
            <p>
              {liveStatus === "running"
                ? interactive
                  ? "Interactive control enabled — click or type directly on this display."
                  : "Live view-only stream. Toggle Take Control to interact."
                : "Computer is sleeping (auto-pauses after 10 min idle). Click Wake to resume."}
            </p>
          </div>
        </div>
      ) : frameSrc && liveStatus === "running" ? (
        <img
          src={frameSrc}
          alt={`${agentName || "Agent"} virtual display`}
          className="orren-computer-frame"
          draggable={false}
        />
      ) : liveStatus === "running" && connected ? (
        <div
          className="orren-computer-empty"
          data-testid="computer-viewer-rfb-active"
        >
          {protocolMode === "rfb" ? (
            <>
              <Monitor size={24} />
              <strong>Virtual display stream active</strong>
              <p>
                Connected to live binary VNC/RFB stream (
                {interactive ? "interactive control" : "view-only"}). Open the
                full RFB/noVNC display viewer to render live desktop frames.
              </p>
            </>
          ) : (
            <>
              <Loader2 size={22} className="orren-spin" />
              <span>Waiting for display stream…</span>
            </>
          )}
        </div>
      ) : liveStatus === "running" && !connected && !connecting ? (
        <div
          className="orren-computer-empty"
          data-testid="computer-viewer-disconnected"
        >
          <Monitor size={24} />
          <strong>Display stream disconnected</strong>
          <p>
            The shared computer is running, but the live display stream is not
            connected.
          </p>
          <button
            type="button"
            onClick={onReconnect}
            className="orren-persistent-empty-cta"
            data-testid="computer-viewer-reconnect-cta"
          >
            <RefreshCw size={13} />
            Reconnect
          </button>
        </div>
      ) : (
        <div className="orren-computer-empty">
          {connecting || liveStatus === "starting" ? (
            <>
              <Loader2 size={22} className="orren-spin" />
              <span>
                {liveStatus === "starting"
                  ? "Waking shared computer…"
                  : "Connecting to virtual display…"}
              </span>
            </>
          ) : (
            <>
              <Monitor size={24} />
              <strong>Shared computer is sleeping</strong>
              <p>
                Sleeps automatically 10 minutes after all persistent agents
                finish. Send a message or click Wake to resume instantly.
              </p>
              {!readOnly && (
                <button
                  type="button"
                  onClick={onWake}
                  className="orren-persistent-empty-cta"
                >
                  <Play size={13} />
                  Wake Computer
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function createViewerInputHandlers(
  screenRef: React.RefObject<HTMLDivElement | null>,
  interactive: boolean,
  sendInput: (event: Record<string, unknown>) => void
) {
  const mapCoords = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = screenRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1280);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 800);
    return {
      x: Math.max(0, Math.min(1280, x)),
      y: Math.max(0, Math.min(800, y)),
    };
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    screenRef.current?.focus();
    const { x, y } = mapCoords(e);
    sendInput({
      type: e.detail >= 2 ? "dblclick" : "click",
      x,
      y,
      button: e.button === 2 ? "right" : e.button === 1 ? "middle" : "left",
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const { x, y } = mapCoords(
      e as unknown as React.MouseEvent<HTMLDivElement>
    );
    sendInput({
      type: "scroll",
      x,
      y,
      direction: e.deltaY >= 0 ? "down" : "up",
      amount: 3,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.preventDefault();
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      sendInput({ type: "type", text: e.key });
      return;
    }
    const parts: string[] = [];
    if (e.ctrlKey) parts.push("ctrl");
    if (e.altKey) parts.push("alt");
    if (e.metaKey) parts.push("super");
    if (e.shiftKey && e.key.length > 1) parts.push("shift");
    parts.push(e.key);
    sendInput({ type: "key", key: parts.join("+") });
  };

  return { handleClick, handleWheel, handleKeyDown };
}

export function OrrenComputerViewer({
  agentId,
  agentName,
  displayNumber,
  className,
  onClose,
}: OrrenComputerViewerProps) {
  const {
    mode,
    authIdentityKey,
    computerActionBusy,
    wakeComputer,
    pauseComputer,
    resetComputer,
    readOnly,
  } = useOrren();

  const resetScopeKey = `${authIdentityKey}\0${agentId}`;
  const [confirmResetState, setConfirmResetState] = useState<{
    scopeKey: string;
    open: boolean;
  }>(() => ({ scopeKey: resetScopeKey, open: false }));
  const screenRef = useRef<HTMLDivElement | null>(null);
  const unmountedRef = useRef(false);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const agentIdRef = useRef(agentId);
  agentIdRef.current = agentId;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const confirmReset =
    confirmResetState.scopeKey === resetScopeKey && confirmResetState.open;
  const setConfirmReset = (next: boolean | ((prev: boolean) => boolean)) => {
    setConfirmResetState((prev) => {
      const currentScope = `${authIdentityKeyRef.current}\0${agentIdRef.current}`;
      const currentVal = prev.scopeKey === currentScope && prev.open;
      const resolved = typeof next === "function" ? next(currentVal) : next;
      return { scopeKey: currentScope, open: resolved };
    });
  };

  const stream = useComputerStream(agentId, displayNumber);

  const handleWake = async () => {
    const expectedIdentity = authIdentityKey;
    const expectedAgentId = agentId;
    if (
      unmountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      agentIdRef.current !== expectedAgentId
    ) {
      return;
    }
    stream.setWarning(null);
    if (
      mode !== "preview" &&
      stream.protocolModeRef.current === "json" &&
      stream.wsRef.current &&
      stream.wsRef.current.readyState === WebSocket.OPEN
    ) {
      stream.setLiveStatus("starting");
      stream.wsRef.current.send(JSON.stringify({ type: "wake" }));
      return;
    }
    await wakeComputer(expectedAgentId);
    if (
      unmountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      agentIdRef.current !== expectedAgentId
    ) {
      return;
    }
    if (mode !== "preview") {
      void stream.connectStream();
    }
  };

  const { handleClick, handleWheel, handleKeyDown } = createViewerInputHandlers(
    screenRef,
    stream.interactive,
    stream.sendInput
  );

  return (
    <div
      className={cn("orren-computer-viewer", className)}
      data-testid="orren-computer-viewer"
    >
      <ComputerViewerToolbar
        agentName={agentName}
        liveStatus={stream.liveStatus}
        interactive={stream.interactive}
        readOnly={readOnly}
        computerActionBusy={computerActionBusy}
        mode={mode}
        onToggleInteractive={stream.toggleInteractive}
        onPause={() => void pauseComputer()}
        onWake={() => void handleWake()}
        onToggleReset={() => setConfirmReset((v) => !v)}
        onReconnect={() => void stream.connectStream()}
        onClose={onClose}
      />

      {confirmReset && (
        <div className="orren-computer-reset-banner">
          <span>
            Resetting your shared computer wipes VM state for all persistent
            agents (chat transcripts stay intact).
          </span>
          <div className="orren-computer-reset-actions">
            <button
              type="button"
              className="orren-persistent-confirm-yes"
              onClick={() => {
                setConfirmReset(false);
                stream.setFrameSrc(null);
                void resetComputer();
              }}
            >
              Confirm Reset
            </button>
            <button
              type="button"
              className="orren-persistent-confirm-no"
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {stream.warning && (
        <div className="orren-computer-warning">{stream.warning}</div>
      )}

      <ComputerViewerStage
        screenRef={screenRef}
        mode={mode}
        agentName={agentName}
        liveStatus={stream.liveStatus}
        protocolMode={stream.protocolMode}
        connected={stream.connected}
        interactive={stream.interactive}
        connecting={stream.connecting}
        frameSrc={stream.frameSrc}
        readOnly={readOnly}
        onClick={handleClick}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onWake={() => void handleWake()}
        onReconnect={() => void stream.connectStream()}
      />
    </div>
  );
}
