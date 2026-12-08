import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { registerNotesPrompts } from "./prompts";
import { registerNotesResources } from "./resources";
import { registerNotesTools } from "./notes-tools";

// Tells clients that hold a `subscriptions/listen` stream open that the list of note resources changed.
// It only reaches streams open on THIS copy of the Worker; clients that are not listening simply ask
// resources/list again when they need it. That is fine for this step. (Later steps use Durable Objects.)
const notifyNotesChanged = () => handler.notify.resourcesChanged();

// The handler is created ONCE, when the Worker starts, and holds no request data.
// For every request it calls this factory, which builds a brand-new McpServer.
const handler = createMcpHandler(() => {
  const server = new McpServer({ name: "learn-mcp-step-03", version: "0.3.0" });
  registerNotesTools(server, env.NOTES, notifyNotesChanged); // tools: the model decides to call them
  registerNotesResources(server, env.NOTES); // resources: the user or app attaches them
  registerNotesPrompts(server); // prompts: the user picks them from a menu
  return server;
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") return handler(request, env, ctx);
    if (url.pathname === "/") {
      return new Response("learn-mcp step 03: MCP endpoint is at /mcp\n", { headers: { "content-type": "text/plain" } });
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
