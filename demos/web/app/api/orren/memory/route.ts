import {
  ORREN_AGENT_ID,
  corsHeaders,
  jsonWithCors,
  orrenGatewayFetch,
  requireOrrenApiKey,
} from "@/lib/orren-server";
import { getSummitCustomer } from "@/lib/summit-data";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * GET /api/orren/memory?personaId=...
 * Reads the user's current User Memory + Agent Memory files using the server API key.
 */
export async function GET(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { searchParams } = new URL(req.url);
  const customer = getSummitCustomer(searchParams.get("personaId"));
  const userId = (searchParams.get("userId") || customer.id).trim();

  const [overviewRes, userFilesRes] = await Promise.all([
    orrenGatewayFetch(`/v1/memory?userId=${encodeURIComponent(userId)}`),
    orrenGatewayFetch(
      `/v1/memory/files?scope=user&userId=${encodeURIComponent(userId)}`
    ),
  ]);

  const overview = await overviewRes.json().catch(() => null);
  const userFilesList = await userFilesRes.json().catch(() => ({ files: [] }));

  if (!overviewRes.ok) {
    return jsonWithCors(
      overview ?? { error: `Failed to fetch memory (${overviewRes.status})` },
      { status: overviewRes.status, req }
    );
  }

  const files: Array<{ path: string; byteSize: number; content: string }> = [];
  for (const item of userFilesList?.files ?? []) {
    const contentRes = await orrenGatewayFetch(
      `/v1/memory/files/content?scope=user&userId=${encodeURIComponent(userId)}&path=${encodeURIComponent(item.path)}`
    );
    if (contentRes.ok) {
      const contentJson = (await contentRes.json()) as {
        file?: { content?: string };
      };
      files.push({
        path: item.path,
        byteSize: item.byteSize,
        content: contentJson.file?.content ?? "",
      });
    }
  }

  return jsonWithCors(
    {
      userId,
      customer: {
        name: customer.name,
        company: customer.company,
      },
      overview,
      files,
    },
    { req }
  );
}

/**
 * POST /api/orren/memory
 * Prepopulates User Memory (and optionally Agent Memory) via PUT /v1/memory/files
 * before the customer ever sends their first chat message.
 */
export async function POST(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const body = (await req.json().catch(() => ({}))) as {
    personaId?: string;
    userId?: string;
    files?: Array<{
      scope?: "user" | "agent";
      path: string;
      content: string;
    }>;
  };

  const customer = getSummitCustomer(body.personaId);
  const userId = (body.userId || customer.id).trim();

  const filesToSeed =
    body.files && body.files.length > 0
      ? body.files
      : [
          {
            scope: "user" as const,
            path: "MEMORY.md",
            content: customer.defaultMemoryMarkdown,
          },
          {
            scope: "user" as const,
            path: "preferences.md",
            content: customer.defaultPreferencesMarkdown,
          },
        ];

  const results = [];
  for (const file of filesToSeed) {
    const scope = file.scope ?? "user";
    const upstream = await orrenGatewayFetch("/v1/memory/files", {
      method: "PUT",
      body: JSON.stringify({
        userId,
        scope,
        ...(scope === "agent" && ORREN_AGENT_ID ? { agentId: ORREN_AGENT_ID } : {}),
        path: file.path,
        content: file.content,
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return jsonWithCors(
        {
          error:
            (data as { error?: string }).error ||
            `Failed to write ${file.path} (${upstream.status})`,
          path: file.path,
        },
        { status: upstream.status, req }
      );
    }
    results.push({ scope, path: file.path, result: data });
  }

  return jsonWithCors(
    {
      seeded: true,
      userId,
      count: results.length,
      files: results,
    },
    { req }
  );
}

/**
 * DELETE /api/orren/memory?personaId=...&scope=user
 * Clears a user's memory scope so you can reset the demo cleanly.
 */
export async function DELETE(req: Request) {
  const keyError = requireOrrenApiKey(req);
  if (keyError) return keyError;

  const { searchParams } = new URL(req.url);
  const customer = getSummitCustomer(searchParams.get("personaId"));
  const userId = (searchParams.get("userId") || customer.id).trim();
  const scope = searchParams.get("scope") === "agent" ? "agent" : "user";

  const params = new URLSearchParams({
    userId,
    scope,
    clearAll: "true",
    ...(scope === "agent" && ORREN_AGENT_ID ? { agentId: ORREN_AGENT_ID } : {}),
  });

  const upstream = await orrenGatewayFetch(
    `/v1/memory/files?${params.toString()}`,
    { method: "DELETE" }
  );
  const data = await upstream.json().catch(() => ({}));
  return jsonWithCors(data, { status: upstream.status, req });
}
