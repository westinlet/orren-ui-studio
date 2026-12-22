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
 * PATCH /api/orren/sessions/:sessionId/context
 * Updates (or merges/clears) server-trusted `sessionContext` in-place on an existing session.
 */
export async function PATCH(
  req: Request,
  routeContext: { params: Promise<{ sessionId: string }> }
) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { sessionId } = await routeContext.params;
  const body = (await req.json().catch(() => ({}))) as {
    context: string | Record<string, unknown> | null;
    merge?: boolean;
  };

  const upstream = await orrenGatewayFetch(
    `/v1/sessions/${encodeURIComponent(sessionId)}/context`,
    {
      method: "PATCH",
      body: JSON.stringify({
        context: body.context,
        ...(body.merge ? { merge: true } : {}),
      }),
    }
  );

  const data = await upstream.json().catch(() => ({}));
  return jsonWithCors(data, { status: upstream.status, req });
}
