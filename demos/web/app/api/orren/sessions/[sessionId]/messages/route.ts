import {
  corsHeaders,
  jsonWithCors,
  orrenGatewayFetch,
  requireOrrenApiKey,
} from "@/lib/orren-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * POST /api/orren/sessions/:sessionId/messages
 *
 * Raw REST + SSE streaming proxy used by:
 *  - Custom Web REST frontend (/custom-rest)
 *  - Custom React Native REST frontend (demos/mobile-custom-rest)
 *  - Native SwiftUI REST frontend (demos/ios-custom-rest-swiftui)
 *  - Server-trusted `turnContext` injection demo (/context-injection)
 */
export async function POST(
  req: Request,
  routeContext: { params: Promise<{ sessionId: string }> }
) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { sessionId } = await routeContext.params;
  const body = (await req.json().catch(() => ({}))) as {
    content?: string;
    turnContext?: string | Record<string, unknown>;
    sessionContext?: string | Record<string, unknown>;
    clientContext?: string | Record<string, unknown>;
  };

  const content = (body.content || "").trim();
  if (!content) {
    return jsonWithCors({ error: "content is required." }, { status: 400, req });
  }

  const upstream = await orrenGatewayFetch(
    `/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: "POST",
      headers: {
        Accept: "text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content,
        stream: true,
        ...(body.turnContext !== undefined
          ? { turnContext: body.turnContext }
          : {}),
        ...(body.sessionContext !== undefined
          ? { sessionContext: body.sessionContext }
          : {}),
        ...(body.clientContext !== undefined
          ? { clientContext: body.clientContext }
          : {}),
      }),
    }
  );

  if (!upstream.ok || !upstream.body) {
    const errBody = await upstream.text().catch(() => "");
    return new Response(errBody || `Upstream error ${upstream.status}`, {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders(req),
      },
    });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...corsHeaders(req),
    },
  });
}
