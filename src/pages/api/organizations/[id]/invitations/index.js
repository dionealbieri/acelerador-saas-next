import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import {
  users,
  organizationMembers,
  organizationInvitations,
} from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { getMembership } from "@/lib/organization-guard";
import { canManageMembers, INVITABLE_ROLES } from "@/lib/organizations";
import { normalizeEmail } from "@/lib/email";
import { generateToken, hashToken } from "@/lib/tokens";
import { sendEmail } from "@/lib/mail";
import { authConfig, inviteTokenTtlMs } from "@/config/auth";
import { getTranslator } from "@/lib/i18n";

export default async function handler(req, res) {
  if (req.method !== "POST") {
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

  if (!canManageMembers(membership)) {
    res.status(403).json({ error: "Insufficient role" });
    return;
  }

  const { email: rawEmail, role = "member" } = req.body ?? {};
  if (!rawEmail) {
    res.status(422).json({ error: "email is required" });
    return;
  }

  // Ownership isn't handed out by email — it's transferred by an existing
  // owner, once that route exists.
  if (!INVITABLE_ROLES.includes(role)) {
    res.status(422).json({ error: "Invalid role" });
    return;
  }

  // Canonical from here down: the invitation is matched against the accepting
  // user's address, and `users.email` is always canonical.
  const email = normalizeEmail(rawEmail);

  const [alreadyMember] = await db
    .select({ id: organizationMembers.id })
    .from(organizationMembers)
    .innerJoin(users, eq(users.id, organizationMembers.userId))
    .where(
      and(
        eq(organizationMembers.organizationId, membership.id),
        eq(users.email, email)
      )
    );

  if (alreadyMember) {
    res.status(409).json({ error: "Already a member" });
    return;
  }

  const token = generateToken();

  // Re-inviting the same address replaces the pending invitation instead of
  // stacking a second one — the last link sent is the one that works.
  const invitation = await db.transaction(async (tx) => {
    await tx
      .delete(organizationInvitations)
      .where(
        and(
          eq(organizationInvitations.organizationId, membership.id),
          eq(organizationInvitations.email, email),
          isNull(organizationInvitations.acceptedAt)
        )
      );

    const [created] = await tx
      .insert(organizationInvitations)
      .values({
        organizationId: membership.id,
        email,
        role,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + inviteTokenTtlMs),
        invitedByUserId: user.id,
      })
      .returning();

    return created;
  });

  const t = getTranslator();
  const acceptUrl = `${process.env.APP_URL}/invitations/accept?token=${token}`;
  await sendEmail({
    to: email,
    subject: t("emails.organizationInvite.subject", {
      organization: membership.name,
    }),
    text: t("emails.organizationInvite.body", {
      organization: membership.name,
      url: acceptUrl,
      hours: authConfig.inviteTokenTtlHours,
    }),
  });

  res.status(201).json({
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt,
  });
}
