# Step 03 Notes

**Live MCP URL:** https://learn-mcp-step-03.noush-mcp.workers.dev/mcp

## Kya banaya (apne alfaz mein theek karna)

Step 02 ka notes server, ab **teen tareeqon** se:

- **Tools:** `list_notes`, `get_note`, `create_note` (ab optional `tags` ke saath), `delete_note`.
- **Resources:** har note `note://<id>` ke naam se (text Markdown mein). `resources/list` pehle 100 notes deta hai.
- **Prompt:** `summarize_notes` (optional `tag`). Ye model ko batata hai ke list_notes aur get_note use karo.

## Tool, resource ya prompt? (har cheez kyun)

| Cheez                        | Kya hai  | Kyun                                                                                                                      |
| ---------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `create_note`, `delete_note` | tool     | Data badalte hain, aur **model** faisla karta hai kab chalana hai.                                                        |
| `list_notes`, `get_note`     | tool     | Model ko notes dhoondne/parhne hote hain. Kuch clients resources nahi dikhate, to tool wala rasta hamesha kaam karta hai. |
| `note://{id}`                | resource | Sirf padhne wala data jo **user ya app** chat mein attach karta hai ("ye note dekho").                                    |
| `summarize_notes`            | prompt   | Tayyar request jo **user** menu se chunta hai.                                                                            |

Kuch badalna chahiye? `summarize_notes` asal mein ek **skill** ban sakta hai (step 10), kyunke prompts bohot kam clients dikhate hain.

## Prompts kam kyun use hote hain, skill kaise alag hai

- **Prompt:** user ko menu mein dhoondh kar khud chunna parta hai; model khud nahi chala sakta; har client ka UI alag hai ya nahi hai.
- **Skill (step 10):** **model** apni description dekh kar khud faisla karta hai kab lagani hai, zarurat par hi load hoti hai, aur sirf text hidaayat hoti hai jo har client mein chal jaati hai.

## List-changed notification

Note banne ya hatne par server `resources/list_changed` bhejta hai, lekin sirf un clients ko jin ki `subscriptions/listen` stream **isi Worker copy** par khuli ho. Baqi clients jab zarurat ho to `resources/list` dobara maang lete hain. Is step ke liye ye theek hai (bohot users ke liye baad ke steps mein Durable Objects).

**Khud dekhna (do terminal, Windows `cmd`):**

```
npm run dev
curl.exe -N http://localhost:8787/mcp -H "content-type: application/json" -H "accept: application/json, text/event-stream" -H "mcp-protocol-version: 2026-07-28" -H "mcp-method: subscriptions/listen" -d @demo/listen.json
```

Doosre terminal mein (pehla khula rahe):

```
curl.exe http://localhost:8787/mcp -H "content-type: application/json" -H "accept: application/json, text/event-stream" -H "mcp-protocol-version: 2026-07-28" -H "mcp-method: tools/call" -H "mcp-name: create_note" -d @demo/create.json
```

Pehle terminal mein `notifications/resources/list_changed` aana chahiye.

## Claude aur ChatGPT mein kya dikha

- **Claude:** tools chale (create, list), prompt `summarize_notes` chala, aur Claude ne note ko resource ki tarah parha ("read a file").
- **ChatGPT:** resources/prompts ka alag menu nahi dikha. Isliye ChatGPT mein tools (`create_note`, `list_notes`, `get_note`) se hi kaam hua, aur "Summarize my notes tagged shopping" ka jawab bhi tools se bana. Is liye `get_note` tool resource ke saath rakha hai.

## Chalane ka tareeqa

```
cd step-03-resources-and-prompts
npm install
npm run typecheck
npm test
npm run dev
npm run deploy
```

KV namespace pehli dafa: `npx wrangler kv namespace create learn-mcp-step-03-notes`, phir `id` `wrangler.jsonc` mein (binding ka naam `NOTES` hi rahe).

## Reflection (khud likhna)

- Maine kya seekha:MCP mein Tool, Resource aur Prompt hotay hain. Claude mein Resource aur Prompt chale, jabke ChatGPT mein sirf Tools chale.
- Kya mushkil tha aur kaise guzra:Claude mein notes nahi dikh rahe the. Note bana kar dobara check kiya to show ho gaye. ChatGPT mein Resources aur Prompts nahi mile.
- Agle step mein main khud kya seekhun gi:Abhi login nahi hai, is liye koi bhi notes dekh sakta hai. Ab main login seekhungi taake har user ke notes alag rahen.
