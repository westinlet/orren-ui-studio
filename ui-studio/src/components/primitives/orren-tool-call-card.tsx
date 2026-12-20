"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  Loader2,
  Search,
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

function tryParseArgsObject(
  args?: string | Record<string, unknown>
): Record<string, unknown> | null {
  if (!args) return null;
  if (typeof args === "object") return args;
  try {
    const parsed = JSON.parse(args);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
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

  const webResult = useMemo(
    () => (done && !isError ? tryParseWebResult(toolName, result) : null),
    [done, isError, toolName, result]
  );
  const argsObj = useMemo(() => tryParseArgsObject(args), [args]);

  if (display === "hidden") return null;

  const isDetailed = display === "detailed";
  const argsText =
    isDetailed && expanded && !webResult ? formatJsonPreview(args) : "";
  const resultText =
    isDetailed && expanded && !webResult ? formatJsonPreview(result) : "";
  const autoBadge = autoResolutionBadge(approvalResolution);
  const failed = isError || autoBadge?.isDenied;

  const webHeaderMeta = (() => {
    if (webResult?.type === "orren_web_search") {
      const count = webResult.resultCount ?? webResult.results?.length ?? 0;
      return `${count} result${count === 1 ? "" : "s"}`;
    }
    if (webResult?.type === "orren_web_fetch") {
      return webResult.domain || undefined;
    }
    if (webResult?.type === "orren_web_browse") {
      const backendLabel =
        webResult.backend === "computer" ? "Computer" : "Cloud Browser";
      const steps = webResult.stepsTaken ?? 0;
      return `${backendLabel} · ${steps} step${steps === 1 ? "" : "s"}`;
    }
    if (!done && toolName === "web_search" && typeof argsObj?.query === "string") {
      return `"${argsObj.query.slice(0, 40)}"`;
    }
    if (
      !done &&
      (toolName === "web_browse" || toolName === "web_browse_interact") &&
      typeof argsObj?.startUrl === "string"
    ) {
      return argsObj.startUrl.replace(/^https?:\/\//i, "").slice(0, 40);
    }
    return undefined;
  })();

  const isWebSearch = toolName === "web_search";
  const isWebTool =
    toolName === "web_search" ||
    toolName === "web_fetch" ||
    toolName === "web_browse" ||
    toolName === "web_browse_interact";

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
          ) : isWebTool ? (
            isWebSearch ? (
              <Search size={13} className="orren-tool-icon-ok" />
            ) : (
              <Globe size={13} className="orren-tool-icon-ok" />
            )
          ) : (
            <CheckCircle2 size={13} className="orren-tool-icon-ok" />
          )}
          <span className="orren-tool-name" title={toolName}>
            {toolName}
          </span>
          {webHeaderMeta && (
            <span className="orren-tool-web-meta">{webHeaderMeta}</span>
          )}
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
            {!done
              ? "Running"
              : autoBadge?.isDenied
                ? "Denied"
                : isError
                  ? "Failed"
                  : "Complete"}
          </span>
          {isDetailed &&
            (expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
        </span>
      </button>

      {isDetailed && expanded && (
        <div className="orren-tool-details">
          {webResult?.type === "orren_web_search" && (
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
          )}

          {webResult?.type === "orren_web_fetch" && (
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
                <pre className="orren-tool-pre">
                  {webResult.content.slice(0, 3000)}
                </pre>
              )}
            </div>
          )}

          {webResult?.type === "orren_web_browse" && (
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
                        <span>
                          {u.replace(/^https?:\/\//i, "").slice(0, 48)}
                        </span>
                        <ExternalLink size={10} />
                      </a>
                    ) : null
                  )}
                </div>
              )}
              {(webResult.actions ?? []).length > 0 && (
                <details className="orren-web-actions">
                  <summary>
                    Action log ({(webResult.actions ?? []).length})
                  </summary>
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
