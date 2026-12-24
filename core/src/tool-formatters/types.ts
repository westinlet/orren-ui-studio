export type OrrenToolCallDisplayStatus =
  | "running"
  | "complete"
  | "error"
  | "denied"
  | "pending";

export type OrrenToolCallIconKind =
  | "search"
  | "globe"
  | "terminal"
  | "file"
  | "file-edit"
  | "folder"
  | "book"
  | "brain"
  | "image"
  | "monitor"
  | "bot"
  | "branch"
  | "rocket"
  | "shield"
  | "plug"
  | "sliders"
  | "trash"
  | "chart"
  | "database"
  | "message"
  | "sparkles"
  | "wrench";

export interface OrrenToolCallFormatContext {
  toolName: string;
  mcpServerName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  status: OrrenToolCallDisplayStatus;
  /** Optional map of known agentId -> display name (populated by OrrenProvider). */
  agentNamesById?: Record<string, string>;
}

export interface OrrenFormattedToolCall {
  /** Primary action phrase with tense applied, e.g. "Modified agent" or "Calling Create Pull Request". */
  action: string;
  /** Optional compact target detail rendered after ": ", e.g. "Blogger", "github.com", "src/index.ts". */
  detail?: string;
  /** Optional external MCP server attribution rendered as "· GitHub". */
  serverLabel?: string;
  /** Full single-string formatted label for accessibility, plain text, or compact surfaces. */
  label: string;
  /** Raw unformatted tool name for tooltips and expanded developer details. */
  rawToolName: string;
  /** Semantic icon category for completed/pending display. */
  icon: OrrenToolCallIconKind;
  /** Classification of the formatted tool. */
  kind: "builtin" | "platform" | "mcp";
}

export type OrrenToolCallFormatter = (
  ctx: OrrenToolCallFormatContext,
  defaultFormatted: OrrenFormattedToolCall
) => OrrenFormattedToolCall | null | undefined;

export interface OrrenToolTimingLike {
  durationMs?: number;
  createdAt?: number;
  startedAt?: number;
  finishedAt?: number;
  done?: boolean;
}

export interface VerbSpec {
  present: string;
  past: string;
  detail?: string;
  serverLabel?: string;
  icon: OrrenToolCallIconKind;
  kind: "builtin" | "platform" | "mcp";
}

export interface ToolLookupContext {
  args: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  agentNamesById?: Record<string, string>;
}
