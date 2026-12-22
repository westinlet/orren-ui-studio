"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type {
  OrrenToolApprovalResolution,
  OrrenToolApprovalScope,
  OrrenToolApprovalStatus,
} from "../../types";
import { cn } from "../../lib/utils";
import {
  formatToolCallDisplay,
  type OrrenToolCallDisplayStatus,
} from "../../lib/format-tool-call";

export interface OrrenToolApprovalCardProps {
  approvalId: string;
  toolCallId: string;
  toolName: string;
  serverName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  status: OrrenToolApprovalStatus;
  scope?: OrrenToolApprovalScope;
  reason?: string;
  resolution?: OrrenToolApprovalResolution;
  className?: string;
}

function parseDisplayTool(
  toolName: string,
  explicitServer?: string
): { server: string | null; tool: string } {
  const match = /^mcp__(.+?)__(.+)$/.exec(toolName);
  if (match) {
    return { server: explicitServer || match[1]!, tool: match[2]! };
  }
  return { server: explicitServer ?? null, tool: toolName };
}

function formatJsonBlock(value?: string | Record<string, unknown>): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "";
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return trimmed;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function scopeBadgeLabel(scope?: OrrenToolApprovalScope): string {
  if (scope === "always") return "Always";
  if (scope === "session") return "This session";
  if (scope === "once") return "Once";
  return "";
}

export function OrrenToolApprovalCard({
  approvalId,
  toolName,
  serverName,
  args,
  result,
  isError = false,
  done = false,
  status,
  scope,
  reason,
  className,
}: OrrenToolApprovalCardProps) {
  const {
    readOnly,
    isAnonymousUser,
    resolvingApprovalId,
    resolveToolApproval,
    agentNamesById,
    formatToolCall,
  } = useOrren();

  const [showReasonBox, setShowReasonBox] = useState(false);
  const [denyReason, setDenyReason] = useState("");
  const [argsOpen, setArgsOpen] = useState(true);
  const [outputOpen, setOutputOpen] = useState(true);

  const isPending = status === "pending";
  const isApproved = status === "approved";
  const isDenied = status === "denied";
  const isCancelled = status === "cancelled";
  const isSubmitting = resolvingApprovalId === approvalId;
  const isExecuting = isApproved && !done && result === undefined;

  const { server, tool } = useMemo(
    () => parseDisplayTool(toolName, serverName),
    [toolName, serverName]
  );
  const displayStatus: OrrenToolCallDisplayStatus = isPending
    ? "pending"
    : isExecuting
      ? "running"
      : isDenied
        ? "denied"
        : isError
          ? "error"
          : "complete";
  const formatted = useMemo(
    () =>
      formatToolCallDisplay(
        {
          toolName,
          mcpServerName: serverName ?? server ?? undefined,
          args,
          result,
          status: displayStatus,
          agentNamesById,
        },
        formatToolCall
      ),
    [
      toolName,
      serverName,
      server,
      args,
      result,
      displayStatus,
      agentNamesById,
      formatToolCall,
    ]
  );
  const formattedArgs = useMemo(() => formatJsonBlock(args), [args]);
  const formattedResult = useMemo(() => formatJsonBlock(result), [result]);

  const statusPillText = isPending
    ? "Approval required"
    : isExecuting
      ? "Running tool…"
      : isApproved
        ? `Approved${scope ? ` · ${scopeBadgeLabel(scope)}` : ""}`
        : isDenied
          ? `Denied${scope === "session" ? " · Session" : ""}`
          : "Cancelled";

  const handleDecision = async (
    decision: "approve" | "deny",
    chosenScope: OrrenToolApprovalScope
  ) => {
    if (readOnly || isSubmitting || !isPending) return;
    await resolveToolApproval(approvalId, {
      decision,
      scope: chosenScope,
      reason:
        decision === "deny" && denyReason.trim()
          ? denyReason.trim()
          : undefined,
    });
  };

  return (
    <div
      className={cn(
        "orren-approval-card",
        isPending && "orren-approval-card-pending",
        isApproved && !isError && "orren-approval-card-approved",
        (isDenied || (isApproved && isError)) && "orren-approval-card-denied",
        isCancelled && "orren-approval-card-cancelled",
        className
      )}
    >
      <div className="orren-approval-header">
        <div className="orren-approval-icon">
          {isPending ? (
            <ShieldAlert size={15} />
          ) : isExecuting ? (
            <Loader2 size={15} className="orren-spin" />
          ) : isApproved && !isError ? (
            <ShieldCheck size={15} />
          ) : isApproved && isError ? (
            <AlertCircle size={15} />
          ) : (
            <ShieldOff size={15} />
          )}
        </div>

        <div className="orren-approval-heading">
          <div className="orren-approval-title-row">
            <span
              className="orren-approval-tool"
              title={formatted.rawToolName}
            >
              <span>{formatted.action}</span>
              {formatted.detail && (
                <span className="orren-tool-detail">: {formatted.detail}</span>
              )}
              {formatted.serverLabel && (
                <span className="orren-tool-server">
                  {" "}
                  · {formatted.serverLabel}
                </span>
              )}
            </span>
            <span
              className={cn(
                "orren-approval-pill",
                isPending && "orren-approval-pill-pending",
                isApproved && !isError && "orren-approval-pill-approved",
                (isDenied || (isApproved && isError)) &&
                  "orren-approval-pill-denied",
                isCancelled && "orren-approval-pill-cancelled"
              )}
            >
              {statusPillText}
            </span>
          </div>
          {isPending && (
            <div className="orren-approval-subtitle">
              Review the input parameters below before allowing{" "}
              <code className="orren-tool-raw-id">
                {server ? `${server} / ${tool}` : formatted.rawToolName}
              </code>
              .
            </div>
          )}
          {isDenied && reason && (
            <div className="orren-approval-subtitle">
              Reason sent to agent: &ldquo;{reason}&rdquo;
            </div>
          )}
        </div>
      </div>

      {/* Tool Input Arguments */}
      <div className="orren-approval-section">
        <button
          type="button"
          className="orren-approval-section-toggle"
          onClick={() => setArgsOpen((v) => !v)}
        >
          {argsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>Input</span>
        </button>
        {argsOpen && (
          <pre className="orren-approval-pre">
            {formattedArgs || "{}"}
          </pre>
        )}
      </div>

      {/* Pending Action Bar */}
      {isPending && !readOnly && (
        <div className="orren-approval-controls">
          {showReasonBox && (
            <div className="orren-approval-reason-row">
              <input
                type="text"
                value={denyReason}
                onChange={(e) => setDenyReason(e.target.value)}
                placeholder="Optional note explaining why you denied this call (sent to agent)…"
                className="orren-approval-reason-input"
                disabled={isSubmitting}
              />
            </div>
          )}

          <div className="orren-approval-btn-row">
            <div className="orren-approval-btn-group">
              <button
                type="button"
                className="orren-approval-btn orren-approval-btn-primary"
                disabled={isSubmitting}
                onClick={() => void handleDecision("approve", "once")}
              >
                {isSubmitting ? (
                  <Loader2 size={12} className="orren-spin" />
                ) : (
                  <Check size={12} />
                )}
                <span>Allow once</span>
              </button>
              <button
                type="button"
                className="orren-approval-btn orren-approval-btn-secondary"
                disabled={isSubmitting}
                onClick={() => void handleDecision("approve", "session")}
              >
                <span>Allow for session</span>
              </button>
              {!isAnonymousUser && (
                <button
                  type="button"
                  className="orren-approval-btn orren-approval-btn-secondary"
                  disabled={isSubmitting}
                  onClick={() => void handleDecision("approve", "always")}
                >
                  <span>Allow always</span>
                </button>
              )}
            </div>

            <div className="orren-approval-btn-group">
              <button
                type="button"
                className="orren-approval-btn orren-approval-btn-danger"
                disabled={isSubmitting}
                onClick={() => void handleDecision("deny", "once")}
              >
                <Ban size={12} />
                <span>Deny</span>
              </button>
              <button
                type="button"
                className="orren-approval-btn orren-approval-btn-ghost-danger"
                disabled={isSubmitting}
                onClick={() => void handleDecision("deny", "session")}
              >
                <span>Deny for session</span>
              </button>
              <button
                type="button"
                className="orren-approval-btn orren-approval-btn-ghost"
                disabled={isSubmitting}
                onClick={() => setShowReasonBox((v) => !v)}
                title="Add optional reason for denying"
              >
                <MessageSquare size={12} />
                <span>{showReasonBox ? "Hide note" : "Add note"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Executing Indicator */}
      {isExecuting && (
        <div className="orren-approval-executing">
          <Loader2 size={13} className="orren-spin" />
          <span>Executing approved tool call…</span>
        </div>
      )}

      {/* Tool Output / Result */}
      {!isPending && formattedResult && (
        <div className="orren-approval-section">
          <button
            type="button"
            className="orren-approval-section-toggle"
            onClick={() => setOutputOpen((v) => !v)}
          >
            {outputOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>
              {isDenied
                ? "Denial Notice Sent to Agent"
                : isError
                  ? "Error Output"
                  : "Output"}
            </span>
            {!isDenied && !isError && (
              <CheckCircle2 size={11} className="orren-tool-icon-ok" />
            )}
          </button>
          {outputOpen && (
            <pre
              className={cn(
                "orren-approval-pre",
                (isError || isDenied) && "orren-approval-pre-error"
              )}
            >
              {formattedResult}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
