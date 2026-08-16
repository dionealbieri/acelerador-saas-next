import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { organizationInvitations, organizationMembers } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { hashToken } from "@/lib/tokens";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Accepting requires an account (ROADMAP.md "Multi-tenancy"): an invited
  // address with no account signs up through the normal flow first, so the
  // invitation never becomes a second way to create an account.
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const { token } = req.body ?? {};
  if (!token) {
    res.status(422).json({ error: "token is required" });
    return;
  }

  const [invitation] = await db
    .select()
    .from(organizationInvitations)
    .where(eq(organizationInvitations.tokenHash, hashToken(token)));

  // Unknown, already spent and expired all answer the same way: the link is
  // no longer good. Nothing here tells a stranger whether it ever was.
  if (!invitation || invitation.acceptedAt) {
    res.status(410).json({ error: "Invalid or already used invitation" });
    return;
  }

  if (invitation.expiresAt < new Date()) {
    res.status(410).json({ error: "Invitation expired" });
    return;
  }

  // The token travels by email and gets forwarded — it only works for the
  // address it was issued to.
  if (invitation.email !== user.email) {
    res.status(403).json({ error: "Invitation was issued to another address" });
    return;
  }

  const [existing] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, invitation.organizationId),
        eq(organizationMembers.userId, user.id)
      )
    );

  const role = existing?.role ?? invitation.role;

  await db.transaction(async (tx) => {
    if (!existing) {
      await tx.insert(organizationMembers).values({
        organizationId: invitation.organizationId,
        userId: user.id,
        role: invitation.role,
        // The plan grants features per organization (Fase 5); joining one
        // grants no manual ones by itself.
        manualFeatures: [],
      });
    }

    await tx
      .update(organizationInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(organizationInvitations.id, invitation.id));
  });

  res.status(200).json({ organizationId: invitation.organizationId, role });
}
