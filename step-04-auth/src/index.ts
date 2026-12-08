import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer, type AuthInfo } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth";
import { resolveAccess, type Access } from "./access";
import { registerCompanyTools } from "./company-tools";
import { registerNotesPrompts } from "./prompts";
import { registerNotesResources } from "./resources";
import { registerNotesTools } from "./notes-tools";
import { consentPage, loginPage } from "./pages";

// The MCP handler is created once. For each request it builds a fresh McpServer for THAT user:
// authInfo (set below, after the token was verified) says who is calling.
// legacy: "reject" = only the modern stateless protocol; old-style sessions are refused.
const handler = createMcpHandler(
  (ctx) => {
    const access = ctx.authInfo?.extra?.access as Access | undefined;
    if (!access) throw new Error("Missing user: this endpoint must be used behind requireMcpAuth");

    const server = new McpServer({ name: "learn-mcp-step-04", version: "0.4.0" });
    registerNotesTools(server, env.NOTES, access.prefix); // only this user's notes: keys start with access.prefix
    registerNotesResources(server, env.NOTES, access.prefix);
    registerNotesPrompts(server);
    registerCompanyTools(server, env.DB, access); // admin-only tool, checked inside
    return server;
  },
  { legacy: "reject" },
);

function authConfig(origin: string) {
  // BETTER_AUTH_URL pins the public address (set it in production). Otherwise use the address of this request.
  const baseURL = (env.BETTER_AUTH_URL || origin).replace(/\/$/, "");
  return { db: env.DB, database: env.DB, secret: env.BETTER_AUTH_SECRET, baseURL };
}

// Better Auth is set up once per Worker copy (it is slow to build) and reused. It holds no per-user data:
// users and sessions live in D1. Keyed by address so a test and the real URL never share one.
const authCache = new Map<string, ReturnType<typeof createAuth>>();
function getAuth(config: ReturnType<typeof authConfig>) {
  let auth = authCache.get(config.baseURL);
  if (!auth) {
    auth = createAuth(config);
    authCache.set(config.baseURL, auth);
  }
  return auth;
}

export default {
  async fetch(request: Request, _env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const config = authConfig(url.origin);
    const auth = getAuth(config);

    // Sign-in API and OAuth discovery documents (/.well-known/...) are served by Better Auth.
    if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/.well-known/")) return auth.handler(request);
    if (url.pathname === "/login") return loginPage();
    if (url.pathname === "/consent") return consentPage();

    if (url.pathname === "/mcp") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      // requireMcpAuth checks the token's signature, issuer, audience (this /mcp URL) and expiry.
      // No token or a bad one: 401 with a header that tells the client where to sign in.
      return requireMcpAuth(
        auth,
        async (req, claims) => {
          // WHO (sub) and WHICH COMPANY (org_id) come from the verified token. The role is read from D1 right now.
          const access = typeof claims.sub === "string" && typeof claims.org_id === "string" ? await resolveAccess(env.DB, claims.sub, claims.org_id) : null;
          if (!access) return Response.json({ error: "forbidden", error_description: "You are not a member of this company." }, { status: 403 });
          const authInfo: AuthInfo = {
            token: req.headers.get("authorization")?.slice(7) ?? "",
            clientId: String(claims.azp ?? ""),
            scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
            extra: { access },
          };
          return handler.fetch(req, { authInfo });
        },
        { resource: `${config.baseURL}/mcp` },
      )(request);
    }

    if (url.pathname === "/") {
      return new Response("learn-mcp step 04: MCP endpoint is at /mcp (sign-in required)\n", { headers: { "content-type": "text/plain" } });
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
