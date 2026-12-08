import { env, exports } from "cloudflare:workers";
import migration from "../migrations/0001_auth.sql?raw";

const BASE = "https://example.com";
export const REDIRECT = "https://client.test/callback";
export const CLIENT_ID = "test-client";

export const call = (path: string, init?: RequestInit) => exports.default.fetch(new Request(BASE + path, init));

let ready = false;
/** Creates the D1 tables (same SQL file that is applied in production) and one OAuth test client. */
export async function setup() {
  if (ready) return;
  const statements = migration
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO "oauthClient" ("id","clientId","name","redirectUris","tokenEndpointAuthMethod","grantTypes","responseTypes","scopes","requirePKCE","skipConsent","createdAt","updatedAt")
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
    .bind("c1", CLIENT_ID, "Test client", JSON.stringify([REDIRECT]), "none", JSON.stringify(["authorization_code", "refresh_token"]), JSON.stringify(["code"]), JSON.stringify(["openid", "profile", "email", "offline_access"]), 1, 0, now, now)
    .run();
  // Link the client to this server's resource (CIMD / registered clients get this link automatically).
  await env.DB.prepare(`INSERT INTO "oauthResource" ("id","identifier","name","createdAt","updatedAt") VALUES (?,?,?,?,?)`).bind("r1", `${BASE}/mcp`, "mcp", now, now).run();
  await env.DB.prepare(`INSERT INTO "oauthClientResource" ("id","clientId","resourceId","createdAt") VALUES (?,?,?,?)`).bind("cr1", CLIENT_ID, `${BASE}/mcp`, now).run();
  ready = true;
}

const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

class Jar {
  cookies = new Map<string, string>();
  take(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      this.cookies.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

/** Plays the part of an AI app + browser: runs the whole OAuth sign-in and returns an access token. */
export async function signIn(email: string, beforeToken?: (userId: string) => Promise<void>, password = "correct-horse-battery") {
  await setup();
  const jar = new Jar();
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const authorize = new URLSearchParams({
    response_type: "code", client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: "openid offline_access",
    code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: `${BASE}/mcp`,
  });
  let res = await call(`/api/auth/oauth2/authorize?${authorize}`, { redirect: "manual" });
  const loginUrl = new URL(res.headers.get("location")!, BASE);
  if (loginUrl.pathname !== "/login") throw new Error("expected redirect to /login, got " + loginUrl);
  const oauth_query = loginUrl.search.slice(1);

  const post = (path: string, body: unknown) =>
    call(`/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: jar.header() }, body: JSON.stringify(body) });

  res = await post("/sign-up/email", { name: email, email, password, oauth_query });
  jar.take(res);
  if (!res.ok) throw new Error("sign-up failed " + res.status + " " + (await res.text()));
  let next = ((await res.json()) as { url?: string }).url;
  // Follow redirects by hand until we land on the client's redirect_uri (or the consent page).
  for (let i = 0; i < 6 && next; i++) {
    const u = new URL(next, BASE);
    if (u.origin + u.pathname === REDIRECT) break;
    if (u.pathname === "/consent") {
      res = await post("/oauth2/consent", { accept: true, oauth_query: u.search.slice(1) });
      jar.take(res);
      next = ((await res.json()) as { url?: string }).url;
      continue;
    }
    res = await call(u.pathname + u.search, { redirect: "manual", headers: { cookie: jar.header() } });
    jar.take(res);
    next = res.headers.get("location") ?? undefined;
  }
  const code = new URL(next!).searchParams.get("code");
  if (beforeToken) {
    const row = await env.DB.prepare(`SELECT id FROM user WHERE email = ?`).bind(email).first<{ id: string }>();
    await beforeToken(row!.id);
  }
  if (!code) throw new Error("no code: " + next);
  res = await call("/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: CLIENT_ID, redirect_uri: REDIRECT, resource: `${BASE}/mcp` }),
  });
  const tok = (await res.json()) as { access_token?: string };
  if (!tok.access_token) throw new Error("no token: " + JSON.stringify(tok));
  return tok.access_token;
}

/** One MCP request (stateless 2026-07-28 style), optionally with a bearer token. */
export async function rpc(token: string | null, method: string, params: Record<string, unknown> = {}) {
  const name = (params.name as string | undefined) ?? (params.uri as string | undefined);
  const res = await call("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method,
      params: { ...params, _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
      } },
    }),
  });
  const text = await res.text();
  const line = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))?.slice(5);
  return { status: res.status, headers: res.headers, json: line ? JSON.parse(line) : null, text };
}

export const callTool = (token: string, name: string, args: Record<string, unknown> = {}) => rpc(token, "tools/call", { name, arguments: args });
