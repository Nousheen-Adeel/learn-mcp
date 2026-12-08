# Step 02 Notes

**Live MCP URL:** https://learn-mcp-step-02.noush-mcp.workers.dev/mcp

## Kya banaya (apne alfaz mein theek karna)

Step 01 ke demo tools hata kar notes ke 4 tools: `list_notes`, `get_note`, `create_note`, `delete_note`. Notes Cloudflare **Workers KV** mein hain (binding `NOTES`), memory mein nahi.

## Design ke faisle

- **Memory kyun nahi:** Worker har request par alag copy mein chal sakta hai, memory ke notes kho jate. KV sab copies mein shared hai.
- **Naam + description:** tool ka naam aur description AI ke liye hidaayat hain. "Kab use karo" likha hai.
- **Tight schema:** title 1 se 100, body 1 se 5000, id UUID, limit 1 se 50.
- **Annotations:** `list_notes` aur `get_note` readOnly, `delete_note` destructive (client user se poochhta hai).
- **Recoverable errors:** note na mile to jawab mein likha hai "list_notes chalao", taake AI khud dobara try kare.
- **Paging:** `list_notes` sirf id/title/date deta hai aur `nextCursor` se agla page, taake jawab chhota rahe.
- **KV ki ek hadd:** list kabhi kabhi 60 second tak purani ho sakti hai (eventual consistency).
- Bura vs achha tool: `COMPARISON.md`.

## Chalane ka tareeqa

```
cd step-02-tool-design
npm install
npm run typecheck
npm test
npm run dev
npm run deploy
```

KV namespace pehli dafa: `npx wrangler kv namespace create learn-mcp-step-02-notes`, phir `id` `wrangler.jsonc` mein.

## Reflection (khud likhna)

- Maine kya seekha:Maine seekha ke Claude aur ChatGPT mein tools ko unke naam aur description se select karte hain. Notes ko Cloudflare KV mein save kar sakte hain, jisse dono tools same notes access kar sakte hain.
- Kya mushkil tha aur kaise guzra:Shuru mein tool selection aur KV binding mein problems aayi. Maine errors check kiye aur wrangler.jsonc file ko theek karke problems solve ki.
- Agle step mein main khud kya seekhun gi:Main authentication (login system) lagana seekhun gi, taake har user apne private notes hi dekh aur manage kar sake.
