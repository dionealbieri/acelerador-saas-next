import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users, organizationMembers } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { getMembership } from "@/lib/organization-guard";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  // Every org-scoped route starts the same way: resolve the caller's
  // membership in the organization named by the URL, and treat its absence
  // as "no such organization".
  const membership = await getMembership({
    userId: user.id,
    organizationId: req.query.id,
  });
  if (!membership) {
    res.status(404).json({ error: "Organization not found" });
    return;
  }

  const members = await db
    .select({
      userId: users.id,
      email: users.email,
      role: organizationMembers.role,
      joinedAt: organizationMembers.createdAt,
    })
    .from(organizationMembers)
    .innerJoin(users, eq(users.id, organizationMembers.userId))
    .where(eq(organizationMembers.organizationId, membership.id))
    .orderBy(asc(organizationMembers.createdAt));

  res.status(200).json({ members });
}
