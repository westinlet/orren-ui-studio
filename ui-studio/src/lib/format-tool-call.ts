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

interface VerbSpec {
  present: string;
  past: string;
  detail?: string;
  serverLabel?: string;
  icon: OrrenToolCallIconKind;
  kind: "builtin" | "platform" | "mcp";
}

const KNOWN_ACRONYMS: Record<string, string> = {
  api: "API",
  apis: "APIs",
  url: "URL",
  urls: "URLs",
  uri: "URI",
  uris: "URIs",
  id: "ID",
  ids: "IDs",
  mcp: "MCP",
  mcps: "MCPs",
  pdf: "PDF",
  pdfs: "PDFs",
  sql: "SQL",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  xml: "XML",
  csv: "CSV",
  yaml: "YAML",
  pr: "PR",
  prs: "PRs",
  dns: "DNS",
  http: "HTTP",
  https: "HTTPS",
  ssh: "SSH",
  ssl: "SSL",
  tls: "TLS",
  jwt: "JWT",
  uuid: "UUID",
  ip: "IP",
  ui: "UI",
  ux: "UX",
  cli: "CLI",
  sdk: "SDK",
  llm: "LLM",
  llms: "LLMs",
  ai: "AI",
  kb: "KB",
  otel: "OTel",
  otlp: "OTLP",
  vnc: "VNC",
  e2b: "Computer",
  a2a: "A2A",
  byok: "BYOK",
  rbac: "RBAC",
  sso: "SSO",
  oauth: "OAuth",
  github: "GitHub",
  gitlab: "GitLab",
  openai: "OpenAI",
  graphql: "GraphQL",
  crm: "CRM",
  erp: "ERP",
  sms: "SMS",
  cdn: "CDN",
  aws: "AWS",
  gcp: "GCP",
};

const PLATFORM_SERVER_NAMES = new Set([
  "orren",
  "orren_platform",
  "orren-platform",
  "web",
  "memory",
  "image_generation",
  "image-generation",
  "user_questions",
  "user-questions",
  "feedback",
]);

function tryParseJsonObject(
  value?: string | Record<string, unknown>
): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function getString(
  obj: Record<string, unknown> | null | undefined,
  key: string
): string | undefined {
  const val = obj?.[key];
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function getNumber(
  obj: Record<string, unknown> | null | undefined,
  key: string
): number | undefined {
  const val = obj?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
}

function getNestedString(
  obj: Record<string, unknown> | null | undefined,
  outerKey: string,
  innerKey: string
): string | undefined {
  const outer = obj?.[outerKey];
  if (!outer || typeof outer !== "object" || Array.isArray(outer)) {
    return undefined;
  }
  return getString(outer as Record<string, unknown>, innerKey);
}

function truncateText(text: string | undefined, max = 50): string | undefined {
  if (!text) return undefined;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

function isOpaqueId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  // Opaque database IDs (e.g. k579abc123...), UUIDs, or long hex/alphanumeric hashes without separators
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (/^[a-z0-9]{20,}$/i.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }
  return false;
}

export function extractDomainFromUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    const host = parsed.hostname.replace(/^www\./i, "").trim();
    return host || undefined;
  } catch {
    const cleaned = trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split(/[/?#]/)[0]
      ?.trim();
    return cleaned && cleaned.includes(".") ? cleaned : undefined;
  }
}

function formatCompactPath(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  let cleaned = raw.trim();
  if (!cleaned || cleaned === "." || cleaned === "./") return undefined;
  // Strip common sandbox / virtual prefixes for readability
  cleaned = cleaned
    .replace(/^\/workspace\//, "")
    .replace(/^\/home\/user\//, "~/")
    .replace(/^\/+/, "");
  if (!cleaned) return undefined;
  if (isOpaqueId(cleaned)) return undefined;
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length <= 2) {
    return truncateText(parts.join("/"), 48);
  }
  const tail = parts.slice(-2).join("/");
  return truncateText(tail, 48);
}

function formatRepoSlug(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/\.git$/i, "");
  const ghMatch = /github\.com\/([^/]+\/[^/?#]+)/i.exec(trimmed);
  if (ghMatch?.[1]) return truncateText(ghMatch[1], 48);
  if (/^[^/\s]+\/[^/\s]+$/.test(trimmed)) return truncateText(trimmed, 48);
  return extractDomainFromUrl(trimmed) ?? truncateText(trimmed, 48);
}

function splitIdentifierWords(raw: string): string[] {
  const spaced = raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_\-./:]+/g, " ")
    .trim();
  if (!spaced) return [];
  return spaced.split(/\s+/).filter(Boolean);
}

function formatWord(word: string): string {
  const lower = word.toLowerCase();
  const acronym = KNOWN_ACRONYMS[lower];
  if (acronym) return acronym;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Formats an MCP server display name into human-readable Title Case when it looks
 * like a snake_case or slug identifier; preserves already-formatted display names.
 */
function formatServerDisplayName(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Preserve already human-formatted names containing spaces or intentional mixed case
  if (
    /\s/.test(trimmed) ||
    (/[A-Z]/.test(trimmed) && /[a-z]/.test(trimmed) && !/[_-]/.test(trimmed))
  ) {
    return trimmed;
  }
  const words = splitIdentifierWords(trimmed);
  return words.length > 0 ? words.map(formatWord).join(" ") : trimmed;
}

/**
 * Converts a raw MCP tool name (snake_case, kebab-case, camelCase, SCREAMING_SNAKE_CASE)
 * into clean human-spaced Title Case (e.g. "create_pull_request" -> "Create Pull Request").
 * When `serverName` is provided, strips a redundant leading server prefix (e.g.
 * "GMAIL_SEND_EMAIL" on server "Gmail" -> "Send Email").
 */
export function humanizeMcpToolName(
  rawToolName: string,
  serverName?: string
): string {
  let words = splitIdentifierWords(rawToolName);
  if (words.length === 0) return rawToolName;

  if (serverName && words.length > 1) {
    const serverWords = splitIdentifierWords(serverName).map((w) =>
      w.toLowerCase()
    );
    if (
      serverWords.length > 0 &&
      words.length > serverWords.length &&
      serverWords.every((sw, idx) => words[idx]?.toLowerCase() === sw)
    ) {
      words = words.slice(serverWords.length);
    }
  }

  return words.map(formatWord).join(" ");
}

function lowercaseFirst(phrase: string): string {
  if (!phrase) return phrase;
  // Keep leading acronyms uppercase (e.g. "OTel" or "MCP")
  if (phrase.length >= 2 && phrase[0] === phrase[0]!.toUpperCase() && phrase[1] === phrase[1]!.toUpperCase()) {
    return phrase;
  }
  return phrase.charAt(0).toLowerCase() + phrase.slice(1);
}

function finalizeVerb(
  spec: VerbSpec,
  rawToolName: string,
  status: OrrenToolCallDisplayStatus
): OrrenFormattedToolCall {
  let action: string;
  if (status === "complete") {
    action = spec.past;
  } else if (status === "error") {
    action = `Failed ${lowercaseFirst(spec.present)}`;
  } else if (status === "denied") {
    action = `Denied ${lowercaseFirst(spec.present)}`;
  } else {
    action = spec.present;
  }

  const detail = spec.detail ? spec.detail.trim() || undefined : undefined;
  const serverLabel = spec.serverLabel
    ? spec.serverLabel.trim() || undefined
    : undefined;
  const base = detail ? `${action}: ${detail}` : action;
  const label = serverLabel ? `${base} · ${serverLabel}` : base;

  return {
    action,
    detail,
    serverLabel,
    label,
    rawToolName,
    icon: spec.icon,
    kind: spec.kind,
  };
}

function resolveAgentName(
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null,
  agentNamesById?: Record<string, string>
): string | undefined {
  const fromArgsName =
    getString(args, "agentName") ?? getString(args, "name");
  if (fromArgsName && !isOpaqueId(fromArgsName)) {
    return truncateText(fromArgsName, 44);
  }
  const agentId = getString(args, "agentId");
  if (agentId && agentNamesById?.[agentId]) {
    return truncateText(agentNamesById[agentId], 44);
  }
  const fromResult =
    getNestedString(result, "agent", "name") ??
    getString(result, "agentName") ??
    getString(result, "name");
  if (fromResult && !isOpaqueId(fromResult)) {
    return truncateText(fromResult, 44);
  }
  return undefined;
}

function formatPlatformTool(
  toolName: string,
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null,
  agentNamesById?: Record<string, string>
): VerbSpec | null {
  const action = getString(args, "action") ?? "";

  switch (toolName) {
    case "workspace_read": {
      switch (action) {
        case "whoami":
          return {
            present: "Checking workspace identity",
            past: "Checked workspace identity",
            icon: "sliders",
            kind: "platform",
          };
        case "org_overview":
          return {
            present: "Inspecting workspace",
            past: "Inspected workspace",
            detail: truncateText(
              getNestedString(result, "organization", "name"),
              44
            ),
            icon: "sliders",
            kind: "platform",
          };
        case "list_providers":
          return {
            present: "Listing LLM providers",
            past: "Listed LLM providers",
            icon: "sliders",
            kind: "platform",
          };
        case "get_provider": {
          const pid = getString(args, "providerId");
          const detail =
            getNestedString(result, "provider", "name") ??
            (pid === "orren" ? "Orren" : undefined);
          return {
            present: "Inspecting LLM provider",
            past: "Inspected LLM provider",
            detail: truncateText(detail, 44),
            icon: "sliders",
            kind: "platform",
          };
        }
        case "list_models":
          return {
            present: "Listing available models",
            past: "Listed available models",
            icon: "sparkles",
            kind: "platform",
          };
        case "get_model":
          return {
            present: "Inspecting model",
            past: "Inspected model",
            detail: truncateText(
              getNestedString(result, "model", "name") ??
                getString(args, "modelId"),
              44
            ),
            icon: "sparkles",
            kind: "platform",
          };
        case "list_computer_types":
          return {
            present: "Listing computer tiers",
            past: "Listed computer tiers",
            icon: "monitor",
            kind: "platform",
          };
        case "get_computer_type":
          return {
            present: "Inspecting computer tier",
            past: "Inspected computer tier",
            detail: truncateText(
              getNestedString(result, "computerType", "name") ??
                getString(args, "computerTypeSlug"),
              44
            ),
            icon: "monitor",
            kind: "platform",
          };
        case "list_members":
          return {
            present: "Listing workspace members",
            past: "Listed workspace members",
            icon: "sliders",
            kind: "platform",
          };
        case "get_member":
          return {
            present: "Inspecting member",
            past: "Inspected member",
            detail: truncateText(
              getNestedString(result, "member", "name") ??
                getNestedString(result, "member", "email"),
              44
            ),
            icon: "sliders",
            kind: "platform",
          };
        case "list_invitations":
          return {
            present: "Listing invitations",
            past: "Listed invitations",
            icon: "sliders",
            kind: "platform",
          };
        case "list_otel_destinations":
          return {
            present: "Listing observability destinations",
            past: "Listed observability destinations",
            icon: "chart",
            kind: "platform",
          };
        case "list_otel_deliveries":
          return {
            present: "Listing observability deliveries",
            past: "Listed observability deliveries",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting workspace",
            past: "Inspected workspace",
            icon: "sliders",
            kind: "platform",
          };
      }
    }

    case "agents_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "list_agents":
          return {
            present: "Listing agents",
            past: "Listed agents",
            icon: "bot",
            kind: "platform",
          };
        case "get_agent":
          return {
            present: "Inspecting agent",
            past: "Inspected agent",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
        case "list_versions":
          return {
            present: "Listing agent versions",
            past: "Listed agent versions",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
        case "get_version": {
          const v = getNumber(args, "versionNumber");
          const detail =
            agentName && v !== undefined
              ? `${agentName} v${v}`
              : v !== undefined
                ? `v${v}`
                : agentName;
          return {
            present: "Inspecting agent version",
            past: "Inspected agent version",
            detail,
            icon: "bot",
            kind: "platform",
          };
        }
        case "diff_versions": {
          const fromV = getNumber(args, "fromVersionNumber");
          const toV = getNumber(args, "toVersionNumber");
          const range =
            fromV !== undefined && toV !== undefined
              ? `v${fromV} → v${toV}`
              : undefined;
          const detail =
            agentName && range ? `${agentName} (${range})` : range ?? agentName;
          return {
            present: "Comparing agent versions",
            past: "Compared agent versions",
            detail,
            icon: "branch",
            kind: "platform",
          };
        }
        default:
          return {
            present: "Inspecting agents",
            past: "Inspected agents",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
      }
    }

    case "agents_write": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "create_agent":
          return {
            present: "Creating agent",
            past: "Created agent",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
        case "update_agent":
          return {
            present: "Modifying agent",
            past: "Modified agent",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
        case "set_mcp_servers":
          return {
            present: "Updating agent tools",
            past: "Updated agent tools",
            detail: agentName,
            icon: "plug",
            kind: "platform",
          };
        case "revert_version": {
          const v = getNumber(args, "versionNumber");
          const detail =
            agentName && v !== undefined
              ? `${agentName} to v${v}`
              : v !== undefined
                ? `v${v}`
                : agentName;
          return {
            present: "Reverting agent",
            past: "Reverted agent",
            detail,
            icon: "bot",
            kind: "platform",
          };
        }
        default:
          return {
            present: "Modifying agent",
            past: "Modified agent",
            detail: agentName,
            icon: "bot",
            kind: "platform",
          };
      }
    }

    case "branches_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      const branchName =
        getString(args, "branchName") ??
        getNestedString(result, "branch", "name");
      switch (action) {
        case "list_branches":
          return {
            present: "Listing branches",
            past: "Listed branches",
            detail: agentName,
            icon: "branch",
            kind: "platform",
          };
        case "get_branch":
          return {
            present: "Inspecting branch",
            past: "Inspected branch",
            detail: truncateText(branchName, 44),
            icon: "branch",
            kind: "platform",
          };
        case "get_merge_preview":
          return {
            present: "Previewing branch merge",
            past: "Previewed branch merge",
            detail: truncateText(branchName ?? agentName, 44),
            icon: "branch",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting branches",
            past: "Inspected branches",
            detail: truncateText(branchName ?? agentName, 44),
            icon: "branch",
            kind: "platform",
          };
      }
    }

    case "branches_write": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      const branchName =
        (action === "create_branch" ? getString(args, "name") : undefined) ??
        getString(args, "branchName") ??
        getNestedString(result, "branch", "name");
      switch (action) {
        case "create_branch":
          return {
            present: "Creating branch",
            past: "Created branch",
            detail: truncateText(branchName, 44),
            icon: "branch",
            kind: "platform",
          };
        case "commit_branch":
          return {
            present: "Committing to branch",
            past: "Committed to branch",
            detail: truncateText(branchName ?? agentName, 44),
            icon: "branch",
            kind: "platform",
          };
        case "merge_branch":
          return {
            present: "Merging branch",
            past: "Merged branch",
            detail: truncateText(
              getNestedString(result, "sourceBranch", "name") ??
                branchName ??
                agentName,
              44
            ),
            icon: "branch",
            kind: "platform",
          };
        default:
          return {
            present: "Updating branch",
            past: "Updated branch",
            detail: truncateText(branchName ?? agentName, 44),
            icon: "branch",
            kind: "platform",
          };
      }
    }

    case "governance_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "get_org_governance":
          return {
            present: "Reading governance policy",
            past: "Read governance policy",
            icon: "shield",
            kind: "platform",
          };
        case "get_agent_protection":
          return {
            present: "Checking agent protection",
            past: "Checked agent protection",
            detail: agentName,
            icon: "shield",
            kind: "platform",
          };
        case "list_change_requests":
          return {
            present: "Listing change requests",
            past: "Listed change requests",
            detail: agentName,
            icon: "branch",
            kind: "platform",
          };
        case "get_change_request":
          return {
            present: "Inspecting change request",
            past: "Inspected change request",
            detail: truncateText(
              getNestedString(result, "changeRequest", "title"),
              44
            ),
            icon: "branch",
            kind: "platform",
          };
        case "list_merge_queue":
          return {
            present: "Checking merge queue",
            past: "Checked merge queue",
            detail: agentName,
            icon: "branch",
            kind: "platform",
          };
        case "list_release_queue":
          return {
            present: "Checking release queue",
            past: "Checked release queue",
            detail: agentName,
            icon: "rocket",
            kind: "platform",
          };
        default:
          return {
            present: "Checking governance",
            past: "Checked governance",
            icon: "shield",
            kind: "platform",
          };
      }
    }

    case "governance_write": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      const title = truncateText(
        getString(args, "title") ??
          getNestedString(result, "changeRequest", "title"),
        44
      );
      switch (action) {
        case "create_change_request":
          return {
            present: "Creating change request",
            past: "Created change request",
            detail: title,
            icon: "branch",
            kind: "platform",
          };
        case "update_change_request":
          return {
            present: "Updating change request",
            past: "Updated change request",
            detail: title,
            icon: "branch",
            kind: "platform",
          };
        case "add_comment":
          return {
            present: "Commenting on change request",
            past: "Commented on change request",
            icon: "message",
            kind: "platform",
          };
        case "submit_review":
          return {
            present: "Submitting review",
            past: "Submitted review",
            icon: "shield",
            kind: "platform",
          };
        case "dismiss_review":
          return {
            present: "Dismissing review",
            past: "Dismissed review",
            icon: "shield",
            kind: "platform",
          };
        case "enqueue_merge":
          return {
            present: "Queueing branch merge",
            past: "Queued branch merge",
            detail: agentName,
            icon: "branch",
            kind: "platform",
          };
        case "cancel_merge_queue":
          return {
            present: "Cancelling queued merge",
            past: "Cancelled queued merge",
            icon: "branch",
            kind: "platform",
          };
        case "enqueue_release":
          return {
            present: "Queueing release",
            past: "Queued release",
            detail: agentName,
            icon: "rocket",
            kind: "platform",
          };
        case "cancel_release_queue":
          return {
            present: "Cancelling queued release",
            past: "Cancelled queued release",
            icon: "rocket",
            kind: "platform",
          };
        case "update_agent_protection":
          return {
            present: "Updating agent protection",
            past: "Updated agent protection",
            detail: agentName,
            icon: "shield",
            kind: "platform",
          };
        case "update_org_governance":
          return {
            present: "Updating governance policy",
            past: "Updated governance policy",
            icon: "shield",
            kind: "platform",
          };
        default:
          return {
            present: "Updating governance",
            past: "Updated governance",
            icon: "shield",
            kind: "platform",
          };
      }
    }

    case "environments_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      const envName =
        getNestedString(result, "environment", "name") ??
        getString(args, "environmentSlug");
      switch (action) {
        case "list_environments":
          return {
            present: "Listing environments",
            past: "Listed environments",
            icon: "rocket",
            kind: "platform",
          };
        case "get_environment":
          return {
            present: "Inspecting environment",
            past: "Inspected environment",
            detail: truncateText(envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "list_release_history":
          return {
            present: "Listing release history",
            past: "Listed release history",
            detail: truncateText(envName ?? agentName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "get_rollout":
          return {
            present: "Inspecting rollout",
            past: "Inspected rollout",
            detail: truncateText(agentName ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "get_rollout_comparison":
          return {
            present: "Comparing rollout versions",
            past: "Compared rollout versions",
            detail: truncateText(agentName ?? envName, 44),
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting environments",
            past: "Inspected environments",
            icon: "rocket",
            kind: "platform",
          };
      }
    }

    case "releases_write": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      const envName =
        getNestedString(result, "environment", "name") ??
        getString(args, "environmentSlug") ??
        getString(args, "slug");
      switch (action) {
        case "create_environment":
          return {
            present: "Creating environment",
            past: "Created environment",
            detail: truncateText(getString(args, "name") ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "update_environment":
          return {
            present: "Updating environment",
            past: "Updated environment",
            detail: truncateText(getString(args, "name") ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "publish_version": {
          const v = getNumber(args, "versionNumber");
          const parts = [
            agentName,
            v !== undefined ? `v${v}` : undefined,
            envName ? `to ${envName}` : undefined,
          ].filter(Boolean);
          return {
            present: "Publishing agent",
            past: "Published agent",
            detail: truncateText(parts.join(" "), 48),
            icon: "rocket",
            kind: "platform",
          };
        }
        case "unpublish_agent":
          return {
            present: "Unpublishing agent",
            past: "Unpublished agent",
            detail: truncateText(agentName ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        case "create_release_tag":
          return {
            present: "Tagging release",
            past: "Tagged release",
            detail: truncateText(getString(args, "name"), 44),
            icon: "rocket",
            kind: "platform",
          };
        case "update_rollout":
          return {
            present: "Updating rollout",
            past: "Updated rollout",
            detail: truncateText(agentName ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
        default:
          return {
            present: "Updating release",
            past: "Updated release",
            detail: truncateText(agentName ?? envName, 44),
            icon: "rocket",
            kind: "platform",
          };
      }
    }

    case "sessions_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "list_sessions":
          return {
            present: "Listing sessions",
            past: "Listed sessions",
            detail: agentName,
            icon: "message",
            kind: "platform",
          };
        case "get_session":
          return {
            present: "Reading session",
            past: "Read session",
            detail: truncateText(
              getNestedString(result, "session", "title"),
              44
            ),
            icon: "message",
            kind: "platform",
          };
        case "list_runs":
          return {
            present: "Listing runs",
            past: "Listed runs",
            icon: "message",
            kind: "platform",
          };
        case "get_run":
          return {
            present: "Inspecting run",
            past: "Inspected run",
            icon: "message",
            kind: "platform",
          };
        default:
          return {
            present: "Reading sessions",
            past: "Read sessions",
            icon: "message",
            kind: "platform",
          };
      }
    }

    case "sessions_write": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "create_session":
          return {
            present: "Starting session",
            past: "Started session",
            detail: truncateText(
              getString(args, "title") ?? agentName,
              44
            ),
            icon: "message",
            kind: "platform",
          };
        case "set_reasoning_effort":
          return {
            present: "Updating reasoning effort",
            past: "Updated reasoning effort",
            detail: getString(args, "reasoningEffort"),
            icon: "sliders",
            kind: "platform",
          };
        case "send_message":
          return {
            present: "Sending session message",
            past: "Sent session message",
            icon: "message",
            kind: "platform",
          };
        case "steer_session":
          return {
            present: "Steering session",
            past: "Steered session",
            icon: "message",
            kind: "platform",
          };
        case "cancel_run":
          return {
            present: "Cancelling run",
            past: "Cancelled run",
            icon: "message",
            kind: "platform",
          };
        case "compact_session":
          return {
            present: "Compacting session",
            past: "Compacted session",
            icon: "message",
            kind: "platform",
          };
        case "pause_session":
          return {
            present: "Pausing computer",
            past: "Paused computer",
            icon: "monitor",
            kind: "platform",
          };
        case "archive_session":
          return {
            present: "Archiving session",
            past: "Archived session",
            icon: "message",
            kind: "platform",
          };
        case "unarchive_session":
          return {
            present: "Restoring session",
            past: "Restored session",
            icon: "message",
            kind: "platform",
          };
        default:
          return {
            present: "Updating session",
            past: "Updated session",
            icon: "message",
            kind: "platform",
          };
      }
    }

    case "feedback_read": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "list_feedback":
          return {
            present: "Listing feedback",
            past: "Listed feedback",
            detail: agentName,
            icon: "message",
            kind: "platform",
          };
        case "get_feedback":
          return {
            present: "Reading feedback",
            past: "Read feedback",
            icon: "message",
            kind: "platform",
          };
        case "agent_summary":
          return {
            present: "Summarizing agent feedback",
            past: "Summarized agent feedback",
            detail: agentName,
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Reading feedback",
            past: "Read feedback",
            icon: "message",
            kind: "platform",
          };
      }
    }

    case "feedback_write": {
      switch (action) {
        case "update_triage":
          return {
            present: "Triaging feedback",
            past: "Triaged feedback",
            detail: getString(args, "status"),
            icon: "message",
            kind: "platform",
          };
        case "bulk_triage":
          return {
            present: "Bulk triaging feedback",
            past: "Bulk triaged feedback",
            detail: getString(args, "status"),
            icon: "message",
            kind: "platform",
          };
        default:
          return {
            present: "Updating feedback",
            past: "Updated feedback",
            icon: "message",
            kind: "platform",
          };
      }
    }

    case "usage_read": {
      switch (action) {
        case "get_dashboard":
          return {
            present: "Checking usage analytics",
            past: "Checked usage analytics",
            icon: "chart",
            kind: "platform",
          };
        case "get_budget_status":
          return {
            present: "Checking budget status",
            past: "Checked budget status",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Checking usage",
            past: "Checked usage",
            icon: "chart",
            kind: "platform",
          };
      }
    }

    case "knowledge_bases_read": {
      const kbName = getNestedString(result, "knowledgeBase", "name");
      switch (action) {
        case "list_knowledge_bases":
          return {
            present: "Listing knowledge bases",
            past: "Listed knowledge bases",
            icon: "book",
            kind: "platform",
          };
        case "get_knowledge_base":
          return {
            present: "Inspecting knowledge base",
            past: "Inspected knowledge base",
            detail: truncateText(kbName, 44),
            icon: "book",
            kind: "platform",
          };
        case "list_entries":
          return {
            present: "Listing knowledge base documents",
            past: "Listed knowledge base documents",
            detail: formatCompactPath(getString(args, "prefix")),
            icon: "book",
            kind: "platform",
          };
        case "get_entry":
          return {
            present: "Reading knowledge base document",
            past: "Read knowledge base document",
            detail:
              truncateText(getNestedString(result, "entry", "title"), 44) ??
              formatCompactPath(getString(args, "path")),
            icon: "book",
            kind: "platform",
          };
        case "search_entries":
          return {
            present: "Searching knowledge base",
            past: "Searched knowledge base",
            detail: truncateText(getString(args, "query"), 44),
            icon: "search",
            kind: "platform",
          };
        case "list_entry_versions":
          return {
            present: "Listing document versions",
            past: "Listed document versions",
            detail: formatCompactPath(getString(args, "path")),
            icon: "book",
            kind: "platform",
          };
        default:
          return {
            present: "Reading knowledge base",
            past: "Read knowledge base",
            icon: "book",
            kind: "platform",
          };
      }
    }

    case "knowledge_bases_write": {
      const kbName =
        getString(args, "name") ??
        getNestedString(result, "knowledgeBase", "name");
      const docDetail =
        truncateText(getString(args, "title"), 44) ??
        formatCompactPath(getString(args, "path"));
      switch (action) {
        case "create_knowledge_base":
          return {
            present: "Creating knowledge base",
            past: "Created knowledge base",
            detail: truncateText(kbName, 44),
            icon: "book",
            kind: "platform",
          };
        case "update_knowledge_base":
          return {
            present: "Updating knowledge base",
            past: "Updated knowledge base",
            detail: truncateText(kbName, 44),
            icon: "book",
            kind: "platform",
          };
        case "upsert_document":
          return {
            present: "Saving document",
            past: "Saved document",
            detail: docDetail,
            icon: "file-edit",
            kind: "platform",
          };
        case "batch_sync_documents": {
          const count = Array.isArray(args?.entries)
            ? args.entries.length
            : undefined;
          return {
            present: "Syncing documents",
            past: "Synced documents",
            detail:
              count !== undefined
                ? `${count} document${count === 1 ? "" : "s"}`
                : undefined,
            icon: "book",
            kind: "platform",
          };
        }
        case "rename_entry":
          return {
            present: "Renaming document",
            past: "Renamed document",
            detail:
              formatCompactPath(getString(args, "newPath")) ??
              formatCompactPath(getString(args, "path")),
            icon: "file-edit",
            kind: "platform",
          };
        case "restore_entry_version":
          return {
            present: "Restoring document version",
            past: "Restored document version",
            detail: docDetail,
            icon: "book",
            kind: "platform",
          };
        case "restore_trashed_entry":
          return {
            present: "Restoring document",
            past: "Restored document",
            detail: docDetail,
            icon: "book",
            kind: "platform",
          };
        default:
          return {
            present: "Updating knowledge base",
            past: "Updated knowledge base",
            detail: truncateText(kbName ?? docDetail, 44),
            icon: "book",
            kind: "platform",
          };
      }
    }

    case "skills_read": {
      switch (action) {
        case "list_skills":
          return {
            present: "Listing skills",
            past: "Listed skills",
            icon: "sparkles",
            kind: "platform",
          };
        case "get_skill":
          return {
            present: "Inspecting skill",
            past: "Inspected skill",
            detail: truncateText(
              getNestedString(result, "skill", "name"),
              44
            ),
            icon: "sparkles",
            kind: "platform",
          };
        case "list_plugins":
          return {
            present: "Listing plugins",
            past: "Listed plugins",
            icon: "plug",
            kind: "platform",
          };
        case "get_plugin":
          return {
            present: "Inspecting plugin",
            past: "Inspected plugin",
            detail: truncateText(
              getNestedString(result, "plugin", "name"),
              44
            ),
            icon: "plug",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting skills",
            past: "Inspected skills",
            icon: "sparkles",
            kind: "platform",
          };
      }
    }

    case "skills_write": {
      const skillName =
        getString(args, "name") ?? getNestedString(result, "skill", "name");
      const pluginName =
        getString(args, "name") ?? getNestedString(result, "plugin", "name");
      switch (action) {
        case "create_skill":
          return {
            present: "Creating skill",
            past: "Created skill",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
        case "save_skill_version":
          return {
            present: "Updating skill",
            past: "Updated skill",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
        case "revert_skill":
          return {
            present: "Reverting skill",
            past: "Reverted skill",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
        case "import_skill_github":
          return {
            present: "Importing skill from GitHub",
            past: "Imported skill from GitHub",
            detail: formatRepoSlug(getString(args, "repoUrl")),
            icon: "sparkles",
            kind: "platform",
          };
        case "pull_skill_github":
          return {
            present: "Pulling skill from GitHub",
            past: "Pulled skill from GitHub",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
        case "archive_skill":
          return {
            present: "Archiving skill",
            past: "Archived skill",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
        case "create_plugin":
          return {
            present: "Creating plugin",
            past: "Created plugin",
            detail: truncateText(pluginName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "save_plugin_version":
          return {
            present: "Updating plugin",
            past: "Updated plugin",
            detail: truncateText(pluginName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "revert_plugin":
          return {
            present: "Reverting plugin",
            past: "Reverted plugin",
            detail: truncateText(pluginName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "archive_plugin":
          return {
            present: "Archiving plugin",
            past: "Archived plugin",
            detail: truncateText(pluginName, 44),
            icon: "plug",
            kind: "platform",
          };
        default:
          return {
            present: "Updating skill",
            past: "Updated skill",
            detail: truncateText(skillName, 44),
            icon: "sparkles",
            kind: "platform",
          };
      }
    }

    case "evals_read": {
      switch (action) {
        case "list_evals":
          return {
            present: "Listing evaluations",
            past: "Listed evaluations",
            icon: "chart",
            kind: "platform",
          };
        case "get_eval":
          return {
            present: "Inspecting evaluation",
            past: "Inspected evaluation",
            detail: truncateText(
              getNestedString(result, "evaluation", "name"),
              44
            ),
            icon: "chart",
            kind: "platform",
          };
        case "list_test_cases":
          return {
            present: "Listing test cases",
            past: "Listed test cases",
            icon: "chart",
            kind: "platform",
          };
        case "get_test_case":
          return {
            present: "Inspecting test case",
            past: "Inspected test case",
            detail: truncateText(
              getNestedString(result, "testCase", "name"),
              44
            ),
            icon: "chart",
            kind: "platform",
          };
        case "list_runs":
          return {
            present: "Listing evaluation runs",
            past: "Listed evaluation runs",
            icon: "chart",
            kind: "platform",
          };
        case "get_run":
          return {
            present: "Inspecting evaluation run",
            past: "Inspected evaluation run",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting evaluations",
            past: "Inspected evaluations",
            icon: "chart",
            kind: "platform",
          };
      }
    }

    case "evals_write": {
      const evalName =
        getString(args, "name") ??
        getNestedString(result, "evaluation", "name");
      const caseName =
        getString(args, "name") ??
        getNestedString(result, "testCase", "name");
      switch (action) {
        case "create_eval":
          return {
            present: "Creating evaluation",
            past: "Created evaluation",
            detail: truncateText(evalName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "update_eval":
          return {
            present: "Updating evaluation",
            past: "Updated evaluation",
            detail: truncateText(evalName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "create_test_case":
          return {
            present: "Creating test case",
            past: "Created test case",
            detail: truncateText(caseName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "update_test_case":
          return {
            present: "Updating test case",
            past: "Updated test case",
            detail: truncateText(caseName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "derive_test_case_from_session":
          return {
            present: "Deriving test case",
            past: "Derived test case",
            detail: truncateText(caseName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "run_eval":
          return {
            present: "Running evaluation",
            past: "Ran evaluation",
            detail: truncateText(
              getNestedString(result, "evaluation", "name") ??
                resolveAgentName(args, result, agentNamesById),
              44
            ),
            icon: "chart",
            kind: "platform",
          };
        case "cancel_eval_run":
          return {
            present: "Cancelling evaluation run",
            past: "Cancelled evaluation run",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Updating evaluation",
            past: "Updated evaluation",
            detail: truncateText(evalName, 44),
            icon: "chart",
            kind: "platform",
          };
      }
    }

    case "benchmarks_read": {
      switch (action) {
        case "list_benchmarks":
          return {
            present: "Listing benchmarks",
            past: "Listed benchmarks",
            icon: "chart",
            kind: "platform",
          };
        case "get_benchmark":
          return {
            present: "Inspecting benchmark",
            past: "Inspected benchmark",
            detail: truncateText(
              getNestedString(result, "benchmark", "name"),
              44
            ),
            icon: "chart",
            kind: "platform",
          };
        case "list_runs":
          return {
            present: "Listing benchmark runs",
            past: "Listed benchmark runs",
            icon: "chart",
            kind: "platform",
          };
        case "get_run":
          return {
            present: "Inspecting benchmark run",
            past: "Inspected benchmark run",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting benchmarks",
            past: "Inspected benchmarks",
            icon: "chart",
            kind: "platform",
          };
      }
    }

    case "benchmarks_write": {
      const benchName =
        getString(args, "name") ??
        getNestedString(result, "benchmark", "name");
      switch (action) {
        case "create_benchmark":
          return {
            present: "Creating benchmark",
            past: "Created benchmark",
            detail: truncateText(benchName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "update_benchmark":
          return {
            present: "Updating benchmark",
            past: "Updated benchmark",
            detail: truncateText(benchName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "duplicate_benchmark":
          return {
            present: "Duplicating benchmark",
            past: "Duplicated benchmark",
            detail: truncateText(benchName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "run_benchmark":
          return {
            present: "Running benchmark",
            past: "Ran benchmark",
            detail: truncateText(benchName, 44),
            icon: "chart",
            kind: "platform",
          };
        case "cancel_benchmark_run":
          return {
            present: "Cancelling benchmark run",
            past: "Cancelled benchmark run",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Updating benchmark",
            past: "Updated benchmark",
            detail: truncateText(benchName, 44),
            icon: "chart",
            kind: "platform",
          };
      }
    }

    case "mcp_servers_read": {
      switch (action) {
        case "list_mcp_servers":
          return {
            present: "Listing MCP servers",
            past: "Listed MCP servers",
            icon: "plug",
            kind: "platform",
          };
        case "get_mcp_server":
          return {
            present: "Inspecting MCP server",
            past: "Inspected MCP server",
            detail: truncateText(
              getNestedString(result, "server", "name") ??
                getNestedString(result, "mcpServer", "name"),
              44
            ),
            icon: "plug",
            kind: "platform",
          };
        case "list_cli_bundles":
          return {
            present: "Listing CLI bundles",
            past: "Listed CLI bundles",
            icon: "terminal",
            kind: "platform",
          };
        case "get_cli_bundle":
          return {
            present: "Inspecting CLI bundle",
            past: "Inspected CLI bundle",
            detail: truncateText(
              getNestedString(result, "bundle", "name") ??
                getNestedString(result, "cliBundle", "name"),
              44
            ),
            icon: "terminal",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting MCP servers",
            past: "Inspected MCP servers",
            icon: "plug",
            kind: "platform",
          };
      }
    }

    case "mcp_servers_write": {
      const serverName =
        getString(args, "name") ??
        getNestedString(result, "server", "name") ??
        getNestedString(result, "mcpServer", "name");
      const bundleName =
        getString(args, "name") ??
        getNestedString(result, "bundle", "name") ??
        getNestedString(result, "cliBundle", "name");
      switch (action) {
        case "create_mcp_server":
          return {
            present: "Adding MCP server",
            past: "Added MCP server",
            detail: truncateText(serverName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "update_mcp_server":
          return {
            present: "Updating MCP server",
            past: "Updated MCP server",
            detail: truncateText(serverName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "discover_mcp_tools":
          return {
            present: "Discovering MCP tools",
            past: "Discovered MCP tools",
            detail: truncateText(serverName, 44),
            icon: "plug",
            kind: "platform",
          };
        case "create_cli_bundle":
          return {
            present: "Creating CLI bundle",
            past: "Created CLI bundle",
            detail: truncateText(bundleName, 44),
            icon: "terminal",
            kind: "platform",
          };
        case "update_cli_bundle":
          return {
            present: "Updating CLI bundle",
            past: "Updated CLI bundle",
            detail: truncateText(bundleName, 44),
            icon: "terminal",
            kind: "platform",
          };
        case "revert_cli_bundle":
          return {
            present: "Reverting CLI bundle",
            past: "Reverted CLI bundle",
            detail: truncateText(bundleName, 44),
            icon: "terminal",
            kind: "platform",
          };
        default:
          return {
            present: "Updating MCP server",
            past: "Updated MCP server",
            detail: truncateText(serverName ?? bundleName, 44),
            icon: "plug",
            kind: "platform",
          };
      }
    }

    case "ui_studio_read": {
      switch (action) {
        case "list_embed_configs":
          return {
            present: "Listing UI Studio setups",
            past: "Listed UI Studio setups",
            icon: "sliders",
            kind: "platform",
          };
        case "get_embed_config":
          return {
            present: "Inspecting UI Studio setup",
            past: "Inspected UI Studio setup",
            detail: truncateText(
              getNestedString(result, "config", "name") ??
                getNestedString(result, "embedConfig", "name"),
              44
            ),
            icon: "sliders",
            kind: "platform",
          };
        default:
          return {
            present: "Inspecting UI Studio",
            past: "Inspected UI Studio",
            icon: "sliders",
            kind: "platform",
          };
      }
    }

    case "ui_studio_write": {
      const setupName =
        getString(args, "name") ??
        getNestedString(result, "config", "name") ??
        getNestedString(result, "embedConfig", "name");
      switch (action) {
        case "create_embed_config":
          return {
            present: "Creating UI Studio setup",
            past: "Created UI Studio setup",
            detail: truncateText(setupName, 44),
            icon: "sliders",
            kind: "platform",
          };
        case "update_embed_config":
          return {
            present: "Updating UI Studio setup",
            past: "Updated UI Studio setup",
            detail: truncateText(setupName, 44),
            icon: "sliders",
            kind: "platform",
          };
        case "duplicate_embed_config":
          return {
            present: "Duplicating UI Studio setup",
            past: "Duplicated UI Studio setup",
            detail: truncateText(setupName, 44),
            icon: "sliders",
            kind: "platform",
          };
        default:
          return {
            present: "Updating UI Studio setup",
            past: "Updated UI Studio setup",
            detail: truncateText(setupName, 44),
            icon: "sliders",
            kind: "platform",
          };
      }
    }

    case "org_write": {
      switch (action) {
        case "rename_org":
          return {
            present: "Renaming workspace",
            past: "Renamed workspace",
            detail: truncateText(getString(args, "name"), 44),
            icon: "sliders",
            kind: "platform",
          };
        case "update_staging_external_users":
          return {
            present: "Updating staging allowlist",
            past: "Updated staging allowlist",
            icon: "shield",
            kind: "platform",
          };
        case "invite_member":
          return {
            present: "Inviting member",
            past: "Invited member",
            detail: truncateText(getString(args, "email"), 44),
            icon: "sliders",
            kind: "platform",
          };
        case "revoke_invitation":
          return {
            present: "Revoking invitation",
            past: "Revoked invitation",
            icon: "sliders",
            kind: "platform",
          };
        case "update_member_role":
          return {
            present: "Updating member role",
            past: "Updated member role",
            detail: getString(args, "role"),
            icon: "shield",
            kind: "platform",
          };
        case "remove_member":
          return {
            present: "Removing member",
            past: "Removed member",
            icon: "trash",
            kind: "platform",
          };
        case "update_spend_limit":
          return {
            present: "Updating spend limits",
            past: "Updated spend limits",
            icon: "chart",
            kind: "platform",
          };
        case "acknowledge_budget_alert":
          return {
            present: "Acknowledging budget alert",
            past: "Acknowledged budget alert",
            icon: "chart",
            kind: "platform",
          };
        case "acknowledge_all_budget_alerts":
          return {
            present: "Acknowledging budget alerts",
            past: "Acknowledged budget alerts",
            icon: "chart",
            kind: "platform",
          };
        case "update_model_allowlist":
          return {
            present: "Updating model allowlist",
            past: "Updated model allowlist",
            icon: "sparkles",
            kind: "platform",
          };
        case "update_system_models":
          return {
            present: "Updating system models",
            past: "Updated system models",
            icon: "sparkles",
            kind: "platform",
          };
        case "update_computer_type_policy":
          return {
            present: "Updating computer policies",
            past: "Updated computer policies",
            icon: "monitor",
            kind: "platform",
          };
        case "create_otel_destination":
          return {
            present: "Adding observability destination",
            past: "Added observability destination",
            detail: truncateText(
              getString(args, "name") ?? getString(args, "preset"),
              44
            ),
            icon: "chart",
            kind: "platform",
          };
        case "update_otel_destination":
          return {
            present: "Updating observability destination",
            past: "Updated observability destination",
            detail: truncateText(getString(args, "name"), 44),
            icon: "chart",
            kind: "platform",
          };
        case "delete_otel_destination":
          return {
            present: "Deleting observability destination",
            past: "Deleted observability destination",
            icon: "trash",
            kind: "platform",
          };
        case "test_otel_destination":
          return {
            present: "Testing observability destination",
            past: "Tested observability destination",
            icon: "chart",
            kind: "platform",
          };
        case "export_session_otel":
          return {
            present: "Exporting session trace",
            past: "Exported session trace",
            icon: "chart",
            kind: "platform",
          };
        default:
          return {
            present: "Updating workspace settings",
            past: "Updated workspace settings",
            icon: "sliders",
            kind: "platform",
          };
      }
    }

    case "platform_delete": {
      const agentName = resolveAgentName(args, result, agentNamesById);
      switch (action) {
        case "delete_agent":
          return {
            present: "Deleting agent",
            past: "Deleted agent",
            detail: agentName,
            icon: "trash",
            kind: "platform",
          };
        case "delete_branch":
          return {
            present: "Deleting branch",
            past: "Deleted branch",
            icon: "trash",
            kind: "platform",
          };
        case "delete_environment":
          return {
            present: "Deleting environment",
            past: "Deleted environment",
            icon: "trash",
            kind: "platform",
          };
        case "delete_feedback":
          return {
            present: "Deleting feedback",
            past: "Deleted feedback",
            icon: "trash",
            kind: "platform",
          };
        case "delete_knowledge_base":
          return {
            present: "Deleting knowledge base",
            past: "Deleted knowledge base",
            icon: "trash",
            kind: "platform",
          };
        case "soft_delete_kb_entry":
        case "purge_kb_entry":
          return {
            present: "Deleting document",
            past: "Deleted document",
            detail: formatCompactPath(getString(args, "path")),
            icon: "trash",
            kind: "platform",
          };
        case "delete_skill":
          return {
            present: "Deleting skill",
            past: "Deleted skill",
            icon: "trash",
            kind: "platform",
          };
        case "delete_plugin":
          return {
            present: "Deleting plugin",
            past: "Deleted plugin",
            icon: "trash",
            kind: "platform",
          };
        case "delete_eval":
          return {
            present: "Deleting evaluation",
            past: "Deleted evaluation",
            icon: "trash",
            kind: "platform",
          };
        case "delete_test_case":
          return {
            present: "Deleting test case",
            past: "Deleted test case",
            icon: "trash",
            kind: "platform",
          };
        case "delete_benchmark":
          return {
            present: "Deleting benchmark",
            past: "Deleted benchmark",
            icon: "trash",
            kind: "platform",
          };
        case "delete_mcp_server":
          return {
            present: "Deleting MCP server",
            past: "Deleted MCP server",
            icon: "trash",
            kind: "platform",
          };
        case "delete_cli_bundle":
          return {
            present: "Deleting CLI bundle",
            past: "Deleted CLI bundle",
            icon: "trash",
            kind: "platform",
          };
        case "delete_embed_config":
          return {
            present: "Deleting UI Studio setup",
            past: "Deleted UI Studio setup",
            icon: "trash",
            kind: "platform",
          };
        case "delete_member":
          return {
            present: "Removing member",
            past: "Removed member",
            icon: "trash",
            kind: "platform",
          };
        case "delete_invitation":
          return {
            present: "Revoking invitation",
            past: "Revoked invitation",
            icon: "trash",
            kind: "platform",
          };
        case "archive_session":
          return {
            present: "Archiving session",
            past: "Archived session",
            icon: "message",
            kind: "platform",
          };
        default:
          return {
            present: "Deleting resource",
            past: "Deleted resource",
            icon: "trash",
            kind: "platform",
          };
      }
    }

    default:
      return null;
  }
}

function formatBuiltinTool(
  toolName: string,
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    // Web tools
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
    case "web_browse": {
      const detail =
        extractDomainFromUrl(getString(args, "startUrl")) ??
        extractDomainFromUrl(getString(result, "finalUrl")) ??
        truncateText(getString(args, "goal"), 48);
      return {
        present: "Browsing",
        past: "Browsed",
        detail,
        icon: "globe",
        kind: "builtin",
      };
    }
    case "web_browse_interact": {
      const detail =
        extractDomainFromUrl(getString(args, "startUrl")) ??
        extractDomainFromUrl(getString(result, "finalUrl")) ??
        truncateText(getString(args, "goal"), 48);
      return {
        present: "Interacting with page",
        past: "Interacted with page",
        detail,
        icon: "globe",
        kind: "builtin",
      };
    }

    // Computer / Sandbox coding tools
    case "bash": {
      const rawCmd = getString(args, "command");
      const firstLine = rawCmd?.split(/\r?\n/)[0]?.trim();
      return {
        present: "Running command",
        past: "Ran command",
        detail: truncateText(firstLine, 48),
        icon: "terminal",
        kind: "builtin",
      };
    }
    case "read":
    case "read_file":
      return {
        present: "Reading file",
        past: "Read file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file",
        kind: "builtin",
      };
    case "write":
    case "write_file":
      return {
        present: "Writing file",
        past: "Wrote file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file-edit",
        kind: "builtin",
      };
    case "edit":
    case "edit_file":
      return {
        present: "Editing file",
        past: "Edited file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file-edit",
        kind: "builtin",
      };
    case "grep":
    case "search_files":
      return {
        present: "Searching files",
        past: "Searched files",
        detail: truncateText(
          getString(args, "pattern") ?? getString(args, "query"),
          44
        ),
        icon: "search",
        kind: "builtin",
      };
    case "find":
      return {
        present: "Finding files",
        past: "Found files",
        detail:
          truncateText(getString(args, "pattern"), 44) ??
          formatCompactPath(getString(args, "path")),
        icon: "search",
        kind: "builtin",
      };
    case "ls":
    case "list_files":
      return {
        present: "Listing files",
        past: "Listed files",
        detail: formatCompactPath(getString(args, "path")),
        icon: "folder",
        kind: "builtin",
      };
    case "read_pdf_pages":
      return {
        present: "Reading PDF",
        past: "Read PDF",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "file")
        ),
        icon: "file",
        kind: "builtin",
      };

    // Computer Desktop tools
    case "desktop_screenshot":
      return {
        present: "Taking screenshot",
        past: "Took screenshot",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_click":
      return {
        present: "Clicking on screen",
        past: "Clicked on screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_move":
      return {
        present: "Moving cursor",
        past: "Moved cursor",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_drag":
      return {
        present: "Dragging on screen",
        past: "Dragged on screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_type":
      return {
        present: "Typing text",
        past: "Typed text",
        detail: truncateText(getString(args, "text"), 36),
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_key":
      return {
        present: "Pressing key",
        past: "Pressed key",
        detail: truncateText(
          getString(args, "key") ?? getString(args, "keys"),
          30
        ),
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_scroll":
      return {
        present: "Scrolling screen",
        past: "Scrolled screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_open_url":
      return {
        present: "Opening URL",
        past: "Opened URL",
        detail: extractDomainFromUrl(getString(args, "url")),
        icon: "globe",
        kind: "builtin",
      };

    // Skills
    case "list_skill_files":
      return {
        present: "Listing skill files",
        past: "Listed skill files",
        detail: truncateText(
          getString(args, "skillSlug") ?? getString(args, "skill"),
          40
        ),
        icon: "folder",
        kind: "builtin",
      };
    case "read_skill_file":
      return {
        present: "Reading skill file",
        past: "Read skill file",
        detail: formatCompactPath(getString(args, "path")),
        icon: "file",
        kind: "builtin",
      };

    // Knowledge Base tools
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

    // Memory tools
    case "memory_list": {
      const scope = getString(args, "scope");
      const detail =
        scope === "agent"
          ? "Agent"
          : scope === "user"
            ? "User"
            : undefined;
      return {
        present: "Listing memories",
        past: "Listed memories",
        detail,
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

    // Images, MCP Connect, User Questions, Feedback & Subagents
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
      const detail =
        total === 0 ? "cleared" : `${done}/${total} completed`;
      return {
        present: "Updating task plan",
        past: "Updated task plan",
        detail,
        icon: "file-edit",
        kind: "builtin",
      };
    }
    case "artifact_list":
      return {
        present: "Browsing artifacts",
        past: "Browsed artifacts",
        detail: typeof args?.folderPath === "string" ? args.folderPath : undefined,
        icon: "file",
        kind: "builtin",
      };
    case "artifact_search":
      return {
        present: "Searching artifacts",
        past: "Searched artifacts",
        detail: typeof args?.query === "string" ? args.query : undefined,
        icon: "search",
        kind: "builtin",
      };
    case "artifact_read":
      return {
        present: "Reading artifact",
        past: "Read artifact",
        icon: "file",
        kind: "builtin",
      };
    case "artifact_create_page":
      return {
        present: "Creating page",
        past: "Created page",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_edit_page":
      return {
        present: "Editing page",
        past: "Edited page",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_mkdir":
      return {
        present: "Creating folder",
        past: "Created folder",
        detail: typeof args?.path === "string" ? args.path : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_move":
      return {
        present: "Moving artifact",
        past: "Moved artifact",
        detail:
          typeof args?.newName === "string"
            ? args.newName
            : typeof args?.targetFolderPath === "string"
              ? args.targetFolderPath
              : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_tag":
      return {
        present: "Tagging artifact",
        past: "Tagged artifact",
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_trash":
      return {
        present: args?.restore ? "Restoring artifact" : "Trashing artifact",
        past: args?.restore ? "Restored artifact" : "Trashed artifact",
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_list_comments":
      return {
        present: "Reading review comments",
        past: "Read review comments",
        icon: "message",
        kind: "builtin",
      };
    case "artifact_reply_comment":
    case "artifact_address_comment":
      return {
        present: "Replying to review comment",
        past: "Replied to review comment",
        icon: "message",
        kind: "builtin",
      };
    case "artifact_save_image":
      return {
        present: "Saving image artifact",
        past: "Saved image artifact",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "image",
        kind: "builtin",
      };
    case "db_list_databases":
      return {
        present: "Listing databases",
        past: "Listed databases",
        icon: "database",
        kind: "builtin",
      };
    case "db_create_database":
      return {
        present: "Creating database",
        past: "Created database",
        detail: typeof args?.name === "string" ? args.name : undefined,
        icon: "database",
        kind: "builtin",
      };
    case "db_delete_database":
      return {
        present: "Deleting database",
        past: "Deleted database",
        icon: "database",
        kind: "builtin",
      };
    case "db_describe_database":
      return {
        present: "Inspecting database schema",
        past: "Inspected database schema",
        icon: "database",
        kind: "builtin",
      };
    case "db_create_table":
      return {
        present: "Creating table",
        past: "Created table",
        detail: typeof args?.name === "string" ? args.name : undefined,
        icon: "database",
        kind: "builtin",
      };
    case "db_alter_table":
      return {
        present: args?.dryRun ? "Previewing schema change" : "Updating table schema",
        past: args?.dryRun ? "Previewed schema change" : "Updated table schema",
        icon: "database",
        kind: "builtin",
      };
    case "db_delete_table":
      return {
        present: "Deleting table",
        past: "Deleted table",
        icon: "database",
        kind: "builtin",
      };
    case "db_list_snapshots":
      return {
        present: "Listing table snapshots",
        past: "Listed table snapshots",
        icon: "database",
        kind: "builtin",
      };
    case "db_restore_snapshot":
      return {
        present: "Restoring table snapshot",
        past: "Restored table snapshot",
        icon: "database",
        kind: "builtin",
      };
    case "db_query":
      return {
        present: "Querying table",
        past: "Queried table",
        icon: "database",
        kind: "builtin",
      };
    case "db_sql_query":
      return {
        present: "Running read-only SQL",
        past: "Ran read-only SQL",
        icon: "database",
        kind: "builtin",
      };
    case "db_get_row":
      return {
        present: "Reading row",
        past: "Read row",
        icon: "database",
        kind: "builtin",
      };
    case "db_insert_row":
      return {
        present: "Inserting row",
        past: "Inserted row",
        icon: "database",
        kind: "builtin",
      };
    case "db_update_row":
      return {
        present: "Updating row",
        past: "Updated row",
        icon: "database",
        kind: "builtin",
      };
    case "db_delete_row":
      return {
        present: "Deleting row",
        past: "Deleted row",
        icon: "database",
        kind: "builtin",
      };
    case "db_bulk_upsert":
    case "db_bulk_update":
    case "db_bulk_delete":
    case "db_import_file":
      return {
        present:
          toolName === "db_bulk_delete"
            ? "Bulk deleting rows"
            : toolName === "db_import_file"
              ? "Importing rows"
              : "Updating rows",
        past:
          toolName === "db_bulk_delete"
            ? "Bulk deleted rows"
            : toolName === "db_import_file"
              ? "Imported rows"
              : "Updated rows",
        icon: "database",
        kind: "builtin",
      };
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

/**
 * Formats any Orren built-in, Orren Platform MCP, or external MCP tool call
 * into human-readable, tense-aware display metadata.
 */
export function formatToolCallDisplay(
  ctx: OrrenToolCallFormatContext,
  customFormatter?: OrrenToolCallFormatter
): OrrenFormattedToolCall {
  const rawName = (ctx.toolName || "").trim();
  const args = tryParseJsonObject(ctx.args);
  const result = tryParseJsonObject(ctx.result);

  let spec: VerbSpec | null = null;

  // Check qualified MCP naming: mcp__<server>__<tool>
  const qualifiedMatch = /^mcp__(.+?)__(.+)$/.exec(rawName);
  if (qualifiedMatch) {
    const rawServer = qualifiedMatch[1]!;
    const bareTool = qualifiedMatch[2]!;
    const serverKey = rawServer.toLowerCase();
    const explicitServerKey = ctx.mcpServerName?.trim().toLowerCase();

    // Only treat qualified tools as first-class platform/builtin when coming from
    // an Orren platform namespace so third-party tools named e.g. `read` stay MCP.
    if (
      PLATFORM_SERVER_NAMES.has(serverKey) ||
      (explicitServerKey && PLATFORM_SERVER_NAMES.has(explicitServerKey))
    ) {
      spec =
        formatPlatformTool(bareTool, args, result, ctx.agentNamesById) ??
        formatBuiltinTool(bareTool, args, result);
    }

    if (!spec) {
      const serverLabel = formatServerDisplayName(
        ctx.mcpServerName || rawServer
      );
      const prettyTool = humanizeMcpToolName(bareTool, serverLabel);
      spec = {
        present: `Calling ${prettyTool}`,
        past: `Called ${prettyTool}`,
        serverLabel,
        icon: "plug",
        kind: "mcp",
      };
    }
  } else {
    // Unqualified tool: try Orren Platform MCP -> Built-in -> External MCP fallback
    spec =
      formatPlatformTool(rawName, args, result, ctx.agentNamesById) ??
      formatBuiltinTool(rawName, args, result);

    if (!spec) {
      // Handle dot-namespaced tools (e.g. "analytics.query_revenue_metrics")
      const dotMatch =
        !ctx.mcpServerName && /^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_.-]+)$/.exec(rawName);
      const serverLabel = formatServerDisplayName(
        ctx.mcpServerName || (dotMatch ? dotMatch[1] : undefined)
      );
      const toolPart = dotMatch ? dotMatch[2]! : rawName;
      const prettyTool = humanizeMcpToolName(toolPart, serverLabel);
      spec = {
        present: `Calling ${prettyTool}`,
        past: `Called ${prettyTool}`,
        serverLabel,
        icon: serverLabel ? "plug" : "wrench",
        kind: "mcp",
      };
    }
  }

  const defaultFormatted = finalizeVerb(spec, rawName, ctx.status);
  if (customFormatter) {
    const overridden = customFormatter(ctx, defaultFormatted);
    if (overridden) {
      return overridden;
    }
  }
  return defaultFormatted;
}

export interface OrrenToolTimingLike {
  durationMs?: number;
  createdAt?: number;
  startedAt?: number;
  finishedAt?: number;
  done?: boolean;
}

/**
 * Formats an elapsed tool work duration in ms into a compact human string
 * (e.g. "<1s", "14s", "1m 24s", "2m", "1h 5m"). Returns "" when <= 0.
 */
export function formatToolWorkDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "";
  if (durationMs < 1000) return "<1s";
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

/**
 * Computes total work duration (ms) for a contiguous group of tool calls.
 * Uses wall-clock span across the group when available, falling back to the sum
 * of individual `durationMs` entries for synthetic/legacy steps.
 */
export function computeToolGroupDurationMs(
  tools: readonly OrrenToolTimingLike[],
  nowMs?: number
): number {
  if (tools.length === 0) return 0;

  let minStart = Infinity;
  let maxEnd = -Infinity;
  let sumDuration = 0;

  for (const t of tools) {
    const dur =
      typeof t.durationMs === "number" && Number.isFinite(t.durationMs) && t.durationMs > 0
        ? t.durationMs
        : 0;
    sumDuration += dur;

    const start =
      typeof t.startedAt === "number" && Number.isFinite(t.startedAt)
        ? t.startedAt
        : typeof t.createdAt === "number" && Number.isFinite(t.createdAt)
          ? dur > 0
            ? t.createdAt - dur
            : t.createdAt
          : undefined;

    const end =
      typeof t.finishedAt === "number" && Number.isFinite(t.finishedAt)
        ? t.finishedAt
        : typeof t.startedAt === "number" && Number.isFinite(t.startedAt) && dur > 0
          ? t.startedAt + dur
          : typeof t.createdAt === "number" && Number.isFinite(t.createdAt)
            ? t.createdAt
            : undefined;

    if (start !== undefined && start < minStart) minStart = start;
    if (end !== undefined && end > maxEnd) maxEnd = end;
  }

  const hasRunning = tools.some((t) => t.done === false);
  if (hasRunning && typeof nowMs === "number" && Number.isFinite(nowMs)) {
    if (Number.isFinite(minStart)) {
      return Math.max(0, nowMs - minStart);
    }
    return sumDuration;
  }

  const wallSpan =
    Number.isFinite(minStart) && Number.isFinite(maxEnd) && maxEnd > minStart
      ? maxEnd - minStart
      : 0;

  if (wallSpan > 0) return wallSpan;
  return sumDuration;
}

/**
 * Formats the settled summary label for a collapsed tool call group, e.g.
 * "Worked for 18s (12 tools)" or "Worked for 1m 4s (5 tools · 1 failed)".
 */
export function formatToolGroupSummary(params: {
  count: number;
  durationMs: number;
  errorCount?: number;
}): string {
  const count = Math.max(0, Math.floor(params.count));
  const errorCount = Math.max(0, Math.floor(params.errorCount ?? 0));
  const toolUnit = count === 1 ? "tool" : "tools";
  const countPart =
    errorCount > 0
      ? `${count} ${toolUnit} · ${errorCount} failed`
      : `${count} ${toolUnit}`;
  const dur = formatToolWorkDuration(params.durationMs);
  return dur ? `Worked for ${dur} (${countPart})` : `Used ${countPart}`;
}
