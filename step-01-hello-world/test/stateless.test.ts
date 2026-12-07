import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// A 2026-07-28 request carries its protocol version and capabilities in _meta on every call.
// There is no handshake and no session id.
const PROTOCOL = "2026-07-28";

async function rpc(id: number, method: string, params: Record<string, unknown>): Promise<any> {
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

describe("stateless /mcp", () => {
  it("lists both tools", async () => {
    const body = await rpc(1, "tools/list", {});
    expect(body.result.tools.map((t: { name: string }) => t.name).sort()).toEqual(["get_time", "greet"]);
  });

  it("answers 20 concurrent greet calls, each with its own name", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `Person${i}`);
    const bodies = await Promise.all(
      names.map((name, i) => rpc(100 + i, "tools/call", { name: "greet", arguments: { name } })),
    );
    bodies.forEach((body, i) => {
      expect(body.id).toBe(100 + i);
      expect(body.result.structuredContent.greeting).toContain(names[i]);
      // No other caller's name may appear in this response.
      const others = names.filter((_, j) => j !== i);
      for (const other of others) expect(body.result.content[0].text).not.toMatch(new RegExp(`${other}!`));
    });
  });

  it("returns a recoverable error for a bad timezone", async () => {
    const body = await rpc(2, "tools/call", { name: "get_time", arguments: { timezone: "Mars/Olympus" } });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("IANA");
  });

  it("returns the time for a valid timezone", async () => {
    const body = await rpc(3, "tools/call", { name: "get_time", arguments: { timezone: "Asia/Karachi" } });
    expect(body.result.structuredContent.timezone).toBe("Asia/Karachi");
  });
});
