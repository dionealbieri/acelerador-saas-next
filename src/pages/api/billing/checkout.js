import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { canManageMembers, isUuid } from "@/lib/organizations";
import { startCheckout } from "@/lib/billing";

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

  const membership = await getActiveMembership(req, user.id);
  if (!membership) {
    res.status(404).json({ error: "No organization" });
    return;
  }

  // Billing changes affect the whole org — same axis as member management,
  // not "read" access to the plan (which any member has).
  if (!canManageMembers(membership)) {
    res.status(403).json({ error: "Only owners/admins can manage billing" });
    return;
  }

  const { planId } = req.body ?? {};
  if (!isUuid(planId)) {
    res.status(422).json({ error: "planId is required" });
    return;
  }

  const result = await startCheckout({
    organizationId: membership.id,
    planId,
    callerEmail: user.email,
    successUrl: `${process.env.APP_URL}/billing?checkout=success`,
    cancelUrl: `${process.env.APP_URL}/billing?checkout=cancel`,
  });

  if (result.error) {
    res.status(422).json({ error: result.error });
    return;
  }

  res.status(200).json({ url: result.url });
}
