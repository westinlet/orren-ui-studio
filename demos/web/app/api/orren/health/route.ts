import {
  ORREN_AGENT_ID,
  ORREN_API_KEY,
  ORREN_EMBED_ID,
  ORREN_ENVIRONMENT,
  ORREN_GATEWAY_URL,
  ORREN_PERSISTENT_EMBED_ID,
  ORREN_SPECIALIST_AGENT_ID,
  corsHeaders,
  jsonWithCors,
} from "@/lib/orren-server";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  return jsonWithCors(
    {
      ok: true,
      gatewayUrl: ORREN_GATEWAY_URL,
      environment: ORREN_ENVIRONMENT,
      configured: {
        apiKey: Boolean(ORREN_API_KEY && !ORREN_API_KEY.includes("replace_with_")),
        agentId: Boolean(ORREN_AGENT_ID && !ORREN_AGENT_ID.includes("replace_with_")),
        specialistAgentId: Boolean(ORREN_SPECIALIST_AGENT_ID),
        embedId: Boolean(ORREN_EMBED_ID),
        persistentEmbedId: Boolean(ORREN_PERSISTENT_EMBED_ID),
        iframeEmbedId: Boolean(process.env.NEXT_PUBLIC_ORREN_IFRAME_EMBED_ID),
        publicEmbedId: Boolean(process.env.NEXT_PUBLIC_ORREN_PUBLIC_EMBED_ID),
      },
      publicConfig: {
        agentId: ORREN_AGENT_ID || null,
        specialistAgentId: ORREN_SPECIALIST_AGENT_ID || null,
        hasMultiAgent: Boolean(ORREN_AGENT_ID && ORREN_SPECIALIST_AGENT_ID),
      },
    },
    { req }
  );
}
