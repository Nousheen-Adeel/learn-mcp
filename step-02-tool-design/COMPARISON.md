# Bad tool vs good tool

Compare `do_thing` in `src/bad-example.ts` (never registered) with `create_note` in `src/notes-tools.ts`.

| | Bad: `do_thing` | Good: `create_note` |
| --- | --- | --- |
| Name | Vague. The model cannot tell what it does. | Verb + noun that says what it does. |
| Description | None. The model has nothing to match a user request against. | Says when to use it ("remember, save or write something down") and what it returns. |
| Input | One loose string `data`: any text, any length. | `title` (1 to 100) and `body` (1 to 5000), each described. |
| Storage | The user's text becomes the KV key, so notes collide and cannot be listed or found by id. | A fresh UUID per note, plus title metadata for listing. |
| Output | The text "ok". | A short sentence and structured `note` with its id. |
| Annotations | None, so clients treat it as unknown. | Honest hints: it adds data, never deletes. |

**Why the good one gets called correctly more often:** when a user says "save a note that I need milk", the model compares that sentence with each tool's name and description. `create_note` matches on both. `do_thing` matches on neither, so the model either skips it or guesses what to put in `data`. Precise schemas also stop the model sending bad input, and a useful result (with the id) lets it chain into `get_note` or `delete_note`.
