import {
  corsHeaders,
  jsonWithCors,
  orrenGatewayFetch,
  requireOrrenApiKey,
} from "@/lib/orren-server";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * GET /api/orren/sessions/:sessionId
 * Fetches a session and its persisted steps for custom REST frontends.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { sessionId } = await context.params;
  const upstream = await orrenGatewayFetch(
    `/v1/sessions/${encodeURIComponent(sessionId)}`
  );
  const data = await upstream.json().catch(() => ({}));
  return jsonWithCors(data, { status: upstream.status, req });
}
