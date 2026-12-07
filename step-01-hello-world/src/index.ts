import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { registerTools } from "./tools";

// The handler is created ONCE, when the Worker starts. It holds no request data.
// For every request it calls this factory, which builds a brand-new McpServer, registers the tools
// and answers that one request. If the McpServer lived at module level instead, state could leak
// from one caller's request into another's.
const handler = createMcpHandler(() => {
  const server = new McpServer({ name: "learn-mcp-step-01", version: "0.1.0" });
  registerTools(server);
  return server;
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") return handler(request, env, ctx);
    if (url.pathname === "/") {
      return new Response("learn-mcp step 01: MCP endpoint is at /mcp\n", { headers: { "content-type": "text/plain" } });
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
