"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, Waypoints } from "lucide-react";
import { formatTokens } from "../../../lib/utils";
import { formatToolCallDisplay } from "../../../lib/format-tool-call";
import { useOptionalOrren } from "../../../context/orren-provider";
import type {
  OrrenHandoffMeta,
  OrrenNestedSubagentStep,
  OrrenToolCallDescriptor,
} from "./message-item-types";

function parseSubagentArgs(
  args?: string | Record<string, unknown>
): Record<string, unknown> {
  if (!args) return {};
  if (typeof args !== "string") return args;
  try {
    return JSON.parse(args) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function SubagentNestedStepRow({ step }: { step: OrrenNestedSubagentStep }) {
  const orrenCtx = useOptionalOrren();
  const nestedFormatted =
    step.kind === "tool_call" && step.toolName
      ? formatToolCallDisplay(
          {
            toolName: step.toolName,
            args: step.args,
            result: step.result,
            status: step.isError ? "error" : "complete",
            agentNamesById: orrenCtx?.agentNamesById,
          },
          orrenCtx?.formatToolCall
        )
      : null;

  return (
    <details
      style={{
        border: "1px solid var(--orren-border, rgba(128,128,128,0.2))",
        borderRadius: "6px",
        padding: "4px 8px",
      }}
    >
      <summary
        style={{ cursor: "pointer", fontSize: "11px" }}
        title={nestedFormatted?.rawToolName}
      >
        {step.kind === "thinking"
          ? "Reasoning"
          : nestedFormatted?.label || step.toolName || "Tool call"}
      </summary>
      {nestedFormatted && (
        <div
          style={{
            fontSize: "10.5px",
            opacity: 0.65,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            marginTop: "4px",
          }}
        >
          {nestedFormatted.rawToolName}
        </div>
      )}
      {step.args && (
        <pre style={{ fontSize: "11px", overflowX: "auto", margin: "4px 0" }}>
          {step.args}
        </pre>
      )}
      {(step.result || step.content) && (
        <pre
          style={{
            fontSize: "11px",
            overflowX: "auto",
            margin: "4px 0",
            whiteSpace: "pre-wrap",
          }}
        >
          {step.result || step.content}
        </pre>
      )}
    </details>
  );
}

export function OrrenSubagentTraceCard({
  tool,
}: {
  tool: OrrenToolCallDescriptor;
}) {
  const [open, setOpen] = useState(Boolean(tool.isError));
  const parsedArgs = parseSubagentArgs(tool.args);
  const taskText =
    typeof parsedArgs.task === "string" ? parsedArgs.task : undefined;
  const specialistLabel =
    tool.delegatedAgentName ||
    tool.subagentAlias ||
    (typeof parsedArgs.agent === "string" ? parsedArgs.agent : "Subagent");
  const nestedCount = (tool.nestedSteps ?? []).filter(
    (st) => st.kind === "tool_call"
  ).length;

  const metaParts = [
    nestedCount > 0 ? `${nestedCount} tool${nestedCount === 1 ? "" : "s"}` : null,
    tool.durationMs ? `${(tool.durationMs / 1000).toFixed(1)}s` : null,
    tool.delegatedTokens ? `${formatTokens(tool.delegatedTokens)} tok` : null,
    typeof tool.delegatedCostUsd === "number" && tool.delegatedCostUsd > 0
      ? `$${tool.delegatedCostUsd.toFixed(4)}`
      : null,
    tool.isError ? "Error" : tool.done === false ? "Running…" : null,
  ].filter(Boolean);

  return (
    <div
      className="orren-tool-card"
      data-slot="subagent-trace"
      data-error={tool.isError ? "true" : undefined}
    >
      <button
        type="button"
        className="orren-tool-card-header"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          width: "100%",
          textAlign: "left",
          background: "transparent",
          border: 0,
          padding: "6px 10px",
          cursor: "pointer",
          fontSize: "12px",
        }}
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <Waypoints size={13} />
        <span style={{ fontWeight: 600 }}>{specialistLabel}</span>
        {tool.delegatedVersionNumber !== undefined && (
          <span style={{ opacity: 0.7 }}>v{tool.delegatedVersionNumber}</span>
        )}
        {tool.delegatedModel && (
          <span style={{ opacity: 0.65, fontSize: "11px" }}>
            · {tool.delegatedModel}
          </span>
        )}
        <span style={{ marginLeft: "auto", opacity: 0.7, fontSize: "11px" }}>
          {metaParts.join(" · ")}
        </span>
      </button>
      {open && (
        <div
          style={{
            padding: "8px 10px 10px",
            borderTop: "1px solid var(--orren-border, rgba(128,128,128,0.2))",
            fontSize: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {taskText && (
            <div>
              <div style={{ fontSize: "11px", opacity: 0.65, marginBottom: "2px" }}>
                Task
              </div>
              <div style={{ whiteSpace: "pre-wrap" }}>{taskText}</div>
            </div>
          )}
          {tool.nestedSteps && tool.nestedSteps.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <div style={{ fontSize: "11px", opacity: 0.65 }}>
                Subagent steps ({tool.nestedSteps.length})
              </div>
              {tool.nestedSteps.map((st) => (
                <SubagentNestedStepRow key={st.id} step={st} />
              ))}
            </div>
          )}
          {tool.result && (
            <div>
              <div style={{ fontSize: "11px", opacity: 0.65, marginBottom: "2px" }}>
                Returned output
              </div>
              <pre
                style={{
                  fontSize: "11px",
                  overflowX: "auto",
                  whiteSpace: "pre-wrap",
                  margin: 0,
                }}
              >
                {tool.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SubagentHandoffPill({
  handoffMeta,
  subagentDisplay,
}: {
  handoffMeta: OrrenHandoffMeta;
  subagentDisplay: "hidden" | "badge" | "detailed";
}) {
  return (
    <div
      data-slot="subagent-handoff-pill"
      title={
        subagentDisplay === "detailed"
          ? handoffMeta.reason || undefined
          : undefined
      }
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "5px",
        fontSize: "11px",
        opacity: 0.82,
        padding: "2px 8px",
        marginBottom: "6px",
        borderRadius: "999px",
        border: "1px solid var(--orren-border, rgba(128,128,128,0.25))",
      }}
    >
      <Waypoints size={11} />
      <span>
        {subagentDisplay === "detailed"
          ? `Routed to ${handoffMeta.agentName}`
          : `Handled by ${handoffMeta.agentName}`}
      </span>
      {subagentDisplay === "detailed" &&
        handoffMeta.versionNumber !== undefined && (
          <span style={{ opacity: 0.7 }}>· v{handoffMeta.versionNumber}</span>
        )}
      {subagentDisplay === "detailed" && handoffMeta.model && (
        <span style={{ opacity: 0.7 }}>· {handoffMeta.model}</span>
      )}
      {subagentDisplay === "detailed" && handoffMeta.reason && (
        <span style={{ opacity: 0.65 }}>— {handoffMeta.reason}</span>
      )}
    </div>
  );
}
