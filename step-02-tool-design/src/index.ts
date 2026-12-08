import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { registerNotesTools } from "./notes-tools";

// The handler is created ONCE, when the Worker starts, and holds no request data.
// For every request it calls this factory, which builds a brand-new McpServer.
// The KV binding is read from `env` inside the factory, per request. Nothing else is kept in module scope.
const handler = createMcpHandler(() => {
  const server = new McpServer({ name: "learn-mcp-step-02", version: "0.2.0" });
  registerNotesTools(server, env.NOTES);
  return server;
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") return handler(request, env, ctx);
    if (url.pathname === "/") {
      return new Response("learn-mcp step 02: MCP endpoint is at /mcp\n", { headers: { "content-type": "text/plain" } });
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
