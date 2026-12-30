"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  FilePenLine,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Monitor,
  Plug,
  Rocket,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import { deriveToolApprovalBadge } from "@westinlet/orren-core";
import type {
  OrrenToolApprovalResolution,
  OrrenToolApprovalScope,
  OrrenToolApprovalStatus,
  OrrenToolCallsDisplay,
} from "../../types";
import { useOptionalOrren } from "../../context/orren-provider";
import {
  formatToolCallDisplay,
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallFormatter,
  type OrrenToolCallIconKind,
} from "../../lib/format-tool-call";
import { cn } from "../../lib/utils";

export interface OrrenToolCallCardProps {
  toolName: string;
  mcpServerName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  display: OrrenToolCallsDisplay;
  agentNamesById?: Record<string, string>;
  formatToolCall?: OrrenToolCallFormatter;
  className?: string;
}

interface ParsedWebSearchResult {
  type: "orren_web_search";
  query?: string;
  resultCount?: number;
  results?: Array<{
    title?: string;
    url?: string;
    domain?: string;
    publishedDate?: string;
    highlights?: string[];
  }>;
}

interface ParsedWebFetchResult {
  type: "orren_web_fetch";
  url?: string;
  finalUrl?: string;
  domain?: string;
  status?: number;
  title?: string;
  charCount?: number;
  truncated?: boolean;
  requiresBrowserHint?: string;
  content?: string;
}

interface ParsedWebBrowseResult {
  type: "orren_web_browse";
  mode?: "read_only" | "interactive";
  backend?: "cloud" | "computer";
  goal?: string;
  completed?: boolean;
  summary?: string;
  extractedText?: string;
  finalUrl?: string;
  finalTitle?: string;
  visitedUrls?: string[];
  stepsTaken?: number;
  actions?: Array<{
    step?: number;
    action?: string;
    target?: string;
    url?: string;
    note?: string;
  }>;
}

type ParsedWebResult =
  | ParsedWebSearchResult
  | ParsedWebFetchResult
  | ParsedWebBrowseResult;

function isSafeHttpUrl(raw?: string): raw is string {
  if (!raw || typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function tryParseWebResult(
  toolName: string,
  result?: string
): ParsedWebResult | null {
  if (!result || typeof result !== "string") return null;
  if (
    toolName !== "web_search" &&
    toolName !== "web_fetch" &&
    toolName !== "web_browse" &&
    toolName !== "web_browse_interact"
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(result) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      parsed.type === "orren_web_search" ||
      parsed.type === "orren_web_fetch" ||
      parsed.type === "orren_web_browse"
    ) {
      return parsed as unknown as ParsedWebResult;
    }
    return null;
  } catch {
    return null;
  }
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

function renderCategoryIcon(icon: OrrenToolCallIconKind) {
  const props = { size: 13, className: "orren-tool-icon-ok" };
  switch (icon) {
    case "search":
      return <Search {...props} />;
    case "globe":
      return <Globe {...props} />;
    case "terminal":
      return <Terminal {...props} />;
    case "file":
      return <FileText {...props} />;
    case "file-edit":
      return <FilePenLine {...props} />;
    case "folder":
      return <FolderOpen {...props} />;
    case "book":
      return <BookOpen {...props} />;
    case "brain":
      return <Brain {...props} />;
    case "image":
      return <ImageIcon {...props} />;
    case "monitor":
      return <Monitor {...props} />;
    case "bot":
      return <Bot {...props} />;
    case "branch":
      return <GitBranch {...props} />;
    case "rocket":
      return <Rocket {...props} />;
    case "shield":
      return <Shield {...props} />;
    case "plug":
      return <Plug {...props} />;
    case "sliders":
      return <SlidersHorizontal {...props} />;
    case "trash":
      return <Trash2 {...props} />;
    case "chart":
      return <BarChart3 {...props} />;
    case "database":
      return <Database {...props} />;
    case "message":
      return <MessageSquare {...props} />;
    case "sparkles":
      return <Sparkles {...props} />;
    case "wrench":
    default:
      return <Wrench {...props} />;
  }
}

function getWebHeaderMeta(webResult: ParsedWebResult | null): string | undefined {
  if (webResult?.type === "orren_web_search") {
    const count = webResult.resultCount ?? webResult.results?.length ?? 0;
    return `${count} result${count === 1 ? "" : "s"}`;
  }
  if (webResult?.type === "orren_web_browse") {
    const backendLabel =
      webResult.backend === "computer" ? "Computer" : "Cloud Browser";
    const steps = webResult.stepsTaken ?? 0;
    return `${backendLabel} · ${steps} step${steps === 1 ? "" : "s"}`;
  }
  return undefined;
}

function WebSearchResultView({ webResult }: { webResult: ParsedWebSearchResult }) {
  return (
    <div className="orren-web-result">
      {webResult.query && (
        <div className="orren-web-query">
          Query: <strong>{webResult.query}</strong>
        </div>
      )}
      {(webResult.results ?? []).length === 0 ? (
        <div className="orren-web-empty">No matching results.</div>
      ) : (
        <ul className="orren-web-list">
          {(webResult.results ?? []).map((item, idx) => (
            <li key={`${item.url ?? idx}`} className="orren-web-item">
              {isSafeHttpUrl(item.url) ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="orren-web-link"
                >
                  <span>{item.title || item.url}</span>
                  <ExternalLink size={11} />
                </a>
              ) : (
                <span className="orren-web-link">
                  {item.title || "Untitled"}
                </span>
              )}
              {item.domain && (
                <span className="orren-web-domain">{item.domain}</span>
              )}
              {item.highlights?.[0] && (
                <p className="orren-web-snippet">
                  {item.highlights[0].slice(0, 260)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WebFetchResultView({ webResult }: { webResult: ParsedWebFetchResult }) {
  return (
    <div className="orren-web-result">
      <div className="orren-web-fetch-head">
        {isSafeHttpUrl(webResult.finalUrl ?? webResult.url) ? (
          <a
            href={webResult.finalUrl ?? webResult.url}
            target="_blank"
            rel="noopener noreferrer"
            className="orren-web-link"
          >
            <span>
              {webResult.title || webResult.finalUrl || webResult.url}
            </span>
            <ExternalLink size={11} />
          </a>
        ) : (
          <span>{webResult.title || webResult.url}</span>
        )}
        {typeof webResult.charCount === "number" && (
          <span className="orren-web-domain">
            {webResult.charCount.toLocaleString()} chars
          </span>
        )}
      </div>
      {webResult.content && (
        <pre className="orren-tool-pre">{webResult.content.slice(0, 3000)}</pre>
      )}
    </div>
  );
}

function WebBrowseResultView({ webResult }: { webResult: ParsedWebBrowseResult }) {
  return (
    <div className="orren-web-result">
      {webResult.summary && (
        <div className="orren-web-summary">{webResult.summary}</div>
      )}
      {(webResult.visitedUrls ?? []).length > 0 && (
        <div className="orren-web-visited">
          {(webResult.visitedUrls ?? []).map((u, idx) =>
            isSafeHttpUrl(u) ? (
              <a
                key={`${u}-${idx}`}
                href={u}
                target="_blank"
                rel="noopener noreferrer"
                className="orren-web-chip"
                title={u}
              >
                <span>{u.replace(/^https?:\/\//i, "").slice(0, 48)}</span>
                <ExternalLink size={10} />
              </a>
            ) : null
          )}
        </div>
      )}
      {(webResult.actions ?? []).length > 0 && (
        <details className="orren-web-actions">
          <summary>Action log ({(webResult.actions ?? []).length})</summary>
          <ol className="orren-web-action-list">
            {(webResult.actions ?? []).map((a, idx) => (
              <li key={idx}>
                <code>{a.action}</code>
                {a.target ? ` ${a.target}` : ""}
                {a.note ? ` — ${a.note}` : ""}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

interface ToolCallDetailsProps {
  rawToolName: string;
  webResult: ParsedWebResult | null;
  argsText: string;
  resultText: string;
  approvalReason?: string;
  done: boolean;
  isError: boolean;
  isDenied: boolean;
}

function ToolCallDetails({
  rawToolName,
  webResult,
  argsText,
  resultText,
  approvalReason,
  done,
  isError,
  isDenied,
}: ToolCallDetailsProps) {
  return (
    <div className="orren-tool-details">
      <div className="orren-tool-raw-row">
        <span className="orren-tool-raw-label">Tool</span>
        <code className="orren-tool-raw-id">{rawToolName}</code>
      </div>
      {approvalReason && (
        <div className="orren-tool-raw-row">
          <span className="orren-tool-raw-label">Reason</span>
          <span className="orren-tool-reason-text">{approvalReason}</span>
        </div>
      )}

      {webResult?.type === "orren_web_search" && (
        <WebSearchResultView webResult={webResult} />
      )}
      {webResult?.type === "orren_web_fetch" && (
        <WebFetchResultView webResult={webResult} />
      )}
      {webResult?.type === "orren_web_browse" && (
        <WebBrowseResultView webResult={webResult} />
      )}

      {!webResult && !argsText && !resultText && (
        <span>
          {done ? "No input or output recorded." : "Waiting for output…"}
        </span>
      )}
      {!webResult && argsText && (
        <div className="orren-tool-section">
          <div className="orren-tool-label">Arguments</div>
          <pre className="orren-tool-pre">{argsText}</pre>
        </div>
      )}
      {!webResult && resultText && (
        <div className="orren-tool-section">
          <div className="orren-tool-label">
            {isDenied ? "Denial Notice" : isError ? "Error Output" : "Result"}
          </div>
          <pre className="orren-tool-pre">{resultText}</pre>
        </div>
      )}
    </div>
  );
}

export function OrrenToolCallCard({
  toolName,
  mcpServerName,
  args,
  result,
  isError = false,
  done = true,
  approvalStatus,
  approvalScope,
  approvalReason,
  approvalResolution,
  display,
  agentNamesById: explicitAgentNamesById,
  formatToolCall: explicitFormatter,
  className,
}: OrrenToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const orrenCtx = useOptionalOrren();

  const agentNamesById = explicitAgentNamesById ?? orrenCtx?.agentNamesById;
  const customFormatter = explicitFormatter ?? orrenCtx?.formatToolCall;

  const approvalBadge = deriveToolApprovalBadge({
    approvalStatus,
    approvalScope,
    approvalResolution,
  });
  const isDenied = Boolean(approvalBadge?.isDenied);
  const failed = isError || isDenied;

  const displayStatus: OrrenToolCallDisplayStatus = !done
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
          mcpServerName,
          args,
          result,
          status: displayStatus,
          agentNamesById,
        },
        customFormatter
      ),
    [
      toolName,
      mcpServerName,
      args,
      result,
      displayStatus,
      agentNamesById,
      customFormatter,
    ]
  );

  const webResult = useMemo(
    () => (done && !isError ? tryParseWebResult(toolName, result) : null),
    [done, isError, toolName, result]
  );

  if (display === "hidden") return null;

  const isDetailed = display === "detailed";
  const argsText =
    isDetailed && expanded && !webResult ? formatJsonPreview(args) : "";
  const resultText =
    isDetailed && expanded && !webResult ? formatJsonPreview(result) : "";

  // Only show non-redundant compact outcome metadata (domain is already in the title for web_fetch)
  const webHeaderMeta = getWebHeaderMeta(webResult);
  const hasRightContent = Boolean(webHeaderMeta || approvalBadge || isDetailed);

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
            renderCategoryIcon(formatted.icon)
          )}
          <span className="orren-tool-title" title={formatted.rawToolName}>
            <span className="orren-tool-action">{formatted.action}</span>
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
        </span>
        {hasRightContent && (
          <span className="orren-tool-right">
            {webHeaderMeta && (
              <span className="orren-tool-web-meta">{webHeaderMeta}</span>
            )}
            {approvalBadge && (
              <span
                className={cn(
                  "orren-auto-approval-pill",
                  approvalBadge.isDenied && "orren-auto-approval-pill-denied",
                  approvalBadge.isCancelled &&
                    "orren-auto-approval-pill-cancelled"
                )}
                data-approval-tone={approvalBadge.tone}
              >
                {approvalBadge.isApproved ? (
                  <ShieldCheck size={10} aria-hidden="true" />
                ) : (
                  <ShieldOff size={10} aria-hidden="true" />
                )}
                <span>{approvalBadge.label}</span>
              </span>
            )}
            {isDetailed &&
              (expanded ? (
                <ChevronDown size={13} />
              ) : (
                <ChevronRight size={13} />
              ))}
          </span>
        )}
      </button>

      {isDetailed && expanded && (
        <ToolCallDetails
          rawToolName={formatted.rawToolName}
          webResult={webResult}
          argsText={argsText}
          resultText={resultText}
          approvalReason={approvalReason}
          done={done}
          isError={isError}
          isDenied={isDenied}
        />
      )}
    </div>
  );
}
