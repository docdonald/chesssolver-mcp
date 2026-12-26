import {
  DEFAULT_PROTOCOL_VERSION,
  SERVER_NAME,
  SERVER_VERSION,
  getWellKnownMcpJson,
  handleJsonRpcMessage,
} from "./mcp.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "MCP-Protocol-Version": DEFAULT_PROTOCOL_VERSION,
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export async function handleRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (path === "/.well-known/mcp.json" && (method === "GET" || method === "HEAD")) {
    return jsonResponse(getWellKnownMcpJson(), 200, {
      "Cache-Control": "public, max-age=300",
    });
  }

  if (path === "/health" && (method === "GET" || method === "HEAD")) {
    return jsonResponse({ ok: true, server: SERVER_NAME, version: SERVER_VERSION });
  }

  if (path === "/mcp") {
    if (method === "DELETE") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (method === "GET") {
      return jsonResponse(
        {
          error: "Method Not Allowed",
          message: "Use POST /mcp with JSON-RPC 2.0 payloads (Streamable HTTP stateless endpoint).",
          discovery: "https://chesssolver.org/.well-known/mcp.json",
        },
        405,
        { Allow: "POST, DELETE, OPTIONS" }
      );
    }

    if (method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405, {
        Allow: "POST, DELETE, OPTIONS",
      });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON body" },
        },
        400
      );
    }

    if (Array.isArray(payload)) {
      if (payload.length === 0) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32600, message: "Invalid Request: empty batch" },
          },
          400
        );
      }
      const results = await Promise.all(
        payload.map((item) => handleJsonRpcMessage(item as Record<string, unknown>))
      );
      const responses = results.filter((r) => r !== null);
      if (responses.length === 0) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(responses, 200);
    }

    const result = await handleJsonRpcMessage(payload as Record<string, unknown>);
    if (result === null) {
      return new Response(null, { status: 202, headers: CORS_HEADERS });
    }
    return jsonResponse(result, 200);
  }

  return jsonResponse({ error: "Not Found", path }, 404);
}

export default {
  async fetch(request: Request): Promise<Response> {
    return handleRequest(request);
  },
};
