import type {
  OrrenFormattedToolCall,
  OrrenToolCallFormatContext,
  OrrenToolCallFormatter,
  ToolLookupContext,
  VerbSpec,
} from "./types";
import {
  PLATFORM_SERVER_NAMES,
  finalizeVerb,
  tryParseJsonObject,
} from "./helpers";
import { formatPlatformTool } from "./platform-tools";
import { formatSandboxOrFileTool } from "./sandbox-files";
import {
  formatExternalMcpTool,
  formatMcpWebMemoryTool,
} from "./mcp-web-memory";
import { formatArtifactOrDatabaseTool } from "./artifacts-databases";

function formatBuiltinTool(
  toolName: string,
  ctx: ToolLookupContext
): VerbSpec | null {
  return (
    formatSandboxOrFileTool(toolName, ctx) ??
    formatMcpWebMemoryTool(toolName, ctx) ??
    formatArtifactOrDatabaseTool(toolName, ctx)
  );
}

/**
 * Formats any Orren built-in, Orren Platform MCP, or external MCP tool call
 * into human-readable, tense-aware display metadata.
 */
export function formatToolCallDisplay(
  ctx: OrrenToolCallFormatContext,
  customFormatter?: OrrenToolCallFormatter
): OrrenFormattedToolCall {
  const rawName = (ctx.toolName || "").trim();
  const lookup: ToolLookupContext = {
    args: tryParseJsonObject(ctx.args),
    result: tryParseJsonObject(ctx.result),
    agentNamesById: ctx.agentNamesById,
  };

  let spec: VerbSpec | null = null;
  const qualifiedMatch = /^mcp__(.+?)__(.+)$/.exec(rawName);

  if (qualifiedMatch) {
    const rawServer = qualifiedMatch[1]!;
    const bareTool = qualifiedMatch[2]!;
    const serverKey = rawServer.toLowerCase();
    const explicitServerKey = ctx.mcpServerName?.trim().toLowerCase();

    if (
      PLATFORM_SERVER_NAMES.has(serverKey) ||
      (explicitServerKey && PLATFORM_SERVER_NAMES.has(explicitServerKey))
    ) {
      spec =
        formatPlatformTool(bareTool, lookup) ??
        formatBuiltinTool(bareTool, lookup);
    }

    spec ??= formatExternalMcpTool(
      rawName,
      ctx.mcpServerName,
      rawServer,
      bareTool
    );
  } else {
    spec =
      formatPlatformTool(rawName, lookup) ??
      formatBuiltinTool(rawName, lookup) ??
      formatExternalMcpTool(rawName, ctx.mcpServerName);
  }

  const defaultFormatted = finalizeVerb(spec, rawName, ctx.status);
  if (customFormatter) {
    const overridden = customFormatter(ctx, defaultFormatted);
    if (overridden) return overridden;
  }
  return defaultFormatted;
}

export {
  extractDomainFromUrl,
  humanizeMcpToolName,
  formatToolWorkDuration,
  computeToolGroupDurationMs,
  formatToolGroupSummary,
} from "./helpers";
export type {
  OrrenToolCallDisplayStatus,
  OrrenToolCallIconKind,
  OrrenToolCallFormatContext,
  OrrenFormattedToolCall,
  OrrenToolCallFormatter,
  OrrenToolTimingLike,
} from "./types";
