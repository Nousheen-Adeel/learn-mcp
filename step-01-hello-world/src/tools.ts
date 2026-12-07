import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Every input and output schema is a z.object(...): one definition gives the TypeScript type,
// the runtime check and the JSON Schema the model reads.
const greetInput = z.object({
  name: z.string().trim().min(1).max(100).describe("The name of the person to greet, for example 'Amina'."),
});
const greetOutput = z.object({ greeting: z.string() });

const getTimeInput = z.object({
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe("An IANA timezone name such as 'Asia/Karachi' or 'America/New_York'. Defaults to UTC."),
});
const getTimeOutput = z.object({
  timezone: z.string(),
  iso: z.string().describe("The current moment as an ISO 8601 UTC string."),
  local: z.string().describe("The current date and time written in the requested timezone."),
});

// Called once per request by the factory in index.ts. Nothing here may be kept between requests.
export function registerTools(server: McpServer): void {
  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description: "Returns a friendly greeting for the given name. Use it when the user asks to say hello to someone.",
      inputSchema: greetInput,
      outputSchema: greetOutput,
      // Only reads its input and changes nothing, so clients can call it without asking.
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ name }) => {
      const output = { greeting: `Hello, ${name}! Welcome to Stockroom.` };
      return { content: [{ type: "text", text: output.greeting }], structuredContent: output };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Returns the current date and time in an IANA timezone (default UTC). Use it when the user asks what time or date it is somewhere.",
      inputSchema: getTimeInput,
      outputSchema: getTimeOutput,
      // The answer changes every second, so it is not idempotent. It still changes nothing.
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ timezone }) => {
      const zone = timezone ?? "UTC";
      const now = new Date();
      let local: string;
      try {
        local = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "long", timeZone: zone }).format(now);
      } catch {
        // A recoverable error: tell the model exactly what to fix so it can retry.
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Unknown timezone "${zone}". Use an IANA name such as "Asia/Karachi", "Europe/London" or "UTC".`,
            },
          ],
        };
      }
      const output = { timezone: zone, iso: now.toISOString(), local };
      return { content: [{ type: "text", text: `${local} (${zone})` }], structuredContent: output };
    },
  );
}
