import {
  ORREN_AGENT_ID,
  ORREN_EMBED_ID,
  ORREN_ENVIRONMENT,
  ORREN_PERSISTENT_EMBED_ID,
  ORREN_SPECIALIST_AGENT_ID,
  corsHeaders,
  jsonWithCors,
  orrenGatewayFetch,
  requireOrrenApiKey,
} from "@/lib/orren-server";
import {
  buildServerSessionContext,
  getSummitCustomer,
} from "@/lib/summit-data";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

interface EmbedTokenRequestBody {
  /** Select one of Summit Supply's demo personas (defaults to Maya Lin). */
  personaId?: string;
  /** Explicit end-user ID override (in production, derive from your auth session cookie/JWT!). */
  userId?: string;
  /** Include server-trusted Summit Supply account + orders context in the staged token. */
  includeServerContext?: boolean;
  /** Optional extra server-trusted session context merged with account context. */
  extraContext?: Record<string, unknown>;
  /** Include both primary & specialist agents for the Multi-Agent Workspace demo. */
  multiAgent?: boolean;
  /** Mint a token for 1:1 Persistent ("God") Sessions mode. */
  persistent?: boolean;
  /** Optional explicit embedId override. */
  embedId?: string;
  /** Optional mobile App Attest / Play Integrity device key ID (React Native SDK). */
  mobileDeviceKeyId?: string;
  /** Token lifetime in seconds (default 900 = 15 min). */
  ttlSeconds?: number;
}

/**
 * POST /api/orren/embed-token
 *
 * Mints a short-lived, user-scoped `orren_emb_...` client token from Orren's Agent Gateway.
 * Your Organization Service API Key (`ORREN_API_KEY`) stays strictly on this server.
 */
export async function POST(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  let body: EmbedTokenRequestBody = {};
  try {
    body = (await req.json()) as EmbedTokenRequestBody;
  } catch {
    body = {};
  }

  // In a real SaaS app, authenticate the caller from your own session cookie/JWT
  // rather than trusting personaId/userId from the request body.
  const customer = getSummitCustomer(body.personaId);
  const userId = (body.userId || customer.id).trim();

  const resolvedEmbedId = body.embedId
    ? body.embedId.trim()
    : body.persistent && ORREN_PERSISTENT_EMBED_ID
      ? ORREN_PERSISTENT_EMBED_ID
      : !body.multiAgent && ORREN_EMBED_ID
        ? ORREN_EMBED_ID
        : undefined;

  const allowedAgentIds =
    body.multiAgent && ORREN_AGENT_ID && ORREN_SPECIALIST_AGENT_ID
      ? [ORREN_AGENT_ID, ORREN_SPECIALIST_AGENT_ID]
      : undefined;

  if (!resolvedEmbedId && !ORREN_AGENT_ID) {
    return jsonWithCors(
      {
        error:
          "Set ORREN_AGENT_ID (or ORREN_EMBED_ID) in packages/demos/web/.env.local.",
      },
      { status: 500, req }
    );
  }

  const serverContext = body.includeServerContext
    ? {
        ...buildServerSessionContext(customer),
        ...(body.extraContext ?? {}),
      }
    : undefined;

  const payload: Record<string, unknown> = {
    userId,
    userDisplayName: customer.name,
    userAvatarUrl: customer.avatarUrl,
    ttlSeconds: body.ttlSeconds ?? 900,
    ...(resolvedEmbedId
      ? { embedId: resolvedEmbedId }
      : {
          agentId: ORREN_AGENT_ID,
          environment: ORREN_ENVIRONMENT,
          ...(allowedAgentIds ? { allowedAgentIds } : {}),
        }),
    ...(body.persistent ? { persistent: true } : {}),
    ...(serverContext ? { context: serverContext } : {}),
    ...(body.mobileDeviceKeyId
      ? { mobileDeviceKeyId: body.mobileDeviceKeyId }
      : {}),
  };

  const upstream = await orrenGatewayFetch("/v1/embed/tokens", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const data = await upstream.json().catch(() => ({
    error: `Orren Gateway returned HTTP ${upstream.status}`,
  }));

  if (!upstream.ok) {
    return jsonWithCors(data, { status: upstream.status, req });
  }

  return jsonWithCors(
    {
      ...data,
      user: {
        id: userId,
        name: customer.name,
        email: customer.email,
        company: customer.company,
        planTier: customer.planTier,
        avatarUrl: customer.avatarUrl,
      },
      stagedContextIncluded: Boolean(serverContext),
    },
    { status: 200, req }
  );
}
