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
  OrrenMcpAccountSummary,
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
  mcpAccountId?: string | null;
  mcpAccountLabel?: string | null;
  availableAccounts?: OrrenMcpAccountSummary[];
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

interface ApprovalHeaderProps {
  isPending: boolean;
  isExecuting: boolean;
  isApproved: boolean;
  isDenied: boolean;
  isCancelled: boolean;
  isError: boolean;
  statusPillText: string;
  server: string | null;
  tool: string;
  reason?: string;
  formatted: ReturnType<typeof formatToolCallDisplay>;
}

function ApprovalCardHeader({
  isPending,
  isExecuting,
  isApproved,
  isDenied,
  isCancelled,
  isError,
  statusPillText,
  server,
  tool,
  reason,
  formatted,
}: ApprovalHeaderProps) {
  return (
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
          <span className="orren-approval-tool" title={formatted.rawToolName}>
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
  );
}

interface ApprovalPendingControlsProps {
  showReasonBox: boolean;
  denyReason: string;
  isSubmitting: boolean;
  isAnonymousUser: boolean;
  onChangeDenyReason: (value: string) => void;
  onToggleReasonBox: () => void;
  onDecision: (
    decision: "approve" | "deny",
    chosenScope: OrrenToolApprovalScope
  ) => void;
}

function ApprovalPendingControls({
  showReasonBox,
  denyReason,
  isSubmitting,
  isAnonymousUser,
  onChangeDenyReason,
  onToggleReasonBox,
  onDecision,
}: ApprovalPendingControlsProps) {
  return (
    <div className="orren-approval-controls">
      {showReasonBox && (
        <div className="orren-approval-reason-row">
          <input
            type="text"
            value={denyReason}
            onChange={(e) => onChangeDenyReason(e.target.value)}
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
            onClick={() => onDecision("approve", "once")}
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
            onClick={() => onDecision("approve", "session")}
          >
            <span>Allow for session</span>
          </button>
          {!isAnonymousUser && (
            <button
              type="button"
              className="orren-approval-btn orren-approval-btn-secondary"
              disabled={isSubmitting}
              onClick={() => onDecision("approve", "always")}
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
            onClick={() => onDecision("deny", "once")}
          >
            <Ban size={12} />
            <span>Deny</span>
          </button>
          <button
            type="button"
            className="orren-approval-btn orren-approval-btn-ghost-danger"
            disabled={isSubmitting}
            onClick={() => onDecision("deny", "session")}
          >
            <span>Deny for session</span>
          </button>
          <button
            type="button"
            className="orren-approval-btn orren-approval-btn-ghost"
            disabled={isSubmitting}
            onClick={onToggleReasonBox}
            title="Add optional reason for denying"
          >
            <MessageSquare size={12} />
            <span>{showReasonBox ? "Hide note" : "Add note"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ApprovalCollapsibleSection({
  open,
  onToggle,
  label,
  trailingIcon,
  content,
  isErrorStyle = false,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  trailingIcon?: React.ReactNode;
  content: string;
  isErrorStyle?: boolean;
}) {
  return (
    <div className="orren-approval-section">
      <button
        type="button"
        className="orren-approval-section-toggle"
        onClick={onToggle}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span>{label}</span>
        {trailingIcon}
      </button>
      {open && (
        <pre
          className={cn(
            "orren-approval-pre",
            isErrorStyle && "orren-approval-pre-error"
          )}
        >
          {content}
        </pre>
      )}
    </div>
  );
}

function ApprovalAccountRow({
  isPending,
  readOnly,
  isSubmitting,
  accountLabel,
  selectedAccountId,
  availableAccounts,
  onSelectAccountId,
}: {
  isPending: boolean;
  readOnly: boolean;
  isSubmitting: boolean;
  accountLabel: string | null;
  selectedAccountId: string;
  availableAccounts: OrrenMcpAccountSummary[];
  onSelectAccountId: (accountId: string) => void;
}) {
  const canSwitch = isPending && !readOnly && availableAccounts.length >= 2;
  if (!canSwitch && !accountLabel) return null;
  return (
    <div
      className="orren-approval-account-row"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        padding: "6px 10px",
        fontSize: "12px",
        borderBottom: "1px solid var(--orren-border, rgba(128,128,128,0.18))",
      }}
    >
      <span style={{ opacity: 0.75, fontWeight: 500 }}>Account</span>
      {canSwitch ? (
        <select
          aria-label="Account"
          data-testid="orren-approval-account-select"
          value={selectedAccountId}
          disabled={isSubmitting}
          onChange={(e) => onSelectAccountId(e.target.value)}
          style={{
            fontSize: "12px",
            padding: "3px 8px",
            borderRadius: "6px",
            border: "1px solid var(--orren-border, rgba(128,128,128,0.3))",
            background: "transparent",
            color: "inherit",
            maxWidth: "240px",
          }}
        >
          {availableAccounts.map((acct) => (
            <option
              key={acct.accountId}
              value={acct.accountId}
              disabled={acct.status === "expired"}
            >
              {acct.label}
              {acct.status === "expired" ? " (Expired)" : ""}
            </option>
          ))}
        </select>
      ) : (
        <span
          style={{ fontWeight: 500 }}
          data-testid="orren-approval-account-label"
        >
          {accountLabel}
        </span>
      )}
    </div>
  );
}

function useApprovalAccountSelection(params: {
  approvalId: string;
  mcpAccountId?: string | null;
  mcpAccountLabel?: string | null;
  availableAccounts?: OrrenMcpAccountSummary[];
  pendingApprovals: Array<{
    approvalId: string;
    mcpAccountId?: string | null;
    mcpAccountLabel?: string | null;
    overrideMcpAccountId?: string | null;
    overrideMcpAccountLabel?: string | null;
    availableAccounts?: OrrenMcpAccountSummary[];
  }>;
}) {
  const pendingRecord = useMemo(
    () =>
      params.pendingApprovals.find((a) => a.approvalId === params.approvalId) ??
      null,
    [params.pendingApprovals, params.approvalId]
  );
  const resolvedAccounts = useMemo(
    () => params.availableAccounts ?? pendingRecord?.availableAccounts ?? [],
    [params.availableAccounts, pendingRecord?.availableAccounts]
  );
  const initialAccountId =
    params.mcpAccountId ??
    pendingRecord?.overrideMcpAccountId ??
    pendingRecord?.mcpAccountId ??
    resolvedAccounts.find((a) => a.status === "active")?.accountId ??
    "";
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(null);
  const selectedAccountId = pickedAccountId ?? initialAccountId;
  const effectiveAccountLabel =
    resolvedAccounts.find((a) => a.accountId === selectedAccountId)?.label ??
    params.mcpAccountLabel ??
    pendingRecord?.overrideMcpAccountLabel ??
    pendingRecord?.mcpAccountLabel ??
    null;
  return {
    resolvedAccounts,
    initialAccountId,
    selectedAccountId,
    setPickedAccountId,
    effectiveAccountLabel,
  };
}

function deriveApprovalStatusPill(params: {
  isPending: boolean;
  isExecuting: boolean;
  isApproved: boolean;
  isDenied: boolean;
  scope?: OrrenToolApprovalScope;
}): string {
  if (params.isPending) return "Approval required";
  if (params.isExecuting) return "Running tool…";
  if (params.isApproved) {
    return `Approved${params.scope ? ` · ${scopeBadgeLabel(params.scope)}` : ""}`;
  }
  if (params.isDenied) {
    return `Denied${params.scope === "session" ? " · Session" : ""}`;
  }
  return "Cancelled";
}

function ApprovalResultSection({
  isPending,
  isExecuting,
  isDenied,
  isError,
  formattedResult,
  outputOpen,
  onToggleOutput,
}: {
  isPending: boolean;
  isExecuting: boolean;
  isDenied: boolean;
  isError: boolean;
  formattedResult: string;
  outputOpen: boolean;
  onToggleOutput: () => void;
}) {
  return (
    <>
      {isExecuting && (
        <div className="orren-approval-executing">
          <Loader2 size={13} className="orren-spin" />
          <span>Executing approved tool call…</span>
        </div>
      )}
      {!isPending && formattedResult && (
        <ApprovalCollapsibleSection
          open={outputOpen}
          onToggle={onToggleOutput}
          label={
            isDenied
              ? "Denial Notice Sent to Agent"
              : isError
                ? "Error Output"
                : "Output"
          }
          trailingIcon={
            !isDenied && !isError ? (
              <CheckCircle2 size={11} className="orren-tool-icon-ok" />
            ) : undefined
          }
          content={formattedResult}
          isErrorStyle={isError || isDenied}
        />
      )}
    </>
  );
}

export function OrrenToolApprovalCard({
  approvalId,
  toolName,
  serverName,
  mcpAccountId,
  mcpAccountLabel,
  availableAccounts,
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
    pendingApprovals,
    resolvingApprovalId,
    resolveToolApproval,
    agentNamesById,
    formatToolCall,
  } = useOrren();

  const {
    resolvedAccounts,
    initialAccountId,
    selectedAccountId,
    setPickedAccountId,
    effectiveAccountLabel,
  } = useApprovalAccountSelection({
    approvalId,
    mcpAccountId,
    mcpAccountLabel,
    availableAccounts,
    pendingApprovals,
  });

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

  const statusPillText = deriveApprovalStatusPill({
    isPending,
    isExecuting,
    isApproved,
    isDenied,
    scope,
  });

  const handleDecision = async (
    decision: "approve" | "deny",
    chosenScope: OrrenToolApprovalScope
  ) => {
    if (readOnly || isSubmitting || !isPending) return;
    const overrideAccountId =
      decision === "approve" &&
      selectedAccountId &&
      selectedAccountId !== initialAccountId
        ? selectedAccountId
        : undefined;
    await resolveToolApproval(approvalId, {
      decision,
      scope: chosenScope,
      reason:
        decision === "deny" && denyReason.trim()
          ? denyReason.trim()
          : undefined,
      overrideAccountId,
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
      <ApprovalCardHeader
        isPending={isPending}
        isExecuting={isExecuting}
        isApproved={isApproved}
        isDenied={isDenied}
        isCancelled={isCancelled}
        isError={isError}
        statusPillText={statusPillText}
        server={server}
        tool={tool}
        reason={reason}
        formatted={formatted}
      />

      <ApprovalAccountRow
        isPending={isPending}
        readOnly={readOnly}
        isSubmitting={isSubmitting}
        accountLabel={effectiveAccountLabel}
        selectedAccountId={selectedAccountId}
        availableAccounts={resolvedAccounts}
        onSelectAccountId={setPickedAccountId}
      />

      {/* Tool Input Arguments */}
      <ApprovalCollapsibleSection
        open={argsOpen}
        onToggle={() => setArgsOpen((v) => !v)}
        label="Input"
        content={formattedArgs || "{}"}
      />

      {/* Pending Action Bar */}
      {isPending && !readOnly && (
        <ApprovalPendingControls
          showReasonBox={showReasonBox}
          denyReason={denyReason}
          isSubmitting={isSubmitting}
          isAnonymousUser={isAnonymousUser}
          onChangeDenyReason={setDenyReason}
          onToggleReasonBox={() => setShowReasonBox((v) => !v)}
          onDecision={(decision, chosenScope) =>
            void handleDecision(decision, chosenScope)
          }
        />
      )}

      <ApprovalResultSection
        isPending={isPending}
        isExecuting={isExecuting}
        isDenied={isDenied}
        isError={isError}
        formattedResult={formattedResult}
        outputOpen={outputOpen}
        onToggleOutput={() => setOutputOpen((v) => !v)}
      />
    </div>
  );
}
