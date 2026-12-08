import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { callTool, call, rpc, setup, signIn } from "./helpers";

describe("sign-in flow", () => {
  beforeAll(setup);

  it("refuses /mcp without a token and says where to sign in", async () => {
    const r = await rpc(null, "tools/list");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("resource_metadata");
  });

  it("refuses a made-up token", async () => {
    const r = await rpc("not-a-real-token", "tools/list");
    expect(r.status).toBe(401);
  });

  it("publishes discovery documents", async () => {
    const prm = await call("/.well-known/oauth-protected-resource/mcp");
    expect(prm.status).toBe(200);
    const body = (await prm.json()) as { resource: string; authorization_servers: string[] };
    expect(body.resource).toBe("https://example.com/mcp");
    const as = await call("/.well-known/oauth-authorization-server/api/auth");
    expect(as.status).toBe(200);
  });

  it("does not allow open client registration", async () => {
    const r = await call("/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.com" },
      body: JSON.stringify({ redirect_uris: ["https://evil.test/cb"], client_name: "evil" }),
    });
    expect(r.ok).toBe(false);
  });

  it("signs a user in with OAuth + PKCE and lists tools", async () => {
    const token = await signIn("ada@example.com");
    const r = await rpc(token, "tools/list");
    expect(r.status).toBe(200);
    const names = r.json.result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("create_note");
    expect(names).toContain("list_company_members");
  });
});

describe("per-user notes", () => {
  beforeAll(setup);

  it("keeps each user's notes separate", async () => {
    const ada = await signIn("ada2@example.com");
    const bob = await signIn("bob@example.com");
    const created = await callTool(ada, "create_note", { title: "Ada secret", body: "only for Ada" });
    const id = created.json.result.structuredContent.note.id as string;

    const bobList = await callTool(bob, "list_notes", {});
    expect(bobList.json.result.structuredContent.notes).toHaveLength(0);

    const bobGet = await callTool(bob, "get_note", { id });
    expect(bobGet.json.result.isError).toBe(true);
    const bobDelete = await callTool(bob, "delete_note", { id });
    expect(bobDelete.json.result.isError).toBe(true);

    const adaList = await callTool(ada, "list_notes", {});
    expect(adaList.json.result.structuredContent.notes.map((n: { id: string }) => n.id)).toContain(id);

    // And the raw KV key really contains the company and the user.
    const keys = (await env.NOTES.list({ prefix: "org:" })).keys.map((k) => k.name);
    expect(keys.some((k) => /^org:[^:]+:user:[^:]+:note:/.test(k) && k.endsWith(id))).toBe(true);
  });

  it("does not let one user read another's note through a resource URI", async () => {
    const ada = await signIn("ada3@example.com");
    const eve = await signIn("eve@example.com");
    const created = await callTool(ada, "create_note", { title: "Private", body: "x" });
    const id = created.json.result.structuredContent.note.id as string;
    const r = await rpc(eve, "resources/read", { uri: `note://${id}` });
    expect(r.json.error).toBeDefined();
  });
});

describe("company roles", () => {
  beforeAll(setup);

  it("lets the company admin list members", async () => {
    const owner = await signIn("owner@example.com");
    const r = await callTool(owner, "list_company_members", {});
    expect(r.json.result.isError).toBeFalsy();
    const members = r.json.result.structuredContent.members as { email: string; role: string }[];
    expect(members.map((m) => m.email)).toEqual(["owner@example.com"]);
    expect(members[0]!.role).toBe("admin");
  });

  it("refuses a plain member, and sees a role change at once", async () => {
    const boss = await signIn("boss@example.com");
    const ok = await callTool(boss, "list_company_members", {});
    expect(ok.json.result.isError).toBeFalsy();
    const org = await env.DB.prepare(`SELECT m."organizationId" AS id FROM member m JOIN user u ON u.id = m."userId" WHERE u.email = ?`).bind("boss@example.com").first<{ id: string }>();

    // staff connects as a plain MEMBER of the boss's company (the membership exists when their token is issued).
    const staff = await signIn("staff@example.com", async (userId) => {
      await env.DB.prepare(`INSERT INTO member (id, "organizationId", "userId", role, "createdAt") VALUES (?,?,?,?,?)`).bind("m-staff", org!.id, userId, "member", "2000-01-01T00:00:00.000Z").run();
    });
    const denied = await callTool(staff, "list_company_members", {});
    expect(denied.json.result.isError).toBe(true);
    expect(JSON.stringify(denied.json.result)).toContain("Not allowed");

    // The role is read from the database on every request, so a promotion works with the SAME token.
    await env.DB.prepare(`UPDATE member SET role = 'admin' WHERE id = 'm-staff'`).run();
    const allowed = await callTool(staff, "list_company_members", {});
    expect(allowed.json.result.isError).toBeFalsy();
    expect(allowed.json.result.structuredContent.members).toHaveLength(2);

    // Removed from the company: the same token stops working.
    await env.DB.prepare(`DELETE FROM member WHERE id = 'm-staff'`).run();
    const removed = await rpc(staff, "tools/list");
    expect(removed.status).toBe(403);
  });

  it("keeps two members of the same company's notes apart", async () => {
    const boss = await signIn("boss2@example.com");
    await callTool(boss, "list_notes", {});
    const org = await env.DB.prepare(`SELECT m."organizationId" AS id FROM member m JOIN user u ON u.id = m."userId" WHERE u.email = ?`).bind("boss2@example.com").first<{ id: string }>();
    const mate = await signIn("mate@example.com", async (userId) => {
      await env.DB.prepare(`INSERT INTO member (id, "organizationId", "userId", role, "createdAt") VALUES (?,?,?,?,?)`).bind("m-mate", org!.id, userId, "member", "2000-01-01T00:00:00.000Z").run();
    });
    await callTool(boss, "create_note", { title: "Boss only", body: "x" });
    const list = await callTool(mate, "list_notes", {});
    expect(list.json.result.structuredContent.notes).toHaveLength(0);
  });
});

describe("CIMD clients (how Claude / ChatGPT identify themselves)", () => {
  const CLIENT = "https://app.example.org/oauth/client.json";
  const doc = { client_id: CLIENT, client_name: "Fake AI app", redirect_uris: ["https://app.example.org/cb"], token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] };
  const authorize = () =>
    call(`/api/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: CLIENT, redirect_uri: "https://app.example.org/cb", scope: "openid", code_challenge: "x".repeat(43), code_challenge_method: "S256", state: "s", resource: "https://example.com/mcp" })}`, { redirect: "manual" });

  beforeAll(setup);

  it("downloads the client's metadata document and sends the user to sign in", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = input instanceof Request ? input.url : input.toString();
      if (u === CLIENT) return new Response(JSON.stringify(doc), { headers: { "content-type": "application/json" } });
      return real(input, init);
    }) as typeof fetch;
    try {
      const res = await authorize();
      expect(res.headers.get("location") ?? "").toContain("/login");
    } finally {
      globalThis.fetch = real;
    }
  });

  it("refuses a metadata document that redirects", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = input instanceof Request ? input.url : input.toString();
      if (u === "https://other.example.org/c.json") return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } });
      return real(input, init);
    }) as typeof fetch;
    try {
      // Different client id so the cached copy from the previous test is not used.
      const res = await call(`/api/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: "https://other.example.org/c.json", redirect_uri: "https://other.example.org/cb", scope: "openid", code_challenge: "x".repeat(43), code_challenge_method: "S256", resource: "https://example.com/mcp" })}`, { redirect: "manual" });
      expect(res.headers.get("location") ?? "").not.toContain("/login");
      expect(res.status).toBeGreaterThanOrEqual(400);
    } finally {
      globalThis.fetch = real;
    }
  });
});
