"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
} from "lucide-react";
import type {
  OrrenToolApprovalResolution,
  OrrenToolCallsDisplay,
} from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenToolCallCardProps {
  toolName: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  approvalResolution?: OrrenToolApprovalResolution;
  display: OrrenToolCallsDisplay;
  className?: string;
}

function autoResolutionBadge(
  resolution?: OrrenToolApprovalResolution
): { label: string; isDenied: boolean } | null {
  if (resolution === "auto_approved_session") {
    return { label: "Auto-approved (Session)", isDenied: false };
  }
  if (resolution === "auto_approved_always") {
    return { label: "Auto-approved (Always)", isDenied: false };
  }
  if (resolution === "auto_denied_session") {
    return { label: "Auto-denied (Session)", isDenied: true };
  }
  return null;
}

function formatJsonPreview(value?: string | Record<string, unknown>): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function OrrenToolCallCard({
  toolName,
  args,
  result,
  isError = false,
  done = true,
  approvalResolution,
  display,
  className,
}: OrrenToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);

  if (display === "hidden") return null;

  const isDetailed = display === "detailed";
  const argsText = isDetailed && expanded ? formatJsonPreview(args) : "";
  const resultText = isDetailed && expanded ? formatJsonPreview(result) : "";
  const autoBadge = autoResolutionBadge(approvalResolution);
  const failed = isError || autoBadge?.isDenied;

  return (
    <div
      className={cn(
        "orren-tool-card",
        failed && "orren-tool-card-error",
        className
      )}
    >
      <button
        type="button"
        className="orren-tool-header"
        onClick={() => isDetailed && setExpanded((v) => !v)}
        aria-expanded={isDetailed ? expanded : undefined}
        disabled={!isDetailed}
      >
        <span className="orren-tool-left">
          {!done ? (
            <Loader2 size={13} className="orren-spin orren-tool-icon-primary" />
          ) : failed ? (
            <AlertCircle size={13} className="orren-tool-icon-error" />
          ) : (
            <CheckCircle2 size={13} className="orren-tool-icon-ok" />
          )}
          <span className="orren-tool-name" title={toolName}>{toolName}</span>
        </span>
        <span className="orren-tool-right">
          {autoBadge && (
            <span
              className={cn(
                "orren-auto-approval-pill",
                autoBadge.isDenied && "orren-auto-approval-pill-denied"
              )}
            >
              {autoBadge.label}
            </span>
          )}
          <span className="orren-tool-status">
            {!done ? "Running" : autoBadge?.isDenied ? "Denied" : isError ? "Failed" : "Complete"}
          </span>
          {isDetailed &&
            (expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
        </span>
      </button>

      {isDetailed && expanded && (
        <div className="orren-tool-details">
          {!argsText && !resultText && (
            <span>{done ? "No input or output recorded." : "Waiting for output…"}</span>
          )}
          {argsText && (
            <div className="orren-tool-section">
              <div className="orren-tool-label">Arguments</div>
              <pre className="orren-tool-pre">{argsText}</pre>
            </div>
          )}
          {resultText && (
            <div className="orren-tool-section">
              <div className="orren-tool-label">
                {isError ? "Error Output" : "Result"}
              </div>
              <pre className="orren-tool-pre">{resultText}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
