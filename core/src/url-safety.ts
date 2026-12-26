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

export interface OrrenTrustedOAuthOriginsParams {
  /** Configured Orren Agent Gateway URL (e.g. `https://gateway.orren.so`). */
  gatewayUrl?: string | null;
  /** Optional customer backend proxy URL (absolute or relative to `browserOrigin`). */
  proxyUrl?: string | null;
  /** Optional explicit application origin hosting `/api/mcp-oauth/*` (e.g. `https://app.example.com`). */
  appOrigin?: string | null;
  /** Optional additional trusted origins permitted for MCP OAuth redirects. */
  allowedOAuthOrigins?: string[] | null;
  /** Optional current browser origin (`window.location.origin`). */
  browserOrigin?: string | null;
}

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);
const ENCODED_TRAVERSAL_RE = /%(?:2e|2f|5c)/i;
const SAFE_IMAGE_DOWNLOAD_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i;
const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".localhost")
  );
}

function parseStrictOAuthOrigin(
  raw: string | null | undefined,
  baseOrigin?: string | null
): URL | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return null;
  try {
    const parsed = baseOrigin ? new URL(trimmed, baseOrigin) : new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "https:") {
      return parsed.hostname.trim().length > 0 ? parsed : null;
    }
    if (protocol === "http:" && isLoopbackHostname(parsed.hostname)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function deriveGatewayApexOrigin(gatewayParsed: URL): string | null {
  const normalizedHost = gatewayParsed.hostname
    .toLowerCase()
    .replace(/\.+$/, "");
  if (!normalizedHost.startsWith("gateway.")) return null;
  const apexHost = normalizedHost.slice("gateway.".length);
  const rawLabels = apexHost.split(".");
  if (rawLabels.length < 2) return null;
  if (!rawLabels.every((label) => HOST_LABEL_RE.test(label))) return null;
  const portSuffix = gatewayParsed.port ? `:${gatewayParsed.port}` : "";
  try {
    const apexUrl = new URL(`${gatewayParsed.protocol}//${apexHost}${portSuffix}`);
    return apexUrl.origin;
  } catch {
    return null;
  }
}

function hasUnsafePathSegment(rawPath: string): boolean {
  if (ENCODED_TRAVERSAL_RE.test(rawPath) || rawPath.includes("\\")) {
    return true;
  }
  return rawPath.split("/").some((segment) => segment === "..");
}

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
  return set.size > 0 ? set : null;
}

/**
 * Validates that a URL is safe to use in `<a href download>` or image download triggers.
 * Strictly allows only `blob:` URLs or base64-encoded raster image data URIs
 * (`png`, `jpeg`, `jpg`, `gif`, `webp`).
 */
export function isSafeImageDownloadUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed.startsWith("blob:")) return true;
  return SAFE_IMAGE_DOWNLOAD_DATA_URI_RE.test(trimmed);
}

/**
 * Derives a deduplicated list of strictly validated trusted origins for MCP OAuth
 * connect flows. Only `https:` origins (or `http:` for loopback hosts) are admitted.
 *
 * When `gatewayUrl` uses a `gateway.<domain>` hostname with at least two domain
 * labels (e.g. `gateway.orren.so` -> `https://orren.so`), the corresponding apex
 * app origin is included automatically while preserving any explicit port.
 */
export function deriveTrustedOAuthOrigins(
  params: OrrenTrustedOAuthOriginsParams
): string[] {
  const origins = new Set<string>();
  const browserParsed = parseStrictOAuthOrigin(params.browserOrigin);
  const validBrowserOrigin = browserParsed ? browserParsed.origin : null;
  if (validBrowserOrigin) {
    origins.add(validBrowserOrigin);
  }

  const gatewayParsed = parseStrictOAuthOrigin(
    params.gatewayUrl,
    validBrowserOrigin
  );
  if (gatewayParsed) {
    origins.add(gatewayParsed.origin);
    const apexOrigin = deriveGatewayApexOrigin(gatewayParsed);
    if (apexOrigin) {
      origins.add(apexOrigin);
    }
  }

  const proxyParsed = parseStrictOAuthOrigin(
    params.proxyUrl,
    validBrowserOrigin
  );
  if (proxyParsed) {
    origins.add(proxyParsed.origin);
  }

  const appParsed = parseStrictOAuthOrigin(
    params.appOrigin,
    validBrowserOrigin
  );
  if (appParsed) {
    origins.add(appParsed.origin);
  }

  if (Array.isArray(params.allowedOAuthOrigins)) {
    for (const entry of params.allowedOAuthOrigins) {
      const parsed = parseStrictOAuthOrigin(entry);
      if (parsed) {
        origins.add(parsed.origin);
      }
    }
  }

  return Array.from(origins);
}

/**
 * Derives a deduplicated list of trusted origins from configured URLs
 * (such as `gatewayUrl`, `proxyUrl`, and optional current browser origin).
 */
export function deriveTrustedOrigins(
  urls: Array<string | null | undefined>,
  baseOrigin?: string | null
): string[] {
  const origins = new Set<string>();
  if (baseOrigin && baseOrigin.trim()) {
    try {
      origins.add(new URL(baseOrigin.trim()).origin);
    } catch {
      // ignore invalid base origin
    }
  }
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const trimmed = raw.trim();
    try {
      const parsed = baseOrigin ? new URL(trimmed, baseOrigin) : new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        origins.add(parsed.origin);
      }
    } catch {
      // ignore invalid or relative URLs when no baseOrigin is available
    }
  }
  return Array.from(origins);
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
 * (with no embedded credentials, no path traversal or encoded separators, and matching
 * an explicit `allowedOrigins` allowlist) or, when enabled, a normalized relative
 * `/api/mcp-oauth/...` path.
 *
 * Absolute URLs are rejected when `allowedOrigins` is omitted or empty.
 */
export function isSafeMcpConnectUrl(
  rawUrl: string,
  options?: OrrenSafeMcpUrlOptions
): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed) || trimmed.includes("\\")) {
    return false;
  }

  const allowPreviewHash = options?.allowPreviewHash ?? true;
  const allowRelativePath = options?.allowRelativePath ?? true;

  if (allowPreviewHash && trimmed === "#sample-oauth-preview") {
    return true;
  }
  if (
    allowRelativePath &&
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//")
  ) {
    const rawPathOnly = trimmed.split(/[?#]/, 1)[0] ?? "";
    if (hasUnsafePathSegment(rawPathOnly)) return false;
    try {
      const normalized = new URL(trimmed, "https://orren.invalid");
      if (normalized.origin !== "https://orren.invalid") return false;
      if (hasUnsafePathSegment(normalized.pathname)) return false;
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
    const rawPathOnly = trimmed
      .slice(parsed.origin.length)
      .split(/[?#]/, 1)[0] ?? "";
    if (
      hasUnsafePathSegment(rawPathOnly) ||
      hasUnsafePathSegment(parsed.pathname)
    ) {
      return false;
    }
    if (!parsed.pathname.startsWith("/api/mcp-oauth/")) {
      return false;
    }
    const allowedOrigins = normalizeAllowedOrigins(options?.allowedOrigins);
    if (allowedOrigins === null) {
      return false;
    }
    return allowedOrigins.has(parsed.origin.toLowerCase());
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
