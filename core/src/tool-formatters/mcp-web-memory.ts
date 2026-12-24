import type { ToolLookupContext, VerbSpec } from "./types";
import {
  extractDomainFromUrl,
  formatCompactPath,
  formatServerDisplayName,
  getString,
  humanizeMcpToolName,
  truncateText,
} from "./helpers";

function formatWebTool(
  toolName: string,
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "web_search":
      return {
        present: "Searching the web",
        past: "Searched the web",
        detail: truncateText(
          getString(args, "query") ?? getString(result, "query"),
          48
        ),
        icon: "search",
        kind: "builtin",
      };
    case "web_fetch": {
      const domain =
        extractDomainFromUrl(getString(args, "url")) ??
        getString(result, "domain") ??
        extractDomainFromUrl(
          getString(result, "finalUrl") ?? getString(result, "url")
        );
      return {
        present: "Fetching content",
        past: "Fetched content",
        detail: domain,
        icon: "globe",
        kind: "builtin",
      };
    }
    case "web_browse":
    case "web_browse_interact": {
      const detail =
        extractDomainFromUrl(getString(args, "startUrl")) ??
        extractDomainFromUrl(getString(result, "finalUrl")) ??
        truncateText(getString(args, "goal"), 48);
      return {
        present: toolName === "web_browse" ? "Browsing" : "Interacting with page",
        past: toolName === "web_browse" ? "Browsed" : "Interacted with page",
        detail,
        icon: "globe",
        kind: "builtin",
      };
    }
    default:
      return null;
  }
}

function formatKnowledgeBaseTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "kb_search":
      return {
        present: "Searching knowledge base",
        past: "Searched knowledge base",
        detail: truncateText(getString(args, "query"), 44),
        icon: "search",
        kind: "builtin",
      };
    case "kb_grep":
      return {
        present: "Searching knowledge base",
        past: "Searched knowledge base",
        detail: truncateText(
          getString(args, "pattern") ?? getString(args, "query"),
          44
        ),
        icon: "search",
        kind: "builtin",
      };
    case "kb_list":
      return {
        present: "Listing knowledge base",
        past: "Listed knowledge base",
        detail: formatCompactPath(
          getString(args, "prefix") ?? getString(args, "path")
        ),
        icon: "book",
        kind: "builtin",
      };
    case "kb_read":
      return {
        present: "Reading knowledge base",
        past: "Read knowledge base",
        detail: formatCompactPath(getString(args, "path")),
        icon: "book",
        kind: "builtin",
      };
    case "kb_read_pdf_pages":
      return {
        present: "Reading knowledge base PDF",
        past: "Read knowledge base PDF",
        detail: formatCompactPath(getString(args, "path")),
        icon: "book",
        kind: "builtin",
      };
    case "kb_read_image":
      return {
        present: "Inspecting knowledge base image",
        past: "Inspected knowledge base image",
        detail: formatCompactPath(getString(args, "path")),
        icon: "image",
        kind: "builtin",
      };
    default:
      return null;
  }
}

function formatMemoryTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "memory_list": {
      const scope = getString(args, "scope");
      return {
        present: "Listing memories",
        past: "Listed memories",
        detail: scope === "agent" ? "Agent" : scope === "user" ? "User" : undefined,
        icon: "brain",
        kind: "builtin",
      };
    }
    case "memory_read":
      return {
        present: "Reading memory",
        past: "Read memory",
        detail: formatCompactPath(getString(args, "path")),
        icon: "brain",
        kind: "builtin",
      };
    case "memory_search":
      return {
        present: "Searching memory",
        past: "Searched memory",
        detail: truncateText(getString(args, "query"), 44),
        icon: "brain",
        kind: "builtin",
      };
    case "memory_write":
      return {
        present: "Saving memory",
        past: "Saved memory",
        detail: formatCompactPath(getString(args, "path")),
        icon: "brain",
        kind: "builtin",
      };
    case "memory_edit":
      return {
        present: "Updating memory",
        past: "Updated memory",
        detail: formatCompactPath(getString(args, "path")),
        icon: "brain",
        kind: "builtin",
      };
    case "memory_delete":
      return {
        present: "Deleting memory",
        past: "Deleted memory",
        detail: formatCompactPath(getString(args, "path")),
        icon: "trash",
        kind: "builtin",
      };
    default:
      return null;
  }
}

function formatInteractionTool(
  toolName: string,
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "view_image":
      return {
        present: "Inspecting image",
        past: "Inspected image",
        detail: formatCompactPath(getString(args, "image")),
        icon: "image",
        kind: "builtin",
      };
    case "generate_image":
      return {
        present: "Generating image",
        past: "Generated image",
        detail: truncateText(getString(args, "prompt"), 44),
        icon: "image",
        kind: "builtin",
      };
    case "connect_mcp_server":
    case "orren_request_mcp_connect":
      return {
        present: "Connecting integration",
        past: "Connected integration",
        detail: truncateText(
          getString(args, "serverName") ?? getString(result, "serverName"),
          44
        ),
        icon: "plug",
        kind: "builtin",
      };
    case "ask_user":
      return {
        present: "Asking user",
        past: "Asked user",
        icon: "message",
        kind: "builtin",
      };
    case "update_plan": {
      const stepsArr = Array.isArray(args?.steps) ? args.steps : [];
      const total = stepsArr.length;
      const done = stepsArr.filter((s) => {
        if (!s || typeof s !== "object") return false;
        const st = (s as Record<string, unknown>).status;
        return st === "completed" || st === "skipped";
      }).length;
      return {
        present: "Updating task plan",
        past: "Updated task plan",
        detail: total === 0 ? "cleared" : `${done}/${total} completed`,
        icon: "file-edit",
        kind: "builtin",
      };
    }
    case "request_feedback":
      return {
        present: "Requesting feedback",
        past: "Requested feedback",
        icon: "message",
        kind: "builtin",
      };
    case "submit_feedback":
      return {
        present: "Submitting feedback",
        past: "Submitted feedback",
        icon: "message",
        kind: "builtin",
      };
    case "handoff_to_agent":
      return {
        present: "Handing off to agent",
        past: "Handed off to agent",
        detail: truncateText(
          getString(args, "agent") ?? getString(args, "alias"),
          40
        ),
        icon: "bot",
        kind: "builtin",
      };
    case "call_subagent":
      return {
        present: "Consulting subagent",
        past: "Consulted subagent",
        detail: truncateText(
          getString(args, "agent") ?? getString(args, "alias"),
          40
        ),
        icon: "bot",
        kind: "builtin",
      };
    default:
      return null;
  }
}

export function formatMcpWebMemoryTool(
  toolName: string,
  ctx: ToolLookupContext
): VerbSpec | null {
  return (
    formatWebTool(toolName, ctx.args, ctx.result) ??
    formatKnowledgeBaseTool(toolName, ctx.args) ??
    formatMemoryTool(toolName, ctx.args) ??
    formatInteractionTool(toolName, ctx.args, ctx.result)
  );
}

export function formatExternalMcpTool(
  rawToolName: string,
  mcpServerName?: string,
  qualifiedServer?: string,
  bareTool?: string
): VerbSpec {
  if (qualifiedServer && bareTool) {
    const serverLabel = formatServerDisplayName(
      mcpServerName || qualifiedServer
    );
    const prettyTool = humanizeMcpToolName(bareTool, serverLabel);
    return {
      present: `Calling ${prettyTool}`,
      past: `Called ${prettyTool}`,
      serverLabel,
      icon: "plug",
      kind: "mcp",
    };
  }

  const dotMatch =
    !mcpServerName &&
    /^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_.-]+)$/.exec(rawToolName);
  const serverLabel = formatServerDisplayName(
    mcpServerName || (dotMatch ? dotMatch[1] : undefined)
  );
  const toolPart = dotMatch ? dotMatch[2]! : rawToolName;
  const prettyTool = humanizeMcpToolName(toolPart, serverLabel);
  return {
    present: `Calling ${prettyTool}`,
    past: `Called ${prettyTool}`,
    serverLabel,
    icon: serverLabel ? "plug" : "wrench",
    kind: "mcp",
  };
}
