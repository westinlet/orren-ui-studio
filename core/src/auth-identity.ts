import { decodeJwtPayload } from "./sse";

export interface OrrenAuthIdentityParams {
  authToken?: string;
  userId?: string;
  organizationId?: string;
  publicEmbedId?: string;
  embedId?: string;
  mobileEmbedId?: string;
  proxyUrl?: string;
  gatewayUrl?: string;
}

function hashOpaqueToken(token: string): string {
  // Combine two independent 32-bit hashes (FNV-1a + djb2) with token length
  // so distinct opaque credentials deterministically produce distinct keys
  // without leaking raw secrets into React state keys or logs.
  let fnv = 0x811c9dc5;
  let djb2 = 5381;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 0x01000193) >>> 0;
    djb2 = ((djb2 << 5) + djb2 + code) >>> 0;
  }
  return `opaque:${token.length}:${fnv.toString(16).padStart(8, "0")}:${djb2.toString(16).padStart(8, "0")}`;
}

function readClaim(
  payload: Record<string, unknown>,
  ...keys: string[]
): string {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}

function deriveTokenIdentityPart(authToken?: string): string {
  const trimmed = authToken?.trim() ?? "";
  if (!trimmed) return "none";
  const payload = decodeJwtPayload(trimmed);
  if (payload) {
    const sub = readClaim(payload, "sub", "userId");
    const orgId = readClaim(payload, "orgId", "organizationId");
    const publicId = readClaim(payload, "publicId", "publicEmbedId");
    const embedConfigId = readClaim(payload, "embedConfigId", "embedId");
    const agentId = readClaim(payload, "agentId");
    const environmentId = readClaim(payload, "environmentId");
    if (
      sub ||
      orgId ||
      publicId ||
      embedConfigId ||
      agentId ||
      environmentId
    ) {
      return `jwt:${JSON.stringify([
        sub,
        orgId,
        publicId,
        embedConfigId,
        agentId,
        environmentId,
      ])}`;
    }
  }
  return hashOpaqueToken(trimmed);
}

/**
 * Derives a stable, deterministic identity fingerprint for an SDK provider session.
 *
 * Routine JWT refreshes for the same subject/tenant/embed keep the same key,
 * while switching users, organizations, embed setups, gateway/proxy targets,
 * or opaque tokens yields a distinct key so providers can abort in-flight
 * streams and clear user-scoped state cleanly.
 */
export function deriveAuthIdentityKey(params: OrrenAuthIdentityParams): string {
  const userId = params.userId?.trim() ?? "";
  const organizationId = params.organizationId?.trim() ?? "";
  const embedTarget =
    params.mobileEmbedId?.trim() ||
    params.publicEmbedId?.trim() ||
    params.embedId?.trim() ||
    "";
  const proxyUrl = params.proxyUrl?.trim().replace(/\/+$/, "") ?? "";
  const gatewayUrl = params.gatewayUrl?.trim().replace(/\/+$/, "") ?? "";
  const tokenPart = deriveTokenIdentityPart(params.authToken);

  return JSON.stringify([
    userId,
    organizationId,
    embedTarget,
    proxyUrl,
    gatewayUrl,
    tokenPart,
  ]);
}
