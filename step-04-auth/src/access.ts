// Who is calling, which company they are in, and what they may do. Looked up from D1 on EVERY request,
// never taken from the token, so removing someone from a company or changing their role works immediately.
export interface Access {
  userId: string;
  orgId: string;
  role: string;
  isAdmin: boolean;
  /** KV key prefix for this user's notes. Nothing outside it is ever read or written. */
  prefix: string;
}

export const isAdminRole = (role: string) => role === "owner" || role === "admin";

// org:<orgId>:user:<userId>:note:<noteId>
export const userPrefix = (orgId: string, userId: string) => `org:${orgId}:user:${userId}:note:`;

async function firstMembership(db: D1Database, userId: string) {
  return db
    .prepare('SELECT "organizationId" AS orgId FROM "member" WHERE "userId" = ? ORDER BY "createdAt" ASC LIMIT 1')
    .bind(userId)
    .first<{ orgId: string }>();
}

/** Returns the company a user connects to. First time ever: creates their personal company (they become its admin). */
export async function ensureCompany(db: D1Database, createOrg: (b: { name: string; slug: string; userId: string }) => Promise<unknown>, userId: string): Promise<string> {
  let m = await firstMembership(db, userId);
  if (!m) {
    const user = await db.prepare('SELECT "name" AS name, "email" AS email FROM "user" WHERE "id" = ?').bind(userId).first<{ name: string; email: string }>();
    if (!user) throw new Error("Unknown user");
    try {
      await createOrg({ name: `${user.name || user.email}'s company`, slug: `u-${userId.toLowerCase().replace(/[^a-z0-9]/g, "")}`, userId });
    } catch {
      // Two sign-ins at once can race on the unique slug; the other one won, so just read the result.
    }
    m = await firstMembership(db, userId);
    if (!m) throw new Error("Could not set up a company for this user");
  }
  return m.orgId;
}

/**
 * Called on EVERY /mcp request. The company id comes from the verified token; the ROLE is read fresh from the
 * database, so removing someone or changing their role takes effect immediately. null = not (or no longer) a member.
 */
export async function resolveAccess(db: D1Database, userId: string, orgId: string): Promise<Access | null> {
  const m = await db.prepare('SELECT "role" AS role FROM "member" WHERE "userId" = ? AND "organizationId" = ?').bind(userId, orgId).first<{ role: string }>();
  if (!m) return null;
  return { userId, orgId, role: m.role, isAdmin: isAdminRole(m.role), prefix: userPrefix(orgId, userId) };
}

export async function listCompanyMembers(db: D1Database, orgId: string) {
  const { results } = await db
    .prepare('SELECT u."id" AS id, u."name" AS name, u."email" AS email, m."role" AS role FROM "member" m JOIN "user" u ON u."id" = m."userId" WHERE m."organizationId" = ? ORDER BY m."createdAt" ASC LIMIT 200')
    .bind(orgId)
    .all<{ id: string; name: string; email: string; role: string }>();
  return results;
}
