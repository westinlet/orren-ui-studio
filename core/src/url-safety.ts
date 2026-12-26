export interface OrrenMcpConnectPayload {
  type: "orren_mcp_oauth_connect";
  status?: string;
  mcpServerId: string;
  serverName: string;
  description?: string;
  reason?: string | null;
  connectUrl: string;
  expiresAt?: number;
}

export interface OrrenSafeMcpUrlOptions {
  /** Allow relative `/api/mcp-oauth/...` paths (true by default for web; set false for native). */
  allowRelativePath?: boolean;
  /** Allow `#sample-oauth-preview` placeholder (true by default for web previews). */
  allowPreviewHash?: boolean;
  /** Optional allowlist of trusted origins (e.g., `["https://app.example.com"]`) for absolute OAuth URLs. */
  allowedOrigins?: string[];
}

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);
const ENCODED_TRAVERSAL_SEGMENT_RE = /\/(?:\.|%2e){2}(?:\/|$)/i;

function normalizeAllowedOrigins(origins?: string[]): Set<string> | null {
  if (!origins || origins.length === 0) return null;
  const set = new Set<string>();
  for (const raw of origins) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      set.add(new URL(raw.trim()).origin.toLowerCase());
    } catch {
      // Ignore malformed origin entries
    }
  }
  return set;
}

/**
 * Validates that a URL is safe to open externally in a browser popup, anchor,
 * or native `Linking.openURL` call.
 *
 * Strictly permits only `https:`, `http:`, and `mailto:` schemes, rejecting
 * `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative `//`,
 * control characters, and embedded credentials.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed.startsWith("//") || trimmed.startsWith("\\\\")) return false;

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(protocol)) {
      return false;
    }
    if (protocol === "mailto:") {
      return parsed.pathname.trim().length > 0 && !/\s/.test(trimmed);
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return parsed.hostname.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Validates an MCP OAuth connection URL.
 * Requires either an allowed `https:`/`http:` URL targeting `/api/mcp-oauth/...`
 * (with no embedded credentials, no path traversal, and matching `allowedOrigins` when specified)
 * or, when enabled, a normalized relative `/api/mcp-oauth/...` path.
 */
export function isSafeMcpConnectUrl(
  rawUrl: string,
  options?: OrrenSafeMcpUrlOptions
): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;

  const allowPreviewHash = options?.allowPreviewHash ?? true;
  const allowRelativePath = options?.allowRelativePath ?? true;

  if (allowPreviewHash && trimmed === "#sample-oauth-preview") {
    return true;
  }
  if (
    allowRelativePath &&
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    try {
      const normalized = new URL(trimmed, "https://orren.invalid");
      if (normalized.origin !== "https://orren.invalid") return false;
      if (ENCODED_TRAVERSAL_SEGMENT_RE.test(normalized.pathname)) return false;
      return normalized.pathname.startsWith("/api/mcp-oauth/");
    } catch {
      return false;
    }
  }

  if (!isSafeExternalUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== "https:" && protocol !== "http:") {
      return false;
    }
    if (ENCODED_TRAVERSAL_SEGMENT_RE.test(parsed.pathname)) {
      return false;
    }
    if (!parsed.pathname.startsWith("/api/mcp-oauth/")) {
      return false;
    }
    const allowedOrigins = normalizeAllowedOrigins(options?.allowedOrigins);
    if (allowedOrigins !== null) {
      return allowedOrigins.has(parsed.origin.toLowerCase());
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses and validates an MCP OAuth connect tool result payload.
 * When `toolName` is supplied, only `connect_mcp_server` is accepted.
 */
export function parseMcpConnectToolResult(
  raw: string | undefined,
  toolName?: string,
  options?: OrrenSafeMcpUrlOptions
): OrrenMcpConnectPayload | null {
  if (!raw) return null;
  if (toolName && toolName !== "connect_mcp_server") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OrrenMcpConnectPayload>;
    if (
      parsed &&
      parsed.type === "orren_mcp_oauth_connect" &&
      typeof parsed.mcpServerId === "string" &&
      typeof parsed.serverName === "string" &&
      typeof parsed.connectUrl === "string" &&
      isSafeMcpConnectUrl(parsed.connectUrl, options)
    ) {
      return parsed as OrrenMcpConnectPayload;
    }
    return null;
  } catch {
    return null;
  }
}
