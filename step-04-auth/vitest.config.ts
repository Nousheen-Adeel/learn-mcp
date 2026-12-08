import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Run the tests inside the real Workers runtime, using this step's wrangler config.
// The secret and public URL are test-only values (the real secret is a Wrangler secret).
export default defineConfig({
  test: { testTimeout: 30000 },
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: { BETTER_AUTH_SECRET: "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz", BETTER_AUTH_URL: "https://example.com" },
      },
    }),
  ],
});
