import { ResourceNotFoundError, ResourceTemplate, type McpServer } from "@modelcontextprotocol/server";
import { type Note, type NoteMeta } from "./notes-tools";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// A RESOURCE is data the user or app can attach to the chat. The user (or the app) chooses it, unlike a
// tool, which the model chooses. Each note is a resource at note://<id>.
// resources/list returns the first 100 notes (a teaching limit; tools/list_notes pages through all).
export function registerNotesResources(server: McpServer, kv: KVNamespace, KEY_PREFIX: string): void {
  server.registerResource(
    "note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const page = await kv.list<NoteMeta>({ prefix: KEY_PREFIX, limit: 100 });
        return {
          resources: page.keys.map((k) => {
            const id = k.name.slice(KEY_PREFIX.length);
            return {
              uri: `note://${id}`,
              name: k.metadata?.title ?? "(untitled)",
              description: k.metadata?.tags?.length ? `Tags: ${k.metadata.tags.join(", ")}` : "A saved note.",
              mimeType: "text/markdown",
            };
          }),
        };
      },
    }),
    { title: "Saved note", description: "One saved note, as Markdown text.", mimeType: "text/markdown" },
    async (uri, variables) => {
      const raw = variables.id;
      const id = Array.isArray(raw) ? raw[0] : raw;
      // The id comes from the client, so check its shape before using it as part of a KV key.
      if (!id || !UUID.test(id)) throw new ResourceNotFoundError(uri.href);
      const note = await kv.get<Note>(KEY_PREFIX + id, "json");
      if (!note) throw new ResourceNotFoundError(uri.href);
      const tags = note.tags?.length ? `\n\nTags: ${note.tags.join(", ")}` : "";
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: `# ${note.title}\n\n${note.body}${tags}` }] };
    },
  );
}
