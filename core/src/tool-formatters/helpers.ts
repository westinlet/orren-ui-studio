import type {
  OrrenFormattedToolCall,
  OrrenToolCallDisplayStatus,
  OrrenToolTimingLike,
  VerbSpec,
} from "./types";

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

export const PLATFORM_SERVER_NAMES = new Set([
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

export function tryParseJsonObject(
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

export function getString(
  obj: Record<string, unknown> | null | undefined,
  key: string
): string | undefined {
  const val = obj?.[key];
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getNumber(
  obj: Record<string, unknown> | null | undefined,
  key: string
): number | undefined {
  const val = obj?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
}

export function getNestedString(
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

export function truncateText(
  text: string | undefined,
  max = 50
): string | undefined {
  if (!text) return undefined;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

export function isOpaqueId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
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

export function formatCompactPath(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  let cleaned = raw.trim();
  if (!cleaned || cleaned === "." || cleaned === "./") return undefined;
  cleaned = cleaned
    .replace(/^\/workspace\//, "")
    .replace(/^\/home\/user\//, "~/")
    .replace(/^\/+/, "");
  if (!cleaned || isOpaqueId(cleaned)) return undefined;
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length <= 2) {
    return truncateText(parts.join("/"), 48);
  }
  return truncateText(parts.slice(-2).join("/"), 48);
}

export function formatRepoSlug(raw?: string): string | undefined {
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
  return spaced ? spaced.split(/\s+/).filter(Boolean) : [];
}

function formatWord(word: string): string {
  const lower = word.toLowerCase();
  const acronym = KNOWN_ACRONYMS[lower];
  if (acronym) return acronym;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function formatServerDisplayName(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    /\s/.test(trimmed) ||
    (/[A-Z]/.test(trimmed) && /[a-z]/.test(trimmed) && !/[_-]/.test(trimmed))
  ) {
    return trimmed;
  }
  const words = splitIdentifierWords(trimmed);
  return words.length > 0 ? words.map(formatWord).join(" ") : trimmed;
}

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
  if (
    phrase.length >= 2 &&
    phrase[0] === phrase[0]!.toUpperCase() &&
    phrase[1] === phrase[1]!.toUpperCase()
  ) {
    return phrase;
  }
  return phrase.charAt(0).toLowerCase() + phrase.slice(1);
}

export function finalizeVerb(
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

export function resolveAgentName(
  args: Record<string, unknown> | null,
  result: Record<string, unknown> | null,
  agentNamesById?: Record<string, string>
): string | undefined {
  const fromArgsName = getString(args, "agentName") ?? getString(args, "name");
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
      typeof t.durationMs === "number" &&
      Number.isFinite(t.durationMs) &&
      t.durationMs > 0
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
        : typeof t.startedAt === "number" &&
            Number.isFinite(t.startedAt) &&
            dur > 0
          ? t.startedAt + dur
          : typeof t.createdAt === "number" && Number.isFinite(t.createdAt)
            ? t.createdAt
            : undefined;

    if (start !== undefined && start < minStart) minStart = start;
    if (end !== undefined && end > maxEnd) maxEnd = end;
  }

  const hasRunning = tools.some((t) => t.done === false);
  if (hasRunning && typeof nowMs === "number" && Number.isFinite(nowMs)) {
    return Number.isFinite(minStart) ? Math.max(0, nowMs - minStart) : sumDuration;
  }

  const wallSpan =
    Number.isFinite(minStart) && Number.isFinite(maxEnd) && maxEnd > minStart
      ? maxEnd - minStart
      : 0;

  return wallSpan > 0 ? wallSpan : sumDuration;
}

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
