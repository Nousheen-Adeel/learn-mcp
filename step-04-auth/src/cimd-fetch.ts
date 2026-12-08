// Safe fetch for "Client ID Metadata Documents" (CIMD).
//
// With CIMD, an AI app (Claude, ChatGPT) uses an https URL as its client_id, and WE download that URL
// to learn its name and redirect URIs. Whoever controls the URL controls what we fetch, so this is an
// SSRF risk (making our server call internal addresses). Rules enforced here:
//   1. https only, default port only, no username/password in the URL.
//   2. Host must be a real DNS name: no IP addresses, no "localhost", no ".local"/".internal".
//   3. Redirects are refused (a redirect could point to an internal address). 304 Not Modified is allowed.
//   4. 5 second timeout and a 64 KB size limit on the response.
//
// Honest limitation: the library asks for "resolve DNS once and pin the address". Cloudflare Workers does not
// let code choose the IP of a connection, so we cannot pin it. Cloudflare itself also blocks Workers from
// reaching private network addresses, which covers most of the risk. NOTES.md explains this.

const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 5000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function assertSafeMetadataUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("CIMD: only https URLs are allowed");
  if (url.username || url.password) throw new Error("CIMD: credentials in URL are not allowed");
  if (url.port) throw new Error("CIMD: custom ports are not allowed");
  const host = url.hostname.toLowerCase();
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const isIpv6 = host.startsWith("[");
  if (isIpv4 || isIpv6) throw new Error("CIMD: IP address hosts are not allowed");
  if (!host.includes(".")) throw new Error("CIMD: host must be a full domain name");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("CIMD: local hosts are not allowed");
  }
  return url;
}

export async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const raw = input instanceof Request ? input.url : input.toString();
  const url = assertSafeMetadataUrl(raw);
  const response = await fetch(url.toString(), {
    method: "GET",
    headers: init?.headers,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (REDIRECTS.has(response.status)) {
    await response.body?.cancel();
    throw new Error("CIMD: redirects are not allowed");
  }
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    await response.body?.cancel();
    throw new Error("CIMD: response too large");
  }
  // Read at most MAX_BYTES, then hand back a normal Response.
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("CIMD: response too large");
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.byteLength;
  }
  return new Response(response.status === 304 ? null : body, { status: response.status, headers: response.headers });
}
