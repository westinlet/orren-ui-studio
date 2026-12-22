import { NextResponse } from "next/server";

export const ORREN_GATEWAY_URL = (
  process.env.ORREN_GATEWAY_URL ||
  process.env.NEXT_PUBLIC_ORREN_GATEWAY_URL ||
  "https://gateway.orren.so"
).replace(/\/+$/, "");

export const ORREN_API_KEY = (process.env.ORREN_API_KEY || "").trim();
export const ORREN_ENVIRONMENT = (
  process.env.ORREN_ENVIRONMENT || "production"
).trim();
export const ORREN_AGENT_ID = (process.env.ORREN_AGENT_ID || "").trim();
export const ORREN_SPECIALIST_AGENT_ID = (
  process.env.ORREN_SPECIALIST_AGENT_ID || ""
).trim();
export const ORREN_EMBED_ID = (process.env.ORREN_EMBED_ID || "").trim();
export const ORREN_PERSISTENT_EMBED_ID = (
  process.env.ORREN_PERSISTENT_EMBED_ID || ""
).trim();

/**
 * Permissive CORS headers for local demo development so Expo iOS Simulator,
 * Android Emulator (10.0.2.2), and SwiftUI can call this Next.js backend.
 * In production, lock Access-Control-Allow-Origin to your exact frontend origins.
 */
export function corsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

export function jsonWithCors(
  data: unknown,
  init: { status?: number; req?: Request } = {}
) {
  return NextResponse.json(data, {
    status: init.status ?? 200,
    headers: corsHeaders(init.req),
  });
}

export function requireOrrenApiKey(req?: Request): NextResponse | null {
  if (!ORREN_API_KEY || ORREN_API_KEY.includes("replace_with_")) {
    return jsonWithCors(
      {
        error:
          "ORREN_API_KEY is not configured. Copy .env.example to .env.local and add your scoped orren_org_... key.",
      },
      { status: 500, req }
    );
  }
  return null;
}

export async function orrenGatewayFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const url = `${ORREN_GATEWAY_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${ORREN_API_KEY}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });
}
