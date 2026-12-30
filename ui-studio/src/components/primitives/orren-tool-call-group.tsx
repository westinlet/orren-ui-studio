"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { isDeniedToolApproval } from "@westinlet/orren-core";
import type { OrrenToolCallsDisplay } from "../../types";
import { useOptionalOrren } from "../../context/orren-provider";
import {
  computeToolGroupDurationMs,
  formatToolCallDisplay,
  formatToolGroupSummary,
  formatToolWorkDuration,
  type OrrenToolCallDisplayStatus,
} from "../../lib/format-tool-call";
import { cn } from "../../lib/utils";
import { OrrenToolCallCard } from "./orren-tool-call-card";
import type { OrrenToolCallDescriptor } from "./orren-message-item";

export interface OrrenToolCallGroupProps {
  tools: OrrenToolCallDescriptor[];
  display: OrrenToolCallsDisplay;
  /** Explicit tool activity override. Omit to follow the individual calls, independent of turn streaming. */
  isActive?: boolean;
  /** Optional custom tool call renderer (applied inside expanded group when display === "detailed"). */
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
  className?: string;
}

function formatToolGroupLiveCounter(count: number, durationMs: number): string {
  const toolWord = count === 1 ? "tool" : "tools";
  const elapsed = formatToolWorkDuration(durationMs);
  if (elapsed && elapsed !== "<1s") {
    return `${count} ${toolWord} · ${elapsed}`;
  }
  return `${count} ${toolWord}`;
}

interface ToolGroupExpandedListProps {
  tools: OrrenToolCallDescriptor[];
  display: OrrenToolCallsDisplay;
  renderToolCall?: (tool: OrrenToolCallDescriptor) => React.ReactNode;
}

function ToolGroupExpandedList({
  tools,
  display,
  renderToolCall,
}: ToolGroupExpandedListProps) {
  return (
    <div className="orren-tool-group-list">
      {tools.map((tool) => {
        if (renderToolCall && display === "detailed") {
          const custom = renderToolCall(tool);
          if (custom !== undefined && custom !== null) {
            return (
              <React.Fragment key={tool.toolCallId}>{custom}</React.Fragment>
            );
          }
        }
        return (
          <OrrenToolCallCard
            key={tool.toolCallId}
            toolName={tool.toolName}
            mcpServerName={tool.mcpServerName}
            args={tool.args}
            result={tool.result}
            isError={tool.isError}
            done={tool.done ?? true}
            approvalStatus={tool.approvalStatus}
            approvalScope={tool.approvalScope}
            approvalReason={tool.approvalReason}
            approvalResolution={tool.approvalResolution}
            display={display}
          />
        );
      })}
    </div>
  );
}

export function OrrenToolCallGroup({
  tools,
  display,
  isActive = false,
  renderToolCall,
  className,
}: OrrenToolCallGroupProps) {
  const [expanded, setExpanded] = useState(false);
  const orrenCtx = useOptionalOrren();

  const hasRunningTool = tools.some((t) => t.done === false);
  const isWorking = isActive || hasRunningTool;

  // Live 1s elapsed timer only while actively working
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isWorking) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isWorking]);

  // Identify the active tool to showcase in the live ticker:
  // prefer the latest running tool, falling back to the most recent tool in the group.
  const featuredTool = useMemo(() => {
    for (let i = tools.length - 1; i >= 0; i--) {
      if (tools[i]?.done === false) return tools[i]!;
    }
    return tools[tools.length - 1];
  }, [tools]);

  const featuredFormatted = useMemo(() => {
    if (!featuredTool) return null;
    const isDenied = isDeniedToolApproval(featuredTool);
    const status: OrrenToolCallDisplayStatus =
      featuredTool.done === false
        ? "running"
        : isDenied
          ? "denied"
          : featuredTool.isError
            ? "error"
            : "complete";
    return formatToolCallDisplay(
      {
        toolName: featuredTool.toolName,
        mcpServerName: featuredTool.mcpServerName,
        args: featuredTool.args,
        result: featuredTool.result,
        status,
        agentNamesById: orrenCtx?.agentNamesById,
      },
      orrenCtx?.formatToolCall
    );
  }, [featuredTool, orrenCtx?.agentNamesById, orrenCtx?.formatToolCall]);

  const errorCount = useMemo(
    () =>
      tools.reduce(
        (acc, t) => acc + (t.isError || isDeniedToolApproval(t) ? 1 : 0),
        0
      ),
    [tools]
  );

  const durationMs = useMemo(
    () => computeToolGroupDurationMs(tools, isWorking ? nowMs : undefined),
    [tools, isWorking, nowMs]
  );

  if (display === "hidden" || tools.length === 0) return null;

  const settledSummary = formatToolGroupSummary({
    count: tools.length,
    durationMs,
    errorCount,
  });

  const liveCounter = formatToolGroupLiveCounter(tools.length, durationMs);

  // Changing this key triggers the crisp slide/dissolve ticker animation on each tool transition
  // and again when morphing to the settled "Worked for X (N tools)" summary.
  const tickerKey = isWorking
    ? `live:${featuredTool?.toolCallId ?? "none"}:${featuredFormatted?.action ?? ""}`
    : `settled:${tools.length}:${errorCount}`;

  return (
    <div
      data-slot="tool-call-group"
      data-state={isWorking ? "working" : "settled"}
      data-expanded={expanded ? "true" : "false"}
      className={cn(
        "orren-tool-group",
        isWorking && "orren-tool-group-working",
        !isWorking && errorCount > 0 && "orren-tool-group-has-error",
        expanded && "orren-tool-group-expanded",
        className
      )}
    >
      <button
        type="button"
        className="orren-tool-group-header"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className="orren-tool-group-left">
          <span className="orren-tool-group-icon" aria-hidden="true">
            {isWorking ? (
              <Loader2 size={13} className="orren-spin orren-tool-icon-primary" />
            ) : errorCount > 0 ? (
              <AlertCircle size={13} className="orren-tool-icon-error" />
            ) : (
              <CheckCircle2 size={13} className="orren-tool-icon-ok" />
            )}
          </span>
          <span
            className="orren-tool-group-ticker"
            aria-live={isWorking ? "polite" : undefined}
          >
            <span
              key={tickerKey}
              className="orren-tool-group-ticker-item"
              title={isWorking ? featuredFormatted?.rawToolName : settledSummary}
            >
              {isWorking && featuredFormatted ? (
                <>
                  <span className="orren-tool-action">
                    {featuredFormatted.action}
                  </span>
                  {featuredFormatted.detail && (
                    <span className="orren-tool-detail">
                      : {featuredFormatted.detail}
                    </span>
                  )}
                  {featuredFormatted.serverLabel && (
                    <span className="orren-tool-server">
                      {" "}
                      · {featuredFormatted.serverLabel}
                    </span>
                  )}
                </>
              ) : (
                <span className="orren-tool-group-summary">{settledSummary}</span>
              )}
            </span>
          </span>
        </span>
        <span className="orren-tool-group-right">
          {isWorking && (
            <span className="orren-tool-group-counter">{liveCounter}</span>
          )}
          <ChevronRight
            size={13}
            className={cn(
              "orren-tool-group-chevron",
              expanded && "orren-tool-group-chevron-open"
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      <div
        className={cn(
          "orren-tool-group-body-wrap",
          expanded && "orren-tool-group-body-wrap-open"
        )}
        aria-hidden={!expanded}
      >
        <div className="orren-tool-group-body">
          {expanded && (
            <ToolGroupExpandedList
              tools={tools}
              display={display}
              renderToolCall={renderToolCall}
            />
          )}
        </div>
      </div>
    </div>
  );
}
