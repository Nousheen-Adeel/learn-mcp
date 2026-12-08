// The secret is not in wrangler.jsonc (it never should be), so `wrangler types` cannot always see it.
declare namespace Cloudflare {
  interface Env {
    BETTER_AUTH_SECRET: string;
  }
}
