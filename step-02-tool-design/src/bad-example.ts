import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// A DELIBERATELY BAD tool, kept only for COMPARISON.md. It is never registered in index.ts.
// Compare it with `create_note` in notes-tools.ts.
export function registerBadTool(server: McpServer, kv: KVNamespace): void {
  server.registerTool(
    "do_thing", // vague name: the model cannot tell what it does
    {
      // no description, no title, no annotations
      inputSchema: z.object({ data: z.string() }), // loose: any text, no length limit, no meaning
    },
    async ({ data }) => {
      await kv.put(data, data); // the user's text becomes the KV key: collisions, no id, no structure
      return { content: [{ type: "text", text: "ok" }] }; // says nothing about what happened
    },
  );
}
