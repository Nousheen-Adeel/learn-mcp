// The two small web pages the sign-in flow needs. Plain HTML + a little JavaScript, no framework.
// The OAuth flow sends the browser here with a SIGNED query string (client_id, redirect_uri, sig ...).
// We pass that query back to Better Auth as `oauth_query`; it checks the signature and continues the flow.

const style = `body{font-family:system-ui,sans-serif;max-width:380px;margin:60px auto;padding:0 16px;color:#222}
input,button{display:block;width:100%;box-sizing:border-box;padding:10px;margin:8px 0;font-size:16px}
button{cursor:pointer}.err{color:#b00020;min-height:1.2em}.muted{color:#666;font-size:14px}`;

const html = (title: string, body: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${style}</style></head><body>${body}</body></html>`,
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        // Only our own inline script may run, and nobody may frame this page (clickjacking).
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        "x-frame-options": "DENY",
        "cache-control": "no-store",
      },
    },
  );

const common = `
const q = location.search.slice(1);
const err = document.getElementById('err');
async function post(path, body) {
  const r = await fetch('/api/auth' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ ...body, oauth_query: q }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || 'Something went wrong');
  return data;
}
function go(data) { if (data && data.url) location.href = data.url; else err.textContent = 'Signed in. You can close this page.'; }
`;

export const loginPage = () =>
  html(
    "Sign in",
    `<h1>learn-mcp notes</h1><p class="muted">Sign in to let your AI app use your notes.</p>
<form id="f"><input id="name" placeholder="Name (only for a new account)" autocomplete="name">
<input id="email" type="email" placeholder="Email" autocomplete="email" required>
<input id="pw" type="password" placeholder="Password (10+ characters)" autocomplete="current-password" required minlength="10">
<button id="in" type="submit">Sign in</button><button id="up" type="button">Create account</button></form><p class="err" id="err"></p>
<script>${common}
const v = (id) => document.getElementById(id).value;
document.getElementById('f').addEventListener('submit', async (e) => { e.preventDefault(); err.textContent=''; try { go(await post('/sign-in/email', { email: v('email'), password: v('pw') })); } catch (x) { err.textContent = x.message; } });
document.getElementById('up').addEventListener('click', async () => { err.textContent=''; try { go(await post('/sign-up/email', { name: v('name') || v('email'), email: v('email'), password: v('pw') })); } catch (x) { err.textContent = x.message; } });
</script>`,
  );

export const consentPage = () =>
  html(
    "Allow access",
    `<h1>Allow access?</h1><p>An AI app wants to read and write <b>your</b> notes in learn-mcp.</p>
<p class="muted" id="who"></p><button id="ok">Allow</button><button id="no">Deny</button><p class="err" id="err"></p>
<script>${common}
const p = new URLSearchParams(q);
document.getElementById('who').textContent = 'App: ' + (p.get('client_id') || 'unknown') + ' | permissions: ' + (p.get('scope') || 'default');
async function answer(accept) { err.textContent=''; try { go(await post('/oauth2/consent', { accept })); } catch (x) { err.textContent = x.message; } }
document.getElementById('ok').addEventListener('click', () => answer(true));
document.getElementById('no').addEventListener('click', () => answer(false));
</script>`,
  );
