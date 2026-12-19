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

export function OrrenComputerViewer({
  agentId,
  agentName,
  displayNumber,
  className,
  onClose,
}: OrrenComputerViewerProps) {
  const {
    mode,
    persistentComputer,
    computerActionBusy,
    wakeComputer,
    pauseComputer,
    resetComputer,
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
  const [confirmReset, setConfirmReset] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLiveStatus(persistentComputer.sandboxStatus);
  }, [persistentComputer.sandboxStatus]);

  useEffect(() => {
    if (typeof displayNumber === "number") {
      setLiveDisplayNumber(displayNumber);
    }
  }, [displayNumber]);

  const connectStream = useCallback(async () => {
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
      const issued = await createDisplayTicket(agentId);
      if (!issued || !issued.wsUrl) {
        setConnecting(false);
        return;
      }
      setLiveDisplayNumber(issued.ticket.displayNumber);
      setLiveStatus(issued.ticket.sandboxStatus);

      const ws = new WebSocket(issued.wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnecting(false);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type: string;
            data?: string;
            mimeType?: string;
            sandboxStatus?: OrrenSandboxStatus;
            displayNumber?: number;
            interactive?: boolean;
            message?: string;
          };
          if (msg.type === "frame" && msg.data) {
            setFrameSrc(
              `data:${msg.mimeType || "image/png"};base64,${msg.data}`
            );
            setLiveStatus("running");
            setWarning(null);
          } else if (msg.type === "status") {
            if (msg.sandboxStatus) setLiveStatus(msg.sandboxStatus);
            if (typeof msg.displayNumber === "number") {
              setLiveDisplayNumber(msg.displayNumber);
            }
          } else if (msg.type === "interactive_state") {
            setInteractive(Boolean(msg.interactive));
          } else if (msg.type === "warning" && msg.message) {
            setWarning(msg.message);
          }
        } catch {
          // Ignore malformed message
        }
      };
      ws.onerror = () => {
        setConnecting(false);
        setWarning("Display stream connection interrupted.");
      };
      ws.onclose = () => {
        setConnecting(false);
      };
    } catch (err) {
      setConnecting(false);
      setWarning(
        err instanceof Error ? err.message : "Failed to connect to display."
      );
    }
  }, [
    agentId,
    createDisplayTicket,
    displayNumber,
    mode,
    persistentComputer.sandboxStatus,
  ]);

  useEffect(() => {
    void connectStream();
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connectStream]);

  const toggleInteractive = () => {
    if (readOnly) return;
    const next = !interactive;
    setInteractive(next);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "set_interactive", enabled: next })
      );
    }
  };

  const handleWake = async () => {
    setWarning(null);
    if (
      mode !== "preview" &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      setLiveStatus("starting");
      wsRef.current.send(JSON.stringify({ type: "wake" }));
      return;
    }
    await wakeComputer(agentId);
    if (mode !== "preview") {
      void connectStream();
    }
  };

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

  const sendInput = (event: Record<string, unknown>) => {
    if (!interactive || readOnly) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "input", event }));
    }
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
    const { x, y } = mapCoords(e as unknown as React.MouseEvent<HTMLDivElement>);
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

  return (
    <div
      className={cn("orren-computer-viewer", className)}
      data-testid="orren-computer-viewer"
    >
      <div className="orren-computer-toolbar">
        <div className="orren-computer-toolbar-left">
          <Monitor size={14} />
          <span className="orren-computer-title">
            {agentName ? `${agentName} Display` : "Virtual Display"}
          </span>
          {liveDisplayNumber !== null && (
            <span className="orren-computer-badge">:{liveDisplayNumber}</span>
          )}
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
              onClick={toggleInteractive}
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
              onClick={() => void pauseComputer()}
              className="orren-computer-btn"
              title="Sleep shared computer"
            >
              <Pause size={13} />
              <span>Sleep</span>
            </button>
          ) : !readOnly ? (
            <button
              type="button"
              disabled={computerActionBusy || liveStatus === "starting"}
              onClick={() => void handleWake()}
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
              onClick={() => setConfirmReset((v) => !v)}
              className="orren-computer-btn"
              title="Reset shared computer VM"
            >
              <RotateCcw size={13} />
            </button>
          )}

          {mode !== "preview" && (
            <button
              type="button"
              onClick={() => void connectStream()}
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
                setFrameSrc(null);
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

      {warning && <div className="orren-computer-warning">{warning}</div>}

      <div
        ref={screenRef}
        tabIndex={interactive ? 0 : -1}
        onClick={handleClick}
        onContextMenu={(e) => {
          if (interactive) {
            e.preventDefault();
            handleClick(e);
          }
        }}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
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
                DISPLAY=:{liveDisplayNumber ?? 10} · Chromium (Isolated Agent Profile)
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
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={frameSrc}
            alt={`${agentName || "Agent"} virtual display`}
            className="orren-computer-frame"
            draggable={false}
          />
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
                    onClick={() => void handleWake()}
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
    </div>
  );
}
