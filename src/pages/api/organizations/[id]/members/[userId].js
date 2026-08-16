import { and, count, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { organizationMembers } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { getMembership } from "@/lib/organization-guard";
import { canManageMembers, isUuid } from "@/lib/organizations";

export default async function handler(req, res) {
  if (req.method !== "DELETE") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const membership = await getMembership({
    userId: user.id,
    organizationId: req.query.id,
  });
  if (!membership) {
    res.status(404).json({ error: "Organization not found" });
    return;
  }

  // Role, not features: who administers the tenant is structural, and can't
  // depend on what the billing plan happens to have unlocked.
  if (!canManageMembers(membership)) {
    res.status(403).json({ error: "Insufficient role" });
    return;
  }

  const { userId } = req.query;
  if (!isUuid(userId)) {
    res.status(404).json({ error: "Member not found" });
    return;
  }

  const [target] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, membership.id),
        eq(organizationMembers.userId, userId)
      )
    );

  if (!target) {
    res.status(404).json({ error: "Member not found" });
    return;
  }

  if (target.role === "owner") {
    const [{ owners }] = await db
      .select({ owners: count() })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, membership.id),
          eq(organizationMembers.role, "owner")
        )
      );

    // An organization with members but no owner can't be administered by
    // anyone, and no route could fix it from the outside.
    if (owners <= 1) {
      res.status(409).json({ error: "Cannot remove the last owner" });
      return;
    }
  }

  // Access dies with the row: the removed member's session is untouched, but
  // every org-scoped route re-checks membership on the next request.
  await db
    .delete(organizationMembers)
    .where(eq(organizationMembers.id, target.id));

  res.status(200).json({ status: "removed" });
}
