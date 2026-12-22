import {
  ORREN_AGENT_ID,
  ORREN_ENVIRONMENT,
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

/**
 * GET /api/orren/sessions?personaId=...
 * Lists the customer's sessions for custom REST frontends (Web, React Native, SwiftUI).
 */
export async function GET(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { searchParams } = new URL(req.url);
  const customer = getSummitCustomer(searchParams.get("personaId"));
  const userId = (searchParams.get("userId") || customer.id).trim();

  const params = new URLSearchParams({
    userId,
    limit: searchParams.get("limit") || "20",
    ...(ORREN_AGENT_ID ? { agentId: ORREN_AGENT_ID } : {}),
  });

  const upstream = await orrenGatewayFetch(`/v1/sessions?${params.toString()}`);
  const data = await upstream.json().catch(() => ({}));
  return jsonWithCors(data, { status: upstream.status, req });
}

/**
 * POST /api/orren/sessions
 * Creates a new Orren session directly from the server using ORREN_API_KEY,
 * optionally seeding server-trusted `context` (`sessionContext`).
 */
export async function POST(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  if (!ORREN_AGENT_ID) {
    return jsonWithCors(
      { error: "ORREN_AGENT_ID is required in .env.local." },
      { status: 500, req }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    personaId?: string;
    userId?: string;
    title?: string;
    includeServerContext?: boolean;
    sessionContext?: string | Record<string, unknown>;
  };

  const customer = getSummitCustomer(body.personaId);
  const userId = (body.userId || customer.id).trim();

  const context =
    body.sessionContext !== undefined
      ? body.sessionContext
      : body.includeServerContext !== false
        ? buildServerSessionContext(customer)
        : undefined;

  const upstream = await orrenGatewayFetch("/v1/sessions", {
    method: "POST",
    body: JSON.stringify({
      agentId: ORREN_AGENT_ID,
      environment: ORREN_ENVIRONMENT,
      userId,
      userName: customer.name,
      ...(body.title ? { title: body.title } : {}),
      ...(context ? { context } : {}),
    }),
  });

  const data = await upstream.json().catch(() => ({}));
  return jsonWithCors(data, { status: upstream.status, req });
}
