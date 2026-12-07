# Step 01 Notes

**Live MCP URL:** \_(deploy ke baad yahan likhna: https://learn-mcp-step-01.noush-mcp.workers.dev/mcp

## Kya banaya (apne alfaz mein likhna)

Ek chhota remote MCP server, Cloudflare Worker `learn-mcp-step-01`, `/mcp` par. Do tools:

- `greet`: naam le kar greeting deta hai.
- `get_time`: optional IANA timezone le kar waqt deta hai. Ghalat timezone par saaf error deta hai taake model dobara try kar sake.

## Design ke faisle

- `createMcpHandler` module level par EK dafa banta hai, lekin har request par factory naya `McpServer` banati hai. Is se koi state requests ke beech nahi rehti (spec 2026-07-28 mein sessions hain hi nahi).
- Har tool ka input aur output `z.object(...)` Zod schema hai: ek hi jagah se TypeScript type, runtime check aur JSON Schema.
- Dono tools `readOnlyHint: true` hain kyun ke kuch badalte nahi.

## Chalane ka tareeqa

```
cd step-01-hello-world
npm install
npm run typecheck   # wrangler types && tsc
npm test            # Vitest, Workers runtime mein
npm run dev         # local server: http://localhost:8787/mcp
npm run deploy      # public URL banata hai
```

## Reflection (khud likhna)

- Maine kya seekha: MCP server kese kaam krta hai ..calude ya gpt apni merzi se zarorat ho to tools use kr sakte jo available ho bus vo
- Kya mushkil tha aur kaise guzra: Mujhe Windows permissions aur Controlled Folder Access ki wajah se kuch problems face karni parin, lekin settings aur permissions check karke maine unhein solve karna seekha
- Agla main khud kya seekhun ga: MCP tools se related mazeed chezen
