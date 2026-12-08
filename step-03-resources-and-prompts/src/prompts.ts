import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// A PROMPT is a ready-made request the USER picks from a menu (in Claude, the + menu or a slash command).
// It returns messages for the model. This one tells the model to use the notes tools to do the work.
export function registerNotesPrompts(server: McpServer): void {
  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize my notes",
      description: "Summarizes the saved notes, optionally only those with a given tag.",
      argsSchema: z.object({
        tag: z.string().trim().max(20).optional().describe("Only summarize notes with this tag, for example 'work'."),
      }),
    },
    ({ tag }) => {
      const scope = tag ? `the notes tagged "${tag}"` : "all my notes";
      const text = [
        `Summarize ${scope}.`,
        "1. Call the list_notes tool (call it again with nextCursor until no more pages).",
        tag ? `2. Keep only notes whose tags include "${tag}".` : "2. Keep every note.",
        "3. Read each kept note with the get_note tool (or its note://<id> resource if it is attached).",
        "4. Reply with a short bullet list: one line per note, then one sentence on the main theme.",
        "If there are no matching notes, say so and suggest creating one with create_note.",
      ].join("\n");
      return { messages: [{ role: "user" as const, content: { type: "text" as const, text } }] };
    },
  );
}
