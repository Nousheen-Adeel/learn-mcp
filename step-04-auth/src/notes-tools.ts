import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// ---- Shapes -------------------------------------------------------------------------------------
// One KV key per note: "note:<id>". The value is the whole note. The key's metadata keeps just the
// title and date, so list_notes can answer from one KV list call without reading every note.
// Keys are built per user: org:<orgId>:user:<userId>:note:<noteId>. See userPrefix() in access.ts.
const noteId = z.string().uuid().describe("The note's id, as returned by list_notes or create_note.");

const tagSchema = z.string().trim().min(1).max(20);
const noteSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  tags: z.array(z.string()).describe("Short labels such as 'work' or 'shopping'. May be empty."),
  createdAt: z.string().describe("ISO 8601 UTC time the note was created."),
});
export type Note = z.infer<typeof noteSchema>;
// KV metadata is capped at 1024 bytes, so tags are limited (5 tags of 20 characters) to keep it small.
export type NoteMeta = { title: string; tags?: string[]; createdAt: string };

const noteSummarySchema = z.object({ id: z.string(), title: z.string(), tags: z.array(z.string()), createdAt: z.string() });

// ---- Small helpers ------------------------------------------------------------------------------
// Recoverable errors tell the model exactly what to do next, so it can retry without asking the user.
function fail(message: string) {
  return { isError: true as const, content: [{ type: "text" as const, text: message }] };
}
function ok<T extends Record<string, unknown>>(text: string, structured: T) {
  return { content: [{ type: "text" as const, text }], structuredContent: structured };
}

// Called once per request by the factory in index.ts. `kv` comes from the Worker's binding.
// `onChange` is called after a note is created or deleted, so index.ts can tell subscribed clients the
// list of resources changed.
export function registerNotesTools(server: McpServer, kv: KVNamespace, KEY_PREFIX: string, onChange: () => void = () => {}): void {
  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "Lists saved notes (id, title, tags, date), in no particular order. Use it to see what notes exist or to find a note's id before get_note or delete_note. Returns titles and tags only, not bodies. If `nextCursor` is returned, call again with it to get more.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(20).describe("How many notes to return (1 to 50). Default 20."),
        cursor: z.string().max(2000).optional().describe("The `nextCursor` from the previous list_notes call, to get the next page."),
      }),
      outputSchema: z.object({
        notes: z.array(noteSummarySchema),
        nextCursor: z.string().optional().describe("Present only when more notes exist."),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ limit, cursor }) => {
      const page = await kv.list<NoteMeta>({ prefix: KEY_PREFIX, limit, cursor });
      const notes = page.keys.map((k) => ({
        id: k.name.slice(KEY_PREFIX.length),
        title: k.metadata?.title ?? "(untitled)",
        tags: k.metadata?.tags ?? [],
        createdAt: k.metadata?.createdAt ?? "",
      }));
      const nextCursor = page.list_complete ? undefined : page.cursor;
      const text = notes.length
        ? notes.map((n) => `${n.id}: ${n.title}${n.tags.length ? ` [${n.tags.join(", ")}]` : ""}`).join("\n") + (nextCursor ? "\n(more notes: call again with nextCursor)" : "")
        : "No notes yet. Use create_note to add one.";
      return ok(text, { notes, ...(nextCursor ? { nextCursor } : {}) });
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Read a note",
      description: "Returns the full text of one note by its id. Use it after list_notes when the user wants to read or quote a note.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({ note: noteSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const stored = await kv.get<Note>(KEY_PREFIX + id, "json");
      if (!stored) return fail(`No note with id "${id}". Call list_notes to see the ids that exist.`);
      const note = { ...stored, tags: stored.tags ?? [] };
      return ok(`${note.title}\n\n${note.body}`, { note });
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create a note",
      description:
        "Saves a new note with a short title and a body. Use it when the user asks to remember, save or write something down. Returns the new note's id.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(100).describe("A short title, up to 100 characters."),
        body: z.string().trim().min(1).max(5000).describe("The note text, up to 5000 characters."),
        tags: z.array(tagSchema).max(5).default([]).describe("Optional short labels (up to 5, each up to 20 characters), for example 'work'."),
      }),
      outputSchema: z.object({ note: noteSchema }),
      // Adds data but never removes or overwrites any (each call makes a new id).
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ title, body, tags }) => {
      const note: Note = { id: crypto.randomUUID(), title, body, tags, createdAt: new Date().toISOString() };
      const metadata: NoteMeta = { title, tags, createdAt: note.createdAt };
      await kv.put(KEY_PREFIX + note.id, JSON.stringify(note), { metadata });
      onChange();
      return ok(`Saved note "${title}" with id ${note.id}.`, { note });
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete a note",
      description:
        "Permanently deletes one note by its id. Use it only when the user clearly asks to delete a note; it cannot be undone. If unsure which note, call list_notes first and confirm with the user.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({ deleted: z.literal(true), id: z.string() }),
      // destructiveHint tells Claude and ChatGPT to ask the user before running it.
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const exists = await kv.get(KEY_PREFIX + id);
      if (exists === null) return fail(`No note with id "${id}", so nothing was deleted. Call list_notes to see the ids that exist.`);
      await kv.delete(KEY_PREFIX + id);
      onChange();
      return ok(`Deleted note ${id}.`, { deleted: true as const, id });
    },
  );
}
