import { betterAuth, type BetterAuthOptions } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "./cimd-fetch";
import { ensureCompany } from "./access";

// Everything the auth setup needs, so the same options work in the Worker, in tests and in the schema generator.
export interface AuthConfig {
  database: BetterAuthOptions["database"];
  secret: string;
  baseURL: string; // e.g. https://learn-mcp-step-04.noush-mcp.workers.dev  (no trailing slash)
  /** Which company a user is signing in to: returns its id (creating their personal company the first time). */
  companyFor: (userId: string) => Promise<string>;
}

export function authOptions(config: AuthConfig) {
  return {
    baseURL: config.baseURL,
    secret: config.secret,
    database: config.database,
    emailAndPassword: { enabled: true, minPasswordLength: 10, autoSignIn: true },
    plugins: [
      // A "company" in this step is a Better Auth organization. People in it are "member"s; the person who creates it is "admin".
      organization({ creatorRole: "admin" }),
      jwt(),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        // Access tokens are locked to this URL (their "audience"), so a token for another server is useless here.
        resource: `${config.baseURL}/mcp`,
        // The company chosen when the user connects is written INTO the signed token (claim "org_id").
        // Later the server reads it from the verified token, never from anything the model sends.
        customAccessTokenClaims: async ({ user }) => (user?.id ? { org_id: await config.companyFor(user.id) } : {}),
        // Dynamic client registration stays OFF (the default). Claude and ChatGPT identify themselves with CIMD below.
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
  } satisfies BetterAuthOptions;
}

export type CreateOrg = (body: { name: string; slug: string; userId: string }) => Promise<unknown>;

// Built per request, because the D1 binding only exists inside a request on Workers.
export function createAuth(config: Omit<AuthConfig, "companyFor"> & { db: D1Database }) {
  const holder: { createOrg?: CreateOrg } = {};
  const auth = betterAuth(
    authOptions({ ...config, companyFor: (userId) => ensureCompany(config.db, (b) => holder.createOrg!(b), userId) }),
  );
  holder.createOrg = (body) => (auth.api as unknown as { createOrganization: (a: { body: typeof body }) => Promise<unknown> }).createOrganization({ body });
  return auth;
}
export type Auth = ReturnType<typeof createAuth>;
