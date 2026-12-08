import { describe, expect, it } from "vitest";
import { assertSafeMetadataUrl, fetchClientMetadataResource } from "../src/cimd-fetch";

describe("CIMD metadata fetch safety", () => {
  it.each([
    "http://example.com/client.json",
    "https://127.0.0.1/client.json",
    "https://10.0.0.5/client.json",
    "https://[::1]/client.json",
    "https://localhost/client.json",
    "https://app.localhost/client.json",
    "https://printer.local/client.json",
    "https://intranet/client.json",
    "https://example.com:8443/client.json",
    "https://user:pw@example.com/client.json",
  ])("rejects %s", (url) => {
    expect(() => assertSafeMetadataUrl(url)).toThrow();
  });

  it("accepts a normal https URL", () => {
    expect(assertSafeMetadataUrl("https://claude.ai/oauth/client.json").hostname).toBe("claude.ai");
  });

  it("rejects bad URLs before any network call", async () => {
    await expect(fetchClientMetadataResource("https://169.254.169.254/latest/meta-data")).rejects.toThrow(/IP address/);
  });
});

describe("CIMD redirects", () => {
  const withStub = async (status: number, run: () => Promise<unknown>) => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response(status === 304 ? null : "{}", { status, headers: status >= 300 && status < 400 && status !== 304 ? { location: "http://169.254.169.254/" } : {} })) as typeof fetch;
    try {
      return await run();
    } finally {
      globalThis.fetch = real;
    }
  };

  it.each([301, 302, 303, 307, 308])("refuses a %i redirect", async (status) => {
    await withStub(status, async () => {
      await expect(fetchClientMetadataResource("https://app.example.org/client.json")).rejects.toThrow(/redirect/);
    });
  });

  it("lets 304 Not Modified through (Better Auth revalidates its cached copy)", async () => {
    await withStub(304, async () => {
      const res = await fetchClientMetadataResource("https://app.example.org/client.json", { headers: { "if-none-match": '"abc"' } });
      expect(res.status).toBe(304);
    });
  });

  it("refuses a response that is too large", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response("x".repeat(70 * 1024), { status: 200 })) as typeof fetch;
    try {
      await expect(fetchClientMetadataResource("https://app.example.org/client.json")).rejects.toThrow(/too large/);
    } finally {
      globalThis.fetch = real;
    }
  });
});
