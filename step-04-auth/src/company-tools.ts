import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { listCompanyMembers, type Access } from "./access";

// An admin-only tool. It is registered for everyone so the model can explain a refusal, but the check
// happens HERE on the server, using the role looked up from the database for this request.
export function registerCompanyTools(server: McpServer, db: D1Database, access: Access): void {
  server.registerTool(
    "list_company_members",
    {
      title: "List company members",
      description:
        "Lists the people in the caller's company (name, email, role). Only company admins may use it; other roles get an error. Takes no input: the company is always the caller's own.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string(), role: z.string() })),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      if (!access.isAdmin) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: "Not allowed: only company admins can list members. Your role is " + access.role + "." }],
        };
      }
      const members = await listCompanyMembers(db, access.orgId);
      return { content: [{ type: "text" as const, text: JSON.stringify({ members }) }], structuredContent: { members } };
    },
  );
}
