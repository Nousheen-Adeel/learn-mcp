import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// A 2026-07-28 request carries its protocol version and capabilities in _meta on every call (no handshake, no session).
const PROTOCOL = "2026-07-28";
let nextId = 1;

async function rpc(method: string, params: Record<string, unknown>): Promise<any> {
  const id = nextId++;
  const res = await exports.default.fetch("https://example.com/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
      // 2026-07-28 mirrors the JSON-RPC method (and the tool name) into headers so proxies can route on them.
      "mcp-method": method,
      ...(method === "tools/call" ? { "mcp-name": String(params.name) } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL,
          "io.modelcontextprotocol/clientInfo": { name: "vitest", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  const text = await res.text();
  expect(res.status, text).toBe(200);
  // The server may answer as plain JSON or as one server-sent event; handle both.
  const json = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5);
  return JSON.parse(json);
}

const call = (name: string, args: Record<string, unknown>) => rpc("tools/call", { name, arguments: args });

describe("notes tools", () => {
  it("lists the four notes tools with the right annotations", async () => {
    const body = await rpc("tools/list", {});
    const tools: { name: string; description?: string; annotations?: Record<string, boolean> }[] = body.result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual(["create_note", "delete_note", "get_note", "list_notes"]);
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName.list_notes!.annotations?.readOnlyHint).toBe(true);
    expect(byName.get_note!.annotations?.readOnlyHint).toBe(true);
    expect(byName.delete_note!.annotations?.destructiveHint).toBe(true);
    for (const t of tools) expect(t.description?.length ?? 0).toBeGreaterThan(30);
  });

  it("creates, reads, lists and deletes a note", async () => {
    const created = await call("create_note", { title: "Shopping", body: "Buy milk" });
    const note = created.result.structuredContent.note;
    expect(note.title).toBe("Shopping");

    const got = await call("get_note", { id: note.id });
    expect(got.result.structuredContent.note.body).toBe("Buy milk");

    const listed = await call("list_notes", {});
    expect(listed.result.structuredContent.notes.map((n: { id: string }) => n.id)).toContain(note.id);

    const deleted = await call("delete_note", { id: note.id });
    expect(deleted.result.structuredContent).toEqual({ deleted: true, id: note.id });

    const gone = await call("get_note", { id: note.id });
    expect(gone.result.isError).toBe(true);
  });

  it("returns a recoverable error for a missing note", async () => {
    const missing = "11111111-1111-4111-8111-111111111111";
    for (const tool of ["get_note", "delete_note"]) {
      const body = await call(tool, { id: missing });
      expect(body.result.isError).toBe(true);
      expect(body.result.content[0].text).toContain("list_notes");
    }
  });

  it("rejects invalid input", async () => {
    const empty = await call("create_note", { title: "", body: "x" });
    expect(empty.error ?? empty.result?.isError).toBeTruthy();
    const badId = await call("get_note", { id: "not-a-uuid" });
    expect(badId.error ?? badId.result?.isError).toBeTruthy();
  });

  it("pages through list_notes with a cursor", async () => {
    for (let i = 0; i < 3; i++) await call("create_note", { title: `Page test ${i}`, body: "x" });
    const first = await call("list_notes", { limit: 2 });
    const out = first.result.structuredContent;
    expect(out.notes.length).toBe(2);
    expect(out.nextCursor).toBeTruthy();
    const second = await call("list_notes", { limit: 2, cursor: out.nextCursor });
    expect(second.result.structuredContent.notes.length).toBeGreaterThan(0);
  });
});

describe("stateless server", () => {
  it("answers 20 concurrent create_note calls, each stored with its own title", async () => {
    const titles = Array.from({ length: 20 }, (_, i) => `Concurrent ${i}`);
    const bodies = await Promise.all(titles.map((title) => call("create_note", { title, body: `body of ${title}` })));
    bodies.forEach((body, i) => {
      expect(body.result.structuredContent.note.title).toBe(titles[i]);
      expect(body.result.structuredContent.note.body).toBe(`body of ${titles[i]}`);
    });
    // Different ids, so no two requests shared one object.
    const ids = new Set(bodies.map((b) => b.result.structuredContent.note.id));
    expect(ids.size).toBe(20);
  });
});
