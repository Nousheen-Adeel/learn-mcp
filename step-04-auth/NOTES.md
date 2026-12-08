# Step 04 Notes

**Live MCP URL:** https://learn-mcp-step-04.noush-mcp.workers.dev/mcp

Defence video (max 5 min): _link yahan lagana_

## Kya banaya (apne alfaz mein theek karna)

Step 03 ka notes server, ab **sign-in ke peeche**. Bina token `/mcp` 401 deta hai. Better Auth hi OAuth server hai (`mcp()` plugin), users/sessions/companies **D1** mein hain, notes abhi bhi **KV** mein.

- **Sign-in:** Claude/ChatGPT `/mcp` par 401 dekhte hain, `WWW-Authenticate` header se discovery document (`/.well-known/oauth-protected-resource`) milta hai, phir `/login` page par user email+password se sign in/sign up karta hai, `/consent` par Allow dabata hai, aur app ko token milta hai.
- **Company (tenant):** `organization` plugin. Pehli baar sign-in par har user ki apni personal company banti hai (wo us mein `admin` hota hai). Company ki id token mein `org_id` claim ban kar jaati hai.
- **Per-user notes:** KV key `org:<orgId>:user:<userId>:note:<noteId>`. `userId` aur `orgId` **token se** aate hain, kisi tool argument se kabhi nahi.
- **Role:** `member` ya `admin`. Role **har request par D1 se** parha jata hai (token mein nahi), is liye role badalne ya company se nikalne ka asar foran hota hai (nikalne par wahi token 403 deta hai).
- **Admin tool:** `list_company_members`. Member ko `isError` jawab milta hai ("Not allowed"), check handler ke andar hota hai, sirf list se chhupana kaafi nahi.

## Claude/ChatGPT kaun sa registration use karte hain?

**CIMD** (Client ID Metadata Document): app ka `client_id` ek https URL hota hai (jaise ChatGPT ka `https://chatgpt.com/oauth/client.json`), hum wo document download karke naam aur redirect URIs parhte hain. **Dynamic Client Registration band hai** (`allowDynamicClientRegistration` default off): kam attack surface, aur spec 2026-07-28 CIMD ko tarjeeh deti hai. Agar koi purana client sirf DCR janta ho to wo nahi chalega: ye hum ne jaan kar chuna.

## Zaroori faislay

| Cheez             | Faisla                                  | Kyun                                                                                                                                                 |
| ----------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token ki audience | `resource` = `<URL>/mcp`                | Doosre server ka token yahan bekaar hai.                                                                                                             |
| Company kahan se  | Token ka `org_id` claim                 | Model ke argument par bharosa nahi (practice Q3). Abhi sign-in par pehli company khud chun li jaati hai; company chunne wala screen future kaam hai. |
| Role kahan se     | D1, har request                         | Token mein role freeze ho jata hai.                                                                                                                  |
| `/mcp` legacy     | `legacy: "reject"`                      | Sirf naya stateless protocol.                                                                                                                        |
| Auth object       | Worker copy mein ek baar bana kar cache | Banana mehnga hai; is mein user data nahi hota.                                                                                                      |

## Security review (apni zubaan mein)

- **Tokens:** `requireMcpAuth` signature, issuer, audience aur expiry check karta hai. Galat/jhoota token 401.
- **Secrets:** `BETTER_AUTH_SECRET` sirf `wrangler secret put` se; `.dev.vars` git mein nahi (`.dev.vars.example` hai).
- **CIMD fetcher (`src/cimd-fetch.ts`):** sirf https, IP address/localhost/`.local` host mana, port/password wala URL mana, **301/302/303/307/308 redirect mana** (304 theek, kyunke Better Auth cache revalidate karta hai), 5 second timeout, 64 KB limit. Har case ka test hai.
- **Redirect URIs:** sirf wahi jo client ke document mein hain. Open registration band.
- **Pages:** `/login` aur `/consent` par CSP, `frame-ancestors 'none'`, `no-store`. Consent par client ka naam `textContent` se, XSS nahi.
- **CORS:** `/mcp` par koi CORS header nahi; Claude/ChatGPT server se aate hain, browser se nahi. Token header mein hai, cookie nahi, to CSRF ka masla nahi.
- **Sach batana (limits):**
  1. Library chahti hai ke DNS ek baar resolve karke connection usi address par "pin" ho. **Cloudflare Workers mein address chunna mumkin nahi**, is liye ye hum nahi kar sakte. Cloudflare khud Workers ko private network se rokta hai, aur humne host-name ke qaide lagaye, lekin ye poori guarantee nahi.
  2. Better Auth ka rate limit Workers mein har copy ka alag hota hai, to brute-force se poori hifazat nahi. Production mein Cloudflare Rate Limiting rule lagana chahiye.
  3. Sign-up khula hai: koi bhi account bana sakta hai (par sirf apni company/notes dekhta hai). Production mein invite-only karna chahiye.
  4. Step 02/03 ke URL abhi bhi bina login ke khule hain.

## Kaise chalayen

```
npm install
npm run typecheck
npm test
```

Schema dobara banana ho to `npx auth@latest generate` (config file chahiye); abhi `migrations/0001_auth.sql` ready hai.

## Practice questions

Practice: _1 ?, 2 ?, 3 ?, 4 ?, 5 ?, 6 ?, 7 ?, 8 ?, 9 ?, 10 ?_ (khud likhna)

## Reflection (3 lines, apne alfaz mein)

1. Maine ye seekha: Is project mein maine seekha ke login ke baad har user apni notes create aur view kar sakta hai.
2. Ye mushkil tha aur aise nikla: Mujhe authentication aur different users ki notes separate rakhne mein difficulty hui, lekin testing se mujhe samajh aaya ke ye kaise work karta hai.
3. Agla main khud ye seekhunga: Agay main company selection, admin/member roles aur SSO login ke baare mein mazeed seekhna chahta hoon.
